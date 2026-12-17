import SwiftUI
import AVFoundation

/// Le Flash Info plein ecran, a faire defiler du pouce, de haut en bas.
/// Chaque page joue sa video avec le son ; la suivante attend son tour.
struct FlashVertical: View {
    let editions: [EditionFlash]
    var depart: Int = 0
    var fermer: (() -> Void)?

    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var actuel: String?
    @State private var texte: EditionFlash?

    var body: some View {
        ZStack(alignment: .top) {
            Color.black.ignoresSafeArea()
            if editions.isEmpty {
                VStack(spacing: 12) {
                    Image(systemName: "bolt.slash").font(.largeTitle)
                    Text("Aucun Flash Info pour le moment.")
                }
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView(.vertical, showsIndicators: false) {
                    LazyVStack(spacing: 0) {
                        ForEach(editions) { f in
                            PageFlash(flash: f, active: actuel == f.id) { texte = f }
                                .containerRelativeFrame([.horizontal, .vertical])
                                .id(f.id)
                        }
                    }
                    .scrollTargetLayout()
                }
                .scrollTargetBehavior(.paging)
                .scrollPosition(id: $actuel)
                .ignoresSafeArea(edges: .top)
            }

            HStack {
                Label("FLASH INFO", systemImage: "bolt.fill")
                    .font(.subheadline.weight(.heavy)).foregroundStyle(.white)
                Spacer()
                if let fermer {
                    Button(action: fermer) {
                        Image(systemName: "xmark").font(.title3.bold()).foregroundStyle(.white)
                            .padding(10).background(.ultraThinMaterial, in: Circle())
                    }
                }
            }
            .padding(.horizontal)
            .padding(.top, 4)
        }
        .onAppear {
            if actuel == nil, editions.indices.contains(depart) { actuel = editions[depart].id }
            if lecteur.enLecture { lecteur.pause() }
        }
        .onChange(of: editions.first?.id) { _, nouveau in if actuel == nil { actuel = nouveau } }
        .sheet(item: $texte) { f in
            NavigationStack { FlashDetailEcran(flash: f, sansLecture: true) }
                .presentationDetents([.medium, .large])
        }
    }
}

private struct PageFlash: View {
    let flash: EditionFlash
    let active: Bool
    let lireLeTexte: () -> Void

    @State private var player: AVPlayer?
    @State private var enPause = false

    var body: some View {
        ZStack {
            // Fond : la video elle-meme, floutee, pour remplir l'ecran vertical.
            if let player {
                CoucheVideo(player: player, remplir: true)
                    .blur(radius: 40).opacity(0.45)
                    .ignoresSafeArea()
            } else {
                LinearGradient(colors: [Color("Marine"), .black], startPoint: .top, endPoint: .bottom)
                    .ignoresSafeArea()
            }

            VStack(alignment: .leading, spacing: 18) {
                Spacer(minLength: 70)
                ZStack {
                    Color.black
                    if let player { CoucheVideo(player: player, remplir: false) }
                    if enPause {
                        Image(systemName: "play.fill").font(.system(size: 54)).foregroundStyle(.white.opacity(0.9))
                    }
                }
                .aspectRatio(16 / 9, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .onTapGesture { basculer() }

                VStack(alignment: .leading, spacing: 6) {
                    Text(flash.intitule.uppercased())
                        .font(.caption.weight(.heavy)).tracking(1).foregroundStyle(Color("Rouge"))
                    ForEach(flash.titres.prefix(4), id: \.self) { t in
                        Text(t)
                            .font(.system(size: 21, weight: .bold))
                            .foregroundStyle(.white)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer()
                HStack(spacing: 14) {
                    Button(action: lireLeTexte) {
                        Label("Lire le texte", systemImage: "text.alignleft")
                    }
                    Spacer()
                    ShareLink(item: Site.base.appendingPathComponent("flash-info/")) {
                        Image(systemName: "square.and.arrow.up")
                    }
                }
                .font(.headline)
                .foregroundStyle(.white)
                .padding(.bottom, 90)
            }
            .padding(.horizontal, 20)
        }
        .onChange(of: active, initial: true) { _, actif in
            if actif { demarrer() } else { arreter() }
        }
        .onDisappear { arreter() }
    }

    private func demarrer() {
        guard let url = flash.media else { return }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
        if player == nil { player = AVPlayer(url: url) }
        player?.play()
        enPause = false
    }

    private func arreter() {
        player?.pause()
        player?.seek(to: .zero)
    }

    private func basculer() {
        guard let player else { return }
        if player.timeControlStatus == .playing { player.pause(); enPause = true } else { player.play(); enPause = false }
    }
}

/// Une video sans boutons, juste l'image.
struct CoucheVideo: UIViewRepresentable {
    let player: AVPlayer
    let remplir: Bool

    final class Vue: UIView {
        override static var layerClass: AnyClass { AVPlayerLayer.self }
        var couche: AVPlayerLayer { layer as! AVPlayerLayer }
    }

    func makeUIView(context: Context) -> Vue {
        let v = Vue()
        v.couche.player = player
        v.couche.videoGravity = remplir ? .resizeAspectFill : .resizeAspect
        v.backgroundColor = .clear
        return v
    }

    func updateUIView(_ v: Vue, context: Context) {
        if v.couche.player !== player { v.couche.player = player }
    }
}
