import CarPlay
import Combine
import UIKit

/// L'ecran de la voiture. Apple impose ses gabarits : une liste, et l'ecran
/// « A l'ecoute ». On y met le direct et les derniers Flash Info.
@MainActor
final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
    private var interface: CPInterfaceController?
    private var liste: CPListTemplate?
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

    private func connecter(_ interfaceController: CPInterfaceController) {
        interface = interfaceController
        let modele = CPListTemplate(title: "Tandem Radio", sections: sections())
        if #available(iOS 26.4, *) { modele.listHeader = enTete() }
        modele.tabImage = UIImage(systemName: "dot.radiowaves.left.and.right")
        liste = modele
        interfaceController.setRootTemplate(modele, animated: false, completion: nil)

        // Le contenu arrive ou change : on redessine la liste.
        Contenu.shared.$flashs
            .combineLatest(LecteurAudio.shared.$source, LecteurAudio.shared.$enLecture)
            .combineLatest(LecteurAudio.shared.$visuelEmission, LecteurAudio.shared.$titreEnCours)
            .combineLatest(LecteurAudio.shared.$visuelTV, LecteurAudio.shared.$visuelFlash)
            .combineLatest(LecteurAudio.shared.$visuelLarge, LecteurAudio.shared.$aSuivre.map { $0?.emission })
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
        liste = nil
    }

    private func rafraichir() {
        if #available(iOS 26.4, *) { liste?.listHeader = enTete() }
        liste?.updateSections(sections())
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
        let titre = lecteur.titreEnCours.isEmpty ? Contenu.shared.config.radio.nom : m.emission
        let sujet = lecteur.titreEnCours.isEmpty ? "À l'antenne" : m.sujet
        // iOS 27 : la vignette entiere, en largeur, sans mot coupe (27/12).
        var vignette = image
        if #available(iOS 27.0, *), let large = lecteur.visuelLarge, large.size.height > 0 {
            let permis = CPThumbnailImage.maximumImageSize(forAspectRatio: large.size.width / large.size.height)
            vignette = Self.reduire(large, a: permis)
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

    private func sections() -> [CPListSection] {
        let lecteur = LecteurAudio.shared
        let pochette = UIImage(named: "RadioPochette")

        let direct = CPListItem(
            text: Contenu.shared.config.radio.nom,
            // Comme sur l'iPhone : ce qui passe a l'antenne, meme sans l'ecouter.
            // Le sujet de l'episode, sans le nom de l'emission en double (25/12).
            detailText: lecteur.titreEnCours.isEmpty ? "À l'antenne" : lecteur.morceauxTitre.sujet,
            image: lecteur.visuelEmission ?? pochette
        )
        direct.isPlaying = lecteur.source == .direct && lecteur.enLecture
        direct.handler = { [weak self] _, fini in
            LecteurAudio.shared.ecouterDirect()
            self?.montrerALEcoute()
            fini()
        }

        // Plus de ligne « Tandem TV » (le son) : la radio suffit dans la
        // voiture (Michael, 25/12). La TV reste entiere dans l'app iPhone.

        let flashs: [CPListItem] = Contenu.shared.flashs.prefix(8).map { f in
            let item = CPListItem(
                text: f.intitule,
                detailText: f.titres.prefix(2).joined(separator: " · "),
                image: lecteur.visuelFlash ?? UIImage(systemName: icone(f.moment))
            )
            item.isPlaying = lecteur.source == .flash(f) && lecteur.enLecture
            item.handler = { [weak self] _, fini in
                LecteurAudio.shared.ecouter(f)
                self?.montrerALEcoute()
                fini()
            }
            return item
        }

        var s: [CPListSection] = []
        if #available(iOS 26.4, *) {} else {
            s.append(CPListSection(items: [direct], header: "À l'antenne", sectionIndexTitle: nil))
        }
        // Les 6 derniers Flash cote a cote, en cartes bleues (iOS 26 et plus) :
        // toute la largeur de l'ecran (Michael, 27/12).
        if #available(iOS 26.0, *), !Contenu.shared.flashs.isEmpty {
            let trois = Array(Contenu.shared.flashs.prefix(6))
            let image = lecteur.visuelFlash ?? UIImage(systemName: "bolt.fill") ?? UIImage()
            let cartes = trois.map { f in
                // « Matin », « Midi », « Soir » en titre, le jour dessous :
                // « Flash du matin » etait coupe en voiture (27/12).
                let morceaux = f.intitule.components(separatedBy: " · ")
                return CPListImageRowItemCardElement(
                    image: image, showsImageFullHeight: false,
                    title: moment(f.moment) ?? morceaux.first ?? f.intitule,
                    subtitle: morceaux.count > 1 ? morceaux[1] : nil,
                    tintColor: UIColor(red: 0x2B / 255, green: 0x2A / 255, blue: 0xB8 / 255, alpha: 1))
            }
            let rangee = CPListImageRowItem(text: nil, cardElements: cartes, allowsMultipleLines: false)
            rangee.listImageRowHandler = { [weak self] _, i, fini in
                if i < trois.count {
                    LecteurAudio.shared.ecouter(trois[i])
                    self?.montrerALEcoute()
                }
                fini()
            }
            s.append(CPListSection(items: [rangee], header: "Flash Info", sectionIndexTitle: nil))
            // Les plus anciens restent en lignes dessous.
            let suite = Array(flashs.dropFirst(6))
            if !suite.isEmpty { s.append(CPListSection(items: suite, header: nil, sectionIndexTitle: nil)) }
        } else if !flashs.isEmpty {
            s.append(CPListSection(items: flashs, header: "Flash Info", sectionIndexTitle: nil))
        }
        return s
    }

    private func montrerALEcoute() {
        guard let interface else { return }
        let ecoute = CPNowPlayingTemplate.shared
        if interface.topTemplate !== ecoute {
            interface.pushTemplate(ecoute, animated: true, completion: nil)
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
