import SwiftUI

/// « Déjà regardées » (beta-testeur, 26/12) : on reprend une video
/// interrompue, ou on retrouve celle dont on veut parler a quelqu'un.
struct HistoriqueEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @ObservedObject private var memoire = Memoire.shared
    @State private var recherche = ""
    @State private var confirmer = false

    private var vues: [Video] {
        let l = memoire.historique.compactMap { contenu.video($0) }
        let t = Contenu.simplifier(recherche)
        guard !t.isEmpty else { return l }
        return l.filter {
            Contenu.simplifier($0.titre).contains(t) || Contenu.simplifier($0.emission).contains(t)
                || contenu.personnes(de: $0).contains { Contenu.simplifier($0.nom).contains(t) }
        }
    }

    var body: some View {
        let liste = memoire.maListe.compactMap { contenu.video($0) }
        let vues = vues
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                if !liste.isEmpty && recherche.isEmpty {
                    Text("Ma liste").font(Police.titre(21)).foregroundStyle(.white)
                    ForEach(liste) { v in
                        NavigationLink { VideoEcran(video: v) } label: { LigneVideo(video: v) }.buttonStyle(.plain)
                    }
                }
                Text("Déjà regardées").font(Police.titre(21)).foregroundStyle(.white)
                    .padding(.top, liste.isEmpty || !recherche.isEmpty ? 0 : 12)
                if memoire.historique.count > 5 {
                    ChampRecherche(texte: $recherche, invite: "Retrouver une vidéo…")
                }
                if vues.isEmpty {
                    Text(recherche.isEmpty ? "Les vidéos que vous ouvrez apparaîtront ici." : "Aucune vidéo ne correspond.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                ForEach(vues) { v in
                    NavigationLink { VideoEcran(video: v) } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            LigneVideo(video: v)
                            BarreProgression(video: v, position: memoire.positions[v.id] ?? 0)
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
        .scrollDismissesKeyboard(.immediately)
        .background(Color("Nuit"))
        .navigationTitle("Déjà regardées")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !memoire.historique.isEmpty {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Effacer") { confirmer = true }
                }
            }
        }
        .confirmationDialog("Effacer l'historique ?", isPresented: $confirmer, titleVisibility: .visible) {
            Button("Effacer l'historique", role: .destructive) { memoire.effacerHistorique() }
        } message: {
            Text("Ma liste est conservée.")
        }
    }
}

/// Ou on en est dans une video : barre fine, ou « Vue » quand c'est fini.
struct BarreProgression: View {
    let video: Video
    let position: Double

    var body: some View {
        if video.duree > 0, position > 0 {
            let part = min(1, position / Double(video.duree))
            if part > 0.95 || position > Double(video.duree) - 60 {
                Label("Vue en entier", systemImage: "checkmark.circle.fill")
                    .font(.caption2.weight(.semibold)).foregroundStyle(Color.tandemCiel)
            } else {
                HStack(spacing: 8) {
                    GeometryReader { g in
                        Capsule().fill(.white.opacity(0.15))
                            .overlay(alignment: .leading) {
                                Capsule().fill(Color("Rouge")).frame(width: g.size.width * part)
                            }
                    }
                    .frame(width: 140, height: 4)
                    Text("Reprendre à \(Formats.minutes(position))")
                        .font(.caption2).foregroundStyle(.secondary)
                }
            }
        }
    }
}
