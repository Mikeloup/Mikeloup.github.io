import SwiftUI

struct EmissionsEcran: View {
    @EnvironmentObject private var contenu: Contenu
    private let colonnes = [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)]

    var body: some View {
        ScrollView {
            if contenu.emissions.isEmpty {
                EtatVide(texte: "Les émissions n'ont pas pu être chargées.")
            } else {
                LazyVGrid(columns: colonnes, spacing: 18) {
                    ForEach(contenu.emissions) { e in
                        NavigationLink { EmissionEcran(emission: e) } label: { CarteEmission(emission: e) }.buttonStyle(.plain)
                    }
                }
                .padding()
            }
        }
        .background(Color("Nuit"))
        .refreshable { await contenu.charger() }
        .navigationTitle("Émissions")
        .navigationDestination(for: Emission.self) { EmissionEcran(emission: $0) }
    }
}

/// La vignette entiere, en 16:9, sans rien couper (Michael, 18/12), et le
/// nom de l'emission dessous.
struct CarteEmission: View {
    let emission: Emission
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Vignette(url: contenu.videos(de: emission).first?.vignette ?? emission.vignette)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(.white.opacity(0.08)))
            Text(emission.titre).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(2)
                .multilineTextAlignment(.leading)
            Text("\(emission.nombre) vidéo\(emission.nombre > 1 ? "s" : "")")
                .font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}

/// Tri d'une liste de videos (beta-testeur, 26/12 : « une grosse liste »).
enum TriVideos: String, CaseIterable, Identifiable {
    case recentes = "Les plus récentes", anciennes = "Les plus anciennes", vues = "Les plus vues"
    var id: String { rawValue }
}

struct EmissionEcran: View {
    let emission: Emission
    @EnvironmentObject private var contenu: Contenu
    @ObservedObject private var memoire = Memoire.shared
    @State private var recherche = ""
    @State private var tri: TriVideos = .recentes
    @State private var hautVisible = true
    @State private var categorie: String?

