import SwiftUI

struct AccueilEcran: View {
    @Binding var onglet: Onglet
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var flashOuvert: FlashOuvert?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                if let une = contenu.videos.first {
                    ALaUne(video: une, onglet: $onglet)
                } else {
                    Color.clear.frame(height: 120)
                    EtatVide(texte: "Impossible de joindre tandemtv.net.")
                }
                if !contenu.flashs.isEmpty {
                    BulleFlashs(editions: Array(contenu.flashs.prefix(9))) { i in
                        flashOuvert = FlashOuvert(index: i)
                    }
                }
                VStack(alignment: .leading, spacing: 10) {
                    Text("En direct").font(.title3.bold()).foregroundStyle(.white)
                    CarteTV(onglet: $onglet)
                    CarteRadio()
                }
                .padding(.horizontal)
                if contenu.videos.count > 1 {
                    Rangee(titre: "Nouveautés") {
                        ForEach(contenu.videos.dropFirst().prefix(12)) { v in
                            NavigationLink(value: v) { CarteVideo(video: v) }.buttonStyle(.plain)
                        }
                    }
                }
                ForEach(contenu.emissions.prefix(5)) { e in
                    Rangee(titre: e.titre) {
                        ForEach(contenu.videos(de: e).prefix(10)) { v in
                            NavigationLink(value: v) { CarteVideo(video: v, largeur: 200) }.buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(.bottom, 24)
        }
        .ignoresSafeArea(edges: .top)
        .background(Color("Nuit"))
        .refreshable { await contenu.charger() }
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
        .navigationDestination(for: EditionFlash.self) { FlashDetailEcran(flash: $0) }
        .fullScreenCover(item: $flashOuvert) { o in
            FlashVertical(editions: contenu.flashs, depart: o.index, fermer: { flashOuvert = nil })
        }
    }
}

struct FlashOuvert: Identifiable {
    let index: Int
    var id: Int { index }
}

// MARK: - La video a la une, plein ecran

struct ALaUne: View {
    let video: Video
    @Binding var onglet: Onglet
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        // La taille est fixee par un cadre vide : l'image (plus large que
        // l'ecran) est posee PAR-DESSUS et ne peut donc pas l'elargir.
        // Le fond : la vignette agrandie et floutee remplit l'ecran vertical.
        // Devant : la vignette ENTIERE, en 16/9, comme elle a ete dessinee.
        Color.clear
            .frame(maxWidth: .infinity)
            .frame(height: 600)
            .overlay {
                ImageAvecSecours(principale: imageHD, secours: video.vignette)
                    .blur(radius: 36)
                    .opacity(0.6)
            }
            .clipped()
            .overlay(alignment: .top) {
                ImageAvecSecours(principale: imageHD, secours: video.vignette)
                    .aspectRatio(16 / 9, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .shadow(color: .black.opacity(0.6), radius: 24, y: 12)
                    .padding(.horizontal, 16)
                    .padding(.top, 118)
            }
            .overlay {
                LinearGradient(
                    stops: [
                        .init(color: .black.opacity(0.35), location: 0),
                        .init(color: .clear, location: 0.2),
                        .init(color: .clear, location: 0.5),
                        .init(color: Color("Nuit").opacity(0.9), location: 0.72),
                        .init(color: Color("Nuit"), location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom
                )
                .allowsHitTesting(false)
            }
            .overlay(alignment: .bottomLeading) { textes }
            .overlay(alignment: .topLeading) {
                Image("LogoLancement").resizable().scaledToFit()
                    .frame(height: 44)
                    .shadow(color: .black.opacity(0.5), radius: 6)
                    .padding(.leading, 16)
                    .padding(.top, 58)
            }
    }

    private var imageHD: URL? { URL(string: "https://i.ytimg.com/vi/\(video.id)/maxresdefault.jpg") }

    private var textes: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("À LA UNE · \(video.emission.uppercased())")
                .font(.caption.weight(.heavy)).tracking(1.2)
                .foregroundStyle(Color("Rouge"))
                .lineLimit(1)
            Text(video.titre)
                .font(.system(size: 26, weight: .black))
                .foregroundStyle(.white)
                .lineLimit(3)
                .minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
                .shadow(radius: 8)
            HStack(spacing: 10) {
                NavigationLink(value: video) {
                    Label("Regarder", systemImage: "play.fill")
                        .font(.headline)
                        .foregroundStyle(.black)
                        .padding(.horizontal, 20).padding(.vertical, 12)
                        .background(.white, in: Capsule())
                }
                Button {
                    UserDefaults.standard.set("tv", forKey: "direct")
                    onglet = .radio
                } label: {
                    Label("TV", systemImage: "tv")
                        .font(.headline).foregroundStyle(.white)
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .background(.ultraThinMaterial, in: Capsule())
                }
                Button {
                    lecteur.ecouterDirect()
                } label: {
                    Label("Radio", systemImage: "dot.radiowaves.left.and.right")
                        .font(.headline).foregroundStyle(.white)
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .background(.ultraThinMaterial, in: Capsule())
                }
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 8)
    }
}

/// Une image, et une autre si la premiere n'existe pas (toutes les videos
/// YouTube n'ont pas de vignette haute definition).
struct ImageAvecSecours: View {
    let principale: URL?
    let secours: URL?

