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
            // Deux gros boutons « en direct » bien visibles (demande de Michael,
            // 18/12) : l'actif en rouge direct, l'autre en gris.
            HStack(spacing: 10) {
                BoutonDirect(titre: "TV en direct", icone: "tv", actif: mode.wrappedValue == .tv) {
                    mode.wrappedValue = .tv
                }
                BoutonDirect(titre: "Radio en direct", icone: "dot.radiowaves.left.and.right", actif: mode.wrappedValue == .radio) {
                    mode.wrappedValue = .radio
                }
            }
            .padding(.horizontal)
            .padding(.vertical, 10)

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

private struct BoutonDirect: View {
    let titre: String
    let icone: String
    let actif: Bool
    let action: () -> Void
    @State private var pulse = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                ZStack {
                    if actif {
                        Circle().fill(.white.opacity(0.5)).frame(width: 14, height: 14)
                            .scaleEffect(pulse ? 1.6 : 0.8).opacity(pulse ? 0 : 1)
                    }
                    Circle().fill(actif ? .white : Color("Rouge")).frame(width: 8, height: 8)
                }
                .frame(width: 16)
                Image(systemName: icone).font(.subheadline.weight(.semibold))
                Text(titre).font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .foregroundStyle(actif ? .white : .white.opacity(0.65))
            .background(
                RoundedRectangle(cornerRadius: 14)
                    .fill(actif ? AnyShapeStyle(Color("Rouge").gradient) : AnyShapeStyle(Color.white.opacity(0.08)))
            )
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(.white.opacity(actif ? 0 : 0.12), lineWidth: 1))
        }
        .buttonStyle(.plain)
        .animation(.easeInOut(duration: 0.2), value: actif)
        .onAppear {
            withAnimation(.easeOut(duration: 1.4).repeatForever(autoreverses: false)) { pulse = true }
        }
        .accessibilityAddTraits(actif ? .isSelected : [])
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
