import SwiftUI
import WebKit

struct VideoEcran: View {
    let video: Video
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                LecteurYouTube(id: video.id)
                    .aspectRatio(16 / 9, contentMode: .fit)
                    .background(.black)
                VStack(alignment: .leading, spacing: 10) {
                    Text(video.emission.uppercased()).font(.caption.bold()).foregroundStyle(Color("Marine"))
                    Text(video.titre).font(.title3.bold())
                    HStack(spacing: 12) {
                        if let d = video.date { Text(Formats.court.string(from: d)) }
                        if video.vues > 0 { Text("\(video.vues) vues") }
                    }
                    .font(.footnote).foregroundStyle(.secondary)
                    if !video.resume.isEmpty {
                        Text(video.resume).font(.body)
                    }
                    HStack {
                        ShareLink(item: video.lienSite) { Label("Partager", systemImage: "square.and.arrow.up") }
                        Spacer()
                        Link(destination: video.lienYouTube) { Label("YouTube", systemImage: "play.rectangle") }
                    }
                    .padding(.top, 4)
                }
                .padding(.horizontal)

                let autres = contenu.videos.filter { $0.emissionSlug == video.emissionSlug && $0.id != video.id }.prefix(10)
                if !autres.isEmpty {
                    Rangee(titre: "Dans la même émission") {
                        ForEach(Array(autres)) { v in
                            NavigationLink(value: v) { CarteVideo(video: v, largeur: 200) }.buttonStyle(.plain)
                        }
                    }
                    .padding(.top, 8)
                }
            }
            .padding(.bottom)
        }
        .navigationBarTitleDisplayMode(.inline)
        // Une video et la radio en meme temps, c'est deux voix : on coupe la radio.
        .onAppear { if lecteur.enLecture { lecteur.pause() } }
    }
}

/// Le lecteur officiel de YouTube, integre. C'est la seule facon autorisee
/// (par Apple et par YouTube) de lire une video YouTube dans une app.
struct LecteurYouTube: UIViewRepresentable {
    let id: String

    func makeUIView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        let w = WKWebView(frame: .zero, configuration: c)
        w.scrollView.isScrollEnabled = false
        w.isOpaque = false
        w.backgroundColor = .black
        charger(w)
        return w
    }

    func updateUIView(_ w: WKWebView, context: Context) {
        if w.url?.absoluteString.contains(id) != true { charger(w) }
    }

    private func charger(_ w: WKWebView) {
        // YouTube refuse les integrations sans « Referer » (erreur 153) :
        // on se presente comme le site.
        var comp = URLComponents(string: "https://www.youtube.com/embed/\(id)")!
        comp.queryItems = [
            URLQueryItem(name: "playsinline", value: "1"),
            URLQueryItem(name: "rel", value: "0"),
            URLQueryItem(name: "modestbranding", value: "1"),
            URLQueryItem(name: "origin", value: "https://www.tandemtv.net"),
        ]
        var req = URLRequest(url: comp.url!)
        req.setValue("https://www.tandemtv.net/", forHTTPHeaderField: "Referer")
        w.load(req)
    }
}
