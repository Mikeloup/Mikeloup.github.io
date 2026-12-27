import Foundation

/// Toutes les donnees viennent du site : https://www.tandemtv.net/app/*.json
/// et /search.json. Ces fichiers sont fabriques par build.mjs a chaque
/// construction du site : quand le site bouge, l'app bouge.
enum Site {
    /// Adresse du site. Pour les essais, on peut la remplacer au lancement :
    /// « -siteBase http://localhost:8000/ » (lu par UserDefaults).
    static let base: URL = {
        if let autre = UserDefaults.standard.string(forKey: "siteBase"),
           let url = URL(string: autre) { return url }
        return URL(string: "https://www.tandemtv.net/")!
    }()

    /// Une adresse du site peut etre absolue (https://…) ou relative (/assets/…).
    static func url(_ texte: String) -> URL? {
        guard !texte.isEmpty else { return nil }
        if texte.hasPrefix("http") { return URL(string: texte) }
        return URL(string: texte, relativeTo: base)?.absoluteURL
    }

    static func lireDate(_ texte: String?) -> Date? {
        guard let texte, !texte.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: texte) { return d }
        f.formatOptions = [.withInternetDateTime]
        if let d = f.date(from: texte) { return d }
        f.formatOptions = [.withFullDate]
        return f.date(from: texte)
    }
}

private extension KeyedDecodingContainer {
    func texte(_ k: Key) -> String { (try? decodeIfPresent(String.self, forKey: k)) ?? "" }
    func entier(_ k: Key) -> Int {
        if let n = try? decodeIfPresent(Int.self, forKey: k) { return n }
        if let d = try? decodeIfPresent(Double.self, forKey: k) { return Int(d) }
        return 0
    }
    func textes(_ k: Key) -> [String] { (try? decodeIfPresent([String].self, forKey: k)) ?? [] }
}

// MARK: - Video (format compact de /search.json)

struct Video: Decodable, Identifiable, Hashable {
    let id: String
    let titre: String
    let resume: String
    let date: Date?
    let emission: String
    let emissionSlug: String
    let duree: Int
    let image: String
    let vues: Int

    enum CodingKeys: String, CodingKey { case i, t, d, p, c, s, u, n, v }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .i)
        titre = c.texte(.t)
        resume = c.texte(.d)
        date = Site.lireDate(c.texte(.p))
        emission = c.texte(.c)
        emissionSlug = c.texte(.s)
        duree = c.entier(.u)
        image = c.texte(.n)
        vues = c.entier(.v)
    }

    /// Vignette : celle du site, sinon celle de YouTube.
    var vignette: URL? {
        Site.url(image) ?? URL(string: "https://i.ytimg.com/vi/\(id)/hqdefault.jpg")
    }
    var lienYouTube: URL { URL(string: "https://www.youtube.com/watch?v=\(id)")! }
    var lienSite: URL { Site.base.appendingPathComponent("video/\(id)/") }

    var dureeLisible: String {
        guard duree > 0 else { return "" }
        let h = duree / 3600, m = (duree % 3600) / 60, s = duree % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }
}

// MARK: - Emission (/app/emissions.json)

struct Emission: Decodable, Identifiable, Hashable {
    let slug: String
    let titre: String
    let groupe: String
    let nombre: Int
    let derniere: Date?
    let image: String
    let videos: [String]
    var id: String { slug }

    enum CodingKeys: String, CodingKey { case slug, titre, groupe, nombre, derniere, image, videos }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        slug = try c.decode(String.self, forKey: .slug)
        titre = c.texte(.titre)
        groupe = c.texte(.groupe)
        nombre = c.entier(.nombre)
        derniere = Site.lireDate(c.texte(.derniere))
        image = c.texte(.image)
        videos = c.textes(.videos)
    }

    var vignette: URL? { Site.url(image) }
}

// MARK: - Flash Info (/app/flash.json)

struct EditionFlash: Decodable, Identifiable, Hashable {
    let slug: String
    let edition: String
    let date: Date?
    let moment: String
    let duree: Int
    let titres: [String]
    let texte: String
    let video: String
    var id: String { slug }

