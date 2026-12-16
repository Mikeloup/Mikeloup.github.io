import SwiftUI

struct AccueilEcran: View {
    @Binding var onglet: Onglet
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                boutonRadio
                if let flash = contenu.dernierFlash {
                    NavigationLink(value: flash) { CarteFlash(flash: flash) }
                        .buttonStyle(.plain)
                        .padding(.horizontal)
                }
                if contenu.videos.isEmpty {
                    EtatVide(texte: "Impossible de joindre tandemtv.net.")
                } else {
                    Rangee(titre: "Dernières vidéos") {
                        ForEach(contenu.videos.prefix(12)) { v in
                            NavigationLink(value: v) { CarteVideo(video: v) }.buttonStyle(.plain)
                        }
                    }
                    ForEach(contenu.emissions.prefix(4)) { e in
                        Rangee(titre: e.titre) {
                            ForEach(contenu.videos(de: e).prefix(10)) { v in
                                NavigationLink(value: v) { CarteVideo(video: v, largeur: 200) }.buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
            .padding(.vertical)
        }
        .refreshable { await contenu.charger() }
        .navigationTitle("Tandem TV")
        .toolbar {
            ToolbarItem(placement: .principal) {
                Image("LogoLancement").resizable().scaledToFit().frame(height: 30)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
        .navigationDestination(for: EditionFlash.self) { FlashDetailEcran(flash: $0) }
    }

    private var boutonRadio: some View {
        Button {
            if lecteur.source == .direct { lecteur.basculer() } else { lecteur.ecouterDirect() }
        } label: {
            HStack(spacing: 14) {
                Image(systemName: lecteur.source == .direct && lecteur.enLecture ? "pause.circle.fill" : "play.circle.fill")
                    .font(.system(size: 44))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Écouter Tandem Radio").font(.headline)
                    Text(lecteur.source == .direct && !lecteur.titreEnCours.isEmpty ? lecteur.titreEnCours : "En direct, 24 h sur 24")
                        .font(.subheadline).opacity(0.85).lineLimit(1)
                }
                Spacer()
                EnDirectPastille()
            }
            .foregroundStyle(.white)
            .padding()
            .background(
                LinearGradient(colors: [Color(red: 0.09, green: 0, blue: 0.35), Color(red: 0.23, green: 0.15, blue: 0.6)],
                               startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: 18)
            )
        }
        .buttonStyle(.plain)
        .padding(.horizontal)
    }
}

struct EnDirectPastille: View {
    var body: some View {
        HStack(spacing: 4) {
            Circle().fill(Color("Rouge")).frame(width: 8, height: 8)
            Text("DIRECT").font(.caption2.bold())
        }
        .padding(.horizontal, 8).padding(.vertical, 4)
        .background(.white.opacity(0.15), in: Capsule())
    }
}

struct CarteFlash: View {
    let flash: EditionFlash

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("FLASH INFO", systemImage: "bolt.fill").font(.caption.bold()).foregroundStyle(Color("Rouge"))
                Spacer()
                Text(flash.intitule).font(.caption).foregroundStyle(.secondary)
            }
            ForEach(flash.titres.prefix(4), id: \.self) { t in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Circle().fill(Color("Marine")).frame(width: 5, height: 5)
                    Text(t).font(.subheadline).multilineTextAlignment(.leading)
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
    }
}
