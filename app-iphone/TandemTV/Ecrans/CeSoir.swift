import SwiftUI
import UserNotifications

// MARK: - « Ce soir sur Tandem TV » (Michael, 25/12)

/// Trois ou quatre rendez-vous de la soiree, chacun avec « Me le rappeler » :
/// une notification de l'iPhone cinq minutes avant. Seules les heures FIXES
/// de la grille sont sures (les autres sont estimees) : on ne montre qu'elles.
struct CeSoirTV: View {
    @EnvironmentObject private var contenu: Contenu
    @AppStorage("rappelsTV") private var rappelsBruts = ""
    @State private var maintenant = Date()

    struct RendezVous: Identifiable {
        let debut: Date
        let p: JourGrille.Programme
        var id: String { "rappel-tv-\(Int(debut.timeIntervalSince1970))" }
    }

    static func ceSoir(_ grille: [JourGrille], _ maintenant: Date) -> [RendezVous] {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem")!
        let jour = cal.startOfDay(for: maintenant)
        guard let debutSoiree = cal.date(byAdding: .hour, value: 17, to: jour),
              let finSoiree = cal.date(byAdding: .hour, value: 24, to: jour) else { return [] }
        var vus = Set<String>()
        return JourGrille.horaires(grille)
            .filter { ($0.p.fixe ?? true) && !$0.p.emission.isEmpty }
            .filter { $0.debut > maintenant && $0.debut >= debutSoiree && $0.debut < finSoiree }
            .filter { vus.insert("\($0.debut)").inserted }
            .prefix(4)
            .map { RendezVous(debut: $0.debut, p: $0.p) }
    }

    private var rappels: Set<String> { Set(rappelsBruts.split(separator: ",").map(String.init)) }

    var body: some View {
        let liste = Self.ceSoir(contenu.grille, maintenant)
        if !liste.isEmpty {
            RangeeTandem(titre: "Ce soir sur Tandem TV", lien: AnyView(ProgrammesEcran())) {
                ForEach(liste) { r in carte(r) }
            }
            .onReceive(Timer.publish(every: 60, on: .main, in: .common).autoconnect()) { maintenant = $0 }
        }
    }

