import SwiftUI
import OneSignalFramework

/// Alertes « Me prévenir » (Michael, 26/12) : être prévenu seulement des
/// vidéos d'une émission, d'un invité, d'une catégorie ou d'un sujet précis
/// (l'Iran…). L'offre gratuite de OneSignal ne garde que 6 étiquettes par
/// abonné (4 déjà prises) : les choix sont donc envoyés au Worker
/// tandem-sondage, avec l'identifiant d'abonnement OneSignal, et le site
/// (src/alertes.mjs) prévient les abonnés concernés. Un suivi = « type:slug » :
/// e: émission, p: invité, c: catégorie, s: sujet.
@MainActor
final class Alertes: ObservableObject {
    static let shared = Alertes()
    static let adresse = URL(string: "https://tandem-sondage.mikeloup1976.workers.dev/alertes")!

    /// Sujets précis : les mêmes que SUJETS dans src/alertes.mjs.
    static let sujets: [(slug: String, titre: String)] = [
        ("iran", "Iran"), ("hezbollah", "Hezbollah"), ("gaza", "Hamas et Gaza"),
        ("otages", "Otages"), ("liban", "Liban"), ("syrie", "Syrie"),
        ("judee-samarie", "Judée-Samarie"), ("antisemitisme", "Antisémitisme"),
        ("alya", "Alya"), ("tsahal", "Tsahal"),
    ]

    @Published private(set) var suivis: Set<String>
    private let d = UserDefaults.standard

    private init() { suivis = Set(d.stringArray(forKey: "alertes") ?? []) }

    func suit(_ s: String) -> Bool { suivis.contains(s) }

    func basculer(_ s: String) {
        if suivis.contains(s) { suivis.remove(s) } else { suivis.insert(s) }
        d.set(Array(suivis), forKey: "alertes")
        // Une première alerte : l'iPhone doit d'abord accepter les notifications.
        if !suivis.isEmpty && !Notifications.autorisees { Notifications.demander() }
        Task { await synchroniser() }
    }

    func tout(_ type: String) -> [String] {
        suivis.filter { $0.hasPrefix("\(type):") }.map { String($0.dropFirst(2)) }.sorted()
    }

    /// Envoie la liste au Worker. Le téléphone fait foi : rappelé à chaque
    /// ouverture de l'app (et le Worker oublie après 120 jours sans nouvelles).
    func synchroniser() async {
        guard let abonne = OneSignal.User.pushSubscription.id, !abonne.isEmpty else { return }
        var r = URLRequest(url: Self.adresse)
        r.httpMethod = "PUT"
        r.setValue("application/json", forHTTPHeaderField: "content-type")
        var corps: [String: Any] = ["abonne": abonne, "suivis": Array(suivis)]
        // Chabbat et fetes : le serveur retient l'alerte jusqu'a la havdala.
        if let f = Notifications.fenetreSilence { corps["silence"] = f }
        r.httpBody = try? JSONSerialization.data(withJSONObject: corps)
        _ = try? await URLSession.shared.data(for: r)
    }

    /// Identifiant d'abonnement, pour la liste des testeurs du mode essai.
    var identifiant: String { OneSignal.User.pushSubscription.id ?? "" }
}

/// Cloche « Me prévenir » à mettre dans la barre du haut.
struct BoutonAlerte: View {
    @ObservedObject private var alertes = Alertes.shared
    let suivi: String

    var body: some View {
        Button { alertes.basculer(suivi) } label: {
            Image(systemName: alertes.suit(suivi) ? "bell.fill" : "bell")
        }
        .tint(alertes.suit(suivi) ? Color.tandemCiel : .white)
        .accessibilityLabel(alertes.suit(suivi) ? "Ne plus me prévenir" : "Me prévenir des nouvelles vidéos")
    }
}

/// Plus > Notifications > Mes alertes.
struct MesAlertesEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @ObservedObject private var alertes = Alertes.shared

    var body: some View {
        List {
            Section {
                ForEach(Alertes.sujets, id: \.slug) { s in ligne("s:\(s.slug)", s.titre) }
            } header: { Text("Sujets") }

            if !contenu.categories.isEmpty {
                Section {
                    ForEach(contenu.categories, id: \.slug) { c in ligne("c:\(c.slug)", c.titre) }
                } header: { Text("Catégories") }
            }

            let ems = alertes.tout("e"), gens = alertes.tout("p")
            if !ems.isEmpty || !gens.isEmpty {
                Section {
                    ForEach(ems, id: \.self) { slug in
                        ligne("e:\(slug)", contenu.emissions.first { $0.slug == slug }?.titre ?? slug)
                    }
                    ForEach(gens, id: \.self) { slug in
                        ligne("p:\(slug)", contenu.personnes.first { $0.slug == slug }?.nom ?? slug)
                    }
                } header: { Text("Émissions et invités suivis") }
            }

            Section {
                if !alertes.identifiant.isEmpty {
                    Text(alertes.identifiant).font(.caption2.monospaced()).textSelection(.enabled)
                        .foregroundStyle(.secondary)
                }
            } footer: {
                Text("Pour une émission ou un invité, touchez la cloche en haut de sa page.")
            }
        }
        .navigationTitle("Mes alertes")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func ligne(_ suivi: String, _ titre: String) -> some View {
        Toggle(titre, isOn: Binding(get: { alertes.suit(suivi) }, set: { _ in alertes.basculer(suivi) }))
            .tint(Color("Rouge"))
    }
}
