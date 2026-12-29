import SwiftUI
import StoreKit

enum Onglet: String {
    case accueil, emissions, radio, flash, plus
}

struct Racine: View {
    @EnvironmentObject private var contenu: Contenu
    @Environment(\.scenePhase) private var phase
    @Environment(\.requestReview) private var demanderNote
    // « -onglet radio » au lancement ouvre directement un onglet (captures).
    @State private var onglet: Onglet = Onglet(rawValue: UserDefaults.standard.string(forKey: "onglet") ?? "") ?? .accueil

    @State private var cheminAccueil = NavigationPath()
    @State private var apercuWidgets = false
    // Accueil au premier lancement (25/12), une seule fois. Pas pendant les
    // captures du Mac GitHub (lancees avec -onglet ou -ouvrir), sauf -bienvenue.
    @AppStorage("bienvenueVue") private var bienvenueVue = false
    @AppStorage("invitationNotifVue") private var invitationNotifVue = false
    @State private var bienvenue: Bool = {
        let d = UserDefaults.standard
        if d.bool(forKey: "bienvenue") { return true }
        return !d.bool(forKey: "bienvenueVue") && d.string(forKey: "onglet") == nil && d.string(forKey: "ouvrir") == nil
    }()

    var body: some View {
        TabView(selection: $onglet) {
            NavigationStack(path: $cheminAccueil) { AccueilEcran(onglet: $onglet) }
                .avecMiniLecteur()
                .tabItem { Label("Accueil", systemImage: "house.fill") }
                .tag(Onglet.accueil)
            NavigationStack { DirectEcran() }
                .tabItem { Label("Antenne", systemImage: "dot.radiowaves.left.and.right") }
                .tag(Onglet.radio)
            NavigationStack { VideosEcran() }
                .avecMiniLecteur()
                .tabItem { Label("Vidéos", systemImage: "play.rectangle.on.rectangle.fill") }
                .tag(Onglet.emissions)
            FlashVertical(editions: contenu.flashs)
                .tabItem { Label("Flash Info", systemImage: "bolt.fill") }
                .tag(Onglet.flash)
            NavigationStack { PlusEcran() }
                .avecMiniLecteur()
                .tabItem { Label("Plus", systemImage: "ellipsis.circle.fill") }
                .tag(Onglet.plus)
        }
        .tint(Color("AccentColor"))
        // tandemtv://radio (widget de l'ecran verrouille)
        // tandemtv://flash/<edition> et tandemtv://video/<id> (notifications)
        // Retour dans l'app : on va chercher les nouvelles videos et Flash
        // (Michael, 18/12 : une video de Goldin n'apparaissait pas).
        .onChange(of: phase) { _, p in
            if p == .active {
                Task { await contenu.chargerSiBesoin() }
                peutEtreDemanderNote()
                Task { await Notifications.majSilenceChabbat(ville: Memoire.shared.ville) }
            }
        }
        // Liens universels (25/12) : https://www.tandemtv.net/video/<id>/,
        // /flash-info/#e-<edition>, /tandem-radio/ ouvrent l'app au bon endroit.
        // SwiftUI les remet a onOpenURL, comme les liens tandemtv://.
        .onOpenURL { url in
            if url.scheme == "https" || url.scheme == "http" {
                if let interne = Self.lienInterne(url) { ouvrir(interne) }
                return
            }
            ouvrir(url)
        }
        .fullScreenCover(isPresented: $apercuWidgets) { ApercuWidgets() }
        .fullScreenCover(isPresented: $bienvenue) {
            PremierLancement {
                bienvenueVue = true
                invitationNotifVue = true   // pas de seconde invitation sur l'accueil
                bienvenue = false
            }
        }
        .task {
            await contenu.chargerSiBesoin()
            // « -lecture direct » au lancement : demarre la radio (captures, essais).
            if UserDefaults.standard.string(forKey: "lecture") == "direct" {
                LecteurAudio.shared.ecouterDirect()
            }
            // « -ouvrir video » ou « -ouvrir flash » : ouvre une fiche (captures).
            switch UserDefaults.standard.string(forKey: "ouvrir") {
            case "video":
                // Une video choisie (« -video <id> », captures App Store), sinon
                // une video avec ses intervenants.
                let choisie = UserDefaults.standard.string(forKey: "video").flatMap { id in contenu.videos.first { $0.id == id } }
                if let v = choisie ?? contenu.videos.first(where: { !contenu.personnes(de: $0).isEmpty }) ?? contenu.videos.first {
                    cheminAccueil.append(v)
                }
            case "emission":
                let choisie = UserDefaults.standard.string(forKey: "emission").flatMap { s in contenu.emissions.first { $0.slug == s } }
                if let e = choisie ?? contenu.emissions.max(by: { $0.nombre < $1.nombre }) { cheminAccueil.append(e) }
            case "personne":
                // « -personne <slug ou nom> » : fiche d'un invite (captures App Store).
                let cle = UserDefaults.standard.string(forKey: "personne") ?? ""
                // L'annuaire peut arriver apres le reste (cache) : on l'attend un peu.
                for _ in 0..<120 where contenu.personnes.isEmpty {
                    try? await Task.sleep(nanoseconds: 250_000_000)
                }
                if contenu.personnes.isEmpty { await contenu.charger() }
                if let p = contenu.personnes.first(where: { $0.slug == cle })
                    ?? contenu.personnes.first(where: { !cle.isEmpty && $0.nom.localizedCaseInsensitiveContains(cle) }) {
                    cheminAccueil.append(p)
                }
            case "invites": cheminAccueil.append(PageApp.invites)
            case "flash": if let f = contenu.dernierFlash { cheminAccueil.append(f) }
            case "widget": apercuWidgets = true
            case "revue": cheminAccueil.append(PageApp.revue)
            case "confidentialite": cheminAccueil.append(PageApp.confidentialite)
            default: break
            }
        }
    }

