import SwiftUI
import UIKit
import AVKit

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
                // Gros caracteres suivis, mais plafonnes pour que rien ne deborde (25/12).
                .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        }
    }
}

/// Aiguille la scene CarPlay vers son delegue ; l'iPhone garde SwiftUI.
final class DelegueApp: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Les vignettes (YouTube, site) restent sur le telephone : moins de
        // donnees et plus de cases vides en faisant defiler (audit du 20/12).
        URLCache.shared = URLCache(memoryCapacity: 60 * 1024 * 1024, diskCapacity: 400 * 1024 * 1024)
        Notifications.demarrer(launchOptions)
        return true
    }

    /// Vertical partout (les ecrans sont dessines pour), paysage seulement
    /// pour une video ou la TV en plein ecran (audit du 20/12).
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        func pleinEcran(_ vc: UIViewController) -> Bool {
            let nom = String(describing: type(of: vc))
            return vc is AVPlayerViewController || nom.contains("FullScreen") || nom.contains("Fullscreen")
                || nom.contains("AVPlayer")
        }
        var vc = window?.rootViewController
        while let v = vc {
            if pleinEcran(v) { return .allButUpsideDown }
            vc = v.presentedViewController
        }
        return .portrait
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
