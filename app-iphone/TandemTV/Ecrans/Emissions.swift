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
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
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
