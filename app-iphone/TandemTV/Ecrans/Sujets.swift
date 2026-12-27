import SwiftUI

/// Les « Sujets » du site (Que visiter en Israel, Histoire de Jerusalem...)
/// en version app : sommaire par theme, puis l'article mis en page, avec les
/// emissions d'ou il vient (Michael, 19/12).
struct SujetsEcran: View {
    @EnvironmentObject private var contenu: Contenu

    private var groupes: [(String, [Sujet])] {
        var ordre: [String] = []
        var par: [String: [Sujet]] = [:]
        for s in contenu.sujets {
            let g = s.groupe.isEmpty ? "Autres sujets" : s.groupe
            if par[g] == nil { ordre.append(g) }
            par[g, default: []].append(s)
        }
        return ordre.map { ($0, par[$0] ?? []) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                Text("Des dossiers construits à partir de ce qui a été dit à l'antenne de Tandem TV, avec les émissions d'où ils viennent.")
                    .font(.subheadline).foregroundStyle(.white.opacity(0.75))
                    .padding(.horizontal)
                if contenu.sujets.isEmpty {
                    ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 40)
                }
                ForEach(groupes, id: \.0) { groupe, liste in
                    VStack(alignment: .leading, spacing: 10) {
                        Text(groupe).font(Police.titre(21)).foregroundStyle(.white).padding(.horizontal)
                        ScrollView(.horizontal, showsIndicators: false) {
                            LazyHStack(alignment: .top, spacing: 12) {
                                ForEach(liste) { s in
                                    NavigationLink { SujetEcran(sujet: s) } label: { CarteSujet(sujet: s) }.buttonStyle(.plain)
                                }
                            }
                            .padding(.horizontal)
                        }
                    }
                }
            }
            .padding(.vertical)
        }
        .background(Color("Nuit"))
        .navigationTitle("Sujets")
        .task { await contenu.chargerSujets() }
    }
}

struct CarteSujet: View {
    let sujet: Sujet

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Color("Marine")
                .frame(width: 260, height: 146)
                .overlay {
                    AsyncImage(url: sujet.image) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() }
                        else { Image(systemName: "map").font(.largeTitle).foregroundStyle(.white.opacity(0.3)) }
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            Text(sujet.menu).font(.subheadline.weight(.bold)).foregroundStyle(.white).lineLimit(2)
            Text(sujet.description).font(.caption).foregroundStyle(.white.opacity(0.65)).lineLimit(3)
        }
        .frame(width: 260, alignment: .leading)
        .multilineTextAlignment(.leading)
    }
}

