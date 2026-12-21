import AVFoundation
import SwiftUI
import UIKit
import Vision

/// La TV du haut de l'accueil (Michael, 20/12) : un melange des deux idees.
/// - Une ou deux personnes proches : l'image remplit le cadre (effet Netflix),
///   recadree sur les visages detectes.
/// - Plan large, plusieurs personnes eloignees (duplex Zoom...) ou aucun
///   visage : la video entiere en 16:9, posee sur une copie floue d'elle-meme.
/// Decalage (Michael, 20/12) : un second lecteur invisible, « l'eclaireur »,
/// lit le direct 3 s en avance et y cherche les visages (Vision). L'image
/// visible a 3 s de retard et recoit chaque cadrage au moment exact de la
/// scene : plus aucun « saut » de correction a l'ecran.
struct HeroVideo: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> Vue {
        let v = Vue()
        v.brancher(player)
        return v
    }

    func updateUIView(_ v: Vue, context: Context) {
        if v.player !== player { v.brancher(player) }
    }

    static func dismantleUIView(_ v: Vue, coordinator: ()) { v.arreter() }

    final class Vue: UIView {
        enum Mode: Equatable { case recadre(Double), flou }   // centre horizontal des visages (0...1)

        private(set) var player: AVPlayer?
        private let fond = AVPlayerLayer()          // copie floue, remplit tout
        private let flouVue = UIVisualEffectView(effect: UIBlurEffect(style: .dark))
        private let voile = UIView()
        private let devant = AVPlayerLayer()        // l'image nette
        private let masque = CAGradientLayer()      // bords haut/bas adoucis en mode flou
        private var sortie: AVPlayerItemVideoOutput?
        private weak var itemSuivi: AVPlayerItem?
        private var minuteur: Timer?
        private let file = DispatchQueue(label: "hero.visages", qos: .utility)
        private var enCours = false

        private var mode: Mode = .recadre(0.5)      // decision (cote eclaireur)
        private var affiche: Mode = .recadre(0.5)   // ce qu'on voit (cote visible)
        static let retard: Double = 3
        private var eclaireur: AVPlayer?
        private weak var itemVisibleSynchro: AVPlayerItem?
        private var derniereSynchro = Date.distantPast
        /// Cadrages en attente : (date du programme, heure murale, mode).
        private var file_: [(programme: Date?, mur: Date, mode: Mode)] = []
        private var horloge: Timer?
        /// L'image reste cachee jusqu'au premier cadrage (Michael, 20/12 :
        /// plus de mauvaise image qui se corrige a l'ouverture).
        private var pret = false
        private var premierePret: Date?
        private var candidat: Mode?
        private var confirmations = 0

        override init(frame: CGRect) {
            super.init(frame: frame)
            backgroundColor = .black
            clipsToBounds = true
            fond.videoGravity = .resizeAspectFill
            layer.addSublayer(fond)
            flouVue.alpha = 0
            addSubview(flouVue)
            voile.backgroundColor = UIColor.black.withAlphaComponent(0.15)
            voile.alpha = 0
            addSubview(voile)
            devant.videoGravity = .resizeAspectFill
            devant.opacity = 0
            fond.opacity = 0
            layer.addSublayer(devant)
            masque.colors = [UIColor.clear.cgColor, UIColor.black.cgColor, UIColor.black.cgColor, UIColor.clear.cgColor]
            masque.locations = [0, 0.08, 0.92, 1]
        }

        required init?(coder: NSCoder) { fatalError() }

        func brancher(_ p: AVPlayer) {
            player = p
            fond.player = p
            devant.player = p
            // L'eclaireur : meme flux, muet, jamais affiche.
            if eclaireur == nil, let url = (p.currentItem?.asset as? AVURLAsset)?.url {
                let e = AVPlayer(url: url)
                e.isMuted = true
                e.play()
                eclaireur = e
            }
            minuteur?.invalidate()
            minuteur = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.analyser() }
            horloge?.invalidate()
            horloge = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.battre() }
        }

        func arreter() {
            minuteur?.invalidate()
            minuteur = nil
            horloge?.invalidate()
            horloge = nil
            eclaireur?.pause()
            eclaireur = nil
        }

        // MARK: Decalage et synchronisation

        /// Toutes les 0,1 s : garder l'image visible 3 s derriere l'eclaireur,
        /// et appliquer les cadrages dont le moment est venu.
        private func battre() {
            guard let vis = player, let e = eclaireur else { return }
            // L'eclaireur suit la lecture visible (pause, page quittee).
            let actif = window != nil && vis.timeControlStatus != .paused
            if actif, e.timeControlStatus == .paused { e.play() }
            if !actif, e.timeControlStatus != .paused { e.pause() }
            // Flux tombe cote eclaireur : on le relance.
            if e.currentItem?.status == .failed, let url = (vis.currentItem?.asset as? AVURLAsset)?.url {
                e.replaceCurrentItem(with: AVPlayerItem(url: url))
                e.play()
            }
            synchroniser(vis, e)
            // Cadrages arrives a echeance.
            let dateVisible = vis.currentItem?.currentDate()
            while let premier = file_.first {
                let du: Bool
                if let pr = premier.programme, let dv = dateVisible { du = dv >= pr }
                else { du = Date() >= premier.mur.addingTimeInterval(Self.retard) }
                guard du else { break }
                file_.removeFirst()
                if premier.mode != affiche || !pret {
                    affiche = premier.mode
                    appliquer(anime: false)
                }
                reveler()
            }
            // Filet : rien d'analyse 6 s apres le debut, on montre l'image.
            if !pret, let d = premierePret, Date().timeIntervalSince(d) > 6 { reveler() }
        }

        /// Recule l'image visible pour qu'elle ait 3 s de retard sur l'eclaireur.
        private func synchroniser(_ vis: AVPlayer, _ e: AVPlayer) {
            guard let iv = vis.currentItem, let ie = e.currentItem,
                  iv.status == .readyToPlay, ie.status == .readyToPlay else { return }
            if premierePret == nil { premierePret = Date() }
            let nouveau = itemVisibleSynchro !== iv
            if let dv = iv.currentDate(), let de = ie.currentDate() {
                // Avec les dates du programme : on mesure l'ecart exact.
                let ecart = de.timeIntervalSince(dv)
                guard abs(ecart - Self.retard) > 0.8,
                      nouveau || Date().timeIntervalSince(derniereSynchro) > 10 else { return }
                let cible = iv.currentTime() - CMTime(seconds: Self.retard - ecart, preferredTimescale: 600)
                vis.seek(to: cible, toleranceBefore: .zero, toleranceAfter: .zero)
            } else {
                // Sans dates : les deux lecteurs demarrent ensemble, on recule une fois.
                guard nouveau else { return }
                vis.seek(to: iv.currentTime() - CMTime(seconds: Self.retard, preferredTimescale: 600))
            }
            itemVisibleSynchro = iv
            derniereSynchro = Date()
        }

        private func planifier(_ m: Mode, programme: Date?) {
            file_.append((programme, Date(), m))
            if file_.count > 50 { file_.removeFirst(file_.count - 50) }
        }

        override func layoutSubviews() {
            super.layoutSubviews()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            fond.frame = bounds
            flouVue.frame = bounds
            voile.frame = bounds
            appliquer(anime: false)
            CATransaction.commit()
        }

        // MARK: Mise en page selon le mode

        /// Largeur de la video (en part de sa largeur totale) visible quand
        /// elle remplit le cadre.
        private var partVisible: Double {
            guard bounds.height > 0 else { return 1 }
            return min(1, Double(bounds.width / bounds.height) / Double(format))
        }

        /// Largeur/hauteur reelle de l'image (16:9 par defaut).
        private var format: CGFloat {
            let t = player?.currentItem?.presentationSize ?? .zero
            return t.width > 0 && t.height > 0 ? t.width / t.height : 16 / 9
        }

        private func appliquer(anime: Bool) {
            let W = bounds.width, H = bounds.height
            guard W > 0, H > 0 else { return }
            let cadre: CGRect
            let flou: Bool
            switch affiche {
            case .recadre(let cx):
                // Hauteur pleine ; on decale pour mettre les visages au centre.
                let largeur = H * format
                var x = W / 2 - CGFloat(cx) * largeur
                x = min(0, max(W - largeur, x))
                cadre = CGRect(x: x, y: 0, width: largeur, height: H)
                flou = false
            case .flou:
                // Video entiere, un peu au-dessus du milieu (le titre est en bas).
                let h = W / format
                cadre = CGRect(x: 0, y: max(0, H * 0.42 - h / 2), width: W, height: h)
                flou = true
            }
            let bloc = {
                self.flouVue.alpha = flou ? 1 : 0
                self.voile.alpha = flou ? 1 : 0
            }
            CATransaction.begin()
            CATransaction.setAnimationDuration(anime ? 0.8 : 0)
            CATransaction.setDisableActions(!anime)
            CATransaction.setAnimationTimingFunction(CAMediaTimingFunction(name: .easeInEaseOut))
            devant.frame = cadre
            masque.frame = CGRect(origin: .zero, size: cadre.size)
            devant.mask = flou ? masque : nil
            CATransaction.commit()
            if anime { UIView.animate(withDuration: 0.8, animations: bloc) } else { bloc() }
        }

        // MARK: Detection des visages

        private func sortiePour(_ item: AVPlayerItem) -> AVPlayerItemVideoOutput {
            if let s = sortie, itemSuivi === item { return s }
            let s = AVPlayerItemVideoOutput(pixelBufferAttributes: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            ])
            item.add(s)
            sortie = s
            itemSuivi = item
            return s
        }

        /// Fait apparaitre l'image, en fondu court.
        private func reveler() {
            guard !pret else { return }
            pret = true
            for c in [devant, fond] {
                let a = CABasicAnimation(keyPath: "opacity")
                a.fromValue = 0; a.toValue = 1; a.duration = 0.35
                c.add(a, forKey: "apparition")
                c.opacity = 1
            }
        }

        private func analyser() {
            guard !enCours, window != nil, let item = eclaireur?.currentItem,
                  item.status == .readyToPlay else { return }
            let s = sortiePour(item)
            let t = item.currentTime()
            guard s.hasNewPixelBuffer(forItemTime: t),
                  let image = s.copyPixelBuffer(forItemTime: t, itemTimeForDisplay: nil) else { return }
            enCours = true
            let part = partVisible
            let programme = item.currentDate()
            file.async { [weak self] in
                let req = VNDetectFaceRectanglesRequest()
                try? VNImageRequestHandler(cvPixelBuffer: image, orientation: .up, options: [:]).perform([req])
                // On ignore les tout petits visages (public, photos au mur, et
                // les visages dessines des logos d'emission, ex. Tel Aviv-New
                // York) : seuls comptent ceux d'au moins 45 % du plus grand.
                let tous = (req.results ?? []).map(\.boundingBox).filter { $0.width > 0.035 }
                let grand = tous.map(\.width).max() ?? 0
                let visages = tous.filter { $0.width >= grand * 0.45 }
                let voulu = Self.decider(visages, partVisible: part)
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.enCours = false
                    self.proposer(voulu, programme: programme)
                }
            }
        }

        /// Recadrer si les visages tiennent dans la partie visible ; sinon
        /// (plusieurs personnes ecartees, duplex) : la video entiere.
        /// Aucun visage (tete baissee, plan de coupe) : nil = on ne change rien.
        static func decider(_ visages: [CGRect], partVisible: Double) -> Mode? {
            guard !visages.isEmpty else { return nil }
            let gauche = Double(visages.map(\.minX).min() ?? 0)
            let droite = Double(visages.map(\.maxX).max() ?? 1)
            let largeur = droite - gauche
            // Une seule personne : on recadre des que son visage tient.
            // Plusieurs : il faut qu'elles tiennent toutes, avec un peu d'air.
            let place = visages.count == 1 ? partVisible * 0.95 : partVisible * 0.85
            guard largeur <= place else { return .flou }
            return .recadre((gauche + droite) / 2)
        }

        private var sansVisage = 0

        private var premiereDecision = true

        private func proposer(_ trouve: Mode?, programme: Date?) {
            // Premier cadrage : pris tel quel (l'image attend ce moment pour apparaitre).
            if premiereDecision {
                premiereDecision = false
                if let trouve { mode = trouve }
                planifier(mode, programme: programme)
                return
            }
            // Sans visage : on garde le cadrage ; au bout de 10 s, on recentre.
            // Le plan large est reserve aux galeries Zoom (Michael, 20/12).
            guard let voulu = trouve ?? (sansVisage >= 20 ? .recadre(0.5) : nil) else {
                sansVisage += 1
                return
            }
            if trouve != nil { sansVisage = 0 }
            // Meme mode : on ne suit les visages que s'ils ont vraiment bouge.
            switch (mode, voulu) {
            case (.flou, .flou):
                candidat = nil; return
            case (.recadre(let a), .recadre(let b)):
                candidat = nil
                if abs(a - b) > 0.06 { mode = voulu; planifier(voulu, programme: programme) }
                return
            default: break
            }
            if let c = candidat, Self.memeGenre(c, voulu) {
                confirmations += 1
            } else {
                candidat = voulu
                confirmations = 1
            }
            // Vers le plan large : 3 analyses ; bascule directe, sans zoom.
            if confirmations >= (voulu == .flou ? 3 : 1) {
                mode = voulu
                candidat = nil
                planifier(voulu, programme: programme)
            }
        }

        private static func memeGenre(_ a: Mode, _ b: Mode) -> Bool {
            switch (a, b) {
            case (.flou, .flou), (.recadre, .recadre): return true
            default: return false
            }
        }
    }
}
