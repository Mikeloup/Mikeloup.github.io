import SwiftUI

/// Les visages de Tandem TV : presentateurs, chroniqueurs et invites, chacun
/// avec ses passages a l'antenne (page /invites/ du site, en version app).
struct InvitesEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var recherche = ""
    @State private var partenaires: [PartenaireAntenne] = []
    let colonnes = [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)]

    private func plie(_ s: String) -> String {
        s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "fr_FR"))
    }
    private var t: String { recherche.trimmingCharacters(in: .whitespaces) }

    /// L'equipe : ceux qui presentent une emission Tandem (Michael, 19/12).
    private func estEquipe(_ p: Personne) -> Bool { !p.presente.isEmpty || EquipeEnPlus.slugs.contains(p.slug) }
    private func derniere(_ p: Personne) -> Date { contenu.videos(de: p).first?.date ?? .distantPast }

    /// Les chroniqueurs, du dernier a avoir diffuse sur YouTube au plus ancien.
    private var chroniqueurs: [Personne] {
        contenu.personnes.filter(estEquipe).sorted { derniere($0) > derniere($1) }
    }
    private var invites: [Personne] {
        contenu.personnes.filter { !estEquipe($0) }
            .sorted { $0.nom.compare($1.nom, locale: Locale(identifier: "fr_FR")) == .orderedAscending }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if contenu.personnes.isEmpty {
                    ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 40)
                }
                // Ordre voulu par Michael (19/12) : les 5 derniers chroniqueurs
                // passes sur YouTube, les 5 derniers partenaires passes sur
                // Annatel, puis tous les invites par ordre alphabetique.
                if t.isEmpty {
                    if !chroniqueurs.isEmpty {
                        titre("Chroniqueurs Tandem TV")
                        grille(Array(chroniqueurs.prefix(5)))
                        if chroniqueurs.count > 5 {
                            NavigationLink { ToutesLesPersonnes(titre: "Chroniqueurs Tandem TV", gens: chroniqueurs) } label: {
                                Text("Voir tous les chroniqueurs").font(.subheadline.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                            }
                        }
                    }
                    if !partenaires.isEmpty {
                        titre("Intervenants partenaires")
                        LazyVGrid(columns: colonnes, spacing: 18) {
                            ForEach(partenaires.prefix(5)) { p in
                                NavigationLink { PartenaireEcran(partenaire: p) } label: { CartePartenaire(partenaire: p) }
                                    .buttonStyle(.plain)
                            }
                        }
                    }
                    if !invites.isEmpty {
                        titre("Invités")
                        grille(invites)
                    }
                } else {
                    let trouves = (chroniqueurs + invites).filter { plie("\($0.nom) \($0.role)").contains(plie(t)) }
                    grille(trouves)
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle("Invités et intervenants")
        .searchable(text: $recherche, prompt: "Un nom")
        .task { if partenaires.isEmpty { partenaires = await Contenu.partenairesALAntenne() } }
    }

    private func titre(_ s: String) -> some View {
        Text(s).font(Police.titre(22)).foregroundStyle(.white).padding(.top, 8)
    }

    private func grille(_ gens: [Personne]) -> some View {
        LazyVGrid(columns: colonnes, spacing: 18) {
            ForEach(gens) { p in
                NavigationLink { PersonneEcran(personne: p) } label: { CartePersonne(personne: p) }
                    .buttonStyle(.plain)
            }
        }
    }
}

/// Une liste complete (tous les chroniqueurs).
struct ToutesLesPersonnes: View {
    let titre: String
    let gens: [Personne]
    let colonnes = [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)]
    var body: some View {
        ScrollView {
            LazyVGrid(columns: colonnes, spacing: 18) {
                ForEach(gens) { p in
                    NavigationLink { PersonneEcran(personne: p) } label: { CartePersonne(personne: p) }
                        .buttonStyle(.plain)
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle(titre)
    }
}

struct CartePartenaire: View {
    let partenaire: PartenaireAntenne
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Color("Marine")
                .aspectRatio(1, contentMode: .fit)
                .overlay { ImagePartenaire(partenaire: partenaire) }
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            Text(partenaire.nom).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                .lineLimit(2).multilineTextAlignment(.leading)
        }
    }
}

struct ImagePartenaire: View {
    let partenaire: PartenaireAntenne
    var body: some View {
        if let u = partenaire.portrait ?? Site.url(partenaire.image) {
            AsyncImage(url: u) { phase in
                if let i = phase.image { i.resizable().scaledToFill() } else { initiales }
            }
        } else { initiales }
    }
    private var initiales: some View {
        Text(partenaire.nom.split(separator: " ").filter { $0.count > 2 }.prefix(2).compactMap(\.first).map(String.init).joined())
            .font(.system(size: 34, weight: .heavy)).foregroundStyle(.white.opacity(0.55))
    }
}

struct PartenaireEcran: View {
    let partenaire: PartenaireAntenne
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Color("Marine")
                    .aspectRatio(1, contentMode: .fit)
                    .overlay { ImagePartenaire(partenaire: partenaire) }
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .frame(maxWidth: 260)
                    .frame(maxWidth: .infinity)
                Text(partenaire.nom).font(Police.titre(26, relativeTo: .title)).foregroundStyle(.white)
                Text(partenaire.emission == partenaire.nom ? "Partenaire diffusé sur Tandem TV" : "\(partenaire.emission) · partenaire diffusé sur Tandem TV")
                    .font(.caption.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                if !partenaire.description.isEmpty {
                    Text(partenaire.description).font(.body).foregroundStyle(.white.opacity(0.9))
                }
                if let u = URL(string: partenaire.lien) {
                    Link(destination: u) {
                        Label(partenaire.lien.contains("instagram") ? "Voir sur Instagram" : "Voir la chaîne YouTube",
                              systemImage: "arrow.up.right.square")
                            .font(.headline).foregroundStyle(.white)
                            .padding(.horizontal, 16).padding(.vertical, 10)
                            .background(Color.tandemBleu, in: Capsule())
                    }
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle(partenaire.nom)
        .navigationBarTitleDisplayMode(.inline)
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
            // Seulement le nom sous la photo (Michael, 19/12).
            Text(personne.nom).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                .lineLimit(2).multilineTextAlignment(.leading)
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
