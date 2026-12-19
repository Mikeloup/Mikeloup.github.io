import SwiftUI

/// Les visages de Tandem TV : presentateurs, chroniqueurs et invites, chacun
/// avec ses passages a l'antenne (page /invites/ du site, en version app).
struct InvitesEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var recherche = ""
    let colonnes = [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)]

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
                // Deux parties (Michael, 19/12) : l'equipe qui anime les
                // emissions, puis les invites.
                // L'equipe = ceux qui presentent une emission. Un invite qui a
                // une fonction (medecin, avocat...) reste un invite.
                let equipe = liste.filter { !$0.presente.isEmpty }
                let invites = liste.filter { $0.presente.isEmpty }
                if !equipe.isEmpty { partie("Les intervenants", "Ils animent les émissions de Tandem TV", equipe) }
                if !invites.isEmpty { partie("Les invités", "Passés à l'antenne de Tandem TV", invites) }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle("Invités et intervenants")
        .searchable(text: $recherche, prompt: "Un nom")
    }
}

extension InvitesEcran {
    @ViewBuilder func partie(_ titre: String, _ sous: String, _ gens: [Personne]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titre).font(Police.titre(22)).foregroundStyle(.white)
            Text(sous).font(.caption).foregroundStyle(.secondary)
        }
        .padding(.top, 8)
        LazyVGrid(columns: colonnes, spacing: 18) {
            ForEach(gens) { p in
                NavigationLink { PersonneEcran(personne: p) } label: { CartePersonne(personne: p) }
                    .buttonStyle(.plain)
            }
        }
    }
}

struct CartePersonne: View {
    @EnvironmentObject private var contenu: Contenu
    let personne: Personne

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Color("Marine")
                .aspectRatio(1, contentMode: .fit)
                .overlay { PortraitPersonne(personne: personne) }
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
                    PortraitPersonne(personne: personne)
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
                            NavigationLink { VideoEcran(video: v) } label: { LigneVideo(video: v) }.buttonStyle(.plain)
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
            PortraitPersonne(personne: personne)
            .frame(width: 96, height: 96)
            .clipShape(Circle())
            .overlay(Circle().strokeBorder(Color.tandemCiel.opacity(0.5), lineWidth: 1.5))
            Text(personne.nom).font(.caption.weight(.semibold)).foregroundStyle(.white)
                .lineLimit(2).multilineTextAlignment(.center)
        }
        .frame(width: 100)
    }
}
