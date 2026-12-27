import AVFoundation
import Combine
import MediaPlayer
import CoreImage
import UIKit
import Vision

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
    /// Quand l'app a vu commencer l'emission en cours (nil si deja commencee).
    private var debutTitre: Date?
    /// Visuel de l'emission en cours (direct) ; nil = logo de la radio.
    @Published private(set) var visuelEmission: UIImage?
    /// La vignette entiere, en largeur, sans recadrage : haut de l'accueil
    /// CarPlay sous iOS 27 (Michael, 27/12). Nil pour une pochette carree.
    @Published private(set) var visuelLarge: UIImage?
    private var adresseVisuel: URL?
    /// Vignette 16:9 de l'episode qui passe a l'antenne (tuile de l'accueil).
    @Published private(set) var vignetteEpisode: URL?
    /// Visuel de ce qui passe a la TV (CarPlay, ecran verrouille) : vignette
    /// de l'emission d'apres la grille, sinon la pochette « TV en direct ».
    @Published private(set) var visuelTV: UIImage?
    private var programmeVisuelTV: String?
    /// Pochette « Flash Info » faite main (validee par Michael le 18/12).
    @Published private(set) var visuelFlash: UIImage?
    private var adresseVisuelFlash: URL?
    /// Pochettes de secours, dessinees une fois.
    static let pochetteTV: UIImage = LecteurAudio.dessinerPochetteTV()
    @Published private(set) var erreur: String?
    /// Prochaine emission annoncee par le programmateur (nom, heure de debut).
    @Published private(set) var aSuivre: (emission: String, debut: Date)?
    /// « Au programme » : les prochaines emissions publiees par le programmateur du mini.
    @Published private(set) var programme: [ProgrammeRadio] = []

    private let player = AVPlayer()
    private var observations: [NSKeyValueObservation] = []
    private var suiviTitre: Task<Void, Never>?
    private var finDeLecture: NSObjectProtocol?
    private let pochette = UIImage(named: "RadioPochette")

    // Reconnexion du direct (audit du 20/12) : en voiture, un tunnel ou une
    // 4G faible coupait la radio pour de bon. Tant que l'auditeur n'a pas mis
    // en pause, on relance le flux (8 s, 16 s, puis toutes les 30 s).
    /// L'auditeur veut entendre le direct (faux apres une pause ou un arret).
    private var voulu = false
    /// Appel telephonique, Siri, autre app : on ne relance pas pendant ce temps.
    private var interrompu = false
    /// Le son jouait quand l'interruption a commence.
    private var reprendreApres = false
    private var finAtteinte = false
    private var secondesEnAttente = 0
    private var essais = 0
    private var prochainEssai = Date.distantPast
    private var veille: Task<Void, Never>?
    private var observationItem: NSKeyValueObservation?
    private var echecItem: NSObjectProtocol?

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
        // Ecouteurs debranches, voiture quittee : iOS met en pause, on n'insiste pas.
        NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
        ) { [weak self] note in
            let brut = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            guard brut == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
            Task { @MainActor in self?.voulu = false }
        }
        veille = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                self?.verifierLeDirect()
            }
        }
    }

    var nomRadio: String { Contenu.shared.config.radio.nom }

    var titreAffiche: String {
        switch source {
        case .direct: return nomRadio
        case .flash(let f): return f.intitule
        case .tvSon: return "Tandem TV"
        case nil: return ""
        }
    }

    /// « Emission — sujet » publie par la radio, en deux morceaux. Sans
    /// tiret : tout est le sujet, l'emission reste le nom de la radio.
    var morceauxTitre: (emission: String, sujet: String) {
        let parts = titreEnCours.components(separatedBy: " — ")
        guard parts.count >= 2 else { return (nomRadio, titreEnCours) }
        let e = parts[0].trimmingCharacters(in: .whitespaces)
        let t = parts.dropFirst().joined(separator: " — ").trimmingCharacters(in: .whitespaces)
        return (e.isEmpty ? nomRadio : e, t.isEmpty ? e : t)
    }

    /// Ce qui passe a la TV maintenant, d'apres la grille.
    var programmeTV: String {
        guard let p = Contenu.shared.antenne().enCours else { return "" }
        return [p.emission, p.titre].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    var sousTitreAffiche: String {
        switch source {
        case .direct: return titreEnCours.isEmpty ? "À l'antenne" : titreEnCours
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

    // MARK: Minuteur (Michael, 25/12) : « arrêter dans 15, 30 ou 60 minutes »

    @Published private(set) var finMinuteur: Date?
    private var minuteurArret: Timer?

    func minuteur(minutes: Int?) {
        minuteurArret?.invalidate()
        minuteurArret = nil
        guard let minutes else { finMinuteur = nil; return }
        let fin = Date().addingTimeInterval(TimeInterval(minutes * 60))
        finMinuteur = fin
        // Le son garde l'app eveillee en arriere-plan : le minuteur tourne.
        let t = Timer(fire: fin, interval: 0, repeats: false) { [weak self] _ in
            Task { @MainActor in
                self?.pause()
                self?.finMinuteur = nil
                self?.minuteurArret = nil
            }
        }
        RunLoop.main.add(t, forMode: .common)
        minuteurArret = t
    }

    func basculer() {
        if enLecture || enAttente { pause() } else { reprendre() }
    }

    func pause() {
        voulu = false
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
        voulu = false
        player.pause()
        player.replaceCurrentItem(with: nil)
        source = nil
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        SessionAudio.desactiver()
    }

    // MARK: Interne

    private func demarrer(url: URL, source: Source, reconnexion: Bool = false) {
        if !reconnexion {
            erreur = nil
            essais = 0
            prochainEssai = .distantPast
        }
        voulu = true
        interrompu = false
        finAtteinte = false
        secondesEnAttente = 0
        activerSession()
        let item = AVPlayerItem(url: url)
        if let finDeLecture { NotificationCenter.default.removeObserver(finDeLecture) }
        finDeLecture = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                // Un direct n'a pas de fin : s'il « finit », c'est que le reseau a lache.
                self?.finAtteinte = true
                self?.majEtat()
                self?.verifierLeDirect()
            }
        }
        if let echecItem { NotificationCenter.default.removeObserver(echecItem) }
        echecItem = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main
        ) { [weak self] _ in
            Task { @MainActor in self?.majEtat(); self?.verifierLeDirect() }
        }
        observationItem = item.observe(\.status, options: [.new]) { [weak self] it, _ in
            guard it.status == .failed else { return }
            Task { @MainActor in self?.majEtat(); self?.verifierLeDirect() }
        }
        player.replaceCurrentItem(with: item)
        self.source = source
        player.play()
        majInfos()
    }

    /// Le direct est-il tombe ? Si oui, on le relance (sans insister trop vite).
    private func verifierLeDirect() {
        let enDirect = source == .direct || source == .tvSon
        guard enDirect, voulu, !interrompu else { secondesEnAttente = 0; return }
        switch player.timeControlStatus {
        case .playing:
            secondesEnAttente = 0
            if essais > 0 { essais = 0; erreur = nil }
            return
        case .waitingToPlayAtSpecifiedRate:
            secondesEnAttente += 2
        case .paused:
            break
        @unknown default:
            break
        }
        let item = player.currentItem
        let tombe = item == nil || item?.status == .failed || finAtteinte
            || secondesEnAttente >= 12
        guard tombe, Date() >= prochainEssai else { return }
        essais += 1
        prochainEssai = Date().addingTimeInterval(min(30, 8 * pow(2, Double(min(essais - 1, 2)))))
        erreur = "Connexion perdue. Reconnexion…"
        let adresse = source == .tvSon ? Contenu.shared.config.tv.flux : Contenu.shared.config.radio.flux
        guard let url = URL(string: adresse), let s = source else { return }
        demarrer(url: url, source: s, reconnexion: true)
    }

    private func activerSession() {
        SessionAudio.activer()
    }

    private func majEtat() {
        enLecture = player.timeControlStatus == .playing
        enAttente = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
        if player.currentItem?.status == .failed {
            let enDirect = source == .direct || source == .tvSon
            erreur = enDirect && voulu ? "Connexion perdue. Reconnexion…" : "Lecture impossible pour le moment."
        }
        majInfos()
    }

    /// BUG signale par Michael le 20/12 : apres une video d'une AUTRE app,
    /// la radio se lancait toute seule. iOS dit « tu peux reprendre » a la
    /// fin de l'interruption, meme si Tandem ne jouait rien avant (radio en
    /// pause, ou rien du tout : l'ancien code lancait alors le direct).
    /// On ne reprend donc QUE si le son jouait au moment ou l'interruption
    /// a commence (appel telephonique pendant l'ecoute, par exemple).
    private func interruption(_ info: [AnyHashable: Any]?) {
        guard let brut = info?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: brut) else { return }
        if type == .began {
            reprendreApres = source != nil && voulu
            interrompu = true
            return
        }
        interrompu = false
        let reprise = (info?[AVAudioSessionInterruptionOptionKey] as? UInt)
            .map { AVAudioSession.InterruptionOptions(rawValue: $0).contains(.shouldResume) } ?? false
        if reprise && reprendreApres && source != nil {
            reprendre()
        } else {
            // Une autre app a pris le son : c'est une pause, rien ne redemarre seul.
            voulu = false
            majEtat()
        }
        reprendreApres = false
    }

    /// Ecran verrouille, Centre de controle et CarPlay lisent ces infos.
    private func majInfos() {
        guard source != nil else { return }
        // Radio : le sujet de l'episode en grand, l'emission dessous (25/12).
        let m = morceauxTitre
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: source == .direct && !titreEnCours.isEmpty ? m.sujet
                : (source == .tvSon ? sousTitreAffiche : titreAffiche),
            MPMediaItemPropertyArtist: source == .direct ? (titreEnCours.isEmpty ? nomRadio : m.emission)
                : (source == .tvSon ? "Tandem TV" : "Flash Info · Tandem TV"),
            MPNowPlayingInfoPropertyPlaybackRate: enLecture ? 1.0 : 0.0,
        ]
        if source == .direct, let debut = debutTitre, let fin = aSuivre?.debut,
           fin > Date(), fin.timeIntervalSince(debut) > 60 {
            // Debut vu par l'app et fin annoncee par le programmateur : une
            // barre avec le temps de l'emission au lieu de « EN DIRECT ».
            info[MPNowPlayingInfoPropertyIsLiveStream] = false
            info[MPMediaItemPropertyPlaybackDuration] = fin.timeIntervalSince(debut)
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = Date().timeIntervalSince(debut)
        } else if source == .direct || source == .tvSon {
            info[MPNowPlayingInfoPropertyIsLiveStream] = true
        } else if let item = player.currentItem {
            let d = item.duration.seconds
            if d.isFinite { info[MPMediaItemPropertyPlaybackDuration] = d }
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = player.currentTime().seconds
        }
        let image: UIImage?
        switch source {
        case .tvSon: image = visuelTV ?? Self.pochetteTV
        case .flash: image = visuelFlash ?? pochette
        default: image = visuelEmission ?? pochette
        }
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
                            // Un changement vu en direct = le debut de l'emission.
                            // Le premier releve ne dit pas quand elle a commence.
                            self.debutTitre = self.titreEnCours.isEmpty ? nil : Date()
                            self.titreEnCours = texte
                            self.majInfos()
                        }
                        // A chaque releve : le catalogue a pu arriver entre-temps.
                        self.chercherVisuel(pour: texte)
                        self.chercherVisuelTV()
                        self.chercherVisuelFlash()
                    }
                }
                await self?.lireASuivre()
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }

    /// « A suivre » : publie par le Mac mini a chaque element. Indicatif.
    private func lireASuivre() async {
        let base = Contenu.shared.config.radio.aSuivre.isEmpty
            ? ConfigApp.defaut.radio.aSuivre : Contenu.shared.config.radio.aSuivre
        guard let url = URL(string: base),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            aSuivre = nil
            return
        }
        let iso = ISO8601DateFormatter()
        let liste: [ProgrammeRadio] = ((json["prochains"] as? [[String: Any]]) ?? []).compactMap { x in
            guard let e = x["emission"] as? String, !e.isEmpty,
                  let t = x["debut"] as? String, let d = iso.date(from: t) else { return nil }
            return ProgrammeRadio(emission: e, titre: (x["titre"] as? String) ?? "", debut: d)
        }
        // Rien de plus vieux que 10 min, rien au-dela de 6 h : sinon le mini est muet.
        programme = liste.filter { $0.debut > Date().addingTimeInterval(-10 * 60) && $0.debut < Date().addingTimeInterval(6 * 3600) }
        guard let suite = json["a_suivre"] as? [String: Any],
              let nom = suite["emission"] as? String, !nom.isEmpty,
              let texte = suite["debut"] as? String,
              let debut = ISO8601DateFormatter().date(from: texte) else {
            aSuivre = nil
            return
        }
        // Une annonce vieille de plus de 3 h ne veut plus rien dire.
        aSuivre = debut > Date().addingTimeInterval(-10 * 60) && debut < Date().addingTimeInterval(3 * 3600)
            ? (nom, debut) : nil
    }

    /// Le visuel de l'emission TV en cours (grille), ou la pochette TV.
    func chercherVisuelTV() {
        let programme = programmeTV
        guard programme != programmeVisuelTV else { return }
        programmeVisuelTV = programme
        guard let trouve = Contenu.shared.visuelRadio(pour: programme) else {
            visuelTV = Self.pochetteTV
            if source == .tvSon { majInfos() }
            return
        }
        Task { [weak self] in
            var image: UIImage?
            if let (data, _) = try? await URLSession.shared.data(from: trouve.url),
               let brute = UIImage(data: data) {
                image = trouve.carre ? brute : Self.pochette(brute, nom: trouve.nom, sous: "sur Tandem TV")
            }
            await MainActor.run {
                guard let self, self.programmeVisuelTV == programme else { return }
                self.visuelTV = image ?? Self.pochetteTV
                if self.source == .tvSon { self.majInfos() }
            }
        }
    }

    /// La pochette « Flash Info » de la config, chargee une fois.
    func chercherVisuelFlash() {
        let adresse = Contenu.shared.config.radio.pochettes.first { Contenu.simplifier($0.key) == Contenu.simplifier("Flash Info") }?.value
        guard let adresse, let url = Site.url(adresse), url != adresseVisuelFlash else { return }
        adresseVisuelFlash = url
        Task { [weak self] in
            guard let (data, _) = try? await URLSession.shared.data(from: url),
                  let image = UIImage(data: data) else {
                await MainActor.run { self?.adresseVisuelFlash = nil }
                return
            }
            await MainActor.run {
                guard let self else { return }
                self.visuelFlash = image
                if case .flash = self.source { self.majInfos() }
            }
        }
    }

    /// Pochette carree « Tandem TV en direct » : logo sur bleu nuit, pastille rouge.
    nonisolated private static func dessinerPochetteTV() -> UIImage {
        let c: CGFloat = 1000
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: c, height: c), format: format).image { r in
            let g = r.cgContext
            let haut = UIColor(red: 0.09, green: 0.0, blue: 0.35, alpha: 1).cgColor   // Marine
            let bas = UIColor(red: 0.04, green: 0.03, blue: 0.12, alpha: 1).cgColor   // Nuit
            if let degrade = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [haut, bas] as CFArray, locations: [0, 1]) {
                g.drawLinearGradient(degrade, start: .zero, end: CGPoint(x: 0, y: c), options: [])
            }
            if let logo = UIImage(named: "LogoLancement") {
                let largeur: CGFloat = 640
                let hauteur = min(380, largeur * logo.size.height / max(logo.size.width, 1))
                let l = hauteur * logo.size.width / max(logo.size.height, 1)
                logo.draw(in: CGRect(x: (c - l) / 2, y: 250, width: l, height: hauteur))
            }
            let centre = NSMutableParagraphStyle(); centre.alignment = .center
            let pastille = CGRect(x: (c - 560) / 2, y: 700, width: 560, height: 100)
            UIColor(red: 0.878, green: 0.118, blue: 0.216, alpha: 1).setFill()   // Rouge #E01E37
            UIBezierPath(roundedRect: pastille, cornerRadius: 50).fill()
            NSAttributedString(string: "●  À L'ANTENNE", attributes: [
                .font: UIFont.systemFont(ofSize: 54, weight: .heavy),
                .foregroundColor: UIColor.white, .paragraphStyle: centre,
            ]).draw(with: pastille.insetBy(dx: 0, dy: 18), options: .usesLineFragmentOrigin, context: nil)
            NSAttributedString(string: "TANDEM TV", attributes: [
                .font: UIFont.systemFont(ofSize: 40, weight: .bold), .kern: 8,
                .foregroundColor: UIColor(red: 0.41, green: 0.63, blue: 0.97, alpha: 1), .paragraphStyle: centre,
            ]).draw(with: CGRect(x: 0, y: 850, width: c, height: 60), options: .usesLineFragmentOrigin, context: nil)
        }
    }

    /// Telecharge le visuel de l'emission annoncee ; garde le logo si aucun.
    private func chercherVisuel(pour titre: String) {
        let trouve = Contenu.shared.visuelRadio(pour: titre)
        let url = trouve?.url
        guard url != adresseVisuel else { return }
        adresseVisuel = url
        // La vignette de l'episode, ou la pochette faite main de l'emission
        // (« Un jour une histoire », validee par Michael le 18/12).
        vignetteEpisode = trouve?.url
        guard let trouve else {
            visuelEmission = nil
            visuelLarge = nil
            majInfos()
            return
        }
        Task { [weak self] in
            var image: UIImage?
            var large: UIImage?
            if let (data, _) = try? await URLSession.shared.data(from: trouve.url),
               let brute = UIImage(data: data) {
                image = trouve.carre ? brute : Self.pochette(brute, nom: trouve.nom)
                large = trouve.carre ? nil : Self.sansBandes(brute)
            }
            await MainActor.run {
                guard let self, self.adresseVisuel == trouve.url else { return }
                self.visuelEmission = image
                self.visuelLarge = large
                self.majInfos()
            }
        }
    }

    /// Vignette YouTube 4:3 (« hqdefault ») : on retire les bandes noires
    /// pour garder l'image 16:9 entiere.
    nonisolated private static func sansBandes(_ image: UIImage) -> UIImage {
        guard let cg = image.cgImage else { return image }
        let W = CGFloat(cg.width), H = CGFloat(cg.height)
        guard H > 0, abs(W / H - 4.0 / 3.0) < 0.03 else { return image }
        let hauteur = (W * 9 / 16).rounded()
        guard let coupe = cg.cropping(to: CGRect(x: 0, y: ((H - hauteur) / 2).rounded(), width: W, height: hauteur)) else { return image }
        return UIImage(cgImage: coupe)
    }

    /// Pochette carree sans rien couper (choix de Michael, 17/12) : l'image
    /// entiere sur un fond flou tire d'elle-meme, le nom de l'emission dessous.
    nonisolated private static func pochette(_ image: UIImage, nom: String, sous texteSous: String = "sur Tandem Radio") -> UIImage {
        // Carre rempli par la photo, recadre sur les visages, sans bandes ni
        // petit texte (Michael, 25/12). Visages trop ecartes pour un carre
        // (deux invites aux deux bords) : l'image entiere sur sa propre copie floue.
        let c: CGFloat = 1000
        guard var cg = image.cgImage else { return image }
        // Vignette YouTube « hqdefault » en 4:3 : bandes noires en haut et en bas.
        if abs(CGFloat(cg.width) / CGFloat(max(cg.height, 1)) - 4.0 / 3.0) < 0.03 {
            let W = CGFloat(cg.width), H = CGFloat(cg.height)
            let hauteur = (W * 9 / 16).rounded()
            if let coupe = cg.cropping(to: CGRect(x: 0, y: ((H - hauteur) / 2).rounded(), width: W, height: hauteur)) { cg = coupe }
        }
        let w = CGFloat(cg.width), h = CGFloat(cg.height)
        guard w > 0, h > 0 else { return image }
        let cote = min(w, h)
        // Visages (Vision : coordonnees 0-1, origine en bas a gauche).
        let requete = VNDetectFaceRectanglesRequest()
        // Le texte incruste dans la vignette (titre de l'episode) : on ne le
        // coupe jamais en deux (« AËL », « AÜM » vus en voiture, 27/12).
        let texte = VNDetectTextRectanglesRequest()
        try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([requete, texte])
        let blocsTexte: [(CGFloat, CGFloat)] = (texte.results ?? [])
            .map { $0.boundingBox }.filter { $0.height >= 0.03 }
            .map { ($0.minX * w, $0.maxX * w) }
        // Seulement des visages nets (pas un motif du decor ou du texte).
        var visages = (requete.results ?? []).filter { $0.confidence >= 0.7 }
            .map { $0.boundingBox }.filter { $0.width >= 0.07 }
        if let plusGrand = visages.map(\.width).max() { visages = visages.filter { $0.width >= plusGrand * 0.45 } }
        var centreX = w / 2, centreY = h / 2
        var entiere = false
        if !visages.isEmpty {
            let x0 = visages.map(\.minX).min()! * w, x1 = visages.map(\.maxX).max()! * w
            let y0 = (1 - visages.map(\.maxY).max()!) * h, y1 = (1 - visages.map(\.minY).min()!) * h
            if x1 - x0 <= cote * 0.9 && y1 - y0 <= cote * 0.9 {
                centreX = (x0 + x1) / 2
                centreY = (y0 + y1) / 2
            } else { entiere = true }
        }
        // Image en largeur : on glisse le carre pour laisser chaque mot entier,
        // dedans ou dehors, sans quitter les visages. Impossible : image entiere.
        if !entiere && w > h && !blocsTexte.isEmpty {
            var bas: CGFloat = 0, haut = w - cote
            if !visages.isEmpty {
                bas = max(bas, visages.map(\.maxX).max()! * w - cote)
                haut = min(haut, visages.map(\.minX).min()! * w)
            }
            let voulu = min(max(centreX - cote / 2, 0), w - cote)
            func coupe(_ x: CGFloat) -> Bool {
                blocsTexte.contains { a, b in x < b && x + cote > a && !(x <= a && x + cote >= b) }
            }
            var essais = [voulu]
            for (a, b) in blocsTexte { essais += [a, b, a - cote, b - cote] }
            let bons = essais.filter { $0 >= bas - 0.5 && $0 <= haut + 0.5 && !coupe($0) }
            if let x = bons.min(by: { abs($0 - voulu) < abs($1 - voulu) }) {
                centreX = x + cote / 2
            } else { entiere = true }
        }
        let photo = UIImage(cgImage: cg)
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: c, height: c), format: format).image { _ in
            if entiere {
                // Fond : la photo agrandie et floutee ; dessus, la photo entiere.
                if let ci = CIImage(image: photo) {
                    let k = c / min(w, h)
                    let floue = ci.transformed(by: CGAffineTransform(scaleX: k, y: k)).clampedToExtent()
                        .applyingGaussianBlur(sigma: 30).cropped(to: CGRect(x: 0, y: 0, width: w * k, height: h * k))
                    if let fond = CIContext().createCGImage(floue, from: floue.extent) {
                        let fw = w * k, fh = h * k
                        UIImage(cgImage: fond).draw(in: CGRect(x: (c - fw) / 2, y: (c - fh) / 2, width: fw, height: fh))
                    }
                }
                let ih = h * c / w
                photo.draw(in: CGRect(x: 0, y: (c - ih) / 2, width: c, height: ih))
            } else {
                let x = min(max(centreX - cote / 2, 0), w - cote)
                let y = min(max(centreY - cote / 2, 0), h - cote)
                let k = c / cote
                photo.draw(in: CGRect(x: -x * k, y: -y * k, width: w * k, height: h * k))
            }
        }
    }
}

/// Une emission a venir sur Tandem Radio.
struct ProgrammeRadio: Identifiable, Hashable {
    var id: String { "\(debut.timeIntervalSince1970)-\(emission)" }
    let emission: String
    let titre: String
    let debut: Date
}
