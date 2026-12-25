import SwiftUI
import AVKit

struct RadioEcran: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    @EnvironmentObject private var contenu: Contenu

    private var directActif: Bool { lecteur.source == .direct }

    /// « Emission — titre de l'episode » : on separe les deux.
    private var morceaux: (emission: String, titre: String) {
        let m = lecteur.titreEnCours.components(separatedBy: " — ")
        if m.count > 1 { return (m[0], m.dropFirst().joined(separator: " — ")) }
        return (lecteur.titreEnCours.isEmpty ? "L'actualité d'Israël et du monde juif" : lecteur.titreEnCours, "")
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                // Le visuel de l'episode en cours, entier sur fond flou (comme
                // sur l'accueil), sinon la pochette, sinon le logo.
                ZStack {
                    Color("Marine")
                    if let url = lecteur.vignetteEpisode {
                        AsyncImage(url: url) { phase in
                            if let image = phase.image {
                                Color.clear
                                    .overlay { image.resizable().scaledToFill().blur(radius: 16).opacity(0.6) }
                                    .overlay { image.resizable().scaledToFit() }
                                    .clipped()
                            } else { pochette }
                        }
                    } else { pochette }
                }
                .frame(width: 280, height: 280)
                .clipShape(RoundedRectangle(cornerRadius: 28))
                .shadow(color: Color(red: 0.4, green: 0.5, blue: 1).opacity(0.45), radius: 40, y: 10)
                .scaleEffect(directActif && lecteur.enLecture ? 1 : 0.94)
                .animation(.spring(duration: 0.4), value: lecteur.enLecture)
                .padding(.top, 12)

                VStack(spacing: 6) {
                    HStack(spacing: 6) {
                        Circle().fill(Color("Rouge")).frame(width: 9, height: 9)
                        Text("À L'ANTENNE").font(.caption.bold()).foregroundStyle(Color("Rouge"))
                    }
                    Text(morceaux.emission).font(.title2.bold())
                        .multilineTextAlignment(.center).lineLimit(2)
                    if !morceaux.titre.isEmpty {
                        Text(morceaux.titre).font(.subheadline).foregroundStyle(.secondary)
                            .multilineTextAlignment(.center).lineLimit(3)
                    }
                }
                .padding(.horizontal)

                HStack(spacing: 36) {
                    MinuteurRadio().frame(width: 44, height: 44)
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
                    .accessibilityLabel(directActif && lecteur.enLecture ? "Pause" : "Écouter Tandem Radio")
                    RoutePicker().frame(width: 44, height: 44)
                }

                // Partager (Michael, 25/12) : le bouche-a-oreille, souvent par WhatsApp.
                ShareLink(item: URL(string: "https://www.tandemtv.net/tandem-radio/")!,
                          message: Text("J'écoute Tandem Radio")) {
                    Label("Partager", systemImage: "square.and.arrow.up")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color.tandemCiel)
                }

                if let e = lecteur.erreur {
                    Text(e).font(.footnote).foregroundStyle(Color("Rouge"))
                }

                AuProgramme()
            }
            .padding()
            .padding(.bottom, 90)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(
            RadialGradient(colors: [Color(red: 0.2, green: 0.12, blue: 0.55), Color("Nuit")],
                           center: .top, startRadius: 20, endRadius: 520)
                .ignoresSafeArea()
        )
    }

    @ViewBuilder private var pochette: some View {
        if let v = lecteur.visuelEmission {
            Image(uiImage: v).resizable().scaledToFill()
        } else {
            Image("RadioPochette").resizable().scaledToFit()
        }
    }
}

/// « Au programme » : les prochaines emissions de Tandem Radio, publiees par
/// le programmateur du Mac mini. Sans programme publie : le prochain Flash.
private struct AuProgramme: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var maintenant = Date()

    private var prochainFlash: Date {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem") ?? .current
        let debut = cal.dateInterval(of: .hour, for: maintenant)?.start ?? maintenant
        return cal.date(byAdding: .hour, value: 1, to: debut) ?? maintenant
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("AU PROGRAMME").font(.caption.weight(.heavy)).tracking(0.8)
                .foregroundStyle(Color("Rouge"))
                .padding(.bottom, 10)
            if lecteur.programme.isEmpty {
                ligne(Formats.heure.string(from: prochainFlash), "Flash Info", "")
            } else {
                ForEach(Array(lecteur.programme.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { Divider().overlay(.white.opacity(0.12)) }
                    ligne(Formats.heure.string(from: p.debut), p.emission, p.titre)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .onReceive(Timer.publish(every: 30, on: .main, in: .common).autoconnect()) { maintenant = $0 }
    }

    private func ligne(_ heure: String, _ emission: String, _ titre: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            Text(heure).font(.subheadline.monospacedDigit().bold()).foregroundStyle(.white)
                .frame(width: 50, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(emission).font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                if !titre.isEmpty {
                    Text(titre).font(.caption).foregroundStyle(.white.opacity(0.65)).lineLimit(2)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 8)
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

/// Minuteur de sommeil : arreter la radio dans 15, 30 ou 60 minutes (25/12).
private struct MinuteurRadio: View {
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        Menu {
            if lecteur.finMinuteur != nil {
                Button("Annuler le minuteur", systemImage: "xmark") { lecteur.minuteur(minutes: nil) }
            }
            ForEach([15, 30, 60], id: \.self) { m in
                Button("Arrêter dans \(m) min") { lecteur.minuteur(minutes: m) }
            }
        } label: {
            TimelineView(.periodic(from: .now, by: 30)) { ctx in
                VStack(spacing: 1) {
                    Image(systemName: lecteur.finMinuteur == nil ? "moon.zzz" : "moon.zzz.fill")
                        .font(.title3)
                    if let fin = lecteur.finMinuteur {
                        Text("\(max(1, Int(ceil(fin.timeIntervalSince(ctx.date) / 60)))) min")
                            .font(.caption2.monospacedDigit().bold())
                    }
                }
                .foregroundStyle(lecteur.finMinuteur == nil ? .white : Color.tandemCiel)
                .frame(width: 44, height: 44)
            }
        }
        .accessibilityLabel("Minuteur de la radio")
    }
}