    // duree_s et videos : le format brut de data/flash/*.json (secours avant
    // que le site publie /app/flash.json).
    enum CodingKeys: String, CodingKey { case slug, edition, date, moment, duree, titres, texte, video, duree_s, videos }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        slug = try c.decode(String.self, forKey: .slug)
        edition = c.texte(.edition)
        date = Site.lireDate(c.texte(.date))
        moment = c.texte(.moment)
        let d = c.entier(.duree)
        duree = d > 0 ? d : c.entier(.duree_s)
        titres = c.textes(.titres)
        texte = c.texte(.texte)
        let v = c.texte(.video)
        video = !v.isEmpty ? v : ((try? c.decodeIfPresent([String: String].self, forKey: .videos))?["16x9"] ?? "")
    }

    var media: URL? { Site.url(video) }

    /// « Flash du soir — mercredi 16 décembre »
    var intitule: String {
        // « Flash de midi · aujourd'hui » (Michael, 25/12, vu dans CarPlay).
        var jour = date.map { Formats.jour.string(from: $0) } ?? edition
        if let d = date {
            var cal = Calendar(identifier: .gregorian)
            cal.timeZone = TimeZone(identifier: "Asia/Jerusalem")!
            if cal.isDateInToday(d) { jour = "aujourd'hui" } else if cal.isDateInYesterday(d) { jour = "hier" }
        }
        let m: String
        switch moment {
        case "": m = ""
        case "midi": m = " de midi"
        default: m = " du \(moment)"
        }
        return "Flash\(m) · \(jour)"
    }

    /// Le texte lu, en paragraphes propres.
    var paragraphes: [String] {
        texte.replacingOccurrences(of: "\r", with: "")
            .components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }
}

// MARK: - Dans les medias (/app/medias.json)

struct ReferenceMedia: Decodable, Identifiable, Hashable {
    let id: String
    let media: String
    let titre: String
    let date: Date?
    let url: String
    let pays: String
    let resume: String
    let personnes: [String]
    let emission: String
    let video: String

    enum CodingKeys: String, CodingKey { case id, media, titre, date, url, pays, resume, personnes, emission, video }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.texte(.id)
        media = c.texte(.media)
        titre = c.texte(.titre)
        date = Site.lireDate(c.texte(.date))
        url = c.texte(.url)
        pays = c.texte(.pays)
        resume = c.texte(.resume)
        personnes = c.textes(.personnes)
        emission = c.texte(.emission)
        video = c.texte(.video)
    }

    /// Le drapeau du pays (code ISO a deux lettres).
    var drapeau: String {
        guard pays.count == 2 else { return "" }
        return pays.uppercased().unicodeScalars.compactMap { UnicodeScalar(127397 + $0.value) }
            .map(String.init).joined()
    }

    var lien: URL? { URL(string: url) }
}

// MARK: - Grille des programmes (/app/grille.json), heures d'Israel

struct JourGrille: Decodable {
    struct Programme: Decodable, Hashable {
        var heure: String = ""
        var emission: String = ""
        var titre: String = ""
        var video: String = ""
        /// Duree reelle en secondes (export Annatel), absente ou 0 si inconnue.
        var duree: Int? = nil
        /// Rendez-vous a heure fixe (les autres heures de la grille sont estimees).
        var fixe: Bool? = nil
    }
    var date: String = ""
    var programmes: [Programme] = []

    /// Les programmes situes dans le temps (fuseau d'Israel).
    static func horaires(_ jours: [JourGrille]) -> [(debut: Date, p: Programme)] {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem")!
        let f = DateFormatter()
        f.calendar = cal
        f.timeZone = cal.timeZone
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd HH:mm"
        return jours.flatMap { j in
            j.programmes.compactMap { p in f.date(from: "\(j.date) \(p.heure)").map { ($0, p) } }
        }
        .sorted { $0.debut < $1.debut }
    }
}

