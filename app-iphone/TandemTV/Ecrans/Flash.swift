import SwiftUI

struct FlashEcran: View {
    @EnvironmentObject private var contenu: Contenu

    var body: some View {
        List {
            if contenu.flashs.isEmpty {
                EtatVide(texte: "Aucun Flash Info pour le moment.")
            }
            ForEach(groupes, id: \.0) { jour, editions in
                Section(jour) {
                    ForEach(editions) { f in
                        NavigationLink(value: f) { LigneFlash(flash: f) }
                    }
                }
            }
        }
        .refreshable { await contenu.charger() }
        .navigationTitle("Flash Info")
        .navigationDestination(for: EditionFlash.self) { FlashDetailEcran(flash: $0) }
    }

    /// Les editions, regroupees par jour, du plus recent au plus ancien.
    private var groupes: [(String, [EditionFlash])] {
        var ordre: [String] = []
        var par: [String: [EditionFlash]] = [:]
        for f in contenu.flashs {
            let jour = f.date.map { Formats.jour.string(from: $0).capitalized } ?? f.edition
            if par[jour] == nil { ordre.append(jour) }
            par[jour, default: []].append(f)
        }
        return ordre.map { ($0, par[$0] ?? []) }
    }
}

struct LigneFlash: View {
    let flash: EditionFlash
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icone).font(.title3).foregroundStyle(Color("Marine")).frame(width: 28)
            VStack(alignment: .leading, spacing: 4) {
                Text(flash.moment.capitalized.isEmpty ? flash.edition : "Édition du \(flash.moment)")
                    .font(.subheadline.bold())
                Text(flash.titres.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            }
            Spacer()
            if flash.media != nil {
                Button { lecteur.ecouter(flash) } label: {
                    Image(systemName: lecteur.source == .flash(flash) && lecteur.enLecture ? "speaker.wave.2.fill" : "play.circle")
                        .font(.title2)
                }
                .buttonStyle(.borderless)
                .accessibilityLabel("Écouter ce Flash")
            }
        }
    }

    private var icone: String {
        switch flash.moment {
        case "matin": return "sunrise.fill"
        case "midi": return "sun.max.fill"
        case "soir": return "moon.stars.fill"
        default: return "bolt.fill"
        }
    }
}

struct FlashDetailEcran: View {
    let flash: EditionFlash
    var sansLecture = false
    @EnvironmentObject private var lecteur: LecteurAudio

    private var actif: Bool { lecteur.source == .flash(flash) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Label("FLASH INFO", systemImage: "bolt.fill").font(.caption.bold()).foregroundStyle(Color("Rouge"))
                Text(flash.intitule).font(.title2.bold())
                if flash.duree > 0 {
                    Text("\(flash.duree / 60) min \(flash.duree % 60) s · présenté par Lia Netter")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if flash.media != nil && !sansLecture {
                    Button {
                        if actif { lecteur.basculer() } else { lecteur.ecouter(flash) }
                    } label: {
                        Label(actif && lecteur.enLecture ? "Pause" : "Écouter ce Flash",
                              systemImage: actif && lecteur.enLecture ? "pause.fill" : "play.fill")
                            .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                    // Bleu Tandem fonce : le blanc s'y lit bien (audit du 20/12).
                    .tint(Color.tandemBleu)
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text("Les titres").font(.headline)
                    ForEach(flash.titres, id: \.self) { t in
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Circle().fill(Color("Rouge")).frame(width: 6, height: 6)
                            Text(t)
                        }
                    }
                }
                Divider()
                ForEach(Array(flash.paragraphes.enumerated()), id: \.offset) { _, p in
                    Text(p).font(.body).lineSpacing(3)
                }
            }
            .padding()
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                ShareLink(item: Site.base.appendingPathComponent("flash-info/"))
            }
        }
    }
}
