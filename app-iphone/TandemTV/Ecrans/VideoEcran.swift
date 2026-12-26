import SwiftUI
import WebKit

struct VideoEcran: View {
    let video: Video
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio

    @State private var resumeOuvert = false
    @State private var lecteurPret = false
    @ObservedObject private var memoire = Memoire.shared

    private var lienEcrire: URL? {
        let adresse = contenu.config.liens.contact.isEmpty ? "contact@tandemtv.org" : contenu.config.liens.contact
        var c = URLComponents()
        c.scheme = "mailto"
        c.path = adresse
        c.queryItems = [URLQueryItem(name: "subject", value: "\(video.emission) : \(video.titre)")]
        return c.url
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                LecteurYouTube(id: video.id, depart: Memoire.shared.positions[video.id] ?? 0, pret: $lecteurPret)
                    .aspectRatio(16 / 9, contentMode: .fit)
                    .background(.black)
                    // La vignette et un bouton lecture le temps que YouTube
                    // charge, au lieu d'un rectangle noir (Michael, 25/12).
                    .overlay {
                        if !lecteurPret {
                            ZStack {
                                Color.black
                                AsyncImage(url: video.vignette) { i in i.resizable().scaledToFill() } placeholder: { Color.black }
                                Image(systemName: "play.fill")
                                    .font(.system(size: 26, weight: .bold))
                                    .foregroundStyle(.white)
                                    .frame(width: 64, height: 64)
                                    .background(Color("Rouge"), in: Circle())
                                    .shadow(color: .black.opacity(0.4), radius: 8)
                            }
                            .clipped()
                            .allowsHitTesting(false)
                            .transition(.opacity)
                        }
                    }
                    .animation(.easeOut(duration: 0.25), value: lecteurPret)

                VStack(alignment: .leading, spacing: 12) {
                    Text(video.emission.uppercased())
                        .font(.caption.weight(.heavy)).tracking(1)
                        .foregroundStyle(Color("Rouge"))
                    Text(video.titre)
                        .taille(24, .black, relativeTo: .title2)
                        .foregroundStyle(.white)
                    HStack(spacing: 10) {
                        if let d = video.date { Text(Formats.court.string(from: d)) }
                        if !video.dureeLisible.isEmpty { Text("·"); Text(video.dureeLisible) }
                        if video.vues > 0 { Text("·"); Text("\(video.vues) vues") }
                    }
                    .font(.footnote).foregroundStyle(.secondary)

                    HStack(spacing: 8) {
                        Button { memoire.basculerMaListe(video.id) } label: {
                            Action(icone: memoire.dansMaListe(video.id) ? "checkmark" : "plus",
                                   texte: "Ma liste")
                        }
                        ShareLink(item: video.lienSite) { Action(icone: "square.and.arrow.up", texte: "Partager") }
                        Link(destination: video.lienYouTube) { Action(icone: "play.rectangle.fill", texte: "YouTube") }
                        Button { LecteurAudio.shared.ecouterDirect() } label: {
                            Action(icone: "dot.radiowaves.left.and.right", texte: "Radio")
                        }
                        // « Nous écrire » (Michael, 25/12) : une question a l'invite ou
                        // une reaction a l'emission, sur la boite de contact.
                        if let mail = lienEcrire {
                            Link(destination: mail) { Action(icone: "envelope.fill", texte: "Nous écrire") }
                        }
                    }
                    .buttonStyle(.plain)
                    .padding(.vertical, 4)

                    if !video.resume.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(video.resume)
                                .font(.subheadline).foregroundStyle(.white.opacity(0.85))
                                .lineLimit(resumeOuvert ? nil : 3)
                            Text(resumeOuvert ? "Réduire" : "Afficher plus")
                                .font(.subheadline.bold()).foregroundStyle(.white)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 14))
                        .onTapGesture { withAnimation(.snappy) { resumeOuvert.toggle() } }
                    }
                }
                .padding(.horizontal)

                // « Avec… » (beta-testeur, 26/12 : « c'est qui ? »).
                let gens = contenu.personnes(de: video)
                if !gens.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(gens.count > 1 ? "Les intervenants" : "L'intervenant")
                            .font(Police.titre(19)).foregroundStyle(.white)
                        ForEach(gens) { p in
                            NavigationLink { PersonneEcran(personne: p) } label: { LigneIntervenant(personne: p) }
                                .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal)
                }

                let autres = contenu.videos.filter { $0.emissionSlug == video.emissionSlug && $0.id != video.id }.prefix(10)
                if !autres.isEmpty {
                    Rangee(titre: "Dans la même émission") {
                        ForEach(Array(autres)) { v in
                            NavigationLink { VideoEcran(video: v) } label: { CarteVideo(video: v, largeur: 220) }.buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(.bottom)
        }
        .background(Color("Nuit"))
        .navigationBarTitleDisplayMode(.inline)
        // Une video et la radio en meme temps, c'est deux voix : on coupe la radio.
        .onAppear { if lecteur.enLecture { lecteur.pause() } }
    }
}

