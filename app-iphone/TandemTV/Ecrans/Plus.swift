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
                    // Historique (beta-testeur, 26/12).
                    NavigationLink { HistoriqueEcran() } label: {
                        Tuile(titre: "Déjà regardées", detail: "Et ma liste", icone: "clock.arrow.circlepath", teinte: .cyan)
                    }
                    NavigationLink { InvitesEcran() } label: {
                        Tuile(titre: "Invités et intervenants", detail: "Chroniqueurs et invités", icone: "person.3.fill", teinte: .mint)
                    }
                    NavigationLink { SujetsEcran() } label: {
                        Tuile(titre: "Sujets", detail: "Israël, histoire, langue", icone: "map.fill", teinte: .green)
                    }
                    NavigationLink { EmissionsEcran() } label: {
                        Tuile(titre: "Émissions", detail: "\(contenu.emissions.count) rendez-vous", icone: "square.grid.2x2.fill", teinte: .purple)
                    }
                    NavigationLink { ProgrammesEcran() } label: {
                        Tuile(titre: "Grille TV et radio", detail: "Les horaires", icone: "calendar", teinte: .blue)
                    }
                    NavigationLink { MediasEcran() } label: {
                        Tuile(titre: "Dans les médias", detail: "\(contenu.medias.count) articles", icone: "newspaper.fill", teinte: .teal)
                    }
                    NavigationLink(value: PageApp.revue) {
                        Tuile(titre: "Revue de presse", detail: "Matin, midi, soir", icone: "doc.text.magnifyingglass", teinte: .orange)
                    }
                    NavigationLink { AProposEcran() } label: {
                        Tuile(titre: "Qui sommes-nous", detail: "Chaîne, contact, partenaires", icone: "person.2.fill", teinte: .pink)
                    }
                    // Choix des notifications et « À propos de l'app » (24/12).
                    NavigationLink { ReglagesEcran() } label: {
                        Tuile(titre: "Notifications et réglages", detail: "Flash, vidéos, version", icone: "bell.fill", teinte: .red)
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
                            Rond(icone: "envelope.fill", texte: "Nous écrire", url: mail)
                        }
                    }
                }

                VStack(spacing: 6) {
                    HStack(spacing: 16) {
                        NavigationLink("Confidentialité", value: PageApp.confidentialite)
                        NavigationLink("Mentions légales", value: PageApp.mentions)
                    }
                    Text("Tandem TV · version \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    // Hebcal demande d'etre cite (licence CC BY 4.0).
                    Link("Horaires du Chabbat : Hebcal.com (CC BY 4.0)", destination: URL(string: "https://www.hebcal.com/")!)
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
        .navigationDestination(for: Personne.self) { PersonneEcran(personne: $0) }
        .navigationDestination(for: Sujet.self) { SujetEcran(sujet: $0) }
        .navigationDestination(for: PageApp.self) { DestinationPage(page: $0) }
        .navigationDestination(for: Emission.self) { EmissionEcran(emission: $0) }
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
            Text(titre).font(.headline).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.85)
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
            NavigationLink { VideoEcran(video: v) } label: { LigneVideo(video: v) }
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

    var body: some View {
        List(contenu.medias) { r in
            NavigationLink { MediaFicheEcran(reference: r) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("\(r.drapeau) \(r.media.uppercased())").font(.caption.weight(.heavy)).foregroundStyle(Color("Rouge"))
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
    }
}

/// La fiche d'un article de presse qui cite Tandem TV, dans l'app (Michael,
/// 18/12) : le resume, les personnes, la video Tandem citee. L'article lui-meme
/// s'ouvre dans l'app, sur le site du journal.
struct MediaFicheEcran: View {
    let reference: ReferenceMedia
    @EnvironmentObject private var contenu: Contenu
    @State private var lire = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("\(reference.drapeau) \(reference.media.uppercased())")
                        .font(.subheadline.weight(.heavy)).foregroundStyle(Color("Rouge"))
                    Spacer()
                    if let d = reference.date {
                        Text(Formats.court.string(from: d)).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                Text(reference.titre).font(Police.titre(26, relativeTo: .title)).foregroundStyle(.white)
                if !reference.resume.isEmpty {
                    Text(reference.resume).font(.body).foregroundStyle(.white.opacity(0.88))
                        .fixedSize(horizontal: false, vertical: true)
                }
                if !reference.personnes.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("AVEC").font(.caption.weight(.heavy)).tracking(1).foregroundStyle(.secondary)
                        Text(reference.personnes.joined(separator: " · ")).font(.subheadline.weight(.semibold))
                            .foregroundStyle(.white)
                    }
                }
                if let v = contenu.video(reference.video) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("LA VIDÉO TANDEM TV CITÉE").font(.caption.weight(.heavy)).tracking(1).foregroundStyle(.secondary)
                        NavigationLink { VideoEcran(video: v) } label: { LigneVideo(video: v) }.buttonStyle(.plain)
                    }
                }
                if reference.lien != nil {
                    Button { lire = true } label: {
                        Label("Lire l'article", systemImage: "newspaper")
                            .font(.headline).foregroundStyle(.white)
                            .frame(maxWidth: .infinity).padding(.vertical, 12)
                            .background(Color.tandemBleu, in: RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 6)
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle(reference.media)
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $lire) {
            if let u = reference.lien { PageWeb(url: u).ignoresSafeArea() }
        }
    }
}
