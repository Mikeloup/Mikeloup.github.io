import UIKit
import OneSignalFramework

/// Notifications « nouveau Flash » et « nouvelle video », par OneSignal :
/// la meme application que le site, donc les memes envois (workflow
/// notification-flash et build.mjs). Un clic ouvre l'app sur l'edition ou la
/// video (app_url tandemtv://flash/... ou tandemtv://video/...).
enum Notifications {
    /// Application OneSignal du site (site.config.json, push.oneSignalAppId).
    static let appId = "89a3a773-175a-47aa-95a3-b7fddb28a462"

    static func demarrer(_ options: [UIApplication.LaunchOptionsKey: Any]?) {
        OneSignal.initialize(appId, withLaunchOptions: options)
    }

    /// Deja autorise ?
    static var autorisees: Bool { OneSignal.Notifications.permission }

    /// Demande discrete, seulement quand l'utilisateur dit oui dans l'app.
    static func demander(_ fini: @escaping (Bool) -> Void = { _ in }) {
        OneSignal.Notifications.requestPermission({ ok in
            DispatchQueue.main.async { fini(ok) }
        }, fallbackToSettings: true)
    }
}
