import Foundation
import Combine

/// Charge le contenu du site et le garde en memoire. Chaque fichier recu est
/// aussi copie sur le telephone : sans reseau (tunnel, avion), l'app montre
/// le dernier contenu connu au lieu d'un ecran vide.
@MainActor
final class Contenu: ObservableObject {
    static let shared = Contenu()

    @Published private(set) var videos: [Video] = []
    @Published private(set) var emissions: [Emission] = []
    @Published private(set) var flashs: [EditionFlash] = []
    @Published private(set) var medias: [ReferenceMedia] = []
    @Published private(set) var personnes: [Personne] = []
    @Published private(set) var sujets: [Sujet] = []
    @Published private(set) var mediasAmis: [MediaAmi] = []
    @Published private(set) var config: ConfigApp = .defaut
    @Published private(set) var grille: [JourGrille] = []
    /// Les 10 categories (Michael, 26/12) et celles de chaque video.
    @Published private(set) var categories: [Categorie] = []
    @Published private(set) var categoriesParVideo: [String: [String]] = [:]
    @Published private(set) var chargement = false
    @Published private(set) var horsLigne = false
    @Published private(set) var dernierChargement: Date?

    private var parId: [String: Video] = [:]

    private init() {}

    func chargerSiBesoin() async {
        if dernierChargement == nil || Date().timeIntervalSince(dernierChargement!) > 120 {
            await charger()
        }
    }

    func charger() async {
        guard !chargement else { return }
        chargement = true
        defer { chargement = false }

        async let c: Reponse<ConfigApp> = lire("app/config.json")
        async let v: Reponse<[Video]> = lire("search.json")
        async let e: Reponse<[Emission]> = lire("app/emissions.json")
        async let f: Reponse<[EditionFlash]> = lire("app/flash.json")
        async let m: Reponse<[ReferenceMedia]> = lire("app/medias.json")
        async let g: Reponse<[JourGrille]> = lire("app/grille.json")
        async let p: Reponse<Personne.Annuaire> = lire("invites.json")
        async let k: Reponse<Categorie.Fichier> = lire("app/categories.json")
        let (rc, rv, re, rf, rm, rg, rp, rk) = await (c, v, e, f, m, g, p, k)
        if let x = rk.valeur, !x.categories.isEmpty {
            categories = x.categories
            categoriesParVideo = x.videos
        }
        if var x = rp.valeur?.personnes {
            // Photos et presentations : dans invites.json apres la fusion,
            // sinon lues dans data/personnes.json du depot.
            if !x.contains(where: { !$0.photo.isEmpty }) {
                let fiches = await Self.fichesDuDepot()
                for i in x.indices {
                    guard let f = fiches[x[i].nom] else { continue }
                    if x[i].photo.isEmpty { x[i].photo = f["photo"] ?? "" }
                    if x[i].role.isEmpty { x[i].role = f["role"] ?? "" }
                    if x[i].texte.isEmpty { x[i].texte = f["texte"] ?? "" }
                }
            }
            personnes = x.sorted { $0.videoIds.count > $1.videoIds.count }
        }
        if let x = rg.valeur, !x.isEmpty { grille = x }
        else if grille.isEmpty, let x = await Self.grilleDuSite(), !x.isEmpty { grille = x }

        if let x = rc.valeur { config = x }
        if let x = rv.valeur {
            // « -exclure id,emission,... » : captures App Store seulement.
            let exclues = Set((UserDefaults.standard.string(forKey: "exclure") ?? "").split(separator: ",").map(String.init))
            videos = x.filter { !exclues.contains($0.id) && !exclues.contains($0.emissionSlug) }
                .sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
            parId = Dictionary(x.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        }
        if let x = re.valeur, !x.isEmpty {
            emissions = x
        } else if !videos.isEmpty {
            emissions = Self.deduireEmissions(videos)
        }
        if let x = rf.valeur, !x.isEmpty {
            flashs = x
        } else {
            // Tant que le site n'a pas /app/flash.json : les editions brutes du depot.
            let x = await Self.flashsDuDepot()
            if !x.isEmpty { flashs = x }
        }
        if let x = rm.valeur, !x.isEmpty { medias = x.sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) } }
        else if medias.isEmpty, let x = await Self.mediasDuDepot(), !x.isEmpty {
            medias = x.sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
        }