    private func carte(_ r: RendezVous) -> some View {
        let prevu = rappels.contains(r.id)
        return VStack(alignment: .leading, spacing: 6) {
            Text(Formats.heureH.string(from: r.debut))
                .font(.title3.monospacedDigit().bold())
                .foregroundStyle(Color("Rouge"))
            Text(r.p.emission)
                .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                .lineLimit(2)
            if !r.p.titre.isEmpty && r.p.titre != r.p.emission {
                Text(r.p.titre).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            }
            Spacer(minLength: 0)
            Button { basculer(r, prevu) } label: {
                Label(prevu ? "Rappel prévu" : "Me le rappeler",
                      systemImage: prevu ? "bell.fill" : "bell")
                    .font(.caption.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 7)
                    .foregroundStyle(prevu ? .white : Color.tandemCiel)
                    .background(prevu ? Color.tandemBleu : Color.white.opacity(0.08),
                                in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
            .buttonStyle(.plain)
        }
        .padding(12)
        .frame(width: Rangees.largeur, height: 150, alignment: .topLeading)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func basculer(_ r: RendezVous, _ prevu: Bool) {
        let centre = UNUserNotificationCenter.current()
        if prevu {
            centre.removePendingNotificationRequests(withIdentifiers: [r.id])
            enregistrer(r.id, false)
            return
        }
        centre.getNotificationSettings { reglages in
            let ok = reglages.authorizationStatus == .authorized || reglages.authorizationStatus == .provisional
            DispatchQueue.main.async {
                if ok { programmer(r) } else {
                    Notifications.demander { accord in if accord { programmer(r) } }
                }
            }
        }
    }

    private func programmer(_ r: RendezVous) {
        let quand = max(Date().addingTimeInterval(5), r.debut.addingTimeInterval(-5 * 60))
        let c = UNMutableNotificationContent()
        c.title = "Dans 5 minutes sur Tandem TV"
        c.body = r.p.titre.isEmpty || r.p.titre == r.p.emission ? r.p.emission : "\(r.p.emission) · \(r.p.titre)"
        c.sound = .default
        let d = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: quand)
        let req = UNNotificationRequest(identifier: r.id, content: c,
                                        trigger: UNCalendarNotificationTrigger(dateMatching: d, repeats: false))
        UNUserNotificationCenter.current().add(req) { erreur in
            if erreur == nil { DispatchQueue.main.async { enregistrer(r.id, true) } }
        }
    }

    private func enregistrer(_ id: String, _ oui: Bool) {
        // On oublie les rappels passes (l'identifiant porte la date).
        let maintenant = Date().timeIntervalSince1970
        var s = rappels.filter { Double($0.split(separator: "-").last ?? "") ?? 0 > maintenant }
        if oui { s.insert(id) } else { s.remove(id) }
        rappelsBruts = s.sorted().joined(separator: ",")
    }
}

// MARK: - « Où nous regarder » (Michael, 25/12)

struct OuNousRegarder: View {
    @EnvironmentObject private var contenu: Contenu
    let ouvrirTV: () -> Void
    let ouvrirRadio: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Où nous regarder et nous écouter").font(Police.titre(21)).foregroundStyle(.white)
                .lineLimit(2)
            ligne("tv", "À la télé", "Annatel, canal 14", action: ouvrirTV)
            ligne("dot.radiowaves.left.and.right", "À la radio", "Tandem Radio, en continu", action: ouvrirRadio)
            ligne("car.fill", "En voiture", "Tandem TV sur l'écran CarPlay", action: nil)
            ligne("mic.fill", "Avec Siri", "« Dis Siri, écoute Tandem TV »", action: nil)
            if let u = URL(string: contenu.config.liens.youtube.isEmpty ? "https://www.youtube.com/@tandem_tv" : contenu.config.liens.youtube) {
                lienWeb("play.rectangle.fill", "Sur YouTube", "@tandem_tv", u)
            }
            if let u = URL(string: contenu.config.liens.site.isEmpty ? "https://www.tandemtv.net" : contenu.config.liens.site) {
                lienWeb("globe", "Sur le site", "tandemtv.net", u)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func contenuLigne(_ icone: String, _ titre: String, _ detail: String, fleche: Bool) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icone)
                .font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 38, height: 38)
                .background(Color.tandemBleu, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(titre).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                Text(detail).font(.caption).foregroundStyle(.white.opacity(0.75))
            }
            Spacer(minLength: 0)
            if fleche {
                Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Color.tandemCiel)
            }
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder private func ligne(_ icone: String, _ titre: String, _ detail: String, action: (() -> Void)?) -> some View {
        if let action {
            Button(action: action) { contenuLigne(icone, titre, detail, fleche: true) }.buttonStyle(.plain)
        } else {
            contenuLigne(icone, titre, detail, fleche: false)
        }
    }

    private func lienWeb(_ icone: String, _ titre: String, _ detail: String, _ u: URL) -> some View {
        Link(destination: u) { contenuLigne(icone, titre, detail, fleche: true) }.buttonStyle(.plain)
    }
}

// MARK: - Siri (Michael, 25/12) : l'app repond deja, personne ne le savait.

struct CarteSiri: View {
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "mic.fill")
                .font(.title3.weight(.semibold)).foregroundStyle(.white)
                .frame(width: 48, height: 48)
                .background(
                    LinearGradient(colors: [Color.tandemBleu, Color("Rouge")], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                Text("« Dis Siri, écoute Tandem TV »")
                    .font(.subheadline.weight(.bold)).foregroundStyle(.white)
                Text("La radio démarre, même en voiture, sans toucher l'écran.")
                    .font(.caption).foregroundStyle(.white.opacity(0.75))
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}