    /// Les videos filtrees (categorie, titre, resume, intervenants) puis triees.
    private func liste(_ toutes: [Video]) -> [Video] {
        let t = Contenu.simplifier(recherche)
        var l = contenu.videos(toutes, categorie: categorie)
        if !t.isEmpty {
            l = l.filter { v in
                Contenu.simplifier(v.titre).contains(t) || Contenu.simplifier(v.resume).contains(t)
                    || contenu.personnes(de: v).contains { Contenu.simplifier($0.nom).contains(t) }
            }
        }
        switch tri {
        case .recentes: l.sort { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
        case .anciennes: l.sort { ($0.date ?? .distantPast) < ($1.date ?? .distantPast) }
        case .vues: l.sort { $0.vues > $1.vues }
        }
        return l
    }

    var body: some View {
        let videos = contenu.videos(de: emission)
        let affichees = liste(videos)
        ScrollViewReader { defilement in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 22) {
                    entete(videos).id("haut")
                        .onAppear { hautVisible = true }
                        .onDisappear { hautVisible = false }
                    if videos.count > 5 { outils(total: videos.count, trouvees: affichees.count) }
                    // Pastilles des categories de l'emission, s'il y en a plusieurs.
                    let cats = contenu.categories(de: videos).filter { $0.1 >= 2 }.map(\.0)
                    if videos.count > 5 && cats.count >= 2 {
                        PucesCategories(categories: cats, choisie: $categorie)
                    }
                    if affichees.isEmpty {
                        Text(recherche.isEmpty ? "Aucune vidéo dans cette catégorie." : "Aucune vidéo ne correspond à « \(recherche) ».")
                            .font(.subheadline).foregroundStyle(.secondary).padding(.horizontal)
                    }
                    ForEach(affichees) { v in
                        NavigationLink { VideoEcran(video: v) } label: { GrandeCarteVideo(video: v) }.buttonStyle(.plain)
                    }
                }
                .padding(.bottom)
            }
            .scrollDismissesKeyboard(.immediately)
            .overlay(alignment: .bottomTrailing) {
                if !hautVisible {
                    BoutonRemonter { withAnimation(.snappy) { defilement.scrollTo("haut", anchor: .top) } }
                }
            }
            .animation(.easeOut(duration: 0.2), value: hautVisible)
        }
        .ignoresSafeArea(edges: .top)
        .background(Color("Nuit"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    memoire.basculerSuivi(emission.slug)
                } label: {
                    Image(systemName: memoire.suit(emission.slug) ? "star.fill" : "star")
                }
                .tint(memoire.suit(emission.slug) ? .yellow : .white)
                .accessibilityLabel(memoire.suit(emission.slug) ? "Ne plus suivre" : "Suivre l'émission")
            }
            ToolbarItem(placement: .topBarTrailing) {
                BoutonAlerte(suivi: "e:\(emission.slug)")
            }
        }
    }

    private func entete(_ videos: [Video]) -> some View {
        Color.clear
            .frame(height: 300)
            .overlay { ImageAvecSecours(
                principale: videos.first.map { URL(string: "https://i.ytimg.com/vi/\($0.id)/maxresdefault.jpg")! },
                secours: videos.first?.vignette) }
            .clipped()
            .overlay { LinearGradient(colors: [.clear, Color("Nuit")], startPoint: .center, endPoint: .bottom) }
            .overlay(alignment: .bottomLeading) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("ÉMISSION").font(.caption.weight(.heavy)).tracking(1).foregroundStyle(Color("Rouge"))
                    Text(emission.titre).taille(28, .black, relativeTo: .title).foregroundStyle(.white)
                    Text("\(videos.count) vidéos").font(.subheadline).foregroundStyle(.secondary)
                }
                .padding(.horizontal)
            }
    }

    /// Recherche dans l'emission et tri.
    private func outils(total: Int, trouvees: Int) -> some View {
        HStack(spacing: 10) {
            ChampRecherche(texte: $recherche, invite: "Un sujet, un invité…")
            Menu {
                Picker("Trier", selection: $tri) {
                    ForEach(TriVideos.allCases) { Text($0.rawValue).tag($0) }
                }
            } label: {
                Image(systemName: "arrow.up.arrow.down")
                    .font(.subheadline.weight(.bold)).foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(.white.opacity(0.12), in: Circle())
            }
            .accessibilityLabel("Trier : \(tri.rawValue)")
        }
        .padding(.horizontal)
    }
}

/// Un champ de recherche sobre, aux couleurs de l'app.
struct ChampRecherche: View {
    @Binding var texte: String
    var invite: String = "Rechercher"

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField(invite, text: $texte)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .foregroundStyle(.white)
            if !texte.isEmpty {
                Button { texte = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                    .accessibilityLabel("Effacer")
            }
        }
        .font(.subheadline)
        .padding(.horizontal, 12)
        .frame(height: 40)
        .background(.white.opacity(0.1), in: Capsule())
    }
}

/// « Remonter en haut » (beta-testeur, 26/12).
struct BoutonRemonter: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "arrow.up")
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 48, height: 48)
                .background(Color.tandemBleu, in: Circle())
                .shadow(color: .black.opacity(0.4), radius: 8, y: 3)
        }
        .buttonStyle(.plain)
        .padding(.trailing, 18).padding(.bottom, 24)
        .transition(.scale.combined(with: .opacity))
        .accessibilityLabel("Remonter en haut")
    }
}

// MARK: - L'onglet Videos : tout le catalogue, filtrable par emission

struct VideosEcran: View {
    @EnvironmentObject private var contenu: Contenu
    // slug de l'emission, nil = tout (« -filtre <slug> » pour les captures)
    @State private var filtre: String? = UserDefaults.standard.string(forKey: "filtre")
    // slug de la categorie, nil = toutes (« -categorie <slug> » pour les captures)
    @State private var categorie: String? = UserDefaults.standard.string(forKey: "categorie")
    @State private var nombre = 30

    private var liste: [Video] {
        let base: [Video]
        if let filtre, let e = contenu.emissions.first(where: { $0.slug == filtre }) { base = contenu.videos(de: e) }
        else { base = contenu.videos }
        return contenu.videos(base, categorie: categorie)
    }

    @State private var hautVisible = true

