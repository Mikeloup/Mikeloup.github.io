import SwiftUI
import Vision

/// Le portrait d'une personne : sa photo quand le site en a une ; sinon son
/// visage, decoupe automatiquement dans la vignette d'une de ses videos
/// (Michael, 19/12 : plus de vignettes avec du texte a la place des visages).
struct PortraitPersonne: View {
    @EnvironmentObject private var contenu: Contenu
    let personne: Personne
    var fond: Color = Color("Marine")
    @State private var image: UIImage?
    @State private var fini = false

    var body: some View {
        ZStack {
            fond
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else if fini {
                Text(initiales).font(.system(size: 34, weight: .heavy)).foregroundStyle(.white.opacity(0.55))
            } else {
                ProgressView().tint(.white.opacity(0.5))
            }
        }
        .task(id: personne.slug) { await charger() }
    }

    private var initiales: String {
        personne.nom.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined()
    }

    private func charger() async {
        // D'abord le portrait valide (tete et epaules), sinon la photo du site.
        if let u = Portraits.url(personne.slug) {
            image = await Recadreur.shared.image(u, visage: false)
        }
        if image == nil, let u = Site.url(personne.photo) {
            image = await Recadreur.shared.image(u, visage: false)
        }
        if image == nil {
            // Les vignettes des videos ou la personne apparait, la plus recente d'abord.
            for v in contenu.videos(de: personne).prefix(4) {
                guard let u = v.vignette else { continue }
                if let i = await Recadreur.shared.image(u, visage: true) { image = i; break }
            }
        }
        fini = true
    }
}

/// Telecharge et, au besoin, recadre sur le plus grand visage. Garde en memoire.
actor Recadreur {
    static let shared = Recadreur()
    private var cache: [String: UIImage] = [:]
    private var echecs: Set<String> = []

    func image(_ url: URL, visage: Bool) async -> UIImage? {
        let cle = url.absoluteString + (visage ? "#v" : "")
        if let i = cache[cle] { return i }
        if echecs.contains(cle) { return nil }
        guard let (data, _) = try? await URLSession.shared.data(from: url),
              let brute = UIImage(data: data) else { echecs.insert(cle); return nil }
        let resultat = visage ? Self.visage(brute) : brute
        if let resultat { cache[cle] = resultat } else { echecs.insert(cle) }
        return resultat
    }

    /// Le plus grand visage, dans un carre un peu plus large que lui.
    private static func visage(_ image: UIImage) -> UIImage? {
        guard let cg = image.cgImage else { return nil }
        let req = VNDetectFaceRectanglesRequest()
        try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
        guard let f = (req.results ?? []).max(by: { $0.boundingBox.width < $1.boundingBox.width }),
              f.boundingBox.width > 0.06 else { return nil }
        let w = CGFloat(cg.width), h = CGFloat(cg.height)
        let b = f.boundingBox
        // Vision compte depuis le bas ; l'image depuis le haut.
        let cx = b.midX * w, cy = (1 - b.midY) * h
        var cote = max(b.width * w, b.height * h) * 2.0
        cote = min(cote, w, h)
        var x = cx - cote / 2, y = cy - cote / 2 - cote * 0.06
        x = min(max(0, x), w - cote); y = min(max(0, y), h - cote)
        guard let coupe = cg.cropping(to: CGRect(x: x, y: y, width: cote, height: cote).integral) else { return nil }
        return UIImage(cgImage: coupe)
    }
}
