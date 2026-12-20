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
        modele.tabImage = UIImage(systemName: "dot.radiowaves.left.and.right")
        liste = modele
        interfaceController.setRootTemplate(modele, animated: false, completion: nil)

        // Le contenu arrive ou change : on redessine la liste.
        Contenu.shared.$flashs
            .combineLatest(LecteurAudio.shared.$source, LecteurAudio.shared.$enLecture)
            .combineLatest(LecteurAudio.shared.$visuelEmission, LecteurAudio.shared.$titreEnCours)
            .combineLatest(LecteurAudio.shared.$visuelTV, LecteurAudio.shared.$visuelFlash)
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
        liste?.updateSections(sections())
    }

    private func sections() -> [CPListSection] {
        let lecteur = LecteurAudio.shared
        let pochette = UIImage(named: "RadioPochette")

        let direct = CPListItem(
            text: Contenu.shared.config.radio.nom,
            // Comme sur l'iPhone : ce qui passe a l'antenne, meme sans l'ecouter.
            detailText: lecteur.titreEnCours.isEmpty ? "À l'antenne" : lecteur.titreEnCours,
            image: lecteur.visuelEmission ?? pochette
        )
        direct.isPlaying = lecteur.source == .direct && lecteur.enLecture
        direct.handler = { [weak self] _, fini in
            LecteurAudio.shared.ecouterDirect()
            self?.montrerALEcoute()
            fini()
        }

        // La TV en direct, en son seul (Michael, 18/12 : « proposer aussi la TV »).
        var tv: CPListItem?
        if !Contenu.shared.config.tv.flux.isEmpty {
            let programme = lecteur.programmeTV
            let item = CPListItem(
                text: "Tandem TV",
                detailText: programme.isEmpty ? "Le son de la chaîne" : "Le son · \(programme)",
                image: lecteur.visuelTV ?? LecteurAudio.pochetteTV
            )
            item.isPlaying = lecteur.source == .tvSon && lecteur.enLecture
            item.handler = { [weak self] _, fini in
                LecteurAudio.shared.ecouterTV()
                self?.montrerALEcoute()
                fini()
            }
            tv = item
        }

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

        var s = [CPListSection(items: [direct] + (tv.map { [$0] } ?? []), header: "À l'antenne", sectionIndexTitle: nil)]
        if !flashs.isEmpty {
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

    private func icone(_ moment: String) -> String {
        switch moment {
        case "matin": return "sunrise.fill"
        case "midi": return "sun.max.fill"
        case "soir": return "moon.stars.fill"
        default: return "bolt.fill"
        }
    }
}
