import CarPlay
import Combine
import UIKit

/// L'ecran de la voiture. Apple impose ses gabarits : une liste, et l'ecran
/// « A l'ecoute ». On y met le direct et les derniers Flash Info.
@MainActor
final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
    private var interface: CPInterfaceController?
    private var liste: CPListTemplate?
    private var pageFlash: CPListTemplate?
    private var pageSuite: CPListTemplate?
    private var abonnements = Set<AnyCancellable>()

    // Le systeme appelle toujours ces deux methodes sur le fil principal.
    nonisolated func templateApplicationScene(
        _ templateApplicationScene: CPTemplateApplicationScene,
        didConnect interfaceController: CPInterfaceController
    ) {
        MainActor.assumeIsolated { connecter(interfaceController) }
    }

    nonisolated func templateApplicationScene(
        _ templateApplicationScene: CPTemplateApplicationScene,
        didDisconnectInterfaceController interfaceController: CPInterfaceController
    ) {
        MainActor.assumeIsolated { deconnecter() }
    }

    /// Trois onglets en haut plutot qu'une page qui defile (Michael, 27/12) :
    /// Antenne, Flash Info, A suivre.
    private func connecter(_ interfaceController: CPInterfaceController) {
        interface = interfaceController
        let antenne = CPListTemplate(title: "Antenne", sections: sectionsAntenne())
        if #available(iOS 26.4, *) { antenne.listHeader = enTete() }
        antenne.tabTitle = "Antenne"
        antenne.tabImage = UIImage(systemName: "dot.radiowaves.left.and.right")
        let flash = CPListTemplate(title: "Flash Info", sections: sectionsFlash())
        if #available(iOS 26.4, *) { flash.listHeader = enTeteFlash() }
        flash.tabTitle = "Flash Info"
        flash.tabImage = UIImage(systemName: "bolt.fill")
        let suite = CPListTemplate(title: "Programme", sections: sectionsSuite())
        suite.tabTitle = "Programme"
        suite.tabImage = UIImage(systemName: "clock")
        suite.emptyViewTitleVariants = ["Programme bientôt disponible"]
        liste = antenne; pageFlash = flash; pageSuite = suite
        let onglets = CPTabBarTemplate(templates: [antenne, flash, suite])
        interfaceController.setRootTemplate(onglets, animated: false, completion: nil)

        // Le contenu arrive ou change : on redessine les pages.
        Contenu.shared.$flashs
            .combineLatest(LecteurAudio.shared.$source, LecteurAudio.shared.$enLecture)
            .combineLatest(LecteurAudio.shared.$visuelEmission, LecteurAudio.shared.$titreEnCours)
            .combineLatest(LecteurAudio.shared.$visuelTV, LecteurAudio.shared.$visuelFlash)
            .combineLatest(LecteurAudio.shared.$visuelLarge, LecteurAudio.shared.$aSuivre.map { $0?.emission })
            .combineLatest(LecteurAudio.shared.$programme)
            .debounce(for: .milliseconds(300), scheduler: RunLoop.main)
            .sink { [weak self] _ in self?.rafraichir() }
            .store(in: &abonnements)

        Task {
            await Contenu.shared.chargerSiBesoin()
            LecteurAudio.shared.chercherVisuelTV()
            LecteurAudio.shared.chercherVisuelFlash()
        }
    }

    private func deconnecter() {
        abonnements.removeAll()
        interface = nil
        liste = nil; pageFlash = nil; pageSuite = nil
    }

    private func rafraichir() {
        if #available(iOS 26.4, *) { liste?.listHeader = enTete() }
        liste?.updateSections(sectionsAntenne())
        if #available(iOS 26.4, *) { pageFlash?.listHeader = enTeteFlash() }
        pageFlash?.updateSections(sectionsFlash())
        pageSuite?.updateSections(sectionsSuite())
    }

    /// La radio en grand en haut de la liste (Michael, 25/12) : grande image,
    /// emission, sujet, bouton « Ecouter ». iOS 26.4 et plus ; avant, la
    /// radio reste une ligne de la liste.
    @available(iOS 26.4, *)
    private func enTete() -> CPListTemplateDetailsHeader {
        let lecteur = LecteurAudio.shared
        let m = lecteur.morceauxTitre
        let image = lecteur.visuelEmission ?? UIImage(named: "RadioPochette") ?? UIImage()
        let actif = lecteur.source == .direct && lecteur.enLecture
        let bouton = CPButton(image: UIImage(systemName: actif ? "pause.fill" : "play.fill") ?? UIImage()) { [weak self] _ in
            if actif { LecteurAudio.shared.pause() } else {
                LecteurAudio.shared.ecouterDirect()
                self?.montrerALEcoute()
            }
        }
        bouton.title = actif ? "Pause" : "Écouter"
        // Le sujet de l'episode en grand, l'emission dessous (Michael, 25/12 ;
        // rappele le 29/12, c'etait reste a l'envers).
        let enCours = !lecteur.titreEnCours.isEmpty
        let titre = enCours ? (m.sujet.isEmpty ? m.emission : m.sujet) : Contenu.shared.config.radio.nom
        let sujet = enCours ? (m.sujet.isEmpty ? "À l'antenne" : m.emission) : "À l'antenne"

        // iOS 27 : la vignette entiere, en largeur, sans mot coupe (27/12).
        var vignette = image
        if #available(iOS 27.0, *), let large = lecteur.visuelLarge, large.size.height > 0 {
            // Taille raisonnable : CarPlay l'ajuste lui-meme a l'ecran. (La
            // fonction d'Apple qui donne la taille exacte demande Xcode 27.)
            let k = large.size.width / large.size.height
            vignette = Self.reduire(large, a: CGSize(width: 400 * k, height: 400))
        }
        // « À suivre : 16h00 · Un jour une histoire », sous le sujet.
        var lignes: [NSAttributedString] = []
        if let s = lecteur.aSuivre {
            let f = DateFormatter(); f.locale = Locale(identifier: "fr_FR"); f.dateFormat = "HH'h'mm"
            lignes = [NSAttributedString(string: "À suivre : \(f.string(from: s.debut)) · \(s.emission)")]
        }
        return CPListTemplateDetailsHeader(thumbnail: CPThumbnailImage(image: vignette),
                                           title: titre, subtitle: sujet,
                                           bodyVariants: lignes, actionButtons: [bouton])
    }

    /// L'image a la taille permise par CarPlay (en points, a l'echelle de l'ecran).
    private static func reduire(_ image: UIImage, a taille: CGSize) -> UIImage {
        guard taille.width > 0, taille.height > 0 else { return image }
        let k = min(taille.width / image.size.width, taille.height / image.size.height, 1)
        let cible = CGSize(width: (image.size.width * k).rounded(), height: (image.size.height * k).rounded())
        let format = UIGraphicsImageRendererFormat(); format.scale = 3
        return UIGraphicsImageRenderer(size: cible, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: cible))
        }
    }

    /// Une ligne de Flash (lecture au toucher).
    private func ligneFlash(_ f: EditionFlash) -> CPListItem {
        let lecteur = LecteurAudio.shared
        let item = CPListItem(
            text: f.intitule,
            detailText: f.titres.prefix(2).joined(separator: " · "),
            image: lecteur.visuelFlash.map { Self.avecMoment($0, f.moment) } ?? UIImage(systemName: icone(f.moment))
        )
        item.isPlaying = lecteur.source == .flash(f) && lecteur.enLecture
        item.handler = { [weak self] _, fini in
            LecteurAudio.shared.ecouter(f)
            self?.montrerALEcoute()
            fini()
        }
        return item
    }

    /// Onglet Antenne : l'en-tete en grand (iOS 26.4+), puis le dernier Flash.
    private func sectionsAntenne() -> [CPListSection] {
        let lecteur = LecteurAudio.shared
        var s: [CPListSection] = []
        if #available(iOS 26.4, *) {} else {
            let direct = CPListItem(
                text: Contenu.shared.config.radio.nom,
                // Le sujet de l'episode, sans le nom de l'emission en double (25/12).
                detailText: lecteur.titreEnCours.isEmpty ? "À l'antenne" : lecteur.morceauxTitre.sujet,
                image: lecteur.visuelEmission ?? UIImage(named: "RadioPochette")
            )
            direct.isPlaying = lecteur.source == .direct && lecteur.enLecture
            direct.handler = { [weak self] _, fini in
                LecteurAudio.shared.ecouterDirect()
                self?.montrerALEcoute()
                fini()
            }
            s.append(CPListSection(items: [direct], header: "À l'antenne", sectionIndexTitle: nil))
        }
        if let f = Contenu.shared.flashs.first {
            s.append(CPListSection(items: [ligneFlash(f)], header: "Dernier Flash", sectionIndexTitle: nil))
        }
        return s
    }

    /// Le dernier Flash en grand en haut de l'onglet (Michael, 29/12 : une
    /// ligne par Flash, mais avec une grande image). CarPlay impose la taille
    /// des cartes ; seul cet en-tete donne une grande image. iOS 26.4 et plus.
    @available(iOS 26.4, *)
    private func enTeteFlash() -> CPListTemplateDetailsHeader? {
        guard let f = Contenu.shared.flashs.first else { return nil }
        let lecteur = LecteurAudio.shared
        let image = Self.avecMoment(lecteur.visuelFlash ?? UIImage(systemName: "bolt.fill") ?? UIImage(), f.moment)
        let actif = lecteur.source == .flash(f) && lecteur.enLecture
        let bouton = CPButton(image: UIImage(systemName: actif ? "pause.fill" : "play.fill") ?? UIImage()) { [weak self] _ in
            if actif { LecteurAudio.shared.pause() } else {
                LecteurAudio.shared.ecouter(f)
                self?.montrerALEcoute()
            }
        }
        bouton.title = actif ? "Pause" : "Écouter"
        let titres = f.titres.prefix(3).map { NSAttributedString(string: "• \($0)") }
        return CPListTemplateDetailsHeader(thumbnail: CPThumbnailImage(image: Self.reduire(image, a: CGSize(width: 400, height: 400))),
                                           title: f.intitule, subtitle: nil,
                                           bodyVariants: titres.isEmpty ? [] : [Self.joindre(Array(titres))],
                                           actionButtons: [bouton])
    }

    private static func joindre(_ lignes: [NSAttributedString]) -> NSAttributedString {
        let r = NSMutableAttributedString()
        for (i, l) in lignes.enumerated() {
            if i > 0 { r.append(NSAttributedString(string: "\n")) }
            r.append(l)
        }
        return r
    }

    /// Onglet Flash Info : une ligne par Flash, sur toute la largeur (29/12).
    /// Sous iOS 26.4+, le dernier est deja en grand dans l'en-tete.
    private func sectionsFlash() -> [CPListSection] {
        var tous = Array(Contenu.shared.flashs.prefix(10))
        guard !tous.isEmpty else { return [] }
        if #available(iOS 26.4, *) { tous.removeFirst() }
        guard !tous.isEmpty else { return [] }
        return [CPListSection(items: tous.map(ligneFlash), header: "Précédents", sectionIndexTitle: nil)]
    }

    /// Onglet A suivre : les prochaines emissions de la radio, avec l'heure.
    private func sectionsSuite() -> [CPListSection] {
        let f = DateFormatter(); f.locale = Locale(identifier: "fr_FR"); f.dateFormat = "HH'h'mm"
        let items: [CPListItem] = LecteurAudio.shared.programme.prefix(12).map { p in
            let item = CPListItem(text: "\(f.string(from: p.debut)) · \(p.emission)",
                                  detailText: p.titre.isEmpty ? nil : p.titre,
                                  image: nil)
            return item
        }
        return items.isEmpty ? [] : [CPListSection(items: items)]
    }

    private func montrerALEcoute() {
        guard let interface else { return }
        let ecoute = CPNowPlayingTemplate.shared
        if interface.topTemplate !== ecoute {
            interface.pushTemplate(ecoute, animated: true, completion: nil)
        }
    }

    /// La pochette du Flash avec le soleil levant, le soleil ou la lune en
    /// pastille : les cartes ne se ressemblent plus toutes (28/12).
    private static func avecMoment(_ image: UIImage, _ moment: String) -> UIImage {
        let nom: String
        switch moment {
        case "matin": nom = "sunrise.fill"
        case "midi": nom = "sun.max.fill"
        case "soir": nom = "moon.stars.fill"
        default: return image
        }
        let c: CGFloat = 600
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: c, height: c), format: format).image { _ in
            image.draw(in: CGRect(x: 0, y: 0, width: c, height: c))
            let p = CGRect(x: c - 200, y: c - 200, width: 170, height: 170)
            UIColor(red: 0xE0 / 255, green: 0x1E / 255, blue: 0x37 / 255, alpha: 1).setFill()
            UIBezierPath(ovalIn: p).fill()
            let conf = UIImage.SymbolConfiguration(pointSize: 90, weight: .bold)
            if let s = UIImage(systemName: nom, withConfiguration: conf)?.withTintColor(.white, renderingMode: .alwaysOriginal) {
                let k = min(110 / s.size.width, 110 / s.size.height)
                let w = s.size.width * k, h = s.size.height * k
                s.draw(in: CGRect(x: p.midX - w / 2, y: p.midY - h / 2, width: w, height: h))
            }
        }
    }

    private func moment(_ m: String) -> String? {
        switch m {
        case "matin": return "Matin"
        case "midi": return "Midi"
        case "soir": return "Soir"
        default: return nil
        }
    }

    private func icone(_ moment: String) -> String {
        switch moment {
        case "matin": return "sunrise.fill"
        case "midi": return "sun.max.fill"
        case "soir": return "moon.stars.fill"
        default: return "bolt.fill"
        }
    }
}
