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
                if directActif, let v = lecteur.visuelEmission {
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