    var body: some View {
        AsyncImage(url: principale) { phase in
            switch phase {
            case .success(let image): image.resizable().scaledToFill()
            case .failure:
                AsyncImage(url: secours) { p in
                    if let image = p.image { image.resizable().scaledToFill() } else { Color("Nuit") }
                }
            default: Color("Nuit")
            }
        }
    }
}

// MARK: - Les Flash en bulles, comme des stories

struct BulleFlashs: View {
    let editions: [EditionFlash]
    let ouvrir: (Int) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Flash Info").font(.title3.bold()).foregroundStyle(.white).padding(.horizontal)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 16) {
                    ForEach(Array(editions.enumerated()), id: \.element.id) { i, f in
                        Button { ouvrir(i) } label: {
                            VStack(spacing: 6) {
                                ZStack {
                                    Circle()
                                        .strokeBorder(
                                            AngularGradient(colors: [Color("Rouge"), .orange, Color("Rouge"), .purple, Color("Rouge")],
                                                            center: .center),
                                            lineWidth: i == 0 ? 3.5 : 2)
                                        .opacity(i == 0 ? 1 : 0.55)
                                    Circle().fill(LinearGradient(colors: [Color(red: 0.16, green: 0.08, blue: 0.5), Color(red: 0.09, green: 0, blue: 0.3)],
                                                                 startPoint: .top, endPoint: .bottom)).padding(6)
                                    Image(systemName: IconeMoment.de(f.moment))
                                        .font(.system(size: 26, weight: .semibold))
                                        .foregroundStyle(.white)
                                }
                                .frame(width: 74, height: 74)
                                Text(f.moment.capitalized.isEmpty ? "Flash" : f.moment.capitalized)
                                    .font(.caption.bold()).foregroundStyle(.white)
                                Text(f.date.map { Formats.jourCourt.string(from: $0) } ?? "")
                                    .font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal)
            }
        }
    }
}

enum IconeMoment {
    static func de(_ moment: String) -> String {
        switch moment {
        case "matin": return "sunrise.fill"
        case "midi": return "sun.max.fill"
        case "soir": return "moon.stars.fill"
        default: return "bolt.fill"
        }
    }
}

// MARK: - La television

struct CarteTV: View {
    @Binding var onglet: Onglet

    var body: some View {
        Button {
            UserDefaults.standard.set("tv", forKey: "direct")
            onglet = .radio
        } label: {
            HStack(spacing: 14) {
                Image(systemName: "tv.fill")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 64, height: 64)
                    .background(Color("Rouge").gradient, in: RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 3) {
                    EnDirectPastille()
                    Text("Tandem TV").font(.headline)
                    Text("La chaîne en direct, 24 h sur 24")
                        .font(.caption).opacity(0.8).lineLimit(1)
                }
                Spacer()
                Image(systemName: "play.circle.fill").font(.system(size: 42))
            }
            .foregroundStyle(.white)
            .padding(14)
            .background(
                LinearGradient(colors: [Color(red: 0.45, green: 0.04, blue: 0.14), Color(red: 0.2, green: 0.02, blue: 0.2)],
                               startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: 20)
            )
        }
        .buttonStyle(.plain)
    }
}

// MARK: - La radio

struct CarteRadio: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    private var actif: Bool { lecteur.source == .direct }

    var body: some View {
        Button {
            if actif { lecteur.basculer() } else { lecteur.ecouterDirect() }
        } label: {
            HStack(spacing: 14) {
                Image("RadioPochette").resizable().scaledToFit()
                    .frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 3) {
                    EnDirectPastille()
                    Text("Tandem Radio").font(.headline)
                    Text(actif && !lecteur.titreEnCours.isEmpty ? lecteur.titreEnCours : "L'info et les émissions, 24 h sur 24")
                        .font(.caption).opacity(0.8).lineLimit(1)
                }
                Spacer()
                Image(systemName: actif && lecteur.enLecture ? "pause.circle.fill" : "play.circle.fill")
                    .font(.system(size: 42))
            }
            .foregroundStyle(.white)
            .padding(14)
            .background(
                LinearGradient(colors: [Color(red: 0.09, green: 0, blue: 0.35), Color(red: 0.25, green: 0.16, blue: 0.62)],
                               startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: 20)
            )
        }
        .buttonStyle(.plain)
    }
}

struct EnDirectPastille: View {
    var body: some View {
        HStack(spacing: 4) {
            Circle().fill(Color("Rouge")).frame(width: 7, height: 7)
            Text("EN DIRECT").font(.caption2.weight(.heavy))
        }
    }
}

struct CarteFlash: View {
    let flash: EditionFlash

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("FLASH INFO", systemImage: "bolt.fill").font(.caption.bold()).foregroundStyle(Color("Rouge"))
            ForEach(flash.titres.prefix(4), id: \.self) { t in
                Text(t).font(.subheadline)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
    }
}
