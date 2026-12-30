import ExpoModulesCore
import UIKit

public final class PrivacyCoverAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    MainActor.assumeIsolated {
      PrivacyCoverManager.shared.start()
    }
    return true
  }

  public func applicationWillResignActive(_ application: UIApplication) {
    MainActor.assumeIsolated {
      PrivacyCoverManager.shared.handleWillDeactivate(scene: nil)
    }
  }

  public func applicationDidEnterBackground(_ application: UIApplication) {
    MainActor.assumeIsolated {
      PrivacyCoverManager.shared.handleDidEnterBackground(scene: nil)
    }
  }

  public func applicationDidBecomeActive(_ application: UIApplication) {
    MainActor.assumeIsolated {
      PrivacyCoverManager.shared.handleDidActivate(scene: nil)
    }
  }
}

public final class PrivacyCoverModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PrivacyCover")

    Events("onDidEnterBackground", "onReturnFromBackground")

    OnCreate {
      DispatchQueue.main.async { [weak self] in
        PrivacyCoverManager.shared.start()
        PrivacyCoverManager.shared.onDidEnterBackground = { [weak self] generation in
          self?.sendEvent("onDidEnterBackground", ["generation": generation])
        }
        PrivacyCoverManager.shared.onReturnFromBackground = { [weak self] generation in
          self?.sendEvent("onReturnFromBackground", ["generation": generation])
        }
      }
    }

    OnDestroy {
      DispatchQueue.main.async {
        PrivacyCoverManager.shared.onDidEnterBackground = nil
        PrivacyCoverManager.shared.onReturnFromBackground = nil
        PrivacyCoverManager.shared.setAuthGateAttached(false)
      }
    }

    Function("setAuthGateAttached") { (attached: Bool) in
      DispatchQueue.main.async {
        PrivacyCoverManager.shared.setAuthGateAttached(attached)
      }
    }

    Function("release") {
      DispatchQueue.main.async {
        PrivacyCoverManager.shared.releaseFromJS()
      }
    }
  }
}
