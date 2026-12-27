import Foundation

/// Ce que l'app retient pour l'utilisateur, sur l'iPhone seulement :
/// ou il en est dans les videos, les emissions qu'il suit, sa ville.
@MainActor
final class Memoire: ObservableObject {
    static let shared = Memoire()
    private let d = UserDefaults.standard

    /// Position de lecture (secondes) par video YouTube.
    @Published private(set) var positions: [String: Double]
    /// La derniere video ouverte, pour « Reprendre ».
    @Published private(set) var derniere: String?
    /// Historique (beta-testeur, 26/12) : videos ouvertes, la plus recente d'abord.
    @Published private(set) var historique: [String]
    /// Emissions suivies (slugs).
    @Published private(set) var suivies: Set<String>
    /// « Ma liste » (Michael, 25/12) : videos gardees pour plus tard, la plus recente d'abord.
    @Published private(set) var maListe: [String]
    /// Ville pour l'heure du Chabbat (identifiant GeoNames de Hebcal).
    @Published var ville: Ville {
        didSet { d.set(ville.rawValue, forKey: "ville") }
    }

    private init() {
        positions = d.dictionary(forKey: "positions") as? [String: Double] ?? [:]
        derniere = d.string(forKey: "derniere")
        suivies = Set(d.stringArray(forKey: "suivies") ?? [])
        let h = d.stringArray(forKey: "historique") ?? []
        // Avant la version 37, seule « derniere » etait gardee.
        historique = h.isEmpty ? [d.string(forKey: "derniere")].compactMap { $0 } : h
        maListe = d.stringArray(forKey: "maListe") ?? []
        ville = Ville(rawValue: d.string(forKey: "ville") ?? "") ?? .jerusalem
    }

    func noterPosition(_ secondes: Double, video id: String) {
        guard secondes.isFinite, secondes >= 0 else { return }
        positions[id] = secondes
        if derniere != id {
            derniere = id
            d.set(id, forKey: "derniere")
        }
        if historique.first != id {
            historique.removeAll { $0 == id }
            historique.insert(id, at: 0)
            if historique.count > 200 { historique.removeLast(historique.count - 200) }
            d.set(historique, forKey: "historique")
        }
        // On garde la position des 200 dernieres videos de l'historique.
        if positions.count > 200 {
            let gardees = Set(historique)
            for k in positions.keys where !gardees.contains(k) { positions.removeValue(forKey: k) }
        }
        d.set(positions, forKey: "positions")
    }

    func effacerHistorique() {
        historique = []
        derniere = nil
        positions = [:]
        d.set(historique, forKey: "historique")
        d.removeObject(forKey: "derniere")
        d.set(positions, forKey: "positions")
    }

    func suit(_ slug: String) -> Bool { suivies.contains(slug) }

    func basculerSuivi(_ slug: String) {
        if suivies.contains(slug) { suivies.remove(slug) } else { suivies.insert(slug) }
        d.set(Array(suivies), forKey: "suivies")
    }

    func dansMaListe(_ id: String) -> Bool { maListe.contains(id) }

    func basculerMaListe(_ id: String) {
        if let i = maListe.firstIndex(of: id) { maListe.remove(at: i) } else { maListe.insert(id, at: 0) }
        d.set(maListe, forKey: "maListe")
    }
}

enum Ville: String, CaseIterable, Identifiable {
    case jerusalem = "281184", telAviv = "293397", netanya = "294071", ashdod = "295629",
         paris = "2988507", marseille = "2995469", lyon = "2996944", nice = "2990440",
         strasbourg = "2973783", bruxelles = "2800866", geneve = "2660646",
         montreal = "6077243", newYork = "5128581"
    var id: String { rawValue }
    var fuseau: String {
        switch self {
        case .jerusalem, .telAviv, .netanya, .ashdod: "Asia/Jerusalem"
        case .montreal, .newYork: "America/New_York"
        default: "Europe/Paris"
        }
    }
    var nom: String {
        switch self {
        case .jerusalem: "Jérusalem"
        case .telAviv: "Tel-Aviv"
        case .netanya: "Netanya"
        case .ashdod: "Ashdod"
        case .paris: "Paris"
        case .marseille: "Marseille"
        case .lyon: "Lyon"
        case .nice: "Nice"
        case .strasbourg: "Strasbourg"
        case .bruxelles: "Bruxelles"
        case .geneve: "Genève"
        case .montreal: "Montréal"
        case .newYork: "New York"
        }
    }
}

/// Heure d'allumage des bougies et paracha, par Hebcal (gratuit, sans compte).
struct Chabbat: Equatable {
    let bougies: Date
    let paracha: String

    static func charger(_ ville: Ville) async -> Chabbat? {
        guard let url = URL(string: "https://www.hebcal.com/shabbat?cfg=json&geonameid=\(ville.rawValue)&M=on&lg=fr") else { return nil }
        guard let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = json["items"] as? [[String: Any]] else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        var bougies: Date?
        var paracha = ""
        for i in items {
            let cat = i["category"] as? String
            if cat == "candles", bougies == nil, let s = i["date"] as? String { bougies = f.date(from: s) }
            if cat == "parashat", paracha.isEmpty { paracha = i["title"] as? String ?? "" }
        }
        guard let bougies else { return nil }
        return Chabbat(bougies: bougies, paracha: paracha)
    }
}