struct SujetEcran: View {
    @EnvironmentObject private var contenu: Contenu
    let sujet: Sujet
    @State private var blocs: [BlocSujet] = []
    @State private var autre: Sujet?
    @State private var page: LienWeb?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let url = sujet.image {
                    Color("Marine")
                        .aspectRatio(16 / 9, contentMode: .fit)
                        .overlay { AsyncImage(url: url) { $0.resizable().scaledToFill() } placeholder: { Color("Marine") } }
                        .clipped()
                        .overlay(alignment: .bottomTrailing) {
                            if !sujet.credit.isEmpty {
                                Text(sujet.credit).taille(9, relativeTo: .caption2).foregroundStyle(.white.opacity(0.8))
                                    .padding(4).background(.black.opacity(0.4)).padding(6)
                            }
                        }
                }
                VStack(alignment: .leading, spacing: 14) {
                    if !sujet.groupe.isEmpty {
                        Text(sujet.groupe.uppercased()).font(.caption.weight(.heavy)).tracking(0.8).foregroundStyle(Color("Rouge"))
                    }
                    Text(sujet.titre).font(Police.titre(28, relativeTo: .title)).foregroundStyle(.white)
                    if blocs.isEmpty { ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 30) }
                    ForEach(blocs) { bloc in vue(bloc) }
                }
                .padding(.horizontal)
            }
            .padding(.bottom, 30)
        }
        .background(Color("Nuit"))
        .navigationTitle(sujet.menu)
        .navigationBarTitleDisplayMode(.inline)
        .environment(\.openURL, OpenURLAction { url in
            // Lien vers un autre sujet : on reste dans l'app.
            let chemin = url.path
            if chemin.hasPrefix("/sujets/") {
                let slug = chemin.dropFirst("/sujets/".count).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
                if let s = contenu.sujets.first(where: { $0.slug == slug }) { autre = s; return .handled }
            }
            if url.scheme == nil, let complet = URL(string: chemin, relativeTo: Site.base)?.absoluteURL {
                page = LienWeb(url: complet); return .handled
            }
            return .systemAction
        })
        .navigationDestination(item: $autre) { SujetEcran(sujet: $0) }
        .sheet(item: $page) { PageWeb(url: $0.url).ignoresSafeArea() }
        .task {
            if contenu.sujets.isEmpty { await contenu.chargerSujets() }
            blocs = BlocSujet.lire(await contenu.texte(de: sujet))
        }
    }

    @ViewBuilder private func vue(_ bloc: BlocSujet) -> some View {
        switch bloc.genre {
        case .intertitre:
            Text(bloc.texte).font(Police.titre(22)).foregroundStyle(.white).padding(.top, 10)
        case .sousTitre:
            Text(bloc.texte).font(.headline).foregroundStyle(Color.tandemCiel).padding(.top, 4)
        case .separateur:
            Rectangle().fill(Color("Rouge")).frame(width: 40, height: 3).padding(.vertical, 6)
        case .puce:
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Circle().fill(Color.tandemCiel).frame(width: 5, height: 5).offset(y: -3)
                Text(BlocSujet.enrichi(bloc.texte)).font(.body).foregroundStyle(.white.opacity(0.92)).tint(Color.tandemCiel)
            }
        case .citation:
            Text(BlocSujet.enrichi(bloc.texte)).font(.body.italic()).foregroundStyle(.white.opacity(0.85))
                .padding(.leading, 12)
                .overlay(alignment: .leading) { Rectangle().fill(Color("Rouge")).frame(width: 3) }
        case .paragraphe:
            Text(BlocSujet.enrichi(bloc.texte)).font(.body).foregroundStyle(.white.opacity(0.92))
                .tint(Color.tandemCiel).lineSpacing(3)
        case .video:
            if let v = contenu.video(bloc.texte) {
                NavigationLink { VideoEcran(video: v) } label: { LigneVideo(video: v) }.buttonStyle(.plain)
                    .padding(10)
                    .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            } else if let u = URL(string: "https://www.youtube.com/watch?v=\(bloc.texte)") {
                Link(destination: u) {
                    Label("Voir l'émission sur YouTube", systemImage: "play.rectangle.fill")
                        .font(.subheadline.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                }
            }
        }
    }
}

/// Un morceau d'article, tire du markdown du site.
struct BlocSujet: Identifiable {
    enum Genre { case intertitre, sousTitre, paragraphe, puce, citation, separateur, video }
    let id: Int
    let genre: Genre
    let texte: String

    static func lire(_ markdown: String) -> [BlocSujet] {
        var blocs: [BlocSujet] = []
        var paragraphe: [String] = []
        func ajouter(_ g: Genre, _ t: String) { blocs.append(BlocSujet(id: blocs.count, genre: g, texte: t)) }
        func finirParagraphe() {
            if !paragraphe.isEmpty { ajouter(.paragraphe, paragraphe.joined(separator: " ")); paragraphe = [] }
        }
        for brute in markdown.components(separatedBy: .newlines) {
            let l = brute.trimmingCharacters(in: .whitespaces)
            if l.isEmpty { finirParagraphe(); continue }
            if l.hasPrefix("# ") { finirParagraphe(); continue }           // le titre est deja en tete
            if l.hasPrefix("### ") { finirParagraphe(); ajouter(.sousTitre, String(l.dropFirst(4))); continue }
            if l.hasPrefix("## ") { finirParagraphe(); ajouter(.intertitre, String(l.dropFirst(3))); continue }
            if l == "---" || l == "***" { finirParagraphe(); ajouter(.separateur, ""); continue }
            if l.hasPrefix("{{video:"), l.hasSuffix("}}") {
                finirParagraphe()
                ajouter(.video, String(l.dropFirst("{{video:".count).dropLast(2)).trimmingCharacters(in: .whitespaces))
                continue
            }
            if l.hasPrefix("- ") || l.hasPrefix("* ") { finirParagraphe(); ajouter(.puce, String(l.dropFirst(2))); continue }
            if l.hasPrefix("> ") { finirParagraphe(); ajouter(.citation, String(l.dropFirst(2))); continue }
            paragraphe.append(l)
        }
        finirParagraphe()
        return blocs
    }

    /// Gras, italique et liens du markdown.
    static func enrichi(_ texte: String) -> AttributedString {
        (try? AttributedString(markdown: texte, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
            ?? AttributedString(texte)
    }
}
