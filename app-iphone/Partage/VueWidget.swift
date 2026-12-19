import SwiftUI
import WidgetKit
import AppIntents

/// Ce que montre le widget. Le meme fichier sert au widget et a l'app (pour
/// l'apercu), d'ou la famille passee en parametre.
struct VueWidget: View {
    let famille: WidgetFamily
    let flash: EditionFlash?

    var body: some View {
        switch famille {
        case .accessoryRectangular: verrouillage
        case .accessoryCircular: rond
        case .systemMedium: moyen
        default: petit
        }
    }

    private var bouton: some View {
        Button(intent: EcouterTandemRadio()) {
            Label("Écouter", systemImage: "play.fill")
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(Color(red: 0.09, green: 0, blue: 0.35))
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(.white, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private var entete: some View {
        HStack(spacing: 5) {
            Circle().fill(Color(red: 0.88, green: 0.12, blue: 0.22)).frame(width: 7, height: 7)
            Text("À L'ANTENNE").font(.system(size: 10, weight: .heavy)).foregroundStyle(.white.opacity(0.9))
        }
    }

    private var petit: some View {
        VStack(alignment: .leading, spacing: 6) {
            entete
            Text("Tandem\nRadio").font(.system(size: 22, weight: .black)).foregroundStyle(.white)
                .lineSpacing(-2)
            Spacer(minLength: 0)
            bouton
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var moyen: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                entete
                Text("Tandem\nRadio").font(.system(size: 22, weight: .black)).foregroundStyle(.white)
                Spacer(minLength: 0)
                bouton
            }
            VStack(alignment: .leading, spacing: 5) {
                Text(flash.map { "FLASH DU \($0.moment.uppercased())" } ?? "FLASH INFO")
                    .font(.system(size: 10, weight: .heavy))
                    .foregroundStyle(Color(red: 1, green: 0.36, blue: 0.45))
                ForEach((flash?.titres ?? ["Les titres du dernier Flash Info s'afficheront ici."]).prefix(3), id: \.self) { t in
                    Text(t).font(.system(size: 13, weight: .semibold)).foregroundStyle(.white)
                        .lineLimit(2)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var verrouillage: some View {
        HStack(spacing: 8) {
            Image(systemName: "dot.radiowaves.left.and.right").font(.title3)
            VStack(alignment: .leading, spacing: 1) {
                Text("Tandem Radio").font(.headline)
                Text(flash?.titres.first ?? "À l'antenne").font(.caption).lineLimit(2)
            }
        }
        .widgetURL(URL(string: "tandemtv://radio"))
    }

    private var rond: some View {
        ZStack {
            AccessoryWidgetBackground()
            Image(systemName: "dot.radiowaves.left.and.right").font(.title2)
        }
        .widgetURL(URL(string: "tandemtv://radio"))
    }
}

/// Le fond du widget, aux couleurs de Tandem.
struct FondWidget: View {
    var body: some View {
        LinearGradient(colors: [Color(red: 0.09, green: 0, blue: 0.35), Color(red: 0.25, green: 0.16, blue: 0.62)],
                       startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}
