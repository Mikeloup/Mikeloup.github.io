import SwiftUI
import UIKit

@main
struct TandemTVApp: App {
    @UIApplicationDelegateAdaptor(DelegueApp.self) private var delegue

    var body: some Scene {
        WindowGroup {
            Racine()
                .environmentObject(Contenu.shared)
                .environmentObject(LecteurAudio.shared)
                // L'identite de l'app : la nuit, aux couleurs de Tandem.
                .preferredColorScheme(.dark)
        }
    }
}

/// Aiguille la scene CarPlay vers son delegue ; l'iPhone garde SwiftUI.
final class DelegueApp: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        Notifications.demarrer(launchOptions)
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting session: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        if session.role == .carTemplateApplication {
            let c = UISceneConfiguration(name: "CarPlay", sessionRole: session.role)
            c.delegateClass = CarPlaySceneDelegate.self
            return c
        }
        return UISceneConfiguration(name: "Default Configuration", sessionRole: session.role)
    }
}