/// Un intervenant sous la video : photo, nom, une ligne, et sa fiche.
struct LigneIntervenant: View {
    let personne: Personne

    private var ligne: String {
        if !personne.role.isEmpty { return personne.role }
        let t = personne.texte.split(separator: ".").first.map(String.init) ?? ""
        return t.trimmingCharacters(in: .whitespaces)
    }

    var body: some View {
        HStack(spacing: 12) {
            PortraitPersonne(personne: personne)
                .frame(width: 52, height: 52)
                .clipShape(Circle())
                .overlay(Circle().strokeBorder(Color.tandemCiel.opacity(0.5), lineWidth: 1.5))
            VStack(alignment: .leading, spacing: 2) {
                Text(personne.nom).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                if !ligne.isEmpty {
                    Text(ligne).font(.caption).foregroundStyle(.white.opacity(0.7)).lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
            }
            Spacer(minLength: 6)
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(.secondary)
        }
        .padding(10)
        .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .contentShape(Rectangle())
    }
}

struct Action: View {
    let icone: String
    let texte: String

    var body: some View {
        VStack(spacing: 5) {
            Image(systemName: icone).font(.title3)
                .frame(width: 48, height: 48)
                .background(.white.opacity(0.1), in: Circle())
            Text(texte).font(.caption2).lineLimit(1).minimumScaleFactor(0.75)
        }
        .frame(width: 62)
        .foregroundStyle(.white)
    }
}

/// Le lecteur officiel de YouTube, integre. C'est la seule facon autorisee
/// (par Apple et par YouTube) de lire une video YouTube dans une app.
struct LecteurYouTube: UIViewRepresentable {
    let id: String
    /// Ou reprendre (secondes) : la position notee la derniere fois.
    var depart: Double = 0
    /// Passe a vrai quand la page de YouTube est chargee (la vignette s'efface).
    var pret: Binding<Bool>? = nil

    final class Coordinateur: NSObject, WKNavigationDelegate {
        weak var vue: WKWebView?
        var minuteur: Timer?
        var pret: Binding<Bool>?
        deinit { minuteur?.invalidate() }
        func montrer() { DispatchQueue.main.async { self.pret?.wrappedValue = true } }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            // Le lecteur se dessine un instant apres la fin du chargement.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.montrer() }
        }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { montrer() }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { montrer() }
    }

    func makeCoordinator() -> Coordinateur { Coordinateur() }

    func makeUIView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        let w = WKWebView(frame: .zero, configuration: c)
        w.scrollView.isScrollEnabled = false
        w.isOpaque = false
        w.backgroundColor = .black
        context.coordinator.pret = pret
        w.navigationDelegate = context.coordinator
        charger(w)
        // Filet : jamais plus de 6 s de vignette.
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak co = context.coordinator] in co?.montrer() }
        // Toutes les 5 s, on note ou en est la video (pour « Reprendre »).
        context.coordinator.vue = w
        let videoId = id
        context.coordinator.minuteur = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak co = context.coordinator] _ in
            co?.vue?.evaluateJavaScript("(function(){var v=document.querySelector('video');return v?v.currentTime:-1})()") { r, _ in
                if let t = r as? Double, t > 0 {
                    Task { @MainActor in Memoire.shared.noterPosition(t, video: videoId) }
                }
            }
        }
        return w
    }

    static func dismantleUIView(_ w: WKWebView, coordinator: Coordinateur) {
        coordinator.minuteur?.invalidate()
    }

    func updateUIView(_ w: WKWebView, context: Context) {
        if w.url?.absoluteString.contains(id) != true { charger(w) }
    }

    private func charger(_ w: WKWebView) {
        // youtube-nocookie : la version qui depose le moins de traceurs, comme le site.
        // YouTube refuse les integrations sans « Referer » (erreur 153) :
        // on se presente comme le site.
        var comp = URLComponents(string: "https://www.youtube-nocookie.com/embed/\(id)")!
        comp.queryItems = [
            URLQueryItem(name: "playsinline", value: "1"),
            URLQueryItem(name: "rel", value: "0"),
            URLQueryItem(name: "modestbranding", value: "1"),
            URLQueryItem(name: "origin", value: "https://www.tandemtv.net"),
        ]
        if depart > 10 { comp.queryItems?.append(URLQueryItem(name: "start", value: String(Int(depart) - 3))) }
        var req = URLRequest(url: comp.url!)
        req.setValue("https://www.tandemtv.net/", forHTTPHeaderField: "Referer")
        w.load(req)
    }
}
