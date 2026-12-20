import SwiftUI

enum Onglet: String {
    case accueil, emissions, radio, flash, plus
}

struct Racine: View {
    @EnvironmentObject private var contenu: Contenu
    @Environment(\.scenePhase) private var phase
    // « -onglet radio » au lancement ouvre directement un onglet (captures).
    @State private var onglet: Onglet = Onglet(rawValue: UserDefaults.standard.string(forKey: "onglet") ?? "") ?? .accueil

    @State private var cheminAccueil = NavigationPath()
    @State private var apercuWidgets = false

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
            if p == .active { Task { await contenu.chargerSiBesoin() } }
        }
        .onOpenURL { url in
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
        .fullScreenCover(isPresented: $apercuWidgets) { ApercuWidgets() }
        .task {
            await contenu.chargerSiBesoin()
            // « -lecture direct » au lancement : demarre la radio (captures, essais).
            if UserDefaults.standard.string(forKey: "lecture") == "direct" {
                LecteurAudio.shared.ecouterDirect()
            }
            // « -ouvrir video » ou « -ouvrir flash » : ouvre une fiche (captures).
            switch UserDefaults.standard.string(forKey: "ouvrir") {
            case "video": if let v = contenu.videos.first { cheminAccueil.append(v) }
            case "flash": if let f = contenu.dernierFlash { cheminAccueil.append(f) }
            case "widget": apercuWidgets = true
            case "revue": cheminAccueil.append(PageApp.revue)
            case "confidentialite": cheminAccueil.append(PageApp.confidentialite)
            default: break
            }
        }
    }
}
