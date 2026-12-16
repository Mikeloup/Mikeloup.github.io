import SwiftUI

struct PlusEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var page: LienWeb?

    var body: some View {
        List {
            Section {
                NavigationLink { RechercheEcran() } label: {
                    Label("Rechercher une vidéo", systemImage: "magnifyingglass")
                }
                NavigationLink { MediasEcran() } label: {
                    Label("Tandem TV dans les médias", systemImage: "newspaper")
                }
                if let url = URL(string: contenu.config.liens.revueDePresse), !contenu.config.liens.revueDePresse.isEmpty {
                    Button { page = LienWeb(url: url) } label: {
                        Label("Revue de presse", systemImage: "doc.text.magnifyingglass")
                    }
                }
                Button { page = LienWeb(url: Site.base.appendingPathComponent("grille/")) } label: {
                    Label("Grille des programmes", systemImage: "calendar")
                }
            }
            Section("Tandem TV") {
                Button { page = LienWeb(url: Site.base.appendingPathComponent("a-propos/")) } label: {
                    Label("Qui sommes-nous", systemImage: "info.circle")
                }
                if let yt = URL(string: contenu.config.liens.youtube) {
                    Link(destination: yt) { Label("Chaîne YouTube", systemImage: "play.rectangle.fill") }
                }
                Link(destination: Site.base) { Label("tandemtv.net", systemImage: "safari") }
                if let mail = URL(string: "mailto:\(contenu.config.liens.contact)") {
                    Link(destination: mail) { Label("Nous écrire", systemImage: "envelope") }
                }
                Button { page = LienWeb(url: Site.base.appendingPathComponent("confidentialite/")) } label: {
                    Label("Confidentialité", systemImage: "hand.raised")
                }
            }
            Section {
                HStack {
                    Text("Version")
                    Spacer()
                    Text(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                        .foregroundStyle(.secondary)
                }
                if contenu.horsLigne {
                    Label("Hors ligne : dernier contenu connu", systemImage: "wifi.slash").foregroundStyle(.secondary)
                }
            }
        }
        .navigationTitle("Plus")
        .sheet(item: $page) { PageWeb(url: $0.url).ignoresSafeArea() }
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
    }
}

struct RechercheEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var texte = ""

    var body: some View {
        let resultats = Array(contenu.rechercher(texte).prefix(80))
        List(resultats) { v in
            NavigationLink(value: v) { LigneVideo(video: v) }
        }
        .listStyle(.plain)
        .overlay {
            if texte.isEmpty {
                ContentUnavailableView("Rechercher", systemImage: "magnifyingglass",
                                       description: Text("Un invité, un sujet, une émission…"))
            } else if resultats.isEmpty {
                ContentUnavailableView.search(text: texte)
            }
        }
        .searchable(text: $texte, placement: .navigationBarDrawer(displayMode: .always), prompt: "Rechercher")
        .navigationTitle("Recherche")
    }
}

struct MediasEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var page: LienWeb?

    var body: some View {
        List(contenu.medias) { r in
            Button {
                if let u = r.lien { page = LienWeb(url: u) }
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(r.media).font(.caption.bold()).foregroundStyle(Color("Marine"))
                        Spacer()
                        if let d = r.date { Text(Formats.court.string(from: d)).font(.caption).foregroundStyle(.secondary) }
                    }
                    Text(r.titre).font(.subheadline).foregroundStyle(.primary).lineLimit(3)
                }
                .padding(.vertical, 2)
            }
        }
        .listStyle(.plain)
        .overlay { if contenu.medias.isEmpty { EtatVide(texte: "Rien à afficher pour le moment.") } }
        .navigationTitle("Dans les médias")
        .sheet(item: $page) { PageWeb(url: $0.url).ignoresSafeArea() }
    }
}
