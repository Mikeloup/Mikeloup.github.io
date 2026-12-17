import AVFoundation
import Combine
import MediaPlayer
import UIKit

/// Le seul lecteur audio de l'app : le direct de Tandem Radio, ou un Flash
/// Info. Il sert a la fois l'iPhone, l'ecran verrouille et CarPlay.
@MainActor
final class LecteurAudio: ObservableObject {
    static let shared = LecteurAudio()

    enum Source: Equatable {
        case direct
        case flash(EditionFlash)
    }

    @Published private(set) var source: Source?
    @Published private(set) var enLecture = false
    @Published private(set) var enAttente = false
    @Published private(set) var titreEnCours = ""
    /// Visuel de l'emission en cours (direct) ; nil = logo de la radio.
    @Published private(set) var visuelEmission: UIImage?
    private var adresseVisuel: URL?
    @Published private(set) var erreur: String?

    private let player = AVPlayer()
    private var observations: [NSKeyValueObservation] = []
    private var suiviTitre: Task<Void, Never>?
    private var finDeLecture: NSObjectProtocol?
    private let pochette = UIImage(named: "RadioPochette")

    private init() {
        player.automaticallyWaitsToMinimizeStalling = true
        observations.append(player.observe(\.timeControlStatus, options: [.initial, .new]) { [weak self] _, _ in
            Task { @MainActor in self?.majEtat() }
        })
        configurerTelecommande()
        NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] note in
            let info = note.userInfo
            Task { @MainActor in self?.interruption(info) }
        }
    }

    var nomRadio: String { Contenu.shared.config.radio.nom }

    var titreAffiche: String {
        switch source {
        case .direct: return nomRadio
        case .flash(let f): return f.intitule
        case nil: return ""
        }
    }

    var sousTitreAffiche: String {
        switch source {
        case .direct: return titreEnCours.isEmpty ? "En direct" : titreEnCours
        case .flash(let f): return f.titres.first ?? "Flash Info"
        case nil: return ""
        }
    }

    // MARK: Commandes

    func ecouterDirect() {
        guard let url = URL(string: Contenu.shared.config.radio.flux) else {
            erreur = "Adresse du direct absente."
            return
        }
        demarrer(url: url, source: .direct)
        suivreLeTitre()
    }

    func ecouter(_ flash: EditionFlash) {
        guard let url = flash.media else {
            erreur = "Ce Flash n'a pas encore de son."
            return
        }
        suiviTitre?.cancel()
        titreEnCours = ""
        demarrer(url: url, source: .flash(flash))
    }

    func basculer() {
        if enLecture || enAttente { pause() } else { reprendre() }
    }

    func pause() {
        player.pause()
        majInfos()
    }

    func reprendre() {
        switch source {
        // Le direct ne « reprend » pas la ou il s'etait arrete : on revient
        // au direct, sinon l'auditeur entend un son vieux de 10 minutes.
        case .direct: ecouterDirect()
        case .flash: activerSession(); player.play()
        case nil: ecouterDirect()
        }
    }

    func arreter() {
        player.pause()
        player.replaceCurrentItem(with: nil)
        suiviTitre?.cancel()
        source = nil
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    // MARK: Interne

    private func demarrer(url: URL, source: Source) {
        erreur = nil
        activerSession()
        let item = AVPlayerItem(url: url)
        if let finDeLecture { NotificationCenter.default.removeObserver(finDeLecture) }
        finDeLecture = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
        ) { [weak self] _ in
            Task { @MainActor in self?.majEtat() }
        }
        player.replaceCurrentItem(with: item)
        self.source = source
        player.play()
        majInfos()
    }

    private func activerSession() {
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .default, policy: .longFormAudio)
        try? s.setActive(true)
    }

    private func majEtat() {
        enLecture = player.timeControlStatus == .playing
        enAttente = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
        if player.currentItem?.status == .failed {
            erreur = "Lecture impossible pour le moment."
        }
        majInfos()
    }

    private func interruption(_ info: [AnyHashable: Any]?) {
        guard let brut = info?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: brut) else { return }
        if type == .ended,
           let o = info?[AVAudioSessionInterruptionOptionKey] as? UInt,
           AVAudioSession.InterruptionOptions(rawValue: o).contains(.shouldResume) {
            reprendre()
        }
    }

    /// Ecran verrouille, Centre de controle et CarPlay lisent ces infos.
    private func majInfos() {
        guard source != nil else { return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: source == .direct && !titreEnCours.isEmpty ? titreEnCours : titreAffiche,
            MPMediaItemPropertyArtist: source == .direct ? nomRadio : "Flash Info · Tandem TV",
            MPNowPlayingInfoPropertyPlaybackRate: enLecture ? 1.0 : 0.0,
        ]
        if source == .direct {
            info[MPNowPlayingInfoPropertyIsLiveStream] = true
        } else if let item = player.currentItem {
            let d = item.duration.seconds
            if d.isFinite { info[MPMediaItemPropertyPlaybackDuration] = d }
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = player.currentTime().seconds
        }
        let image = (source == .direct ? visuelEmission : nil) ?? pochette
        if let image {
            info[MPMediaItemPropertyArtwork] = Self.illustration(image)
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    /// Hors de l'acteur principal : le systeme appelle ce bloc depuis
    /// n'importe quel fil.
    nonisolated private static func illustration(_ image: UIImage) -> MPMediaItemArtwork {
        MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }

    private func configurerTelecommande() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.reprendre() }
            return .success
        }
        c.pauseCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.pause() }
            return .success
        }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.basculer() }
            return .success
        }
        c.stopCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.pause() }
            return .success
        }
        c.skipForwardCommand.isEnabled = false
        c.skipBackwardCommand.isEnabled = false
        c.nextTrackCommand.isEnabled = false
        c.previousTrackCommand.isEnabled = false
    }

    /// Titre en cours du direct, si le site donne une adresse « enDirect »
    /// (format AzuraCast/Radiolize : now_playing.song.title / artist).
    private func suivreLeTitre() {
        suiviTitre?.cancel()
        guard let url = URL(string: Contenu.shared.config.radio.enDirect) else { return }
        suiviTitre = Task { [weak self] in
            while !Task.isCancelled {
                if let (data, _) = try? await URLSession.shared.data(from: url),
                   let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   let np = json["now_playing"] as? [String: Any],
                   let song = np["song"] as? [String: Any] {
                    let titre = (song["title"] as? String ?? "").trimmingCharacters(in: .whitespaces)
                    let artiste = (song["artist"] as? String ?? "").trimmingCharacters(in: .whitespaces)
                    let texte = [artiste, titre].filter { !$0.isEmpty }.joined(separator: " — ")
                    await MainActor.run {
                        guard let self, self.source == .direct else { return }
                        if self.titreEnCours != texte {
                            self.titreEnCours = texte
                            self.majInfos()
                            self.chercherVisuel(pour: texte)
                        }
                    }
                }
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }

    /// Telecharge le visuel de l'emission annoncee ; garde le logo si aucun.
    private func chercherVisuel(pour titre: String) {
        let url = Contenu.shared.visuelRadio(pour: titre)
        guard url != adresseVisuel else { return }
        adresseVisuel = url
        guard let url else {
            visuelEmission = nil
            majInfos()
            return
        }
        Task { [weak self] in
            let image: UIImage?
            if let (data, _) = try? await URLSession.shared.data(from: url) {
                image = UIImage(data: data).map(Self.carre)
            } else { image = nil }
            await MainActor.run {
                guard let self, self.adresseVisuel == url else { return }
                self.visuelEmission = image
                self.majInfos()
            }
        }
    }

    /// Recadre au centre en carre : pochette d'ecran verrouille et CarPlay.
    nonisolated private static func carre(_ image: UIImage) -> UIImage {
        let c = min(image.size.width, image.size.height)
        let r = CGRect(x: (image.size.width - c) / 2, y: (image.size.height - c) / 2, width: c, height: c)
        return UIGraphicsImageRenderer(size: CGSize(width: c, height: c), format: {
            let f = UIGraphicsImageRendererFormat(); f.scale = image.scale; return f
        }()).image { _ in image.draw(at: CGPoint(x: -r.minX, y: -r.minY)) }
    }
}
