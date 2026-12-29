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
                BoutonDirect(titre: "Tandem TV", icone: "tv", actif: mode.wrappedValue == .tv) {
                    mode.wrappedValue = .tv
                }
                BoutonDirect(titre: "Tandem Radio", icone: "dot.radiowaves.left.and.right", actif: mode.wrappedValue == .radio) {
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
        .navigationTitle("Antenne")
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
    @State private var codeErreur = ""
    /// Acces refuse par le serveur (-1102, 403) : en pratique un Wi-Fi
    /// d'entreprise qui bloque la video (Michael, 20/12 : Wi-Fi de Clalit).
    private var reseauBloque: Bool { codeErreur.hasSuffix(" -1102") || codeErreur.hasSuffix(" 403") }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                ZStack {
                    Color.black
                    if let v = Vitrine.video(contenu) {
                        Vitrine.image(v)
                    } else if let player, !indisponible {
                        LecteurVideoSysteme(player: player)
                    } else if contenu.config.fluxTV == nil && contenu.chargement {
                        ProgressView()
                    } else {
                        VStack(spacing: 10) {
                            Image(systemName: "tv.slash").font(.system(size: 44))
                            Text(!indisponible ? "Le direct TV arrive bientôt dans l'app."
                                 : reseauBloque ? "Ce réseau Wi-Fi bloque la TV. Essayez en 4G."
                                 : "Le direct TV ne répond pas pour le moment.")
                                .multilineTextAlignment(.center)
                                .font(.subheadline)
                            if indisponible, !codeErreur.isEmpty, !reseauBloque {
                                Text(codeErreur).font(.caption2).foregroundStyle(.tertiary)
                            }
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
                        Text("À L'ANTENNE").font(.caption.weight(.heavy)).foregroundStyle(Color("Rouge"))
                    }
                    if let v = Vitrine.video(contenu) {
                        Text(v.titre).font(.headline).lineLimit(2)
                        Text(v.emission).font(.subheadline).foregroundStyle(.secondary)
                    }
                    HStack(alignment: .center) {
                        Text(contenu.config.tv.nom).font(.title.bold())
                        Spacer(minLength: 8)
                        // Sur la tele du salon, bien visible (Michael, 25/12).
                        BoutonAirPlay()
                        ShareLink(item: URL(string: "https://www.tandemtv.net/")!,
                                  message: Text("Je regarde Tandem TV")) {
                            Image(systemName: "square.and.arrow.up")
                                .font(.headline)
                                .foregroundStyle(.white)
                                .frame(width: 38, height: 38)
                                .background(Color.white.opacity(0.1), in: Circle())
                        }
                        .accessibilityLabel("Partager Tandem TV")
                    }
                }
                .padding(.horizontal)

                if !contenu.videos.isEmpty {
                    Rangee(titre: "Dernières vidéos") {
                        ForEach(contenu.videos.prefix(10)) { v in
                            NavigationLink(value: v) { CarteVideo(video: v, largeur: Rangees.largeur) }.buttonStyle(.plain)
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
        SessionAudio.activer(video: true)
        if player == nil { player = AVPlayer(url: url) }
        player?.play()
        // Un flux qui ne repond pas se dit, au lieu d'un ecran noir muet ;
        // mais on reessaie d'abord tout seul (3 fois), puis en fond toutes
        // les 15 s tant que l'ecran est ouvert (Michael, 20/12).
        var essais = 0
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            guard let pl = player else { return }
            let statut = pl.currentItem?.status
            if statut == .readyToPlay {
                indisponible = false
                codeErreur = ""
                return
            }
            if statut == .failed {
                codeErreur = (pl.currentItem?.error as NSError?).map { "\($0.domain) \($0.code)" } ?? ""
                essais += 1
                if essais >= 3 { indisponible = true }
                try? await Task.sleep(nanoseconds: (essais >= 3 ? 15 : 2) * 1_000_000_000)
                if Task.isCancelled { return }
                pl.replaceCurrentItem(with: AVPlayerItem(url: url))
                pl.play()
            }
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

/// Bouton AirPlay visible : envoie la TV sur une tele ou une Apple TV.
struct BoutonAirPlay: View {
    var body: some View {
        HStack(spacing: 6) {
            SelecteurAirPlay().frame(width: 24, height: 24)
            Text("Sur la télé").font(.subheadline.weight(.semibold)).foregroundStyle(.white)
        }
        .padding(.horizontal, 12).padding(.vertical, 7)
        .background(Color.tandemBleu, in: Capsule())
        // Toute la pastille ouvre le choix de l'appareil.
        .overlay(SelecteurAirPlay().opacity(0.02))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Regarder sur la télé avec AirPlay")
        .accessibilityAddTraits(.isButton)
    }
}

private struct SelecteurAirPlay: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let v = AVRoutePickerView()
        v.prioritizesVideoDevices = true
        v.tintColor = .white
        v.activeTintColor = UIColor(red: 0x68 / 255, green: 0xA0 / 255, blue: 0xF8 / 255, alpha: 1)
        v.backgroundColor = .clear
        return v
    }
    func updateUIView(_ v: AVRoutePickerView, context: Context) {}
}
