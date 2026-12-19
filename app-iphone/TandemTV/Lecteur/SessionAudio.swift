import AVFoundation

/// Regler la session audio peut bloquer l'ecran plusieurs secondes (Xcode le
/// signale : « AVAudioSession Hang Risk »). Sans le cable, iOS ferme une app
/// qui ne repond pas au demarrage : on fait donc ces reglages hors du fil
/// principal, toujours dans le meme ordre.
enum SessionAudio {
    private static let file = DispatchQueue(label: "net.tandemtv.session-audio", qos: .userInitiated)

    static func activer(video: Bool = false) {
        file.async {
            let s = AVAudioSession.sharedInstance()
            if video {
                try? s.setCategory(.playback, mode: .moviePlayback)
            } else {
                try? s.setCategory(.playback, mode: .default, policy: .longFormAudio)
            }
            try? s.setActive(true)
        }
    }

    static func desactiver() {
        file.async {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
}
