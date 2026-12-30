Pod::Spec.new do |s|
  s.name           = 'PrivacyCover'
  s.version        = '1.0.0'
  s.summary        = 'Synchronous native privacy cover for iOS app switcher and background snapshots'
  s.description    = 'Shows an opaque native splash-logo window on scene deactivation and backgrounding.'
  s.license        = 'UNLICENSED'
  s.author         = 'Money Monitor'
  s.homepage       = 'https://localhost'
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.swift"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