    var body: some View {
        ScrollViewReader { defilement in
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 22, pinnedViews: [.sectionHeaders]) {
                Color.clear.frame(height: 1).id("haut")
                    .onAppear { hautVisible = true }
                    .onDisappear { hautVisible = false }
                Section {
                    if contenu.videos.isEmpty {
                        EtatVide(texte: "Les vidéos n'ont pas pu être chargées.")
                    }
                    ForEach(liste.prefix(nombre)) { v in
                        NavigationLink { VideoEcran(video: v) } label: { GrandeCarteVideo(video: v) }
                            .buttonStyle(.plain)
                            .onAppear {
                                // Le catalogue se deroule au fil du pouce.
                                if v.id == liste.prefix(nombre).last?.id { nombre += 30 }
                            }
                    }
                } header: {
                    filtres
                }
            }
            .padding(.bottom)
        }
        .overlay(alignment: .bottomTrailing) {
            if !hautVisible {
                BoutonRemonter { withAnimation(.snappy) { defilement.scrollTo("haut", anchor: .top) } }
            }
        }
        .animation(.easeOut(duration: 0.2), value: hautVisible)
        }
        .background(Color("Nuit"))
        .refreshable { await contenu.charger() }
        .navigationTitle("Vidéos")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink { RechercheEcran() } label: { Image(systemName: "magnifyingglass") }
            }
            ToolbarItem(placement: .topBarLeading) {
                NavigationLink { EmissionsEcran() } label: { Image(systemName: "square.grid.2x2") }
            }
        }
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
        .onChange(of: filtre) { _, _ in nombre = 30 }
        .onChange(of: categorie) { _, _ in nombre = 30 }
    }

    /// Les categories d'abord (Michael, 26/12), puis les emissions.
    private var filtres: some View {
        VStack(spacing: 0) {
            if !contenu.categories.isEmpty {
                PucesCategories(categories: contenu.categories(de: contenu.videos).map(\.0), choisie: $categorie)
                    .padding(.top, 10)
            }
            ScrollViewReader { lecteur in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Puce(texte: "Toutes les émissions", choisie: filtre == nil, petite: true) { filtre = nil }
                    ForEach(contenu.emissions) { e in
                        Puce(texte: e.titre, choisie: filtre == e.slug, petite: true) { filtre = e.slug }
                            .id(e.slug)
                    }
                }
                .padding(.horizontal).padding(.vertical, 10)
            }
            .onAppear { if let filtre { lecteur.scrollTo(filtre, anchor: .center) } }
            }
        }
        .background(Color("Nuit").opacity(0.96))
    }
}

/// Une rangee de pastilles de categories : « Tout » puis les categories.
struct PucesCategories: View {
    let categories: [Categorie]
    @Binding var choisie: String?

    var body: some View {
        ScrollViewReader { lecteur in
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Puce(texte: "Tout", choisie: choisie == nil) { choisie = nil }
                ForEach(categories) { c in
                    Puce(texte: c.titre, choisie: choisie == c.slug) {
                        choisie = choisie == c.slug ? nil : c.slug
                    }
                    .id(c.slug)
                }
            }
            .padding(.horizontal)
        }
        // La pastille choisie reste visible (choix au lancement, captures).
        .onAppear { if let choisie { lecteur.scrollTo(choisie, anchor: .center) } }
        }
    }
}

struct Puce: View {
    let texte: String
    let choisie: Bool
    var petite = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(texte).font(petite ? .footnote.weight(.semibold) : .subheadline.weight(.semibold)).lineLimit(1)
                .padding(.horizontal, petite ? 11 : 14).padding(.vertical, petite ? 6 : 8)
                .foregroundStyle(choisie ? .black : .white)
                .background(choisie ? AnyShapeStyle(.white) : AnyShapeStyle(.white.opacity(0.12)), in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct GrandeCarteVideo: View {
    let video: Video

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Vignette(url: video.vignette, duree: video.dureeLisible)
                .clipShape(RoundedRectangle(cornerRadius: 14))
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(video.titre).font(.headline).lineLimit(2).foregroundStyle(.white)
                    Text([video.emission, Formats.ilYA(video.date)].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
        }
        .padding(.horizontal)
    }
}
