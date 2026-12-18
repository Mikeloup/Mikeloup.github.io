import SwiftUI

struct PlusEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var page: LienWeb?
    private let colonnes = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                Image("LogoLancement").resizable().scaledToFit().frame(height: 64)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 8)

                LazyVGrid(columns: colonnes, spacing: 12) {
                    NavigationLink { RechercheEcran() } label: {
                        Tuile(titre: "Rechercher", detail: "\(contenu.videos.count) vidéos", icone: "magnifyingglass", teinte: .indigo)
                    }
                    NavigationLink { EmissionsEcran() } label: {
                        Tuile(titre: "Émissions", detail: "\(contenu.emissions.count) rendez-vous", icone: "square.grid.2x2.fill", teinte: .purple)
                    }
                    Button { page = LienWeb(url: Site.base.appendingPathComponent("grille/")) } label: {
                        Tuile(titre: "Programmes", detail: "La grille TV", icone: "calendar", teinte: .blue)
                    }
                    NavigationLink { MediasEcran() } label: {
                        Tuile(titre: "Dans les médias", detail: "\(contenu.medias.count) articles", icone: "newspaper.fill", teinte: .teal)
                    }
                    if let url = URL(string: contenu.config.liens.revueDePresse), !contenu.config.liens.revueDePresse.isEmpty {
                        Button { page = LienWeb(url: url) } label: {
                            Tuile(titre: "Revue de presse", detail: "Matin, midi, soir", icone: "doc.text.magnifyingglass", teinte: .orange)
                        }
                    }
                    Button { page = LienWeb(url: Site.base.appendingPathComponent("a-propos/")) } label: {
                        Tuile(titre: "Qui sommes-nous", detail: "La chaîne", icone: "person.2.fill", teinte: .pink)
                    }
                    Button {
                        if Notifications.autorisees {
                            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
                        } else {
                            Notifications.demander()
                        }
                    } label: {
                        Tuile(titre: "Notifications", detail: "Flash et vidéos", icone: "bell.fill", teinte: .red)
                    }
                }
                .buttonStyle(.plain)

                VStack(alignment: .leading, spacing: 12) {
                    Text("Nous suivre").font(.headline).foregroundStyle(.white)
                    HStack(spacing: 14) {
                        if let yt = URL(string: contenu.config.liens.youtube) {
                            Rond(icone: "play.rectangle.fill", texte: "YouTube", url: yt)
                        }
                        Rond(icone: "safari.fill", texte: "Site", url: Site.base)
                        if let mail = URL(string: "mailto:\(contenu.config.liens.contact)") {
                            Rond(icone: "envelope.fill", texte: "Écrire", url: mail)
                        }
                    }
                }

                VStack(spacing: 6) {
                    Button("Confidentialité") { page = LienWeb(url: Site.base.appendingPathComponent("confidentialite/")) }
                    Text("Tandem TV · version \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    if contenu.horsLigne { Label("Hors ligne : dernier contenu connu", systemImage: "wifi.slash") }
                }
                .font(.footnote).foregroundStyle(.secondary)
                .frame(maxWidth: .infinity)
            }
            .padding()
        }
        .background(Color("Nuit"))
        .toolbar(.hidden, for: .navigationBar)
        .sheet(item: $page) { PageWeb(url: $0.url).ignoresSafeArea() }
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
    }
}

struct Tuile: View {
    let titre: String
    let detail: String
    let icone: String
    let teinte: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: icone).font(.system(size: 26, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 48, height: 48)
                .background(teinte.gradient, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            Spacer(minLength: 12)
            Text(titre).font(.headline).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.8)
            Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 130, alignment: .leading)
        .background(
            LinearGradient(colors: [teinte.opacity(0.22), .white.opacity(0.04)], startPoint: .topLeading, endPoint: .bottomTrailing),
            in: RoundedRectangle(cornerRadius: 20, style: .continuous)
        )
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(.white.opacity(0.08)))
    }
}

struct Rond: View {
    let icone: String
    let texte: String
    let url: URL

    var body: some View {
        Link(destination: url) {
            VStack(spacing: 6) {
                Image(systemName: icone).font(.title3).foregroundStyle(.white)
                    .frame(width: 56, height: 56)
                    .background(.white.opacity(0.1), in: Circle())
                Text(texte).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

struct RechercheEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var texte = ""

    var body: some View {
        let resultats = Array(contenu.rechercher(texte).prefix(80))
        List(resultats) { v in
            NavigationLink(value: v) { LigneVideo(video: v) }
                .listRowBackground(Color.clear)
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
        .scrollContentBackground(.hidden)
        .background(Color("Nuit"))
        .searchable(text: $texte, placement: .navigationBarDrawer(displayMode: .always), prompt: "Un invité, un sujet…")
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
                        Text(r.media.uppercased()).font(.caption.weight(.heavy)).foregroundStyle(Color("Rouge"))
                        Spacer()
                        if let d = r.date { Text(Formats.court.string(from: d)).font(.caption).foregroundStyle(.secondary) }
                    }
                    Text(r.titre).font(.headline).foregroundStyle(.white).lineLimit(3)
                }
                .padding(.vertical, 4)
            }
            .listRowBackground(Color.clear)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color("Nuit"))
        .overlay { if contenu.medias.isEmpty { EtatVide(texte: "Rien à afficher pour le moment.") } }
        .navigationTitle("Dans les médias")
        .sheet(item: $page) { PageWeb(url: $0.url).ignoresSafeArea() }
    }
}
