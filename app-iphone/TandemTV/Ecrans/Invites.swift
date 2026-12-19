import SwiftUI

/// Les visages de Tandem TV : presentateurs, chroniqueurs et invites, chacun
/// avec ses passages a l'antenne (page /invites/ du site, en version app).
struct InvitesEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var recherche = ""
    private let colonnes = [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)]

    private var liste: [Personne] {
        let t = recherche.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty else { return contenu.personnes }
        let f = { (s: String) in s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "fr_FR")) }
        return contenu.personnes.filter { f("\($0.nom) \($0.role)").contains(f(t)) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("Toutes les personnes passées à l'antenne : présentateurs, chroniqueurs et invités. Chaque fiche rassemble leurs émissions.")
                    .font(.subheadline).foregroundStyle(.white.opacity(0.75))
                if contenu.personnes.isEmpty {
                    ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 40)
                }
                LazyVGrid(columns: colonnes, spacing: 18) {
                    ForEach(liste) { p in
                        NavigationLink(value: p) { CartePersonne(personne: p) }
                            .buttonStyle(.plain)
                    }
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle("Invités et intervenants")
        .searchable(text: $recherche, prompt: "Un nom")
    }
}

struct CartePersonne: View {
    @EnvironmentObject private var contenu: Contenu
    let personne: Personne

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Color("Marine")
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    AsyncImage(url: contenu.portrait(de: personne)) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() }
                        else { Image(systemName: "person.fill").font(.system(size: 44)).foregroundStyle(.white.opacity(0.3)) }
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            Text(personne.nom).font(.subheadline.weight(.bold)).foregroundStyle(.white).lineLimit(1)
            Text(personne.role.isEmpty ? "\(personne.videoIds.count) vidéos" : personne.role)
                .font(.caption).foregroundStyle(.white.opacity(0.65)).lineLimit(2)
                .multilineTextAlignment(.leading)
        }
    }
}

struct PersonneEcran: View {
    @EnvironmentObject private var contenu: Contenu
    let personne: Personne

    var body: some View {
        let videos = contenu.videos(de: personne)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(alignment: .center, spacing: 16) {
                    AsyncImage(url: contenu.portrait(de: personne)) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() }
                        else { Color("Marine") }
                    }
                    .frame(width: 110, height: 110)
                    .clipShape(Circle())
                    .overlay(Circle().strokeBorder(Color.tandemCiel.opacity(0.6), lineWidth: 2))
                    VStack(alignment: .leading, spacing: 6) {
                        Text(personne.nom).font(Police.titre(26, relativeTo: .title)).foregroundStyle(.white)
                        if !personne.role.isEmpty {
                            Text(personne.role).font(.subheadline).foregroundStyle(.white.opacity(0.75))
                        }
                        Text("\(personne.videoIds.count) vidéo\(personne.videoIds.count > 1 ? "s" : "") sur Tandem TV")
                            .font(.caption.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                    }
                }
                if !personne.texte.isEmpty {
                    Text(personne.texte).font(.body).foregroundStyle(.white.opacity(0.9))
                }
                if !personne.presente.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("PRÉSENTE").font(.caption.weight(.heavy)).tracking(0.8).foregroundStyle(Color("Rouge"))
                        Text(personne.presente.joined(separator: " · ")).font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                    }
                }
                if !videos.isEmpty {
                    Text("Ses passages à l'antenne").font(.headline).foregroundStyle(.white).padding(.top, 4)
                    LazyVStack(spacing: 14) {
                        ForEach(videos) { v in
                            NavigationLink(value: v) { LigneVideo(video: v) }.buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle(personne.nom)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Un visage rond pour la rangee de l'accueil.
struct VisageRond: View {
    @EnvironmentObject private var contenu: Contenu
    let personne: Personne

    var body: some View {
        VStack(spacing: 6) {
            AsyncImage(url: contenu.portrait(de: personne)) { phase in
                if let image = phase.image { image.resizable().scaledToFill() }
                else { Color("Marine") }
            }
            .frame(width: 96, height: 96)
            .clipShape(Circle())
            .overlay(Circle().strokeBorder(Color.tandemCiel.opacity(0.5), lineWidth: 1.5))
            Text(personne.nom).font(.caption.weight(.semibold)).foregroundStyle(.white)
                .lineLimit(2).multilineTextAlignment(.center)
        }
        .frame(width: 100)
    }
}