// MARK: - Reglages venus du site (/app/config.json)

struct ConfigApp: Decodable {
    struct Radio: Decodable {
        var nom: String = "Tandem Radio"
        var flux: String = ""
        var enDirect: String = ""
        /// Visuel carre par emission (nom de l'emission -> adresse d'image),
        /// choisi a la main dans site.config.json (app.radioPochettes).
        var pochettes: [String: String] = [:]
        /// « A suivre » publie par le programmateur du Mac mini.
        var aSuivre: String = ""

        enum CodingKeys: String, CodingKey { case nom, flux, enDirect, pochettes, aSuivre }
        init() {}
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            nom = (try? c.decodeIfPresent(String.self, forKey: .nom)) ?? "Tandem Radio"
            flux = (try? c.decodeIfPresent(String.self, forKey: .flux)) ?? ""
            enDirect = (try? c.decodeIfPresent(String.self, forKey: .enDirect)) ?? ""
            pochettes = (try? c.decodeIfPresent([String: String].self, forKey: .pochettes)) ?? [:]
            aSuivre = (try? c.decodeIfPresent(String.self, forKey: .aSuivre)) ?? ""
        }
    }
    struct TV: Decodable {
        var nom: String = "Tandem TV"
        var flux: String = ""
    }
    struct Liens: Decodable {
        var revueDePresse: String = ""
        var contact: String = ""
        var site: String = ""
        var youtube: String = ""
    }
    var radio = Radio()
    var tv = TV()
    var liens = Liens()

    enum CodingKeys: String, CodingKey { case radio, tv, liens }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        radio = (try? c.decodeIfPresent(Radio.self, forKey: .radio)) ?? Radio()
        tv = (try? c.decodeIfPresent(TV.self, forKey: .tv)) ?? TV()
        liens = (try? c.decodeIfPresent(Liens.self, forKey: .liens)) ?? Liens()
    }

    /// Adresse du direct TV ; « -tvFlux URL » au lancement la remplace (essais).
    var fluxTV: URL? {
        let texte = UserDefaults.standard.string(forKey: "tvFlux") ?? tv.flux
        return texte.isEmpty ? nil : URL(string: texte)
    }

    /// Valeurs de secours si le site ne repond pas au tout premier lancement.
    static let defaut: ConfigApp = {
        var c = ConfigApp()
        c.radio.flux = "https://studio21.radiolize.com/radio/8190/radio.mp3"
        c.radio.enDirect = "https://studio21.radiolize.com/api/nowplaying/113"
        c.radio.aSuivre = "https://tandem-sondage.mikeloup1976.workers.dev/radio"
        c.tv.flux = "http://replay1-il.annatel.tv/tandem/video.m3u8"
        c.liens.site = "https://www.tandemtv.net"
        c.liens.contact = "contact@tandemtv.org"
        c.liens.youtube = "https://www.youtube.com/@tandem_tv"
        c.liens.revueDePresse = "https://revue-presse-builder.mikeloup1976.workers.dev/"
        // Pochettes radio faites main, tant que le site n'a pas /app/config.json.
        c.radio.pochettes = [
            "Un jour une histoire": "/assets/radio/un-jour-une-histoire.jpg",
            "Breslev Boost": "/assets/radio/breslev-boost.jpg",
            "Le rendez-vous de Solal Fakiel": "/assets/radio/solal-fakiel.jpg",
            "Flash Info": "/assets/radio/flash-info.jpg",
            "Cartes postales": "/assets/radio/cartes-postales.jpg",
        ]
        return c
    }()

    init() {}
}

