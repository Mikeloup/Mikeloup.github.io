import Foundation
import Network

/// Etat du reseau (audit du 20/12) : la TV muette de l'accueil tourne en
/// continu ; en 4G on limite sa qualite, en « Mode données faibles » on ne
/// la lance pas du tout (reglage de l'iPhone que l'utilisateur a choisi).
@MainActor
final class Reseau: ObservableObject {
    static let shared = Reseau()

    /// 4G/5G ou partage de connexion : les donnees coutent.
    @Published private(set) var cher = false
    /// « Mode données faibles » active dans Reglages.
    @Published private(set) var econome = false

    private let moniteur = NWPathMonitor()

    private init() {
        moniteur.pathUpdateHandler = { [weak self] chemin in
            let cher = chemin.isExpensive, econome = chemin.isConstrained
            Task { @MainActor in
                guard let self else { return }
                if self.cher != cher { self.cher = cher }
                if self.econome != econome { self.econome = econome }
            }
        }
        moniteur.start(queue: DispatchQueue(label: "net.tandemtv.reseau"))
    }

    /// Debit maximal pour une video d'apercu (0 = sans limite).
    var debitApercu: Double { cher ? 800_000 : 0 }
}
