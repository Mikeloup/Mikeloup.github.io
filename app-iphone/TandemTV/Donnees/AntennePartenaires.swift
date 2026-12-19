import Foundation

/// Un intervenant partenaire (emission produite par un autre et diffusee sur
/// le canal Annatel), avec son dernier passage dans la grille TV.
struct PartenaireAntenne: Identifiable, Hashable {
    let id: String            // cle dans data/partenaires.json
    let nom: String           // l'animateur (Michael, 19/12 : le nom, pas l'emission)
    let emission: String
    let description: String
    let image: String         // /assets/partenaires/… ou vide
    let lien: String          // chaine YouTube ou compte Instagram
    let dernier: Date
    /// Portrait d'equipe valide, quand l'animateur en a un (ex. Haim Musicant).
    var portrait: URL? { Portraits.url(PartenaireAntenne.animateurs[id] ?? "") }

    /// Sources qui ne sont pas des intervenants (medias, comptes officiels).
    static let exclues: Set<String> = ["dover-tsahal", "leon-le-media", "betsarfatit", "kfir-almagor"]
    /// Sources dont le nom est deja celui de la personne.
    static let personnes: Set<String> = ["solal-israel"]
    /// Animateur connu d'une source -> slug de son portrait.
    static let animateurs: [String: String] = ["un-jour-une-histoire": "haim-musicant"]
}

/// Les portraits valides par Michael (tete et epaules, fond rouge equipe).
/// Avant la fusion ils ne sont que dans la branche de l'app.
enum Portraits {
    static let valides: Set<String> = [
        "william-zerbib", "jerome-haas", "stephane-goldin", "galith-benzimra", "rony-akrich",
        "rony-hayot", "sylvie-zerbib", "haim-musicant", "sophie-bria", "andre-darmon", "myriam-danan",
    ]
    static func url(_ slug: String) -> URL? {
        guard valides.contains(slug) else { return nil }
        return URL(string: "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/claude/project-thread-f2hc8y/assets/portraits/\(slug).jpg")
    }
}

/// Chroniqueurs Tandem qui n'ont pas (encore) d'emission marquee « presente »
/// dans /invites.json.
enum EquipeEnPlus {
    static let slugs: Set<String> = ["andre-darmon"]   // Israel Magazine
}

extension Contenu {
    /// Les sources de data/partenaires.json, de la plus recemment diffusee a
    /// la plus ancienne, d'apres data/grille.json (grille Annatel exportee).
    static func partenairesALAntenne() async -> [PartenaireAntenne] {
        let depot = "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/main/"
        func json(_ chemin: String) async -> [String: Any]? {
            guard let url = URL(string: depot + chemin),
                  let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
            return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        }
        async let p = json("data/partenaires.json")
        async let g = json("data/grille.json")
        async let e = json("data/grille-emissions.json")
        let (part, grille, ems) = await (p, g, e)
        guard let sources = part?["sources"] as? [String: [String: Any]],
              let lignes = grille?["rows"] as? [[String: Any]] else { return [] }

        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Asia/Jerusalem")
        f.dateFormat = "yyyy-MM-dd HH:mm"
        let maintenant = Date()
        // Dernier passage (deja diffuse) de chaque programme de la grille.
        var dernier: [String: Date] = [:]
        for l in lignes {
            guard let canal = l["channel_id"] as? String, let jour = l["date_diffusion"] as? String else { continue }
            let heure = (l["heure_debut"] as? String) ?? "00:00"
            guard let d = f.date(from: "\(jour) \(heure)"), d <= maintenant else { continue }
            if d > (dernier[canal] ?? .distantPast) { dernier[canal] = d }
        }
        var res: [PartenaireAntenne] = []
        for (cle, s) in sources where !PartenaireAntenne.exclues.contains(cle) {
            let progs = (s["programmes"] as? [String]) ?? []
            guard let d = progs.compactMap({ dernier[$0] }).max() else { continue }
            let emission = (s["nom"] as? String) ?? cle
            // Le nom de l'animateur (data/grille-emissions.json « presentateur ») ;
            // une source sans animateur connu n'est pas affichee.
            let animateur = progs.compactMap { (ems?[$0] as? [String: Any])?["presentateur"] as? String }
                .first { !$0.isEmpty }
            guard let nom = animateur ?? (PartenaireAntenne.personnes.contains(cle) ? emission : nil) else { continue }
            res.append(PartenaireAntenne(
                id: cle,
                nom: nom,
                emission: emission,
                description: (s["description"] as? String) ?? "",
                image: (s["image"] as? String) ?? "",
                lien: (s["url"] as? String) ?? "",
                dernier: d))
        }
        return res.sorted { $0.dernier > $1.dernier }
    }
}