enum Formats {
    /// « 10:00 », a l'heure d'Israel.
    /// « 14h30 », pour « jusqu'à 14h30 » sous la TV.
    static let heureH: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.timeZone = TimeZone(identifier: "Asia/Jerusalem")
        f.dateFormat = "HH'h'mm"
        return f
    }()
    static let heure: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.timeZone = TimeZone(identifier: "Asia/Jerusalem")
        f.dateFormat = "HH:mm"
        return f
    }()
    static let jour: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.setLocalizedDateFormatFromTemplate("EEEE d MMMM")
        return f
    }()
    static let jourLong: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.setLocalizedDateFormatFromTemplate("EEEE d MMMM")
        return f
    }()
    static let jourCourt: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.setLocalizedDateFormatFromTemplate("EEE d")
        return f
    }()
    static let court: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.dateStyle = .medium
        return f
    }()
    static let relatif: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.unitsStyle = .full
        return f
    }()
    /// « 12 min », « 1 h 05 » : une position dans une video.
    static func minutes(_ secondes: Double) -> String {
        let m = Int(secondes) / 60
        return m >= 60 ? String(format: "%d h %02d", m / 60, m % 60) : "\(max(1, m)) min"
    }

    static func ilYA(_ d: Date?) -> String {
        guard let d else { return "" }
        return relatif.localizedString(for: d, relativeTo: Date())
    }
}


// MARK: - Invites et intervenants (/invites.json du site)

struct Personne: Decodable, Identifiable, Hashable {
    var id: String { slug }
    let nom: String
    let slug: String
    var role: String
    var texte: String
    var photo: String
    let presente: [String]
    let emissions: [String]
    let videoIds: [String]

    struct Annuaire: Decodable { let personnes: [Personne] }
    private struct Ref: Decodable { let id: String }
    enum CodingKeys: String, CodingKey { case nom, slug, role, texte, photo, presente, emissions, videos }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        nom = try c.decode(String.self, forKey: .nom)
        slug = (try? c.decode(String.self, forKey: .slug)) ?? nom
        role = (try? c.decode(String.self, forKey: .role)) ?? ""
        texte = (try? c.decode(String.self, forKey: .texte)) ?? ""
        photo = (try? c.decode(String.self, forKey: .photo)) ?? ""
        presente = (try? c.decode([String].self, forKey: .presente)) ?? []
        emissions = (try? c.decode([String].self, forKey: .emissions)) ?? []
        videoIds = ((try? c.decode([Ref].self, forKey: .videos)) ?? []).map(\.id)
    }
}


// MARK: - Sujets (/app/sujets.json ; avant la fusion, le depot)

struct Sujet: Decodable, Identifiable, Hashable {
    var id: String { slug }
    let slug: String
    var titre: String
    var menu: String
    var description: String
    var groupe: String
    var photo: String
    var credit: String
    var texte: String

    init(slug: String, titre: String, menu: String, description: String, groupe: String, photo: String, credit: String, texte: String) {
        self.slug = slug; self.titre = titre; self.menu = menu; self.description = description
        self.groupe = groupe; self.photo = photo; self.credit = credit; self.texte = texte
    }

    enum CodingKeys: String, CodingKey { case slug, titre, menu, description, groupe, photo, credit, texte }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        slug = try c.decode(String.self, forKey: .slug)
        titre = c.texte(.titre); menu = c.texte(.menu); description = c.texte(.description)
        groupe = c.texte(.groupe); photo = c.texte(.photo); credit = c.texte(.credit); texte = c.texte(.texte)
    }

    var image: URL? { Site.url(photo) }
}


// MARK: - Medias amis (/app/partenaires.json ; avant la fusion, le depot)

struct MediaAmi: Decodable, Identifiable {
    var id: String { cle }
    let cle: String
    let nom: String
    let baseline: String
    let logo: String
    let visuel: String
    let description: String
    let liens: [Lien]

    struct Lien: Decodable, Hashable { let libelle: String; let url: String }
    enum CodingKeys: String, CodingKey { case cle, nom, baseline, logo, visuel, description, liens }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        nom = c.texte(.nom)
        cle = { let k = c.texte(.cle); return k.isEmpty ? c.texte(.nom) : k }()
        baseline = c.texte(.baseline); logo = c.texte(.logo); visuel = c.texte(.visuel)
        description = c.texte(.description)
        liens = (try? c.decode([Lien].self, forKey: .liens)) ?? []
    }
}
