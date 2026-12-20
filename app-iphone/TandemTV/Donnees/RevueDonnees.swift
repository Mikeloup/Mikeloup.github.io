import Foundation

/// La revue de presse du matin, de midi et du soir (Michael, 19/12 : en
/// ecran natif). Le Worker « revue-presse-builder » ne publie que du HTML ;
/// on en tire les titres et les paragraphes, rien d'autre. Ce HTML est
/// produit par un gabarit fixe (h1, h2 par rubrique, un <article> par sujet,
/// des cartes <a> pour « À lire aussi » et « En vidéo »).
struct RevueDePresse {
    struct Sujet: Identifiable { let id: Int; let titre: String; let paragraphes: [String] }
    struct Carte: Identifiable { let id: Int; let source: String; let date: String; let titre: String; let extrait: String; let lien: URL?; let image: URL? }
    struct Rubrique: Identifiable { let id: Int; let nom: String; let sujets: [Sujet]; let cartes: [Carte] }

    var titre = ""
    var rubriques: [Rubrique] = []
    var sources = ""

    static let adresseParDefaut = "https://revue-presse-builder.mikeloup1976.workers.dev/"

    static func charger(_ adresse: String) async -> RevueDePresse? {
        let a = adresse.isEmpty ? adresseParDefaut : adresse
        guard let url = URL(string: a) else { return nil }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        req.setValue("TandemTV-iOS", forHTTPHeaderField: "User-Agent")
        guard let (data, rep) = try? await URLSession.shared.data(for: req),
              (rep as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        let r = lire(String(decoding: data, as: UTF8.self))
        return r.rubriques.isEmpty ? nil : r
    }

    static func lire(_ html: String) -> RevueDePresse {
        var r = RevueDePresse()
        r.titre = texte(premier(#"<h1[^>]*>([\s\S]*?)</h1>"#, html) ?? "")
        if let s = premier(#"Sources consultées pour cette revue\s*</div>\s*<div[^>]*>([\s\S]*?)</div>"#, html) {
            r.sources = texte(s)
        }
        // Decoupe par intertitre <h2>.
        let h2 = tous(#"<h2[^>]*>([\s\S]*?)</h2>"#, html)
        var n = 0
        for (i, m) in h2.enumerated() {
            let debut = m.range.upperBound
            let fin = i + 1 < h2.count ? h2[i + 1].range.lowerBound : html.endIndex
            let morceau = String(html[debut..<fin])
            let nom = texte(m.groupe)
            var sujets: [Sujet] = []
            for a in tous(#"<article[^>]*>([\s\S]*?)</article>"#, morceau) {
                let t = texte(premier(#"<h3[^>]*>([\s\S]*?)</h3>"#, a.groupe) ?? "")
                let ps = tous(#"<p[^>]*>([\s\S]*?)</p>"#, a.groupe).map { texte($0.groupe) }.filter { !$0.isEmpty }
                if !t.isEmpty { n += 1; sujets.append(Sujet(id: n, titre: t, paragraphes: ps)) }
            }
            var cartes: [Carte] = []
            if sujets.isEmpty {
                for a in tous(#"<a\s+href="([^"]*)"[^>]*>([\s\S]*?)</a>"#, morceau, groupes: 2) {
                    let feuilles = tous(#"<div[^>]*>\s*([^<]+?)\s*</div>"#, a.groupes[1]).map { texte($0.groupe) }.filter { !$0.isEmpty }
                    guard feuilles.count >= 2 else { continue }
                    let img = premier(#"<img[^>]*src="([^"]+)""#, a.groupes[1]).map { texte($0) }
                    let titre = feuilles.count >= 3 ? feuilles[2] : feuilles[1]
                    n += 1
                    cartes.append(Carte(id: n, source: feuilles[0], date: feuilles.count >= 3 ? feuilles[1] : "",
                                        titre: titre, extrait: feuilles.count >= 4 ? feuilles[3] : "",
                                        lien: URL(string: texte(a.groupes[0])), image: img.flatMap { URL(string: $0) }))
                }
            }
            if !sujets.isEmpty || !cartes.isEmpty {
                n += 1
                r.rubriques.append(Rubrique(id: n, nom: nom, sujets: sujets, cartes: cartes))
            }
        }
        return r
    }

    // MARK: outils

    private struct Trouve { let range: Range<String.Index>; let groupes: [String]; var groupe: String { groupes.first ?? "" } }

    private static func tous(_ motif: String, _ s: String, groupes: Int = 1) -> [Trouve] {
        guard let re = try? NSRegularExpression(pattern: motif) else { return [] }
        return re.matches(in: s, range: NSRange(s.startIndex..., in: s)).compactMap { m in
            guard let r = Range(m.range, in: s) else { return nil }
            let g = (1...groupes).map { i -> String in
                guard i < m.numberOfRanges, let gr = Range(m.range(at: i), in: s) else { return "" }
                return String(s[gr])
            }
            return Trouve(range: r, groupes: g)
        }
    }

    private static func premier(_ motif: String, _ s: String) -> String? { tous(motif, s).first?.groupe }

    /// Retire les balises, decode les entites, resserre les espaces.
    static func texte(_ s: String) -> String {
        var t = s.replacingOccurrences(of: #"<[^>]+>"#, with: " ", options: .regularExpression)
        let entites = ["&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#039;": "'", "&#39;": "'",
                       "&apos;": "'", "&nbsp;": " ", "&rsquo;": "’", "&lsquo;": "‘", "&laquo;": "«", "&raquo;": "»",
                       "&hellip;": "…", "&ndash;": "–", "&mdash;": "—", "&eacute;": "é", "&egrave;": "è", "&agrave;": "à"]
        // Entites numeriques (&#8217; &#x2019;).
        if let re = try? NSRegularExpression(pattern: #"&#(x?)([0-9a-fA-F]+);"#) {
            for m in re.matches(in: t, range: NSRange(t.startIndex..., in: t)).reversed() {
                guard let r = Range(m.range, in: t), let rh = Range(m.range(at: 1), in: t), let rn = Range(m.range(at: 2), in: t),
                      let code = UInt32(t[rn], radix: t[rh].isEmpty ? 10 : 16), let u = Unicode.Scalar(code),
                      code != 39 else { continue }
                t.replaceSubrange(r, with: String(Character(u)))
            }
        }
        for (e, c) in entites { t = t.replacingOccurrences(of: e, with: c) }
        return t.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
