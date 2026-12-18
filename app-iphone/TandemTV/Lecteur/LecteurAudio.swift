import AVFoundation
import Combine
import MediaPlayer
import CoreImage
import UIKit

/// Le seul lecteur audio de l'app : le direct de Tandem Radio, ou un Flash
/// Info. Il sert a la fois l'iPhone, l'ecran verrouille et CarPlay.
@MainActor
final class LecteurAudio: ObservableObject {
    static let shared = LecteurAudio()

    enum Source: Equatable {
        case direct
        case flash(EditionFlash)
        /// Le son de la TV en direct (CarPlay : l'image n'y est pas permise en roulant).
        case tvSon
    }

    @Published private(set) var source: Source?
    @Published private(set) var enLecture = false
    @Published private(set) var enAttente = false
    @Published private(set) var titreEnCours = ""
    /// Visuel de l'emission en cours (direct) ; nil = logo de la radio.
    @Published private(set) var visuelEmission: UIImage?
    private var adresseVisuel: URL?
    /// Vignette 16:9 de l'episode qui passe a l'antenne (tuile de l'accueil).
    @Published private(set) var vignetteEpisode: URL?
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
        // L'antenne est suivie en permanence : l'accueil montre ce qui passe
        // a la radio meme quand on ne l'ecoute pas.
        Task { @MainActor [weak self] in
            await Contenu.shared.chargerSiBesoin()
            self?.suivreLeTitre()
        }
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
        case .tvSon: return "Tandem TV en direct"
        case nil: return ""
        }
    }

    /// Ce qui passe a la TV maintenant, d'apres la grille.
    var programmeTV: String {
        guard let p = Contenu.shared.antenne().enCours else { return "" }
        return [p.emission, p.titre].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    var sousTitreAffiche: String {
        switch source {
        case .direct: return titreEnCours.isEmpty ? "En direct" : titreEnCours
        case .flash(let f): return f.titres.first ?? "Flash Info"
        case .tvSon: return programmeTV.isEmpty ? "Le son de la chaîne" : programmeTV
        case nil: return ""
        }
    }

    // MARK: Commandes

    /// Le son seul de la TV en direct (pour CarPlay).
    func ecouterTV() {
        guard let url = URL(string: Contenu.shared.config.tv.flux), !Contenu.shared.config.tv.flux.isEmpty else {
            erreur = "Adresse de la TV absente."
            return
        }
        demarrer(url: url, source: .tvSon)
    }

    func ecouterDirect() {
        guard let url = URL(string: Contenu.shared.config.radio.flux) else {
            erreur = "Adresse du direct absente."
            return
        }
        demarrer(url: url, source: .direct)
        if suiviTitre == nil { suivreLeTitre() }
    }

    func ecouter(_ flash: EditionFlash) {
        guard let url = flash.media else {
            erreur = "Ce Flash n'a pas encore de son."
            return
        }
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
        case .tvSon: ecouterTV()
        case nil: ecouterDirect()
        }
    }

    func arreter() {
        player.pause()
        player.replaceCurrentItem(with: nil)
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
            MPMediaItemPropertyTitle: source == .direct && !titreEnCours.isEmpty ? titreEnCours
                : (source == .tvSon ? sousTitreAffiche : titreAffiche),
            MPMediaItemPropertyArtist: source == .direct ? nomRadio
                : (source == .tvSon ? "Tandem TV en direct" : "Flash Info · Tandem TV"),
            MPNowPlayingInfoPropertyPlaybackRate: enLecture ? 1.0 : 0.0,
        ]
        if source == .direct || source == .tvSon {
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
                        guard let self else { return }
                        if self.titreEnCours != texte {
                            self.titreEnCours = texte
                            self.majInfos()
                        }
                        // A chaque releve : le catalogue a pu arriver entre-temps.
                        self.chercherVisuel(pour: texte)
                    }
                }
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }

    /// Telecharge le visuel de l'emission annoncee ; garde le logo si aucun.
    private func chercherVisuel(pour titre: String) {
        let trouve = Contenu.shared.visuelRadio(pour: titre)
        let url = trouve?.url
        guard url != adresseVisuel else { return }
        adresseVisuel = url
        vignetteEpisode = trouve.flatMap { $0.carre ? nil : $0.url }
        guard let trouve else {
            visuelEmission = nil
            majInfos()
            return
        }
        Task { [weak self] in
            var image: UIImage?
            if let (data, _) = try? await URLSession.shared.data(from: trouve.url),
               let brute = UIImage(data: data) {
                image = trouve.carre ? brute : Self.pochette(brute, nom: trouve.nom)
            }
            await MainActor.run {
                guard let self, self.adresseVisuel == trouve.url else { return }
                self.visuelEmission = image
                self.majInfos()
            }
        }
    }

    /// Pochette carree sans rien couper (choix de Michael, 17/12) : l'image
    /// entiere sur un fond flou tire d'elle-meme, le nom de l'emission dessous.
    nonisolated private static func pochette(_ image: UIImage, nom: String) -> UIImage {
        let c: CGFloat = 1000
        let w = image.size.width, h = image.size.height
        guard w > 0, h > 0 else { return image }
        // Fond : l'image agrandie pour remplir, floutee et assombrie.
        var fond: UIImage?
        if let ci = CIImage(image: image) {
            let k = max(c / w, c / h)
            let agrandie = ci.transformed(by: CGAffineTransform(scaleX: k, y: k))
            let floue = agrandie.clampedToExtent()
                .applyingGaussianBlur(sigma: 40)
                .cropped(to: agrandie.extent)
            let ctx = CIContext()
            if let cg = ctx.createCGImage(floue, from: floue.extent) { fond = UIImage(cgImage: cg) }
        }
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: c, height: c), format: format).image { r in
            let g = r.cgContext
            UIColor(red: 0.04, green: 0.03, blue: 0.12, alpha: 1).setFill()
            g.fill(CGRect(x: 0, y: 0, width: c, height: c))
            if let fond {
                let k = max(c / fond.size.width, c / fond.size.height)
                let fw = fond.size.width * k, fh = fond.size.height * k
                fond.draw(in: CGRect(x: (c - fw) / 2, y: (c - fh) / 2, width: fw, height: fh))
                UIColor.black.withAlphaComponent(0.45).setFill()
                g.fill(CGRect(x: 0, y: 0, width: c, height: c))
            }
            // Image entiere, coins arrondis, ombre.
            let iw = c, ih = min(c * 0.72, h * c / w)
            let cadre = CGRect(x: (c - iw) / 2, y: (c - ih) / 2 - 60, width: iw, height: ih)
            let chemin = UIBezierPath(roundedRect: cadre, cornerRadius: 28)
            g.saveGState()
            g.setShadow(offset: CGSize(width: 0, height: 20), blur: 40, color: UIColor.black.withAlphaComponent(0.55).cgColor)
            UIColor.black.setFill(); chemin.fill()
            g.restoreGState()
            g.saveGState(); chemin.addClip()
            let k = max(iw / w, ih / h)
            image.draw(in: CGRect(x: cadre.midX - w * k / 2, y: cadre.midY - h * k / 2, width: w * k, height: h * k))
            g.restoreGState()
            // Nom de l'emission.
            let centre = NSMutableParagraphStyle(); centre.alignment = .center
            let titre = NSAttributedString(string: nom.uppercased(), attributes: [
                .font: UIFont.systemFont(ofSize: 72, weight: .heavy),
                .foregroundColor: UIColor.white, .paragraphStyle: centre,
            ])
            let sous = NSAttributedString(string: "sur Tandem Radio", attributes: [
                .font: UIFont.systemFont(ofSize: 40, weight: .medium),
                .foregroundColor: UIColor(red: 0.82, green: 0.84, blue: 1, alpha: 1), .paragraphStyle: centre,
            ])
            let y = cadre.maxY + 40
            titre.draw(with: CGRect(x: 40, y: y, width: c - 80, height: 90), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], context: nil)
            sous.draw(with: CGRect(x: 40, y: y + 95, width: c - 80, height: 55), options: .usesLineFragmentOrigin, context: nil)
        }
    }
}
