import SwiftUI

/// Les programmes, dans l'app (Michael, 18/12 : une page de l'app, pas un
/// lien vers le site). La TV d'abord, puis la radio.
struct ProgrammesEcran: View {
    enum Chaine: String, CaseIterable { case tv = "Télévision", radio = "Radio" }
    @State private var chaine: Chaine = .tv

    var body: some View {
        VStack(spacing: 0) {
            Picker("Chaîne", selection: $chaine) {
                ForEach(Chaine.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            .padding()
            switch chaine {
            case .tv: GrilleTV()
            case .radio: GrilleRadio()
            }
        }
        .background(Color("Nuit"))
        .navigationTitle("Grille TV et radio")
        .navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - La grille TV (/app/grille.json)

private struct GrilleTV: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var maintenant = Date()

    private static let jour: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.timeZone = TimeZone(identifier: "Asia/Jerusalem")
        f.setLocalizedDateFormatFromTemplate("EEEE d MMMM")
        return f
    }()

    var body: some View {
        let liste = JourGrille.horaires(contenu.grille)
        let enCours = liste.lastIndex { $0.debut <= maintenant }
        let jours = Dictionary(grouping: liste.indices) { Self.jour.string(from: liste[$0].debut) }
        let ordre = liste.map { Self.jour.string(from: $0.debut) }.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }

        ScrollViewReader { defile in
            List {
                if liste.isEmpty {
                    Text("La grille TV n'est pas encore publiée par le site. Elle s'affichera ici dès qu'elle le sera.")
                        .font(.subheadline).foregroundStyle(.secondary)
                        .listRowBackground(Color.clear)
                }
                ForEach(ordre, id: \.self) { j in
                    Section {
                        ForEach(jours[j] ?? [], id: \.self) { i in
                            lien(liste[i].p) {
                                LigneProgramme(heure: Formats.heure.string(from: liste[i].debut),
                                               titre: liste[i].p.emission,
                                               detail: liste[i].p.titre == liste[i].p.emission ? "" : liste[i].p.titre,
                                               maintenant: i == enCours,
                                               passe: enCours.map { i < $0 } ?? false)
                            }
                                .id(i)
                                .listRowBackground(i == enCours ? Color.tandemBleu.opacity(0.35) : Color.clear)
                        }
                    } header: {
                        Text(j.capitalized).font(Police.titre(18)).foregroundStyle(.white)
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .onAppear { if let i = enCours { defile.scrollTo(i, anchor: .top) } }
        }
        .onReceive(Timer.publish(every: 60, on: .main, in: .common).autoconnect()) { maintenant = $0 }
    }
}

extension GrilleTV {
    /// Une ligne de la grille mene a la video si on la connait, sinon a
    /// l'emission (Michael, 19/12 : les emissions ne menaient a rien).
    @ViewBuilder func lien<L: View>(_ p: JourGrille.Programme, @ViewBuilder _ ligne: () -> L) -> some View {
        if let v = contenu.videoDuProgramme(p) {
            NavigationLink { VideoEcran(video: v) } label: { ligne() }
        } else if let e = contenu.emissionNommee(p.emission) {
            NavigationLink { EmissionEcran(emission: e) } label: { ligne() }
        } else {
            ligne()
        }
    }
}

private struct LigneProgramme: View {
    let heure: String
    let titre: String
    let detail: String
    let maintenant: Bool
    let passe: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            Text(heure).font(.subheadline.monospacedDigit().bold())
                .foregroundStyle(maintenant ? Color("Rouge") : .secondary)
                .frame(width: 50, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                if maintenant {
                    Text("EN CE MOMENT").font(.caption2.weight(.heavy)).tracking(0.8).foregroundStyle(Color("Rouge"))
                }
                Text(titre).font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                if !detail.isEmpty {
                    Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
            }
        }
        .opacity(passe ? 0.5 : 1)
        .padding(.vertical, 2)
    }
}

// MARK: - La radio

/// La radio n'a pas de grille figee : le Mac mini choisit les emissions au fil
/// de l'eau. On montre donc ce qui passe, ce qui vient de passer (Radiolize)
/// et le seul rendez-vous fixe, le Flash Info a chaque heure pile.
private struct GrilleRadio: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var enCours: Passage?
    @State private var passes: [Passage] = []
    @State private var maintenant = Date()

    struct Passage: Identifiable {
        let id = UUID()
        var emission: String = ""
        let titre: String
        let heure: Date?
    }
    @State private var prochains: [Passage] = []

    private var prochainsFlashs: [Date] {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem") ?? .current
        let debut = cal.dateInterval(of: .hour, for: maintenant)?.start ?? maintenant
        return (1...3).compactMap { cal.date(byAdding: .hour, value: $0, to: debut) }
    }

    var body: some View {
        List {
            Section {
                if let p = enCours {
                    ligne(p, maintenant: true, passe: false)
                        .listRowBackground(Color.tandemBleu.opacity(0.35))
                }
                if !prochains.isEmpty {
                    ForEach(prochains) { p in ligne(p, maintenant: false, passe: false).listRowBackground(Color.clear) }
                } else {
                    ForEach(prochainsFlashs, id: \.self) { d in
                        LigneProgramme(heure: Formats.heure.string(from: d), titre: "Flash Info",
                                       detail: "L'essentiel de l'actualité, à chaque heure pile",
                                       maintenant: false, passe: false)
                            .listRowBackground(Color.clear)
                    }
                }
            } header: {
                Text("Maintenant et à suivre").font(Police.titre(18)).foregroundStyle(.white)
            }
            if !passes.isEmpty {
                Section {
                    ForEach(passes) { p in ligne(p, maintenant: false, passe: true).listRowBackground(Color.clear) }
                } header: {
                    Text("Vient de passer").font(Police.titre(18)).foregroundStyle(.white)
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .task { await charger() }
        .onReceive(Timer.publish(every: 60, on: .main, in: .common).autoconnect()) { d in
            maintenant = d
            Task { await charger() }
        }
    }

    @ViewBuilder private func ligne(_ p: Passage, maintenant: Bool, passe: Bool) -> some View {
        let m = p.emission.isEmpty ? morceaux(p.titre) : (p.emission, p.titre)
        let em = m.0, sujet = m.1
        let l = LigneProgramme(heure: p.heure.map { Formats.heure.string(from: $0) } ?? "",
                               titre: em, detail: sujet == em ? "" : sujet, maintenant: maintenant, passe: passe)
        if let e = contenu.emissionNommee(em) {
            NavigationLink { EmissionEcran(emission: e) } label: { l }
        } else { l }
    }

    /// « Emission - sujet » ou « Emission — sujet » -> (emission, sujet).
    private func morceaux(_ t: String) -> (String, String) {
        for sep in [" — ", " - "] {
            if let r = t.range(of: sep) {
                return (String(t[..<r.lowerBound]), String(t[r.upperBound...]))
            }
        }
        return (t, "")
    }

    /// Le programme publie par le Mac mini (en cours, 5 suivantes, 6 dernieres).
    private func chargerProgramme() async -> Bool {
        let base = contenu.config.radio.aSuivre.isEmpty ? ConfigApp.defaut.radio.aSuivre : contenu.config.radio.aSuivre
        guard let url = URL(string: base),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let ec = json["en_cours"] as? [String: Any] else { return false }
        let iso = ISO8601DateFormatter()
        func passage(_ o: [String: Any]) -> Passage {
            Passage(emission: o["emission"] as? String ?? "", titre: o["titre"] as? String ?? "",
                    heure: (o["debut"] as? String).flatMap { iso.date(from: $0) })
        }
        enCours = passage(ec)
        prochains = (json["prochains"] as? [[String: Any]] ?? []).map(passage)
        if prochains.isEmpty, let s = json["a_suivre"] as? [String: Any] { prochains = [passage(s)] }
        let d = (json["derniers"] as? [[String: Any]] ?? []).map(passage)
        if !d.isEmpty { passes = d }
        return true
    }

    private func charger() async {
        if await chargerProgramme(), !passes.isEmpty { return }
        guard let url = URL(string: contenu.config.radio.enDirect),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        func passage(_ o: Any?) -> Passage? {
            guard let o = o as? [String: Any], let song = o["song"] as? [String: Any] else { return nil }
            let titre = (song["text"] as? String ?? "").trimmingCharacters(in: .whitespaces)
            guard !titre.isEmpty else { return nil }
            let t = (o["played_at"] as? Double) ?? (o["played_at"] as? Int).map(Double.init)
            return Passage(titre: titre, heure: t.map { Date(timeIntervalSince1970: $0) })
        }
        if enCours == nil { enCours = passage(json["now_playing"]) }
        passes = (json["song_history"] as? [Any] ?? []).compactMap(passage)
    }
}
