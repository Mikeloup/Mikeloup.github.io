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
        .refreshable { await contenu.charger() }
        .navigationTitle("Émissions")
        .navigationDestination(for: Emission.self) { EmissionEcran(emission: $0) }
    }
}

struct CarteEmission: View {
    let emission: Emission
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Vignette(url: emission.vignette ?? contenu.videos(de: emission).first?.vignette)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            Text(emission.titre).font(.subheadline.weight(.semibold)).lineLimit(2)
                .multilineTextAlignment(.leading)
            Text("\(emission.nombre) vidéo\(emission.nombre > 1 ? "s" : "")")
                .font(.caption).foregroundStyle(.secondary)
        }
    }
}

struct EmissionEcran: View {
    let emission: Emission
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        List(contenu.videos(de: emission)) { v in
            NavigationLink(value: v) { LigneVideo(video: v) }
        }
        .listStyle(.plain)
        .navigationTitle(emission.titre)
        .navigationBarTitleDisplayMode(.inline)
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
