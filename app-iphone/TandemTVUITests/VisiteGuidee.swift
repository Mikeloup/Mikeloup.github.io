import XCTest

/// Une visite de l'app, filmee par le simulateur pour la montrer sans
/// l'installer. Ce n'est pas un test au sens strict : elle avance lentement,
/// ecran par ecran, comme le ferait un spectateur, et ne s'arrete jamais sur
/// un bouton introuvable.
final class VisiteGuidee: XCTestCase {
    func testVisite() throws {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["-siteBase", ProcessInfo.processInfo.environment["SITE_BASE"] ?? "http://localhost:8000/", "-bienvenueVue", "YES"]
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
        pause(9)

        // Accueil : TV en direct, grille, radio, nouveautes, Flash, emissions.
        for _ in 0..<4 { app.swipeUp(velocity: .slow); pause(2.5) }
        for _ in 0..<5 { app.swipeDown(velocity: .fast) }
        pause(2)

        // Les videos, et une fiche.
        onglet(app, "Vidéos"); pause(3)
        app.swipeUp(velocity: .slow); pause(2)
        toucher(app.scrollViews.buttons.element(boundBy: 3)); pause(7)
        app.swipeUp(velocity: .slow); pause(2.5)
        toucher(app.navigationBars.buttons.firstMatch); pause(2)

        // Le direct : TV puis radio.
        onglet(app, "Direct"); pause(10)
        toucher(app.buttons["Radio"].firstMatch); pause(3)
        toucher(app.buttons["Écouter le direct"].firstMatch); pause(8)

        // Le Flash Info, du pouce.
        onglet(app, "Flash Info"); pause(8)
        app.swipeUp(velocity: .fast); pause(6)
        app.swipeUp(velocity: .fast); pause(5)

        // Plus, puis les emissions.
        onglet(app, "Plus"); pause(4)
        toucher(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Émissions'")).firstMatch); pause(4)
        app.swipeUp(velocity: .slow); pause(3)

        onglet(app, "Accueil"); pause(4)
    }

    private func onglet(_ app: XCUIApplication, _ nom: String) {
        toucher(app.tabBars.buttons[nom])
    }

    private func toucher(_ e: XCUIElement) {
        if e.waitForExistence(timeout: 4), e.isHittable { e.tap() }
    }

    private func pause(_ s: TimeInterval) { Thread.sleep(forTimeInterval: s) }
}
