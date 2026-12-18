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
                        NavigationLink(value: e) { CarteEmission(emission: e) }.buttonStyle(.plain)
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

struct CarteEmission: View {
    let emission: Emission
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        Color.clear
            .aspectRatio(3 / 4, contentMode: .fit)
            .overlay {
                Vignette(url: contenu.videos(de: emission).first?.vignette ?? emission.vignette)
                    .scaledToFill()
            }
            .clipped()
            .overlay {
                LinearGradient(colors: [.clear, .black.opacity(0.9)], startPoint: .center, endPoint: .bottom)
            }
            .overlay(alignment: .bottomLeading) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(emission.titre).font(.headline).foregroundStyle(.white).lineLimit(3)
                        .multilineTextAlignment(.leading)
                    Text("\(emission.nombre) vidéo\(emission.nombre > 1 ? "s" : "")")
                        .font(.caption.bold()).foregroundStyle(.white.opacity(0.7))
                }
                .padding(12)
            }
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(.white.opacity(0.08)))
    }
}

struct EmissionEcran: View {
    let emission: Emission
    @EnvironmentObject private var contenu: Contenu
    @ObservedObject private var memoire = Memoire.shared

    var body: some View {
        let videos = contenu.videos(de: emission)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 22) {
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
                            Text(emission.titre).font(.system(size: 28, weight: .black)).foregroundStyle(.white)
                            Text("\(videos.count) vidéos").font(.subheadline).foregroundStyle(.secondary)
                        }
                        .padding(.horizontal)
                    }
                ForEach(videos) { v in
                    NavigationLink(value: v) { GrandeCarteVideo(video: v) }.buttonStyle(.plain)
                }
            }
            .padding(.bottom)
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
        }
    }
}

// MARK: - L'onglet Videos : tout le catalogue, filtrable par emission

struct VideosEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var filtre: String?   // slug de l'emission, nil = tout
    @State private var nombre = 30

    private var liste: [Video] {
        guard let filtre, let e = contenu.emissions.first(where: { $0.slug == filtre }) else { return contenu.videos }
        return contenu.videos(de: e)
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 22, pinnedViews: [.sectionHeaders]) {
                Section {
                    if contenu.videos.isEmpty {
                        EtatVide(texte: "Les vidéos n'ont pas pu être chargées.")
                    }
                    ForEach(liste.prefix(nombre)) { v in
                        NavigationLink(value: v) { GrandeCarteVideo(video: v) }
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
    }

    private var filtres: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Puce(texte: "Tout · \(contenu.videos.count)", choisie: filtre == nil) { filtre = nil }
                ForEach(contenu.emissions) { e in
                    Puce(texte: e.titre, choisie: filtre == e.slug) { filtre = e.slug }
                }
            }
            .padding(.horizontal).padding(.vertical, 10)
        }
        .background(Color("Nuit").opacity(0.96))
    }
}

struct Puce: View {
    let texte: String
    let choisie: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(texte).font(.subheadline.weight(.semibold)).lineLimit(1)
                .padding(.horizontal, 14).padding(.vertical, 8)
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