    /// Ouvre un lien interne de l'app : tandemtv://radio, tandemtv://flash/<edition>,
    /// tandemtv://video/<id> (widgets, notifications, liens universels).
    /// Note sur l'App Store (Michael, 25/12) : la fenetre d'Apple, apres
    /// plusieurs utilisations, jamais au premier lancement ni pendant
    /// l'accueil, une fois par version au plus (Apple limite a 3 par an).
    private func peutEtreDemanderNote() {
        let d = UserDefaults.standard
        guard d.string(forKey: "onglet") == nil else { return }   // captures du Mac GitHub
        let n = d.integer(forKey: "nbOuvertures") + 1
        d.set(n, forKey: "nbOuvertures")
        if d.object(forKey: "premiereOuverture") == nil { d.set(Date(), forKey: "premiereOuverture") }
        let premiere = d.object(forKey: "premiereOuverture") as? Date ?? Date()
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        guard n >= 6, Date().timeIntervalSince(premiere) > 3 * 86_400,
              d.string(forKey: "noteDemandeeVersion") != version, !bienvenue else { return }
        d.set(version, forKey: "noteDemandeeVersion")
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            demanderNote()
        }
    }

    private func ouvrir(_ url: URL) {
        let cle = url.pathComponents.dropFirst().first ?? ""
        switch url.host {
        case "radio":
            onglet = .radio
            if LecteurAudio.shared.source == nil { LecteurAudio.shared.ecouterDirect() }
        case "flash":
            Task {
                await contenu.chargerSiBesoin()
                onglet = .accueil
                if let f = contenu.flashs.first(where: { $0.slug == cle }) ?? contenu.dernierFlash {
                    cheminAccueil.append(f)
                }
            }
        case "video":
            Task {
                await contenu.chargerSiBesoin()
                onglet = .accueil
                // Video toute neuve, pas encore dans le catalogue garde en memoire :
                // on recharge ; toujours absente, on l'ouvre sur YouTube (audit du 20/12).
                if contenu.video(cle) == nil { await contenu.charger() }
                if let v = contenu.video(cle) {
                    cheminAccueil.append(v)
                } else if !cle.isEmpty, let u = URL(string: "https://www.youtube.com/watch?v=\(cle)") {
                    _ = await UIApplication.shared.open(u)
                }
            }
        default: break
        }
    }

    /// Traduit un lien du site en lien interne ; nil = page sans equivalent
    /// dans l'app (elle s'ouvre alors dans Safari).
    static func lienInterne(_ web: URL) -> URL? {
        let parties = web.pathComponents.filter { $0 != "/" }
        switch parties.first {
        case "video":
            guard parties.count > 1 else { return nil }
            return URL(string: "tandemtv://video/\(parties[1])")
        case "flash-info", "flash":
            // Le Flash d'une edition : /flash-info/#e-<edition>
            if let f = web.fragment, f.hasPrefix("e-") { return URL(string: "tandemtv://flash/\(f.dropFirst(2))") }
            return URL(string: "tandemtv://flash")
        case "tandem-radio":
            return URL(string: "tandemtv://radio")
        default:
            return nil
        }
    }
}
