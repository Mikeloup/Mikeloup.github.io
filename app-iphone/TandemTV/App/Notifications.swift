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
        // Les alertes « Me prevenir » (Worker) ; l'identifiant d'abonnement
        // peut n'arriver qu'apres quelques secondes au premier lancement.
        Task { @MainActor in
            await Alertes.shared.synchroniser()
            try? await Task.sleep(for: .seconds(8))
            await Alertes.shared.synchroniser()
        }
    }

    // MARK: Nouvelles videos : toutes, seulement mes alertes, aucune (26/12)
    //
    // « Seulement mes alertes » pose sans_videos comme « aucune » : l'annonce
    // generale ne vient plus, seules arrivent les alertes choisies.
    enum ModeVideos: String, CaseIterable, Identifiable {
        case toutes, alertes, aucune
        var id: String { rawValue }
        var titre: String {
            switch self {
            case .toutes: return "Toutes"
            case .alertes: return "Mes alertes"
            case .aucune: return "Aucune"
            }
        }
    }

    static var modeVideos: ModeVideos {
        if let m = UserDefaults.standard.string(forKey: "modeVideos").flatMap(ModeVideos.init) { return m }
        return recoit(.videos) ? .toutes : .aucune
    }

    static func reglerModeVideos(_ m: ModeVideos) {
        UserDefaults.standard.set(m.rawValue, forKey: "modeVideos")
        regler(.videos, m == .toutes)
    }

    // MARK: Chabbat et fetes (Michael, 25/12), eteint par defaut
    //
    // L'iPhone pose chez OneSignal la fenetre du prochain Chabbat ou de la
    // prochaine fete de la ville choisie (allumage des bougies -> havdala,
    // Hebcal), en secondes Unix : « silence_debut » et « silence_fin ». Les
    // envois du site (src/push.mjs) ecartent ceux qui sont dans leur fenetre.
    // Rafraichi a chaque ouverture de l'app.

    static var silenceChabbat: Bool { UserDefaults.standard.bool(forKey: "silenceChabbat") }

    static func reglerSilenceChabbat(_ oui: Bool, ville: Ville) {
        UserDefaults.standard.set(oui, forKey: "silenceChabbat")
        Task { await majSilenceChabbat(ville: ville) }
    }

    static func majSilenceChabbat(ville: Ville) async {
        guard silenceChabbat else {
            OneSignal.User.removeTags(["silence_debut", "silence_fin"])
            UserDefaults.standard.removeObject(forKey: "silenceFenetre")
            await Alertes.shared.synchroniser()
            return
        }
        guard let f = await prochaineFenetre(ville) else { return }
        let d = Int(f.debut.timeIntervalSince1970), fin = Int(f.fin.timeIntervalSince1970)
        OneSignal.User.addTags(["silence_debut": String(d), "silence_fin": String(fin)])
        // Les alertes « Me prevenir » partent par liste d'abonnes, sans les
        // etiquettes : la meme fenetre va au serveur des alertes (28/12).
        UserDefaults.standard.set([d, fin], forKey: "silenceFenetre")
        await Alertes.shared.synchroniser()
    }

    /// Fenetre de silence en cours ou a venir (secondes Unix), si l'option est allumee.
    static var fenetreSilence: [Int]? {
        guard silenceChabbat, let f = UserDefaults.standard.array(forKey: "silenceFenetre") as? [Int], f.count == 2 else { return nil }
        return f
    }

    /// Premier allumage des bougies (Chabbat ou fete) et la havdala qui suit.
    private static func prochaineFenetre(_ ville: Ville) async -> (debut: Date, fin: Date)? {
        guard let url = URL(string: "https://www.hebcal.com/shabbat?cfg=json&geonameid=\(ville.rawValue)&M=on&lg=fr"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = json["items"] as? [[String: Any]] else { return nil }
        let iso = ISO8601DateFormatter()
        func date(_ i: [String: Any]) -> Date? { (i["date"] as? String).flatMap { iso.date(from: $0) } }
        let bougies = items.filter { $0["category"] as? String == "candles" }.compactMap(date).sorted()
        let havdalas = items.filter { $0["category"] as? String == "havdalah" }.compactMap(date).sorted()
        guard let fin = havdalas.first(where: { $0 > Date() }) else { return nil }
        // Debut : le premier allumage avant cette havdala (fete de deux jours
        // collee a Chabbat comprise) ; deja passe si on est en plein Chabbat.
        let debut = bougies.first(where: { $0 < fin && $0 > fin.addingTimeInterval(-4 * 86_400) })
            ?? fin.addingTimeInterval(-26 * 3600)
        return (debut, fin)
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
