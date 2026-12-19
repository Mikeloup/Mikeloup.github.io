import AppIntents

/// « Écouter Tandem Radio » : depuis le widget, Siri ou le bouton Action.
/// Le systeme l'execute dans l'app (en arriere-plan), meme quand on appuie
/// sur le widget : c'est le role d'un AudioPlaybackIntent.
struct EcouterTandemRadio: AudioPlaybackIntent {
    static var title: LocalizedStringResource = "Écouter Tandem Radio"
    static var description = IntentDescription("Lance le direct de Tandem Radio.")

    init() {}

    @MainActor
    func perform() async throws -> some IntentResult {
        #if !WIDGET
        LecteurAudio.shared.ecouterDirect()
        #endif
        return .result()
    }
}

/// Pause / reprise depuis le widget.
struct BasculerTandemRadio: AudioPlaybackIntent {
    static var title: LocalizedStringResource = "Pause ou reprise de Tandem Radio"

    init() {}

    @MainActor
    func perform() async throws -> some IntentResult {
        #if !WIDGET
        LecteurAudio.shared.basculer()
        #endif
        return .result()
    }
}
