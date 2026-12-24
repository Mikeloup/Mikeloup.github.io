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
        if UserDefaults.standard.bool(forKey: cleAccord) { resynchroniser() }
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
        resynchroniser()
    }

    // MARK: Choix des notifications (Michael, 19/12 ; fait le 24/12)
    //
    // Par defaut on recoit tout. Couper un sujet pose une etiquette chez
    // OneSignal (« sans_flash » ou « sans_videos ») ; les envois du site
    // (tools/notification-flash.mjs, build.mjs via src/push.mjs) visent
    // ceux qui n'ont PAS l'etiquette. Les abonnes du site n'en ont jamais :
    // ils continuent de tout recevoir.

    enum Sujet: String, CaseIterable, Identifiable {
        case flash, videos
        var id: String { rawValue }
        var etiquette: String { "sans_\(rawValue)" }
        var titre: String { self == .flash ? "Flash Info" : "Nouvelles vidéos" }
        var detail: String {
            self == .flash ? "Matin, midi et soir, dès qu'une édition est en ligne"
                : "Quand une émission ou une interview sort"
        }
    }

    static func recoit(_ s: Sujet) -> Bool {
        UserDefaults.standard.object(forKey: "notif-\(s.rawValue)") as? Bool ?? true
    }

    static func regler(_ s: Sujet, _ oui: Bool) {
        UserDefaults.standard.set(oui, forKey: "notif-\(s.rawValue)")
        if oui { OneSignal.User.removeTag(s.etiquette) } else { OneSignal.User.addTag(key: s.etiquette, value: "1") }
    }

    /// Reecrit les etiquettes d'apres les choix gardes (apres l'accord, ou si
    /// OneSignal a perdu l'abonnement) : le telephone fait foi.
    static func resynchroniser() {
        for s in Sujet.allCases where !recoit(s) {
            OneSignal.User.addTag(key: s.etiquette, value: "1")
        }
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
