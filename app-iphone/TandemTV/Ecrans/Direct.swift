import SwiftUI
import AVKit

/// L'onglet du milieu : la television et la radio en direct.
struct DirectEcran: View {
    enum Mode: String { case tv, radio }
    // La TV d'abord. Le choix est partage : l'accueil peut ouvrir l'une ou l'autre.
    @AppStorage("direct") private var modeBrut = Mode.tv.rawValue
    private var mode: Binding<Mode> {
        Binding(get: { Mode(rawValue: modeBrut) ?? .tv }, set: { modeBrut = $0.rawValue })
    }
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        VStack(spacing: 0) {
            Picker("Direct", selection: mode) {
                Label("TV", systemImage: "tv").tag(Mode.tv)
                Label("Radio", systemImage: "dot.radiowaves.left.and.right").tag(Mode.radio)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal)
            .padding(.vertical, 8)

            switch mode.wrappedValue {
            case .tv: TVDirectEcran()
            case .radio: RadioEcran()
            }
        }
        .background(Color("Nuit"))
        .navigationTitle("Direct")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct TVDirectEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var player: AVPlayer?
    @State private var indisponible = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                ZStack {
                    Color.black
                    if let player, !indisponible {
                        LecteurVideoSysteme(player: player)
                    } else if contenu.config.fluxTV == nil && contenu.chargement {
                        ProgressView()
                    } else {
                        VStack(spacing: 10) {
                            Image(systemName: "tv.slash").font(.system(size: 44))
                            Text(indisponible ? "Le direct TV ne répond pas pour le moment." : "Le direct TV arrive bientôt dans l'app.")
                                .font(.subheadline)
                            if indisponible {
                                Button("Réessayer") { indisponible = false; player = nil; Task { await lancer() } }
                                    .buttonStyle(.bordered)
                            }
                        }
                        .foregroundStyle(.secondary)
                    }
                }
                .aspectRatio(16 / 9, contentMode: .fit)

                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        Circle().fill(Color("Rouge")).frame(width: 9, height: 9)
                        Text("EN DIRECT").font(.caption.weight(.heavy)).foregroundStyle(Color("Rouge"))
                    }
                    Text(contenu.config.tv.nom).font(.title.bold())
                    Text("Plein écran, AirPlay vers la télévision et image dans l'image : les boutons sont sur la vidéo.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                .padding(.horizontal)

                if !contenu.videos.isEmpty {
                    Rangee(titre: "En ce moment sur Tandem TV") {
                        ForEach(contenu.videos.prefix(10)) { v in
                            NavigationLink(value: v) { CarteVideo(video: v, largeur: 200) }.buttonStyle(.plain)
                        }
                    }
                }
            }
        }
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
        // Le reglage arrive du site apres l'ouverture : on (re)lance quand il change.
        .task(id: contenu.config.fluxTV?.absoluteString) { await lancer() }
        .onDisappear { player?.pause() }
    }

    private func lancer() async {
        guard let url = contenu.config.fluxTV else { return }
        if lecteur.enLecture { lecteur.pause() }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
        if player == nil { player = AVPlayer(url: url) }
        player?.play()
        // Un flux qui ne repond pas se dit, au lieu d'un ecran noir muet.
        for _ in 0..<20 {
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            if Task.isCancelled { return }
            if player?.currentItem?.status == .failed { indisponible = true; return }
            if player?.currentItem?.status == .readyToPlay { return }
        }
    }
}

/// Le lecteur video d'Apple : plein ecran, AirPlay, image dans l'image.
struct LecteurVideoSysteme: UIViewControllerRepresentable {
    let player: AVPlayer

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let vc = AVPlayerViewController()
        vc.player = player
        vc.allowsPictureInPicturePlayback = true
        vc.canStartPictureInPictureAutomaticallyFromInline = true
        vc.videoGravity = .resizeAspect
        return vc
    }

    func updateUIViewController(_ vc: AVPlayerViewController, context: Context) {
        if vc.player !== player { vc.player = player }
    }
}
