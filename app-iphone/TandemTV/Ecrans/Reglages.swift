import SwiftUI
import UIKit
import UserNotifications

/// Notifications et « À propos de l'app » (24/12) : choisir ce qu'on reçoit,
/// voir la version, signaler un problème avec les bons renseignements.
struct ReglagesEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @Environment(\.scenePhase) private var phase
    @State private var autorisation: UNAuthorizationStatus = .notDetermined
    @State private var choix: [Notifications.Sujet: Bool] = Dictionary(
        uniqueKeysWithValues: Notifications.Sujet.allCases.map { ($0, Notifications.recoit($0)) })

    @State private var silence = Notifications.silenceChabbat
    @State private var modeVideos = Notifications.modeVideos

    private var autorisees: Bool { autorisation == .authorized || autorisation == .provisional }

    var body: some View {
        List {
            Section {
                if autorisees {
                    ForEach([Notifications.Sujet.flash]) { s in
                        Toggle(isOn: Binding(
                            get: { choix[s] ?? true },
                            set: { choix[s] = $0; Notifications.regler(s, $0) }
                        )) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(s.titre)
                                Text(s.detail).font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                        .tint(Color("Rouge"))
                    }
                    Picker(selection: Binding(
                        get: { modeVideos },
                        set: { modeVideos = $0; Notifications.reglerModeVideos($0) }
                    )) {
                        ForEach(Notifications.ModeVideos.allCases) { Text($0.titre).tag($0) }
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Nouvelles vidéos")
                            Text("Quand une émission ou une interview sort").font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    NavigationLink {
                        MesAlertesEcran()
                    } label: {
                        Label("Mes alertes", systemImage: "bell.badge")
                    }
                } else {
                    Button {
                        Notifications.demander { _ in Task { await lireAutorisation() } }
                    } label: {
                        Label(autorisation == .denied ? "Autoriser dans Réglages" : "Activer les notifications",
                              systemImage: "bell.badge.fill")
                    }
                }
            } header: {
                Text("Notifications")
            } footer: {
                Text(autorisees
                     ? "Vous pouvez aussi tout couper dans Réglages, Notifications, Tandem TV."
                     : "Un Flash Info ou une nouvelle vidéo : vous êtes prévenu dès que c'est en ligne.")
            }

            Section {
                Toggle(isOn: Binding(
                    get: { silence },
                    set: { silence = $0; Notifications.reglerSilenceChabbat($0, ville: Memoire.shared.ville) }
                )) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Pas de notifications pendant Chabbat et les fêtes")
                        Text("Selon l'heure des bougies à \(Memoire.shared.ville.nom)")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .tint(Color("Rouge"))
            } header: {
                Text("Chabbat et fêtes")
            }

            Section("À propos de l'app") {
                LabeledContent("Version", value: Self.version)
                if let mail = Self.lienProbleme(contact: contenu.config.liens.contact) {
                    Link(destination: mail) {
                        Label("Signaler un problème", systemImage: "exclamationmark.bubble.fill")
                    }
                }
                NavigationLink("Confidentialité", value: PageApp.confidentialite)
                NavigationLink("Mentions légales", value: PageApp.mentions)
                Link("Horaires du Chabbat : Hebcal.com (CC BY 4.0)", destination: URL(string: "https://www.hebcal.com/")!)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color("Nuit"))
        .navigationTitle("Réglages")
        .navigationBarTitleDisplayMode(.inline)
        .task { await lireAutorisation() }
        // Retour de Réglages (autorisation donnée ou retirée là-bas).
        .onChange(of: phase) { _, p in if p == .active { Task { await lireAutorisation() } } }
    }

    private func lireAutorisation() async {
        let r = await UNUserNotificationCenter.current().notificationSettings()
        autorisation = r.authorizationStatus
    }

    /// « 1.0 (32) » : version et numéro de build, pour les retours des testeurs.
    static var version: String {
        let i = Bundle.main.infoDictionary
        let v = i?["CFBundleShortVersionString"] as? String ?? "?"
        let b = i?["CFBundleVersion"] as? String ?? "?"
        return "\(v) (\(b))"
    }

    /// Mail pré-rempli avec ce qui aide à comprendre un problème.
    static func lienProbleme(contact: String) -> URL? {
        let adresse = contact.isEmpty ? "contact@tandemtv.org" : contact
        var modele = utsname()
        uname(&modele)
        let appareil = withUnsafeBytes(of: &modele.machine) { b in
            String(decoding: b.prefix(while: { $0 != 0 }), as: UTF8.self)
        }
        let corps = """


        ———
        Application Tandem TV \(version)
        iOS \(UIDevice.current.systemVersion) · \(appareil)
        """
        var c = URLComponents()
        c.scheme = "mailto"
        c.path = adresse
        c.queryItems = [
            URLQueryItem(name: "subject", value: "App Tandem TV : un problème"),
            URLQueryItem(name: "body", value: "Bonjour, voici ce qui ne va pas :" + corps),
        ]
        return c.url
    }
}
