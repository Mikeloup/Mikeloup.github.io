import SwiftUI
import SafariServices

// MARK: - Vignette

struct Vignette: View {
    let url: URL?
    var duree: String = ""

    var body: some View {
        AsyncImage(url: url) { phase in
            switch phase {
            case .success(let image): image.resizable().scaledToFill()
            default: Rectangle().fill(Color("Marine").opacity(0.15))
                .overlay(Image(systemName: "play.tv").foregroundStyle(.secondary))
            }
        }
        .aspectRatio(16 / 9, contentMode: .fit)
        .clipped()
        .overlay(alignment: .bottomTrailing) {
            if !duree.isEmpty {
                Text(duree).font(.caption2.monospacedDigit().bold())
                    .padding(.horizontal, 5).padding(.vertical, 2)
                    .background(.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 4))
                    .foregroundStyle(.white).padding(6)
            }
        }
    }
}

// MARK: - Video en carte (rangees horizontales)

struct CarteVideo: View {
    let video: Video
    var largeur: CGFloat = 250

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Vignette(url: video.vignette, duree: video.dureeLisible)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            Text(video.titreCourt).font(.subheadline.weight(.semibold)).lineLimit(2)
                .multilineTextAlignment(.leading).foregroundStyle(.primary)
            Text(video.emission).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(width: largeur, alignment: .leading)
    }
}

// MARK: - Video en ligne (listes)

struct LigneVideo: View {
    let video: Video

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Vignette(url: video.vignette, duree: video.dureeLisible)
                .frame(width: 140)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            VStack(alignment: .leading, spacing: 4) {
                Text(video.titre).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(3)
                Text(video.emission).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                Text(Formats.ilYA(video.date)).font(.caption2).foregroundStyle(.tertiary)
            }
        }
        .padding(.vertical, 2)
    }
}

// MARK: - Rangee horizontale titree

struct Rangee<C: View>: View {
    let titre: String
    var action: (() -> Void)? = nil
    @ViewBuilder let contenu: () -> C

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(titre).font(.title3.bold()).foregroundStyle(.white)
                Spacer()
                if let action {
                    Button("Tout voir", action: action).font(.subheadline.weight(.semibold))
                }
            }
            .padding(.horizontal)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: 14) { contenu() }
                    .padding(.horizontal)
            }
        }
    }
}

// MARK: - Mini lecteur (au-dessus des onglets)

struct MiniLecteur: View {
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        if lecteur.source != nil {
            HStack(spacing: 12) {
                Image("RadioPochette").resizable().scaledToFit()
                    .frame(width: 40, height: 40)
                    .clipShape(RoundedRectangle(cornerRadius: 6))
                VStack(alignment: .leading, spacing: 1) {
                    Text(lecteur.titreAffiche).font(.subheadline.bold()).lineLimit(1)
                    Text(lecteur.sousTitreAffiche).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer()
                Button { lecteur.basculer() } label: {
                    Image(systemName: lecteur.enLecture || lecteur.enAttente ? "pause.fill" : "play.fill")
                        .font(.title2)
                }
                .accessibilityLabel(lecteur.enLecture || lecteur.enAttente ? "Pause" : "Lecture")
                Button { lecteur.arreter() } label: {
                    Image(systemName: "xmark").font(.body.bold()).foregroundStyle(.secondary)
                }
                .accessibilityLabel("Arrêter la lecture")
            }
            .padding(.horizontal, 14).padding(.vertical, 8)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal, 8).padding(.bottom, 4)
        }
    }
}

extension View {
    func avecMiniLecteur() -> some View {
        safeAreaInset(edge: .bottom) { MiniLecteur() }
    }
}

// MARK: - Page web dans l'app (articles de presse, pages du site)

struct PageWeb: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController {
        SFSafariViewController(url: url)
    }
    func updateUIViewController(_ vc: SFSafariViewController, context: Context) {}
}

struct LienWeb: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}

// MARK: - Etat vide

struct EtatVide: View {
    let texte: String
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        VStack(spacing: 12) {
            if contenu.chargement {
                ProgressView()
            } else {
                Image(systemName: "wifi.exclamationmark").font(.largeTitle).foregroundStyle(.secondary)
                Text(texte).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("Réessayer") { Task { await contenu.charger() } }
            }
        }
        .frame(maxWidth: .infinity).padding(40)
    }
}


extension Video {
    /// Le titre sans la signature « | Nom de l'invite » : l'emission est
    /// deja ecrite dessous, et la carte tient en deux lignes (Michael, 19/12).
    var titreCourt: String {
        guard let r = titre.range(of: " | ", options: .backwards) else { return titre }
        let debut = titre[..<r.lowerBound].trimmingCharacters(in: .whitespaces)
        return debut.count >= 12 ? debut : titre
    }
}

// MARK: - Horloge des ecrans « a l'antenne »

extension View {
    /// Donne l'heure toutes les `secondes`, et tout de suite au retour dans
    /// l'app (Michael, 26/12 : apres une pause, l'accueil gardait l'emission
    /// d'avant jusqu'au tic suivant de la minuterie).
    func horloge(toutes secondes: TimeInterval, _ action: @escaping (Date) -> Void) -> some View {
        self
            .onReceive(Timer.publish(every: secondes, on: .main, in: .common).autoconnect()) { action($0) }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in action(Date()) }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in action(Date()) }
    }
}
