import SwiftUI
import AVKit

struct RadioEcran: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    @EnvironmentObject private var contenu: Contenu

    private var directActif: Bool { lecteur.source == .direct }

    var body: some View {
        VStack(spacing: 28) {
            Spacer(minLength: 4)
            Group {
                if let v = lecteur.visuelEmission {
                    Image(uiImage: v).resizable().scaledToFill()
                        .frame(width: 250, height: 250)
                } else {
                    Image("RadioPochette").resizable().scaledToFit()
                }
            }
                .frame(maxWidth: 250)
                .clipShape(RoundedRectangle(cornerRadius: 28))
                .shadow(color: Color(red: 0.4, green: 0.5, blue: 1).opacity(0.45), radius: 40, y: 10)
                .scaleEffect(directActif && lecteur.enLecture ? 1 : 0.92)
                .animation(.spring(duration: 0.4), value: lecteur.enLecture)

            VStack(spacing: 6) {
                HStack(spacing: 6) {
                    Circle().fill(Color("Rouge")).frame(width: 9, height: 9)
                    Text("À L'ANTENNE").font(.caption.bold()).foregroundStyle(Color("Rouge"))
                }
                Text(contenu.config.radio.nom).font(.title.bold())
                Text(!lecteur.titreEnCours.isEmpty ? lecteur.titreEnCours : "L'actualité d'Israël et du monde juif")
                    .font(.subheadline).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center).lineLimit(2)
                    .padding(.horizontal)
                ASuivre()
                    .padding(.top, 8)
            }

            Button {
                if directActif { lecteur.basculer() } else { lecteur.ecouterDirect() }
            } label: {
                ZStack {
                    Circle().fill(.white).frame(width: 84, height: 84)
                        .shadow(color: .white.opacity(0.25), radius: 18)
                    if directActif && lecteur.enAttente {
                        ProgressView().tint(.black).scaleEffect(1.4)
                    } else {
                        Image(systemName: directActif && lecteur.enLecture ? "pause.fill" : "play.fill")
                            .font(.system(size: 34, weight: .bold))
                            .foregroundStyle(Color(red: 0.09, green: 0, blue: 0.35))
                    }
                }
            }
            .accessibilityLabel(directActif && lecteur.enLecture ? "Pause" : "Écouter le direct")

            if let e = lecteur.erreur {
                Text(e).font(.footnote).foregroundStyle(Color("Rouge"))
            }

            HStack(spacing: 30) {
                RoutePicker().frame(width: 44, height: 44)
            }
            .foregroundStyle(.secondary)

            Spacer()
            Text("Aussi dans la voiture avec CarPlay")
                .font(.footnote).foregroundStyle(.tertiary)
                .padding(.bottom, 8)
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(
            RadialGradient(colors: [Color(red: 0.2, green: 0.12, blue: 0.55), Color("Nuit")],
                           center: .top, startRadius: 20, endRadius: 520)
                .ignoresSafeArea()
        )
    }
}

/// Bouton AirPlay / Bluetooth.
struct RoutePicker: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let v = AVRoutePickerView()
        v.tintColor = .secondaryLabel
        v.activeTintColor = UIColor(named: "Marine")
        return v
    }
    func updateUIView(_ uiView: AVRoutePickerView, context: Context) {}
}


/// « À suivre » sous le direct radio. Le Flash Info part a chaque heure
/// pile (programmateur du Mac mini) : c'est le prochain rendez-vous sur.
private struct ASuivre: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var maintenant = Date()

    private var prochainFlash: Date {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem") ?? .current
        let debut = cal.dateInterval(of: .hour, for: maintenant)?.start ?? maintenant
        return cal.date(byAdding: .hour, value: 1, to: debut) ?? maintenant
    }

    var body: some View {
        HStack(spacing: 10) {
            Text("À SUIVRE").font(.caption2.weight(.heavy)).tracking(0.6)
                .foregroundStyle(Color("Rouge"))
            if let s = lecteur.aSuivre {
                Text(Formats.heure.string(from: s.debut))
                    .font(.subheadline.monospacedDigit().bold())
                Text(s.emission).font(.subheadline.weight(.semibold)).lineLimit(2)
            } else {
                Text(Formats.heure.string(from: prochainFlash))
                    .font(.subheadline.monospacedDigit().bold())
                Label("Flash Info", systemImage: "bolt.fill").font(.subheadline.weight(.semibold))
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 14).padding(.vertical, 8)
        .background(.white.opacity(0.08), in: Capsule())
        .onReceive(Timer.publish(every: 30, on: .main, in: .common).autoconnect()) { maintenant = $0 }
    }
}
