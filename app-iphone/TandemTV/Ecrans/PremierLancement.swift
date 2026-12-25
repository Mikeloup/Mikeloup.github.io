import SwiftUI

/// Accueil au premier lancement (Michael, 25/12) : trois ecrans a faire
/// glisser, une seule fois. Un nouvel utilisateur comprend tout de suite qui
/// on est, puis on lui propose les notifications du Flash.
struct PremierLancement: View {
    let fini: () -> Void
    @State private var page = 0

    private struct Page {
        let icone: String
        let titre: String
        let texte: String
    }

    private let pages = [
        Page(icone: "tv", titre: "Tandem TV",
             texte: "La chaîne francophone d'Israël, sur Annatel canal 14 et ici, dans l'app."),
        Page(icone: "car.fill", titre: "Tandem Radio",
             texte: "La radio partout avec vous, et dans la voiture avec CarPlay."),
        Page(icone: "bolt.fill", titre: "Le Flash Info",
             texte: "L'essentiel de l'actualité d'Israël, le matin, à midi et le soir."),
    ]

    var body: some View {
        ZStack {
            Color("Nuit").ignoresSafeArea()
            VStack(spacing: 0) {
                Image("LogoLancement").resizable().scaledToFit().frame(height: 56)
                    .padding(.top, 40)
                TabView(selection: $page) {
                    ForEach(pages.indices, id: \.self) { i in
                        VStack(spacing: 22) {
                            Spacer()
                            Image(systemName: pages[i].icone)
                                .font(.system(size: 64, weight: .semibold))
                                .foregroundStyle(i == 2 ? Color("Rouge") : Color.tandemCiel)
                            Text(pages[i].titre)
                                .font(Police.logo(34, relativeTo: .largeTitle))
                                .foregroundStyle(.white)
                            Text(pages[i].texte)
                                .font(.title3)
                                .foregroundStyle(.white.opacity(0.85))
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 32)
                            Spacer()
                        }
                        .tag(i)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .always))

                VStack(spacing: 12) {
                    if page < pages.count - 1 {
                        Button { withAnimation { page += 1 } } label: {
                            Text("Continuer").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        Button("Passer") { fini() }
                            .foregroundStyle(.secondary)
                    } else {
                        Button {
                            Notifications.demander { _ in DispatchQueue.main.async { fini() } }
                        } label: {
                            Text("Recevoir les Flash Info").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        Button("Plus tard") { fini() }
                            .foregroundStyle(.secondary)
                    }
                }
                .font(.headline)
                .controlSize(.large)
                .tint(Color("Rouge"))
                .padding(.horizontal, 28)
                .padding(.bottom, 28)
            }
        }
    }
}
