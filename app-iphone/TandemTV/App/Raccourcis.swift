import AppIntents

/// « Dis Siri, écoute Tandem Radio », sans rien installer.
struct RaccourcisTandem: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: EcouterTandemRadio(),
            phrases: [
                "Écoute \(.applicationName)",
                "Écouter \(.applicationName)",
                "Lance \(.applicationName) radio",
                "Mets \(.applicationName)",
            ],
            shortTitle: "Écouter la radio",
            systemImageName: "dot.radiowaves.left.and.right"
        )
    }
}
