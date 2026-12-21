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
        private var sortieE: AVPlayerItemVideoOutput?     // images de l'eclaireur
        private weak var itemE: AVPlayerItem?
        private var sortieV: AVPlayerItemVideoOutput?     // images de la TV visible
        private weak var itemV: AVPlayerItem?
        private var minuteur: Timer?
        private let file = DispatchQueue(label: "hero.visages", qos: .utility)
        private var enCours = false

        private var mode: Mode = .recadre(0.5)      // derniere decision (cote eclaireur)
        private var affiche: Mode = .recadre(0.5)   // ce qu'on voit (cote visible)
        static let retard: Double = 3
        private var eclaireur: AVPlayer?
        private weak var itemVisibleSynchro: AVPlayerItem?
        private var horloge: Timer?
        /// L'image reste cachee jusqu'au premier cadrage (Michael, 20/12 :
        /// plus de mauvaise image qui se corrige a l'ouverture).
        private var pret = false
        private var premierePret: Date?
        private var candidat: Mode?
        private var confirmations = 0

        /// Build 28 (Michael, 21/12 : « on voit encore les sauts ») : le cadrage
        /// est maintenant attache au PLAN (la scene entre deux coupes).
        /// L'eclaireur repere chaque coupe, decide le cadrage du nouveau plan
        /// pendant les 3 s d'avance, et la TV visible applique ce cadrage au
        /// moment ou ELLE voit la meme coupe (reconnue a son empreinte
        /// d'image) : le changement tombe pile sur le changement de plan.
        struct Plan {
            let id: Int
            let empreinte: [UInt8]
            let debut: Date
            var mode: Mode?
            var vu = false
        }
        private var plans: [Plan] = []
        private var prochainId = 0
        private var empreinteE: [UInt8]?
        private var empreinteV: [UInt8]?
        /// Derniere image de l'eclaireur, a analyser, avec son plan.
        private var aAnalyser: (image: CVPixelBuffer, plan: Int)?
        /// Ecart reellement mesure entre l'eclaireur et l'image visible.
        private var retardMesure: Double = Vue.retard
        private var derniereCorrespondance = Date()
        /// Changements a l'interieur d'un plan (la personne bouge) : heure murale.
        private var file_: [(mur: Date, mode: Mode)] = []
        static let seuilCoupe = 22.0      // ecart moyen (0-255) entre deux images = coupe
        static let seuilPareil = 15.0     // ecart sous lequel deux images sont « la meme »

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
            minuteur = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.analyser() }
            horloge?.invalidate()
            horloge = Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { [weak self] _ in self?.battre() }
        }

        func arreter() {
            minuteur?.invalidate()
            minuteur = nil
            horloge?.invalidate()
            horloge = nil
            eclaireur?.pause()
            eclaireur = nil
        }

        // MARK: Decalage, plans et synchronisation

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
                empreinteE = nil
            }
            synchroniser(vis, e)
            guard actif else { return }
            echantillonnerEclaireur(e)
            echantillonnerVisible(vis)
            // Changements a l'interieur d'un plan, au retard mesure.
            while let premier = file_.first, Date() >= premier.mur {
                file_.removeFirst()
                montrer(premier.mode)
            }
            // Filets : rien d'analyse 6 s apres le debut, on montre l'image ;
            // plus aucune coupe reconnue depuis 20 s, on suit la decision.
            if !pret, let d = premierePret, Date().timeIntervalSince(d) > 6 { reveler() }
            if pret, Date().timeIntervalSince(derniereCorrespondance) > 20, affiche != mode {
                montrer(mode)
            }
        }

        private func montrer(_ m: Mode) {
            if m != affiche || !pret {
                affiche = m
                appliquer(anime: false)
            }
            reveler()
        }

        /// Recule l'image visible une fois, pour qu'elle ait 3 s de retard sur
        /// l'eclaireur. Plus de recalage ensuite (un recalage = un saut visible) :
        /// l'ecart reel est mesure aux coupes.
        private func synchroniser(_ vis: AVPlayer, _ e: AVPlayer) {
            guard let iv = vis.currentItem, let ie = e.currentItem,
                  iv.status == .readyToPlay, ie.status == .readyToPlay else { return }
            if premierePret == nil { premierePret = Date() }
            guard itemVisibleSynchro !== iv else { return }
            if let dv = iv.currentDate(), let de = ie.currentDate() {
                let ecart = de.timeIntervalSince(dv)
                vis.seek(to: iv.currentTime() - CMTime(seconds: Self.retard - ecart, preferredTimescale: 600),
                         toleranceBefore: .zero, toleranceAfter: .zero)
            } else {
                vis.seek(to: iv.currentTime() - CMTime(seconds: Self.retard, preferredTimescale: 600))
            }
            itemVisibleSynchro = iv
            empreinteV = nil
        }

        private func image(_ item: AVPlayerItem, eclaireur: Bool) -> CVPixelBuffer? {
            let s: AVPlayerItemVideoOutput
            if eclaireur, let x = sortieE, itemE === item { s = x }
            else if !eclaireur, let x = sortieV, itemV === item { s = x }
            else {
                s = AVPlayerItemVideoOutput(pixelBufferAttributes: [
                    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                ])
                item.add(s)
                if eclaireur { sortieE = s; itemE = item } else { sortieV = s; itemV = item }
            }
            let t = s.itemTime(forHostTime: CACurrentMediaTime())
            guard s.hasNewPixelBuffer(forItemTime: t) else { return nil }
            return s.copyPixelBuffer(forItemTime: t, itemTimeForDisplay: nil)
        }

        /// Cote eclaireur : chaque coupe ouvre un nouveau plan.
        private func echantillonnerEclaireur(_ e: AVPlayer) {
            guard let item = e.currentItem, item.status == .readyToPlay,
                  let pb = image(item, eclaireur: true) else { return }
            let emp = Self.empreinte(pb)
            if let avant = empreinteE, Self.ecart(avant, emp) < Self.seuilCoupe {
                // meme plan
            } else {
                plans.append(Plan(id: prochainId, empreinte: emp, debut: Date(), mode: nil))
                prochainId += 1
                if plans.count > 80 { plans.removeFirst(plans.count - 80) }
                candidat = nil
                confirmations = 0
            }
            empreinteE = emp
            if let p = plans.last { aAnalyser = (pb, p.id) }
        }

        /// Cote visible : a chaque coupe, on retrouve le plan correspondant et
        /// on applique son cadrage, pile sur la coupe.
        private func echantillonnerVisible(_ vis: AVPlayer) {
            guard let item = vis.currentItem, item.status == .readyToPlay,
                  let pb = image(item, eclaireur: false) else { return }
            let emp = Self.empreinte(pb)
            let coupe = empreinteV.map { Self.ecart($0, emp) >= Self.seuilCoupe } ?? true
            empreinteV = emp
            // A l'ouverture, on cherche aussi hors coupe : l'image visible
            // rejoint le premier plan vu par l'eclaireur au milieu d'une scene.
            guard coupe || !pret else { return }
            var meilleur: (i: Int, d: Double)?
            // A l'ouverture, seulement un plan deja cadre (l'image attend).
            for (i, p) in plans.enumerated() where !p.vu && (pret || p.mode != nil) {
                let d = Self.ecart(p.empreinte, emp)
                if d < Self.seuilPareil, d < (meilleur?.d ?? .infinity) { meilleur = (i, d) }
            }
            guard let m = meilleur else { return }
            for i in 0...m.i { plans[i].vu = true }
            let p = plans[m.i]
            let mesure = Date().timeIntervalSince(p.debut)
            if mesure > 0.5, mesure < 10 { retardMesure = retardMesure * 0.5 + mesure * 0.5 }
            derniereCorrespondance = Date()
            file_.removeAll()
            if let mp = p.mode { montrer(mp) }
        }

        /// Empreinte d'une image : 24 x 14 points de luminance (moyenne 3 x 3).
        static func empreinte(_ pb: CVPixelBuffer) -> [UInt8] {
            CVPixelBufferLockBaseAddress(pb, .readOnly)
            defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
            guard let base = CVPixelBufferGetBaseAddress(pb) else { return [] }
            let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb)
            let ligne = CVPixelBufferGetBytesPerRow(pb)
            guard w > 8, h > 8 else { return [] }
            let px = base.assumingMemoryBound(to: UInt8.self)
            let nx = 24, ny = 14
            var res = [UInt8]()
            res.reserveCapacity(nx * ny)
            for j in 0..<ny {
                for i in 0..<nx {
                    let cx = (2 * i + 1) * w / (2 * nx), cy = (2 * j + 1) * h / (2 * ny)
                    var tot = 0
                    for dy in -1...1 {
                        for dx in -1...1 {
                            let x = min(w - 1, max(0, cx + dx * 2)), y = min(h - 1, max(0, cy + dy * 2))
                            let o = y * ligne + x * 4          // BGRA
                            tot += (Int(px[o]) + 2 * Int(px[o + 1]) + Int(px[o + 2])) / 4
                        }
                    }
                    res.append(UInt8(tot / 9))
                }
            }
            return res
        }

        /// Ecart moyen (0-255) entre deux empreintes.
        static func ecart(_ a: [UInt8], _ b: [UInt8]) -> Double {
            guard a.count == b.count, !a.isEmpty else { return 255 }
            var t = 0
            for k in 0..<a.count { t += abs(Int(a[k]) - Int(b[k])) }
            return Double(t) / Double(a.count)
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
            guard !enCours, window != nil, let a = aAnalyser else { return }
            aAnalyser = nil
            let image = a.image, plan = a.plan
            enCours = true
            let part = partVisible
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
                    self.proposer(voulu, plan: plan)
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

        /// Une analyse de l'eclaireur, pour un plan donne.
        private func proposer(_ trouve: Mode?, plan id: Int) {
            guard let i = plans.firstIndex(where: { $0.id == id }) else { return }
            // Sans visage : on garde le cadrage ; au bout de 10 s, on recentre.
            // Le plan large est reserve aux galeries Zoom (Michael, 20/12).
            if trouve == nil { sansVisage += 1 } else { sansVisage = 0 }
            guard let voulu = trouve ?? (sansVisage >= 40 ? .recadre(0.5) : nil) else { return }
            let nouveauPlan = plans[i].mode == nil
            let base = plans[i].mode ?? mode
            var retenu: Mode?
            switch (base, voulu) {
            case (.flou, .flou):
                candidat = nil
                if nouveauPlan { retenu = .flou }
            case (.recadre(let a), .recadre(let b)):
                candidat = nil
                // Nouveau plan : on cadre exactement ; dans un plan, on ne suit
                // que les vrais deplacements.
                if nouveauPlan || abs(a - b) > 0.06 { retenu = voulu }
            default:
                if let c = candidat, Self.memeGenre(c, voulu) { confirmations += 1 }
                else { candidat = voulu; confirmations = 1 }
                // Vers le plan large : 2 analyses (0,5 s) ; l'avance de 3 s suffit.
                if confirmations >= (voulu == .flou ? 2 : 1) { retenu = voulu; candidat = nil }
            }
            guard let r = retenu else { return }
            plans[i].mode = r
            mode = r
            if plans[i].vu {
                // La TV visible a deja passe la coupe : changement dans le plan,
                // au retard mesure (rare : quelqu'un se deplace).
                file_.append((Date().addingTimeInterval(retardMesure), r))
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