        horsLigne = [rc.duReseau, rv.duReseau].contains(false)
        dernierChargement = Date()
    }

    // MARK: Acces

    func video(_ id: String) -> Video? { parId[id] }

    /// Les videos d'une personne, de la plus recente a la plus ancienne.
    func videos(de personne: Personne) -> [Video] {
        personne.videoIds.compactMap { parId[$0] }
            .sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
    }

    /// Les videos d'une categorie, dans l'ordre de la liste donnee.
    func videos(_ liste: [Video], categorie slug: String?) -> [Video] {
        guard let slug else { return liste }
        return liste.filter { categoriesParVideo[$0.id]?.contains(slug) == true }
    }

    /// Les categories presentes dans une liste, avec leur nombre de videos.
    func categories(de liste: [Video]) -> [(Categorie, Int)] {
        var n: [String: Int] = [:]
        for v in liste { for s in categoriesParVideo[v.id] ?? [] { n[s, default: 0] += 1 } }
        return categories.compactMap { c in n[c.slug].map { (c, $0) } }
    }

    /// Les intervenants d'une video (beta-testeur, 26/12) : l'equipe d'abord.
    func personnes(de video: Video) -> [Personne] {
        personnes.filter { $0.videoIds.contains(video.id) }
            .sorted { ($0.presente.isEmpty ? 1 : 0, $0.nom) < ($1.presente.isEmpty ? 1 : 0, $1.nom) }
    }

    /// Portrait d'une personne : sa photo, sinon la vignette de sa derniere video.
    func portrait(de personne: Personne) -> URL? {
        if let u = Site.url(personne.photo) { return u }
        return videos(de: personne).first?.vignette
    }

    // MARK: Medias amis

    func chargerMediasAmis() async {
        let r: Reponse<[MediaAmi]> = await lire("app/partenaires.json")
        if let x = r.valeur, !x.isEmpty { mediasAmis = x; return }
        struct Fichier: Decodable { let partenaires: [MediaAmi] }
        guard let url = URL(string: Self.depot + "data/partenaires-medias.json"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let f = try? JSONDecoder().decode(Fichier.self, from: data) else { return }
        mediasAmis = f.partenaires
    }

    // MARK: Grille de secours

    /// Avant la fusion, /app/grille.json n'existe pas : on lit la page
    /// /grille/ du site (une <li class="g-prog" data-heure> par programme).
    private static func grilleDuSite() async -> [JourGrille]? {
        let url = Site.base.appendingPathComponent("grille/")
        guard let (data, rep) = try? await URLSession.shared.data(from: url),
              (rep as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        let html = String(decoding: data, as: UTF8.self)
        guard let reJour = try? NSRegularExpression(pattern: #"id="jour-(\d{4}-\d{2}-\d{2})""#),
              let reProg = try? NSRegularExpression(pattern: #"<li class="g-prog" data-heure="(\d{2}:\d{2})">([\s\S]*?)</li>"#),
              let reEm = try? NSRegularExpression(pattern: #"<span class="g-emission">([\s\S]*?)</span>\s*<span"#),
              let reTi = try? NSRegularExpression(pattern: #"<span class="g-titre">([\s\S]*?)</span>"#) else { return nil }
        func groupe(_ re: NSRegularExpression, _ t: String) -> String {
            guard let m = re.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)),
                  let r = Range(m.range(at: 1), in: t) else { return "" }
            return RevueDePresse.texte(String(t[r]))
        }
        let jours = reJour.matches(in: html, range: NSRange(html.startIndex..., in: html))
        var res: [JourGrille] = []
        for (i, m) in jours.enumerated() {
            guard let rd = Range(m.range(at: 1), in: html), let r0 = Range(m.range, in: html) else { continue }
            let fin = i + 1 < jours.count ? (Range(jours[i + 1].range, in: html)?.lowerBound ?? html.endIndex) : html.endIndex
            let bloc = String(html[r0.upperBound..<fin])
            var j = JourGrille()
            j.date = String(html[rd])
            for p in reProg.matches(in: bloc, range: NSRange(bloc.startIndex..., in: bloc)) {
                guard let rh = Range(p.range(at: 1), in: bloc), let rc = Range(p.range(at: 2), in: bloc) else { continue }
                let corps = String(bloc[rc])
                j.programmes.append(JourGrille.Programme(heure: String(bloc[rh]), emission: groupe(reEm, corps),
                                                         titre: groupe(reTi, corps), video: "",
                                                         fixe: corps.contains("g-heure g-fixe")))
            }
            if !j.programmes.isEmpty { res.append(j) }
            if res.count >= 2 { break }
        }
        return res
    }

    // MARK: Dans les medias (secours)

    /// Avant la fusion, /app/medias.json n'existe pas : on lit le registre
    /// du depot et on garde ce que la page du site publie (verifie, avec lien).
    private static func mediasDuDepot() async -> [ReferenceMedia]? {
        guard let url = URL(string: depot + "data/rayonnement/registre.json"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let refs = json["references"] as? [[String: Any]] else { return nil }
        let categories: Set<String> = ["A", "B", "C", "D", "E"]
        let gardees: [[String: Any]] = refs.compactMap { r in
            guard (r["statut_verification"] as? String) == "verifie-source-primaire",
                  categories.contains(r["categorie"] as? String ?? ""),
                  let u = r["url"] as? String, !u.isEmpty, (r["publier"] as? Bool) != false else { return nil }
            let yt = r["url_youtube"] as? String ?? ""
            var video = ""
            if let re = try? NSRegularExpression(pattern: #"(?:v=|youtu\.be/|shorts/)([\w-]{11})"#),
               let m = re.firstMatch(in: yt, range: NSRange(yt.startIndex..., in: yt)),
               let rr = Range(m.range(at: 1), in: yt) { video = String(yt[rr]) }
            return ["id": r["id"] ?? "", "media": r["media"] ?? "", "titre": r["titre"] ?? "",
                    "date": r["date_publication"] ?? "", "url": u, "pays": r["pays"] ?? "",
                    "resume": r["resume"] ?? "", "personnes": r["personnes"] ?? [String](),
                    "emission": r["emission"] ?? "", "video": video]
        }
        guard let d = try? JSONSerialization.data(withJSONObject: gardees) else { return nil }
        return try? JSONDecoder().decode([ReferenceMedia].self, from: d)
    }

    // MARK: Pages juridiques

    /// Confidentialite ou mentions legales : /app/pages.json, sinon le markdown
    /// de la branche de l'app (avant la fusion), notes du site retirees.
    func pageTexte(_ slug: String) async -> (titre: String, texte: String) {
        struct Page: Decodable { let slug: String; let titre: String; let texte: String }
        let r: Reponse<[Page]> = await lire("app/pages.json")
        if let p = r.valeur?.first(where: { $0.slug == slug }) { return (p.titre, Self.applicationDAbord(p.texte)) }
        let titres = ["confidentialite": "Politique de confidentialité", "mentions-legales": "Mentions légales"]
        let base = "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/main/"
        guard let url = URL(string: "\(base)content/\(slug).md"),
              let (data, _) = try? await URLSession.shared.data(from: url) else { return (titres[slug] ?? "", "") }
        var t = String(decoding: data, as: UTF8.self)
            .replacingOccurrences(of: "{{email}}", with: config.liens.contact.isEmpty ? "contact@tandemtv.org" : config.liens.contact)
        t = t.replacingOccurrences(of: #"\n## [^\n]+\n+\{\{[a-z]+\}\}\n"#, with: "\n", options: .regularExpression)
        return (titres[slug] ?? "", Self.applicationDAbord(t))
    }

    /// Dans l'app, la partie « L'application… » de la politique passe en
    /// premier : le texte commencait par « Ce site… » (audit du 20/12).
    static func applicationDAbord(_ texte: String) -> String {
        var parties = texte.components(separatedBy: "\n## ")
        guard parties.count > 2,
              let i = parties.firstIndex(where: { $0.hasPrefix("L'application") || $0.hasPrefix("L’application") }),
              i > 1 else { return texte }
        let app = parties.remove(at: i)
        parties.insert(app, at: 1)
        return parties.joined(separator: "\n## ")
    }

    // MARK: Sujets

    func chargerSujets() async {
        let r: Reponse<[Sujet]> = await lire("app/sujets.json")
        if let x = r.valeur, !x.isEmpty { sujets = x; return }
        let x = await Self.sujetsDuDepot()
        if !x.isEmpty { sujets = x }
    }

    /// Le texte d'un sujet : deja la avec /app/sujets.json, sinon lu dans le depot.
    func texte(de sujet: Sujet) async -> String {
        if !sujet.texte.isEmpty { return sujet.texte }
        guard let url = URL(string: "\(Self.depot)content/sujets/\(sujet.slug).md"),
              let (data, _) = try? await URLSession.shared.data(from: url) else { return "" }
        let t = String(decoding: data, as: UTF8.self)
        if let i = sujets.firstIndex(where: { $0.slug == sujet.slug }) { sujets[i].texte = t }
        return t
    }

    private static let depot = "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/main/"

    private static func sujetsDuDepot() async -> [Sujet] {
        func json(_ chemin: String) async -> Any? {
            guard let url = URL(string: depot + chemin),
                  let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
            return try? JSONSerialization.jsonObject(with: data)
        }
        async let c = json("site.config.json")
        async let p = json("data/photos-sujets.json")
        let (config, photos) = await (c as? [String: Any], p as? [String: [String: Any]])
        let pages = (config?["pages"] as? [[String: Any]]) ?? []
        return pages.compactMap { pg in
            guard let slug = pg["slug"] as? String, slug.hasPrefix("sujets/") else { return nil }
            let ph = photos?[slug]
            let fichier = ph?["fichier"] as? String ?? ""
            let auteur = ph?["auteur"] as? String ?? ""
            let licence = ph?["licence"] as? String ?? ""
            return Sujet(
                slug: String(slug.dropFirst("sujets/".count)),
                titre: pg["title"] as? String ?? "",
                menu: pg["menuTitle"] as? String ?? (pg["title"] as? String ?? ""),
                description: pg["description"] as? String ?? "",
                groupe: pg["groupe"] as? String ?? "",
                photo: fichier.isEmpty ? "" : "/assets/\(fichier)",
                credit: auteur.isEmpty ? "" : "Photo : \(auteur)\(licence.isEmpty ? "" : " (\(licence))")",
                texte: ""
            )
        }
    }

    private static func fichesDuDepot() async -> [String: [String: String]] {
        guard let url = URL(string: "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/main/data/personnes.json"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let fiches = json["fiches"] as? [String: [String: Any]] else { return [:] }
        return fiches.mapValues { f in f.compactMapValues { $0 as? String } }
    }

    func videos(de emission: Emission) -> [Video] {
        let liste = emission.videos.compactMap { parId[$0] }
        if !liste.isEmpty { return liste }
        return videos.filter { $0.emissionSlug == emission.slug }
    }

    func rechercher(_ texte: String) -> [Video] {
        let mots = texte.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .init(identifier: "fr_FR"))
            .split(separator: " ").map(String.init)
        guard !mots.isEmpty else { return [] }
        return videos.filter { v in
            let botte = "\(v.titre) \(v.emission) \(v.resume)"
                .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .init(identifier: "fr_FR"))
            return mots.allSatisfy { botte.contains($0) }
        }
    }

    var dernierFlash: EditionFlash? { flashs.first }

    /// Ce qui passe a l'antenne maintenant, et juste apres.
    /// Ce qui passe a la TV. Seules les heures fixes de la grille sont sures ;
    /// les autres sont estimees au milieu des trous, et se trompaient
    /// (Michael, 19/12 : titre de l'accueil different de l'image). On repart
    /// donc du dernier rendez-vous fixe et on enchaine les durees reelles des
    /// videos (catalogue) ; un retard repousse la suite.
    func antenne(_ maintenant: Date = Date()) -> (enCours: JourGrille.Programme?, ensuite: (Date, JourGrille.Programme)?, fin: Date?) {
        let liste = JourGrille.horaires(grille)
        guard let a = liste.lastIndex(where: { ($0.p.fixe ?? true) && $0.debut <= maintenant }) else {
            let s = liste.first { $0.debut > maintenant }
            return (nil, s.map { ($0.debut, $0.p) }, nil)
        }
        var enCours: JourGrille.Programme?
        var ensuite: (Date, JourGrille.Programme)?
        var finEnCours: Date?
        var finPrecedente = liste[a].debut
        for k in a..<liste.count {
            let x = liste[k]
            let fixe = x.p.fixe ?? true
            let debut = (k == a || fixe) ? x.debut : max(finPrecedente, x.debut)
            if debut > maintenant { ensuite = (debut, x.p); break }
            let fin: Date
            if let d = dureeTV(x.p) { fin = debut.addingTimeInterval(d) }
            else if k + 1 < liste.count { fin = max(debut.addingTimeInterval(60), liste[k + 1].debut) }
            else { fin = debut.addingTimeInterval(30 * 60) }
            if maintenant < fin { enCours = x.p; finEnCours = fin }
            else if enCours == nil, k + 1 < liste.count, (liste[k + 1].p.fixe ?? true), liste[k + 1].debut > maintenant {
                // Entre la fin d'une video et le rendez-vous fixe suivant : des clips.
                ensuite = (liste[k + 1].debut, liste[k + 1].p); break
            }
            if enCours != nil {
                if k + 1 < liste.count {
                    let n = liste[k + 1]
                    let d = (n.p.fixe ?? true) ? n.debut : max(fin, n.debut)
                    ensuite = (d, n.p)
                }
                break
            }
            finPrecedente = fin
        }
        // Fin de l'emission en cours (« jusqu'a 14h30 », Michael 25/12) : sa
        // duree reelle, sans depasser le rendez-vous suivant.
        if let f = finEnCours, let e = ensuite?.0 { finEnCours = min(f, e) }
        return (enCours, ensuite, finEnCours)
    }

    /// La video d'un programme de la grille (id, sinon titre).
    func videoDuProgramme(_ p: JourGrille.Programme) -> Video? {
        if !p.video.isEmpty, let v = video(p.video) { return v }
        let t = Self.simplifier(p.titre)
        guard t.count >= 8 else { return nil }
        return videos.first { Self.simplifier($0.titre).hasPrefix(t) || t.hasPrefix(Self.simplifier($0.titre)) }
    }

    /// Une emission d'apres son nom affiche.
    func emissionNommee(_ nom: String) -> Emission? {
        let n = Self.simplifier(nom)
        guard !n.isEmpty else { return nil }
        return emissions.first { Self.simplifier($0.titre) == n }
    }

    /// Duree de la video d'un programme, d'apres le catalogue (id ou titre).
    private func dureeTV(_ p: JourGrille.Programme) -> TimeInterval? {
        if let d = p.duree, d > 0 { return TimeInterval(d) }
        if !p.video.isEmpty, let v = video(p.video), v.duree > 0 { return TimeInterval(v.duree) }
        let t = Self.simplifier(p.titre)
        guard t.count >= 8 else { return nil }
        let v = videos.first { Self.simplifier($0.titre).hasPrefix(t) || t.hasPrefix(Self.simplifier($0.titre)) }
        return v.flatMap { $0.duree > 0 ? TimeInterval($0.duree) : nil }
    }

    /// Les Flash des 5 derniers jours, lus directement dans le depot du site
    /// (data/flash/AAAA-MM-JJ-moment.json). Secours seulement.
    private static func flashsDuDepot() async -> [EditionFlash] {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem")!
        let f = DateFormatter()
        f.calendar = cal
        f.timeZone = cal.timeZone
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        var slugs: [String] = []
        for j in 0..<5 {
            guard let d = cal.date(byAdding: .day, value: -j, to: Date()) else { continue }
            for m in ["matin", "midi", "soir"] { slugs.append("\(f.string(from: d))-\(m)") }
        }
        let trouves = await withTaskGroup(of: EditionFlash?.self) { groupe in
            for s in slugs {
                groupe.addTask {
                    guard let url = URL(string: "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/main/data/flash/\(s).json"),
                          let (data, rep) = try? await URLSession.shared.data(from: url),
                          (rep as? HTTPURLResponse)?.statusCode == 200 else { return nil }
                    return try? JSONDecoder().decode(EditionFlash.self, from: data)
                }
            }
            var liste: [EditionFlash] = []
            for await e in groupe { if let e { liste.append(e) } }
            return liste
        }
        return trouves.sorted { $0.slug > $1.slug }
    }

    // MARK: Lecture des fichiers

    private struct Reponse<T> { var valeur: T?; var duReseau: Bool }

    private func lire<T: Decodable>(_ chemin: String) async -> Reponse<T> {
        // ?v= : contourne le cache de GitHub Pages (10 min), pour voir tout de
        // suite une video ou un Flash qui vient de sortir.
        var composants = URLComponents(url: Site.base.appendingPathComponent(chemin), resolvingAgainstBaseURL: false)!
        composants.queryItems = [URLQueryItem(name: "v", value: String(Int(Date().timeIntervalSince1970 / 60)))]
        let url = composants.url!
        let copie = Self.dossierCopies.appendingPathComponent(chemin.replacingOccurrences(of: "/", with: "_"))
        // ETag : si le fichier n'a pas change (304), rien n'est retelecharge
        // (search.json fait 540 Ko ; audit du 20/12).
        let cleEtag = "etag-" + chemin
        let copieExiste = FileManager.default.fileExists(atPath: copie.path)
        do {
            var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
            req.setValue("TandemTV-iOS", forHTTPHeaderField: "User-Agent")
            if copieExiste, let etag = UserDefaults.standard.string(forKey: cleEtag) {
                req.setValue(etag, forHTTPHeaderField: "If-None-Match")
            }
            let (data, rep) = try await URLSession.shared.data(for: req)
            let http = rep as? HTTPURLResponse
            if http?.statusCode == 304, let d = try? Data(contentsOf: copie),
               let valeur = try? JSONDecoder().decode(T.self, from: d) {
                return Reponse(valeur: valeur, duReseau: true)
            }
            guard http?.statusCode == 200 else {
                UserDefaults.standard.removeObject(forKey: cleEtag)
                throw URLError(.badServerResponse)
            }
            let valeur = try JSONDecoder().decode(T.self, from: data)
            try? data.write(to: copie, options: .atomic)
            if let etag = http?.value(forHTTPHeaderField: "ETag") { UserDefaults.standard.set(etag, forKey: cleEtag) }
            return Reponse(valeur: valeur, duReseau: true)
        } catch {
            if let data = try? Data(contentsOf: copie), let valeur = try? JSONDecoder().decode(T.self, from: data) {
                return Reponse(valeur: valeur, duReseau: false)
            }
            return Reponse(valeur: nil, duReseau: false)
        }
    }

    private static let dossierCopies: URL = {
        let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("site", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()

    /// Si /app/emissions.json n'est pas (encore) publie, on regroupe les
    /// videos de /search.json par emission.
    private static func deduireEmissions(_ videos: [Video]) -> [Emission] {
        var ordre: [String] = []
        var groupes: [String: [Video]] = [:]
        for v in videos where !v.emissionSlug.isEmpty {
            if groupes[v.emissionSlug] == nil { ordre.append(v.emissionSlug) }
            groupes[v.emissionSlug, default: []].append(v)
        }
        return ordre.compactMap { slug in
            guard let liste = groupes[slug], let premiere = liste.first else { return nil }
            let json: [String: Any] = [
                "slug": slug, "titre": premiere.emission, "groupe": "shows",
                "nombre": liste.count, "image": premiere.vignette?.absoluteString ?? "",
                "videos": liste.prefix(60).map(\.id),
            ]
            guard let data = try? JSONSerialization.data(withJSONObject: json) else { return nil }
            return try? JSONDecoder().decode(Emission.self, from: data)
        }
    }

    /// Visuel de l'emission qui passe a la radio, d'apres le titre annonce
    /// (« Studio 420 — Le corps ne ment jamais ») : d'abord le visuel choisi
    /// a la main (config), sinon l'image de l'emission sur le site.
    func visuelRadio(pour titre: String) -> (url: URL, nom: String, carre: Bool)? {
        let t = Self.simplifier(titre)
        guard !t.isEmpty else { return nil }
        for (nom, adresse) in config.radio.pochettes where t.contains(Self.simplifier(nom)) {
            if let u = Site.url(adresse) { return (u, nom, true) }
        }
        let candidates = emissions
            .filter { e in
                let n = Self.simplifier(e.titre)
                guard n.count >= 4 else { return false }
                if t.contains(n) { return true }
                // « Les Passions d'un Hebreu - Rony Akrich » : un des morceaux suffit.
                return n.components(separatedBy: " - ").contains { m in m.count >= 6 && t.contains(m) }
            }
            .sorted { $0.titre.count > $1.titre.count }
        guard let e = candidates.first else { return nil }
        // Nom court : « Les Passions d'un Hebreu - Rony Akrich » -> premiere partie.
        let nom = e.titre.components(separatedBy: " - ").first ?? e.titre
        // La vignette de l'EPISODE diffuse, pas celle du dernier episode de
        // l'emission (bug signale par Michael le 18/12 : Michel Sultan affiche
        // pendant « L'ecoute de l'ame »). Sans episode reconnu : logo radio.
        if let v = episode(annonce: t, emissionSlug: e.slug, emissionTitre: e.titre), let u = v.vignette {
            return (u, nom, false)
        }
        // Episode non reconnu : le portrait de l'animateur (« L'interview de
        // Jerome Haas » -> Jerome Haas), jamais la vignette d'un autre episode.
        let n = Self.simplifier(e.titre)
        if let p = personnes.first(where: { $0.nom.count >= 5 && n.contains(Self.simplifier($0.nom)) }),
           let u = Site.url(p.photo) {
            return (u, nom, false)
        }
        return nil
    }

    /// L'episode dont le titre ressemble le plus a l'annonce de l'antenne.
    private func episode(annonce t: String, emissionSlug: String, emissionTitre: String) -> Video? {
        // On retire le nom de l'emission pour ne garder que le sujet.
        var sujet = t
        for morceau in [Self.simplifier(emissionTitre)] + Self.simplifier(emissionTitre).components(separatedBy: " - ") {
            sujet = sujet.replacingOccurrences(of: morceau, with: " ")
        }
        let mots = Set(Self.mots(sujet))
        guard !mots.isEmpty else { return nil }
        // Un seul mot (« Acco », « Maresha » dans Tour d'Israel) : on ne
        // cherche alors que dans les episodes de la meme emission.
        let seul = mots.count == 1
        var meilleur: (Video, Double)?
        for v in videos where !seul || v.emissionSlug == emissionSlug {
            let titre = Set(Self.mots(Self.simplifier(v.titre)))
            let commun = Double(mots.intersection(titre).count) / Double(mots.count)
            let bonus = v.emissionSlug == emissionSlug ? 0.1 : 0
            // A egalite, le titre le plus proche (le moins de mots en trop) :
            // « Les croisades » ne doit pas prendre « Jerusalem au temps des croisades ».
            let enTrop = Double(max(0, titre.count - mots.count)) * 0.001
            let score = commun + bonus - enTrop
            if score > (meilleur?.1 ?? 0) { meilleur = (v, score) }
        }
        guard let (v, score) = meilleur, score >= 0.6 else { return nil }
        return v
    }

    private static func mots(_ s: String) -> [String] {
        s.components(separatedBy: CharacterSet.alphanumerics.inverted)
            .filter { $0.count >= 4 }
    }

    static func simplifier(_ s: String) -> String {
        s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "fr_FR"))
            .replacingOccurrences(of: "’", with: "'")
            .replacingOccurrences(of: "—", with: "-")
            // « Le fabuleux destin de… » (radio) = « Le fabuleux destin de ... » (site).
            .replacingOccurrences(of: "…", with: "...")
            .trimmingCharacters(in: .whitespaces)
    }
}

/// Une categorie de videos (/app/categories.json).
struct Categorie: Decodable, Identifiable, Hashable {
    let slug: String
    let titre: String
    var id: String { slug }

    struct Fichier: Decodable {
        let categories: [Categorie]
        let videos: [String: [String]]
    }
}
