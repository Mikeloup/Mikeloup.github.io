import UIKit
import UserNotifications
import OneSignalFramework

/// Notifications « nouveau Flash » et « nouvelle video », par OneSignal :
/// la meme application que le site, donc les memes envois (workflow
/// notification-flash et build.mjs). Un clic ouvre l'app sur l'edition ou la
/// video (app_url tandemtv://flash/... ou tandemtv://video/...).
enum Notifications {
    /// Application OneSignal du site (site.config.json, push.oneSignalAppId).
    static let appId = "89a3a773-175a-47aa-95a3-b7fddb28a462"

    static func demarrer(_ options: [UIApplication.LaunchOptionsKey: Any]?) {
        // Rien n'est confie a OneSignal tant que l'utilisateur n'a pas accepte
        // les notifications (ce que dit /confidentialite/ ; audit du 20/12).
        OneSignal.setConsentRequired(true)
        if UserDefaults.standard.bool(forKey: cleAccord) { OneSignal.setConsentGiven(true) }
        OneSignal.initialize(appId, withLaunchOptions: options)
        // Ceux qui avaient deja accepte avant cette version (testeurs) gardent leurs alertes.
        UNUserNotificationCenter.current().getNotificationSettings { reglages in
            guard reglages.authorizationStatus == .authorized || reglages.authorizationStatus == .provisional else { return }
            DispatchQueue.main.async { donnerAccord() }
        }
    }

    private static let cleAccord = "accordNotifications"

    private static func donnerAccord() {
        guard !UserDefaults.standard.bool(forKey: cleAccord) else { return }
        UserDefaults.standard.set(true, forKey: cleAccord)
        OneSignal.setConsentGiven(true)
    }

    /// Deja autorise ?
    static var autorisees: Bool { OneSignal.Notifications.permission }

    /// Demande discrete, seulement quand l'utilisateur dit oui dans l'app.
    /// L'iPhone pose la question ; OneSignal n'entre en jeu qu'apres un oui.
    static func demander(_ fini: @escaping (Bool) -> Void = { _ in }) {
        let centre = UNUserNotificationCenter.current()
        centre.getNotificationSettings { reglages in
            if reglages.authorizationStatus == .denied {
                // Refuse une premiere fois : seul Reglages peut changer d'avis.
                DispatchQueue.main.async {
                    if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
                    fini(false)
                }
                return
            }
            centre.requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
                DispatchQueue.main.async {
                    if ok {
                        donnerAccord()
                        // Inscrit l'appareil chez OneSignal (deja autorise : pas de 2e question).
                        OneSignal.Notifications.requestPermission({ _ in }, fallbackToSettings: false)
                    }
                    fini(ok)
                }
            }
        }
    }
}
