import SwiftUI

enum Onglet: String {
    case accueil, emissions, radio, flash, plus
}

struct Racine: View {
    @EnvironmentObject private var contenu: Contenu
    // « -onglet radio » au lancement ouvre directement un onglet (captures).
    @State private var onglet: Onglet = Onglet(rawValue: UserDefaults.standard.string(forKey: "onglet") ?? "") ?? .accueil

    @State private var cheminAccueil = NavigationPath()

    var body: some View {
        TabView(selection: $onglet) {
            NavigationStack(path: $cheminAccueil) { AccueilEcran(onglet: $onglet) }
                .avecMiniLecteur()
                .tabItem { Label("Accueil", systemImage: "house.fill") }
                .tag(Onglet.accueil)
            NavigationStack { EmissionsEcran() }
                .avecMiniLecteur()
                .tabItem { Label("Émissions", systemImage: "play.rectangle.on.rectangle.fill") }
                .tag(Onglet.emissions)
            NavigationStack { RadioEcran() }
                .tabItem { Label("Radio", systemImage: "dot.radiowaves.left.and.right") }
                .tag(Onglet.radio)
            NavigationStack { FlashEcran() }
                .avecMiniLecteur()
                .tabItem { Label("Flash Info", systemImage: "bolt.fill") }
                .tag(Onglet.flash)
            NavigationStack { PlusEcran() }
                .avecMiniLecteur()
                .tabItem { Label("Plus", systemImage: "ellipsis.circle.fill") }
                .tag(Onglet.plus)
        }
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
            default: break
            }
        }
    }
}
