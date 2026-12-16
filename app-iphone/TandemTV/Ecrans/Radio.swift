import SwiftUI
import AVKit

struct RadioEcran: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    @EnvironmentObject private var contenu: Contenu

    private var directActif: Bool { lecteur.source == .direct }

    var body: some View {
        VStack(spacing: 28) {
            Spacer(minLength: 10)
            Image("RadioPochette")
                .resizable().scaledToFit()
                .frame(maxWidth: 280)
                .clipShape(RoundedRectangle(cornerRadius: 28))
                .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
                .scaleEffect(directActif && lecteur.enLecture ? 1 : 0.92)
                .animation(.spring(duration: 0.4), value: lecteur.enLecture)

            VStack(spacing: 6) {
                HStack(spacing: 6) {
                    Circle().fill(Color("Rouge")).frame(width: 9, height: 9)
                    Text("EN DIRECT").font(.caption.bold()).foregroundStyle(Color("Rouge"))
                }
                Text(contenu.config.radio.nom).font(.title.bold())
                Text(directActif && !lecteur.titreEnCours.isEmpty ? lecteur.titreEnCours : "L'actualité d'Israël et du monde juif")
                    .font(.subheadline).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center).lineLimit(2)
                    .padding(.horizontal)
            }

            Button {
                if directActif { lecteur.basculer() } else { lecteur.ecouterDirect() }
            } label: {
                ZStack {
                    Circle().fill(Color("Marine")).frame(width: 84, height: 84)
                    if directActif && lecteur.enAttente {
                        ProgressView().tint(.white).scaleEffect(1.4)
                    } else {
                        Image(systemName: directActif && lecteur.enLecture ? "pause.fill" : "play.fill")
                            .font(.system(size: 34, weight: .bold)).foregroundStyle(.white)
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
        .navigationTitle("Radio")
        .navigationBarTitleDisplayMode(.inline)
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
