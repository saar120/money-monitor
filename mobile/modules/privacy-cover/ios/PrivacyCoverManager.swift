import ExpoModulesCore
import UIKit

/// Keeps an opaque splash-logo window above all app windows (including sheets, modals, and overlays)
/// whenever the scene deactivates or enters background so iOS app-switcher previews and SplashBoard
/// snapshots never capture financial content.
@MainActor
final class PrivacyCoverManager: NSObject {
  static let shared = PrivacyCoverManager()

  private static let snapshotPurgeVersionKey = "MMPrivacySnapshotPurgeVersion"
  private static let currentSnapshotPurgeVersion = 1

  private var started = false
  private var coverWindow: UIWindow?
  private var enteredBackground = false
  private var awaitingAuthGateRelease = false
  private var authGateAttached = false
  private var backgroundGeneration = 0

  var onDidEnterBackground: ((Int) -> Void)?
  var onReturnFromBackground: ((Int) -> Void)?

  private override init() {
    super.init()
  }

  func start() {
    guard !started else { return }
    started = true
    purgeLegacySnapshotsOnce()

    let center = NotificationCenter.default
    center.addObserver(
      self,
      selector: #selector(sceneWillDeactivate(_:)),
      name: UIScene.willDeactivateNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(sceneDidEnterBackground(_:)),
      name: UIScene.didEnterBackgroundNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(sceneDidActivate(_:)),
      name: UIScene.didActivateNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(appWillResignActive(_:)),
      name: UIApplication.willResignActiveNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(appDidEnterBackground(_:)),
      name: UIApplication.didEnterBackgroundNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(appDidBecomeActive(_:)),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  func handleWillDeactivate(scene: UIWindowScene?) {
    showCover(in: scene)
  }

  func handleDidEnterBackground(scene: UIWindowScene?) {
    if let targetScene = resolvedScene(scene) {
      for window in targetScene.windows where window !== coverWindow {
        window.endEditing(true)
      }
    }
    showCover(in: scene)
    guard !enteredBackground else { return }
    enteredBackground = true
    backgroundGeneration += 1
    onDidEnterBackground?(backgroundGeneration)
  }

  func handleDidActivate(scene: UIWindowScene?) {
    if enteredBackground {
      enteredBackground = false
      if authGateAttached {
        awaitingAuthGateRelease = true
        // Hold the native cover until AuthGate commits its lock card (real phone) or unlocks (simulator).
        onReturnFromBackground?(backgroundGeneration)
      } else {
        awaitingAuthGateRelease = false
        hideCover()
      }
      return
    }
    if !awaitingAuthGateRelease {
      hideCover()
    }
  }

  func setAuthGateAttached(_ attached: Bool) {
    authGateAttached = attached
    if !attached && awaitingAuthGateRelease && isAnySceneActive() && !enteredBackground {
      awaitingAuthGateRelease = false
      hideCover()
    }
  }

  func releaseFromJS() {
    awaitingAuthGateRelease = false
    if isAnySceneActive() && !enteredBackground {
      hideCover()
    }
  }

  // MARK: - Notification selectors

  @objc private func sceneWillDeactivate(_ notification: Notification) {
    handleWillDeactivate(scene: notification.object as? UIWindowScene)
  }

  @objc private func sceneDidEnterBackground(_ notification: Notification) {
    handleDidEnterBackground(scene: notification.object as? UIWindowScene)
  }

  @objc private func sceneDidActivate(_ notification: Notification) {
    handleDidActivate(scene: notification.object as? UIWindowScene)
  }

  @objc private func appWillResignActive(_ notification: Notification) {
    handleWillDeactivate(scene: nil)
  }

  @objc private func appDidEnterBackground(_ notification: Notification) {
    handleDidEnterBackground(scene: nil)
  }

  @objc private func appDidBecomeActive(_ notification: Notification) {
    handleDidActivate(scene: nil)
  }

  // MARK: - Cover window

  private func resolvedScene(_ scene: UIWindowScene?) -> UIWindowScene? {
    if let scene { return scene }
    return SceneGeometry.windowScene()
  }

  private func isAnySceneActive() -> Bool {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    if !scenes.isEmpty {
      return scenes.contains { $0.activationState == .foregroundActive }
    }
    return UIApplication.shared.applicationState == .active
  }

  private func ensureCoverWindow(for scene: UIWindowScene) -> UIWindow {
    if let existing = coverWindow, existing.windowScene === scene {
      return existing
    }
    coverWindow?.isHidden = true
    let window = UIWindow(windowScene: scene)
    // Above app windows, sheets, modals and FullWindowOverlay; below status bar and system UI (Face ID, alerts).
    window.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.statusBar.rawValue - 1)
    window.isOpaque = true
    window.accessibilityViewIsModal = true
    window.rootViewController = makeCoverViewController()
    coverWindow = window
    return window
  }

  private func makeCoverViewController() -> UIViewController {
    let storyboardName =
      Bundle.main.object(forInfoDictionaryKey: "UILaunchStoryboardName") as? String
      ?? "SplashScreen"
    if Bundle.main.path(forResource: storyboardName, ofType: "storyboardc") != nil,
      let controller = UIStoryboard(name: storyboardName, bundle: nil)
        .instantiateInitialViewController()
    {
      controller.view.isOpaque = true
      return controller
    }

    let fallback = UIViewController()
    let view = fallback.view!
    view.isOpaque = true
    view.backgroundColor = UIColor(named: "SplashScreenBackground") ?? .systemBackground
    if let logo = UIImage(named: "SplashScreenLogo") {
      let imageView = UIImageView(image: logo)
      imageView.contentMode = .scaleAspectFit
      imageView.translatesAutoresizingMaskIntoConstraints = false
      view.addSubview(imageView)
      NSLayoutConstraint.activate([
        imageView.centerXAnchor.constraint(equalTo: view.centerXAnchor),
        imageView.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        imageView.widthAnchor.constraint(equalToConstant: 84),
        imageView.heightAnchor.constraint(equalToConstant: 84),
      ])
    }
    return fallback
  }

  private func showCover(in scene: UIWindowScene?) {
    guard let targetScene = resolvedScene(scene) else { return }
    let window = ensureCoverWindow(for: targetScene)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    window.frame = targetScene.coordinateSpace.bounds
    window.rootViewController?.view.frame = window.bounds
    window.isHidden = false
    window.layoutIfNeeded()
    CATransaction.commit()
    CATransaction.flush()
  }

  private func hideCover() {
    guard let window = coverWindow, !window.isHidden else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    window.isHidden = true
    CATransaction.commit()
  }

  // MARK: - Legacy snapshot cleanup

  /// Discards scene snapshots saved by earlier versions that lacked a synchronous opaque cover.
  private func purgeLegacySnapshotsOnce() {
    let defaults = UserDefaults.standard
    guard defaults.integer(forKey: Self.snapshotPurgeVersionKey) < Self.currentSnapshotPurgeVersion
    else {
      return
    }
    defaults.set(Self.currentSnapshotPurgeVersion, forKey: Self.snapshotPurgeVersionKey)
    UIApplication.shared.ignoreSnapshotOnNextApplicationLaunch()

    guard
      let libraryURL = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first
    else {
      return
    }
    let snapshotsURL = libraryURL
      .appendingPathComponent("SplashBoard", isDirectory: true)
      .appendingPathComponent("Snapshots", isDirectory: true)
    guard
      let entries = try? FileManager.default.contentsOfDirectory(
        at: snapshotsURL,
        includingPropertiesForKeys: nil
      )
    else {
      return
    }
    for entry in entries where entry.lastPathComponent.hasPrefix("sceneID:") {
      try? FileManager.default.removeItem(at: entry)
    }
  }
}
