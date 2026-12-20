import SwiftUI
import WidgetKit

/// Apercu des widgets dans l'app (« -ouvrir widget »), pour les captures :
/// le simulateur ne sait pas poser un widget sur l'ecran d'accueil tout seul.
struct ApercuWidgets: View {
    @EnvironmentObject private var contenu: Contenu
    @Environment(\.dismiss) private var fermer

    var body: some View {
        ZStack {
            LinearGradient(colors: [.indigo, .purple.opacity(0.7), .black], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            VStack(spacing: 26) {
                Text("Widgets").font(.largeTitle.bold()).foregroundStyle(.white)
                HStack(spacing: 22) {
                    boite(.systemSmall).frame(width: 158, height: 158)
                    VStack(spacing: 12) {
                        boite(.accessoryCircular).frame(width: 64, height: 64)
                            .background(.white.opacity(0.15), in: Circle())
                        Text("Écran\nverrouillé").font(.caption).foregroundStyle(.white.opacity(0.8))
                            .multilineTextAlignment(.center)
                    }
                }
                boite(.systemMedium).frame(width: 338, height: 158)
                boite(.accessoryRectangular).frame(width: 170, height: 72)
                    .foregroundStyle(.white)
                    .padding(8)
                    .background(.white.opacity(0.15), in: RoundedRectangle(cornerRadius: 14))
                Spacer()
                Button("Fermer") { fermer() }.foregroundStyle(.white)
            }
            .padding(.top, 30)
        }
    }

    @ViewBuilder
    private func boite(_ f: WidgetFamily) -> some View {
        if f == .systemSmall || f == .systemMedium {
            VueWidget(famille: f, flash: contenu.dernierFlash)
                .padding(16)
                .background(FondWidget())
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        } else {
            VueWidget(famille: f, flash: contenu.dernierFlash).foregroundStyle(.white)
        }
    }
}
