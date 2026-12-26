import AVFoundation
import SwiftUI
import UIKit
import Vision

/// La TV du haut de l'accueil (Michael, 20/12) : un melange des deux idees.
/// - Une ou deux personnes proches : l'image remplit le cadre (effet Netflix),
///   recadree sur les visages detectes.
/// - Galerie Zoom (plusieurs personnes ecartees) : la video entiere en 16:9,
///   posee sur une copie floue d'elle-meme.
///
/// Build 30 (Michael, 22/12 : « encore des sursauts et des mauvais cadrages ») :
/// plus de second lecteur. Chaque image du direct est retenue 1,5 s (build 31 ; 0,8 s au build 30) en memoire
/// avant d'etre montree. Pendant ce temps on repere les coupes image par image
/// et on cherche les visages sur la vraie image (pleine qualite) : quand une
/// image s'affiche, son cadrage est deja connu. Le recadrage tombe donc
/// exactement sur la coupe, jamais apres.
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

        /// Retard d'affichage : le temps de decider le cadrage d'un nouveau plan.
        static let retard: CFTimeInterval = 1.5
        static let seuilCoupe = 22.0      // ecart moyen (0-255) entre deux images = coupe

        private(set) var player: AVPlayer?
        /// Lecture directe : garde la qualite adaptee a la taille de l'ecran,
        /// et sert d'image quand le son est active (pas de decalage son/image).
        private let direct = AVPlayerLayer()
        private let fond = AVSampleBufferDisplayLayer()    // copie floue, remplit tout
        private let flouVue = UIVisualEffectView(effect: UIBlurEffect(style: .dark))
        private let voile = UIView()
        private let devant = AVSampleBufferDisplayLayer()  // l'image nette, en retard
        private let masque = CAGradientLayer()             // bords haut/bas adoucis en mode flou

        private var sortie: AVPlayerItemVideoOutput?
        private weak var itemSuivi: AVPlayerItem?
        private var lien: CADisplayLink?
        private let file = DispatchQueue(label: "hero.visages", qos: .userInitiated)
        private var enCours = false
        private var pret = false
        private var debut: CFTimeInterval?

        /// Une image retenue, avec son plan et son numero.
        private struct Retenue { let pb: CVPixelBuffer; let recue: CFTimeInterval; let plan: Int; let n: Int }
        private var tampon: [Retenue] = []
        private var numero = 0
        private var empreintePrec: [UInt8]?
        private var dernierAnalyse: CFTimeInterval = 0

        /// Cadrages de chaque plan : a partir de quelle image chacun vaut.
        private var cadrages: [Int: [(depuis: Int, mode: Mode)]] = [:]
        private var planCourant = 0
        private var dernierPlanMontre = -1
        private var affiche: Mode = .recadre(0.5)
        private var derniere: Mode = .recadre(0.5)   // derniere decision connue
        private var candidat: Mode?
        private var confirmations = 0
        private var sansVisage = 0
        /// Plans dont le cadrage vient d'une vraie analyse (visages trouves).
        private var decides = Set<Int>()

        override init(frame: CGRect) {
            super.init(frame: frame)
            backgroundColor = .black
            clipsToBounds = true
            direct.videoGravity = .resizeAspectFill
            layer.addSublayer(direct)
            fond.videoGravity = .resizeAspectFill
            layer.addSublayer(fond)
            flouVue.alpha = 0
            addSubview(flouVue)
            voile.backgroundColor = UIColor.black.withAlphaComponent(0.15)
            voile.alpha = 0
            addSubview(voile)
            devant.videoGravity = .resizeAspectFill
            layer.addSublayer(devant)
            for c in [direct, fond, devant] as [CALayer] { c.opacity = 0 }
            masque.colors = [UIColor.clear.cgColor, UIColor.black.cgColor, UIColor.black.cgColor, UIColor.clear.cgColor]
            masque.locations = [0, 0.08, 0.92, 1]
        }

        required init?(coder: NSCoder) { fatalError() }

        func brancher(_ p: AVPlayer) {
            player = p
            direct.player = p
            tampon.removeAll()
            lien?.invalidate()
            let l = CADisplayLink(target: self, selector: #selector(rafraichir(_:)))
            l.add(to: .main, forMode: .common)
            lien = l
        }

        func arreter() {
            lien?.invalidate()
            lien = nil
            tampon.removeAll()
        }

        override func layoutSubviews() {
            super.layoutSubviews()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            fond.frame = bounds
            flouVue.frame = bounds
            voile.frame = bounds
            appliquer()
            CATransaction.commit()
        }

        // MARK: Images

        private func sortiePour(_ item: AVPlayerItem) -> AVPlayerItemVideoOutput {
            if let s = sortie, itemSuivi === item { return s }
            let s = AVPlayerItemVideoOutput(pixelBufferAttributes: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange,
                kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
                // 1280 x 720 : net a l'ecran, et 1,5 s d'images tiennent en ~60 Mo.
                kCVPixelBufferWidthKey as String: 1280,
                kCVPixelBufferHeightKey as String: 720,
            ])
            item.add(s)
            sortie = s
            itemSuivi = item
            tampon.removeAll()
            empreintePrec = nil
            return s
        }

        /// A chaque rafraichissement de l'ecran : prendre la nouvelle image du
        /// direct, la ranger, et montrer celle qui a 1,5 s.
        @objc private func rafraichir(_ l: CADisplayLink) {
            guard let p = player, let item = p.currentItem, item.status == .readyToPlay, window != nil else { return }
            #if targetEnvironment(simulator)
            // Simulateur (captures du Mac GitHub) : sans puce video, retenir
            // les images bloquait l'ecran. Image directe, centree.
            if !pret { reveler() }
            direct.opacity = 1
            devant.isHidden = true
            fond.isHidden = true
            return
            #endif
            let maintenant = CACurrentMediaTime()
            let s = sortiePour(item)
            let t = s.itemTime(forHostTime: maintenant)
            if s.hasNewPixelBuffer(forItemTime: t),
               let pb = s.copyPixelBuffer(forItemTime: t, itemTimeForDisplay: nil) {
                recevoir(pb, maintenant)
            }
            // Son active : l'image directe, pour que les levres suivent le son.
            let avecSon = !p.isMuted
            direct.opacity = pret && avecSon ? 1 : 0
            devant.isHidden = avecSon
            fond.isHidden = avecSon
            // L'image dont le moment est venu.
            var aMontrer: Retenue?
            while let premiere = tampon.first, maintenant - premiere.recue >= Self.retard {
                aMontrer = tampon.removeFirst()
            }
            if let im = aMontrer { montrer(im) }
            // Filet : rien de decide 3 s apres le debut, on montre quand meme.
            if debut == nil { debut = maintenant }
            if !pret, let d = debut, maintenant - d > 3 { reveler() }
        }

        private func recevoir(_ pb: CVPixelBuffer, _ quand: CFTimeInterval) {
            numero += 1
            let emp = Self.empreinte(pb)
            let coupe = empreintePrec.map { Self.ecart($0, emp) >= Self.seuilCoupe } ?? true
            empreintePrec = emp
            if coupe {
                planCourant += 1
                candidat = nil
                confirmations = 0
                if cadrages.count > 200 {
                    let limite = planCourant - 100
                    cadrages = cadrages.filter { $0.key > limite }
                }
            }
            tampon.append(Retenue(pb: pb, recue: quand, plan: planCourant, n: numero))
            if tampon.count > 120 { tampon.removeFirst(tampon.count - 120) }
            // Analyse : tout de suite sur la premiere image d'un plan, puis
            // regulierement.
            // Plan pas encore cadre : on reessaie a chaque image possible.
            #if targetEnvironment(simulator)
            let intervalle = 0.6   // le simulateur n'a pas de puce neuronale
            #else
            // Mode economie d'energie ou iPhone chaud : analyses espacees
            // (les coupes restent analysees tout de suite).
            let info = ProcessInfo.processInfo
            let menage = info.isLowPowerModeEnabled || info.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
            let intervalle = menage ? 1.0 : (decides.contains(planCourant) ? 0.3 : 0.12)
            #endif
            if coupe || quand - dernierAnalyse >= intervalle {
                analyser(pb, plan: planCourant, n: numero, quand: quand, prioritaire: coupe)
            }
        }

        private func montrer(_ im: Retenue) {
            dernierPlanMontre = im.plan
            // Le cadrage valable pour cette image, decide avant qu'elle s'affiche.
            let liste = cadrages[im.plan] ?? []
            let m = (liste.last(where: { $0.depuis <= im.n }) ?? liste.first)?.mode
            if let m, m != affiche {
                affiche = m
                appliquer()
            }
            if m != nil { reveler() }
            guard pret, let sb = Self.echantillon(im.pb) else { return }
            if devant.status == .failed { devant.flush() }
            if fond.status == .failed { fond.flush() }
            devant.enqueue(sb)
            fond.enqueue(sb)
        }

        /// Fait apparaitre l'image, en fondu court.
        private func reveler() {
            guard !pret else { return }
            pret = true
            for c in [devant, fond] as [CALayer] {
                let a = CABasicAnimation(keyPath: "opacity")
                a.fromValue = 0; a.toValue = 1; a.duration = 0.35
                c.add(a, forKey: "apparition")
                c.opacity = 1
            }
        }

        static func echantillon(_ pb: CVPixelBuffer) -> CMSampleBuffer? {
            var desc: CMVideoFormatDescription?
            CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: pb, formatDescriptionOut: &desc)
            guard let desc else { return nil }
            var temps = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: .zero, decodeTimeStamp: .invalid)
            var sb: CMSampleBuffer?
            CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: pb, formatDescription: desc,
                                                     sampleTiming: &temps, sampleBufferOut: &sb)
            guard let sb else { return nil }
            if let pieces = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: true),
               CFArrayGetCount(pieces) > 0 {
                let d = unsafeBitCast(CFArrayGetValueAtIndex(pieces, 0), to: CFMutableDictionary.self)
                CFDictionarySetValue(d, Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(),
                                     Unmanaged.passUnretained(kCFBooleanTrue).toOpaque())
            }
            return sb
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

        private func appliquer() {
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
            // Bascule directe, sans zoom (Michael, 20/12).
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            devant.frame = cadre
            direct.frame = cadre
            masque.frame = CGRect(origin: .zero, size: cadre.size)
            devant.mask = flou ? masque : nil
            CATransaction.commit()
            flouVue.alpha = flou ? 1 : 0
            voile.alpha = flou ? 1 : 0
        }

        // MARK: Detection des visages

        private var enAttente: (pb: CVPixelBuffer, plan: Int, n: Int, quand: CFTimeInterval)?

        private func analyser(_ pb: CVPixelBuffer, plan: Int, n: Int, quand: CFTimeInterval, prioritaire: Bool) {
            guard !enCours else {
                // Une coupe pendant une analyse : on la garde pour juste apres.
                if prioritaire { enAttente = (pb, plan, n, quand) }
                return
            }
            enCours = true
            dernierAnalyse = quand
            let part = partVisible
            file.async { [weak self] in
                let (voulu, etendue) = Self.chercher(pb, partVisible: part)
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.enCours = false
                    self.proposer(voulu, etendue: etendue, plan: plan, n: n)
                    if let a = self.enAttente {
                        self.enAttente = nil
                        self.analyser(a.pb, plan: a.plan, n: a.n, quand: a.quand, prioritaire: false)
                    }
                }
            }
        }

        /// Le cadrage voulu, et l'etendue horizontale des visages (gauche, droite).
        static func chercher(_ pb: CVPixelBuffer, partVisible: Double) -> (Mode?, (Double, Double)?) {
            let req = VNDetectFaceRectanglesRequest()
            let gestion = VNImageRequestHandler(cvPixelBuffer: pb, orientation: .up, options: [:])
            try? gestion.perform([req])
            // On ignore les tout petits visages (public, photos au mur, et
            // les visages dessines des logos d'emission, ex. Tel Aviv-New
            // York) : seuls comptent ceux d'au moins 45 % du plus grand.
            let tous = (req.results ?? []).map(\.boundingBox).filter { $0.width > 0.03 }
            let grand = tous.map(\.width).max() ?? 0
            var visages = tous.filter { $0.width >= grand * 0.45 }
            // Visage manque (webcam floue, profil) : on se sert des bustes,
            // reduits a leur milieu.
            // (Les bustes ne sont cherches que si moins de 2 visages : moins de calcul.)
            var bustes: [CGRect] = []
            if visages.count < 2 {
                let corps = VNDetectHumanRectanglesRequest()
                corps.upperBodyOnly = true
                try? gestion.perform([corps])
                bustes = (corps.results ?? []).map(\.boundingBox).filter { $0.width > 0.08 && $0.height > 0.2 }
            }
            if bustes.count > visages.count {
                visages = bustes.map { b in
                    CGRect(x: b.midX - b.width * 0.2, y: b.minY, width: b.width * 0.4, height: b.height)
                }
            }
            let etendue = visages.isEmpty ? nil
                : (Double(visages.map(\.minX).min() ?? 0), Double(visages.map(\.maxX).max() ?? 1))
            return (decider(visages, partVisible: partVisible), etendue)
        }

        /// Recadrer si les visages tiennent dans la partie visible ; sinon
        /// (plusieurs personnes ecartees, galerie Zoom) : la video entiere.
        /// Aucun visage (tete baissee, plan de coupe) : nil = on ne change rien.
        static func decider(_ visages: [CGRect], partVisible: Double) -> Mode? {
            guard !visages.isEmpty else { return nil }
            let gauche = Double(visages.map(\.minX).min() ?? 0)
            let droite = Double(visages.map(\.maxX).max() ?? 1)
            let largeur = droite - gauche
            // Une seule personne : on recadre des que son visage tient.
            // Plusieurs : il faut qu'elles tiennent toutes, avec de l'air.
            let place = visages.count == 1 ? partVisible * 0.95 : partVisible * 0.8
            guard largeur <= place else { return .flou }
            return .recadre((gauche + droite) / 2)
        }

        /// Une analyse, pour l'image n du plan donne.
        /// Les visages tiennent-ils, avec de la marge, dans le cadre centre sur c ?
        private func tient(_ c: Double, _ e: (Double, Double)) -> Bool {
            let part = partVisible
            let lo = min(max(c - part / 2, 0), max(0, 1 - part))
            let marge = part * 0.06
            return e.0 >= lo + marge && e.1 <= lo + part - marge
        }

        private func proposer(_ trouve: Mode?, etendue: (Double, Double)?, plan: Int, n: Int) {
            if trouve == nil { sansVisage += 1 } else { sansVisage = 0 }
            let liste = cadrages[plan] ?? []
            // Aucune image du plan n'est encore a l'ecran : le cadrage vaut
            // pour tout le plan, des sa premiere image (correction « en amont »).
            let pasEncoreMontre = plan > dernierPlanMontre
            // Sans visage : on garde le cadrage ; au bout de 10 s, on recentre,
            // mais seulement sur un plan pas encore affiche (jamais en cours de plan).
            guard let voulu = trouve ?? (sansVisage >= 50 && pasEncoreMontre ? .recadre(0.5) : nil) else {
                if liste.isEmpty { cadrages[plan] = [(0, derniere)] }
                return
            }
            let base = liste.last?.mode ?? derniere
            var retenu: Mode?
            // Build 32 (Michael, 24/12 : « encore de temps en temps un leger
            // sursaut ») : tant que les visages tiennent bien dans le cadre
            // actuel, on ne bouge pas, ni a une coupe ni dans un plan. Les
            // petits recentrages etaient les derniers sursauts.
            if case .recadre(let c) = base, case .recadre = voulu, let e = etendue, tient(c, e) {
                if !decides.contains(plan) { retenu = base } else { candidat = nil }
            } else if !decides.contains(plan) {
                // Premiere vraie analyse du plan : cadrage exact.
                retenu = voulu
            } else {
                switch (base, voulu) {
                case (.flou, .flou):
                    candidat = nil
                case (.recadre(let a), .recadre(let b)):
                    candidat = nil
                    // Dans un plan, on ne suit que les vrais deplacements.
                    if abs(a - b) > 0.08 { retenu = voulu }
                default:
                    if let c = candidat, Self.memeGenre(c, voulu) { confirmations += 1 }
                    else { candidat = voulu; confirmations = 1 }
                    if confirmations >= 2 { retenu = voulu; candidat = nil }
                }
            }
            guard let r = retenu else { return }
            decides.insert(plan)
            if decides.count > 300 { decides = decides.filter { $0 > plan - 100 } }
            derniere = r
            cadrages[plan] = pasEncoreMontre ? [(0, r)] : liste + [(n, r)]
        }

        private static func memeGenre(_ a: Mode, _ b: Mode) -> Bool {
            switch (a, b) {
            case (.flou, .flou), (.recadre, .recadre): return true
            default: return false
            }
        }

        // MARK: Empreinte (reperage des coupes)

        /// Empreinte d'une image : 24 x 14 points de luminance (plan Y), moyenne 3 x 3.
        static func empreinte(_ pb: CVPixelBuffer) -> [UInt8] {
            CVPixelBufferLockBaseAddress(pb, .readOnly)
            defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
            guard CVPixelBufferGetPlaneCount(pb) > 0,
                  let base = CVPixelBufferGetBaseAddressOfPlane(pb, 0) else { return [] }
            let w = CVPixelBufferGetWidthOfPlane(pb, 0), h = CVPixelBufferGetHeightOfPlane(pb, 0)
            let ligne = CVPixelBufferGetBytesPerRowOfPlane(pb, 0)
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
                            tot += Int(px[y * ligne + x])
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
    }
}
