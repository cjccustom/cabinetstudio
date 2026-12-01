import XCTest
import UIKit

final class ConsultationWorkspaceUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testProjectDocuments() {
        let app = launchWorkspace()
        openArea("Projects", app: app)
        app.buttons["Harbor Built-ins"].tap()
        assertText("Living room shelves and media base cabinets", app: app)
        screenshot("projects", app: app)

        openArea("Consultation", app: app)
        app.buttons["Issued proposal"].tap()
        XCTAssertTrue(app.navigationBars["Issued proposal"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.descendants(matching: .any)["consultation-pdf"].firstMatch.exists)
        XCTAssertFalse(app.staticTexts["Document unavailable"].exists)
        screenshot("issued-proposal", app: app)
        app.navigationBars["Issued proposal"].buttons.firstMatch.tap()
        app.buttons["Drawings"].tap()
        XCTAssertTrue(app.navigationBars["Drawings"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.descendants(matching: .any)["consultation-pdf"].firstMatch.exists)
        app.navigationBars["Drawings"].buttons.firstMatch.tap()
    }

    @MainActor
    func testDraftReopensAfterRelaunch() {
        let app = launchWorkspace()
        openArea("Projects", app: app)
        app.buttons["Harbor Built-ins"].tap()
        openArea("Consultation", app: app)
        openDraft(app)
        let discussion = field("visit-discussion", in: app)
        discussion.tap()
        discussion.typeText("Confirm shelf depth at the visit")
        let decisions = field("visit-decisions", in: app)
        decisions.tap()
        decisions.typeText("Bring two samples")
        let save = app.buttons["Save draft"]
        XCTAssertTrue(save.isEnabled)
        XCTAssertTrue(save.isHittable)
        save.tap()
        assertText("Draft saved on this device.", app: app)
        app.buttons["Close"].tap()
        app.terminate()
        app.launch()

        openArea("Projects", app: app)
        app.buttons["Harbor Built-ins"].tap()
        openArea("Consultation", app: app)
        openDraft(app)
        XCTAssertEqual(field("visit-discussion", in: app).value as? String, "Confirm shelf depth at the visit")
        XCTAssertEqual(field("visit-decisions", in: app).value as? String, "Bring two samples")
        XCTAssertTrue(app.buttons["Add selection"].exists)
        screenshot("saved-visit-draft", app: app)
        app.buttons["Close"].tap()

        openArea("Projects", app: app)
        app.buttons["Maple Kitchen"].tap()
        assertText("Kitchen cabinetry and pantry storage", app: app)
        openArea("Consultation", app: app)
        openDraft(app)
        XCTAssertNotEqual(field("visit-discussion", in: app).value as? String, "Confirm shelf depth at the visit")
        XCTAssertFalse(app.buttons["Save draft"].isEnabled)
    }

    @MainActor
    func testScanRequiresAnExplicitRoomAndReopensItsRevision() {
        let app = launchWorkspace()
        openArea("Projects", app: app)
        app.buttons["Maple Kitchen"].tap()
        openArea("Room Scans", app: app)

        XCTAssertFalse(app.buttons["Load example scan"].exists)
        choose("Maple House", using: "scan-property", app: app)
        choose("Ground floor", using: "scan-floor", app: app)
        choose("Kitchen", using: "scan-room", app: app)
        let example = app.buttons["Load example scan"]
        XCTAssertTrue(example.waitForExistence(timeout: 8))
        example.tap()
        let revision = app.buttons.containing(.staticText, identifier: "Revision 1").firstMatch
        let row = revision.exists ? revision : app.staticTexts["Revision 1"]
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        row.tap()
        assertText("Estimated · field verification required", app: app)
        assertText("Original Room Scan file retained", app: app)
        screenshot("estimated-room-scan", app: app)
        app.navigationBars["Revision 1"].buttons.firstMatch.tap()

        choose("Pantry", using: "scan-room", app: app)
        XCTAssertFalse(app.staticTexts["Revision 1"].exists)
        choose("Kitchen", using: "scan-room", app: app)
        assertText("Revision 1", app: app)
    }

    @MainActor
    func testOfflineExchangeRequiresApprovalAndRejectsDuplicate() {
        let app = launchWorkspace()
        openArea("Consultation", app: app)
        app.buttons["Exchange packages"].tap()
        let example = app.buttons["Preview fictional example"]
        XCTAssertTrue(example.waitForExistence(timeout: 8))
        assertText("No recorded or imported packages", app: app)
        example.tap()
        let approve = app.buttons["Approve import"]
        XCTAssertTrue(approve.waitForExistence(timeout: 8))
        app.buttons["Close"].tap()
        assertText("No recorded or imported packages", app: app)

        example.tap()
        XCTAssertTrue(approve.waitForExistence(timeout: 8))
        approve.tap()
        assertText("Package imported into meeting history.", app: app)
        let row = app.buttons["meeting-package"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        row.tap()
        let export = app.buttons["Export to Files"]
        XCTAssertTrue(export.waitForExistence(timeout: 8))
        export.tap()
        assertText("Saved to the Consultation Packages app folder.", app: app)
        app.navigationBars["Package details"].buttons.firstMatch.tap()

        app.terminate()
        app.launch()
        openArea("Consultation", app: app)
        app.buttons["Exchange packages"].tap()
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        app.buttons["Preview from app folder"].tap()
        let exportedFile = app.buttons["local-exchange-file"].firstMatch
        XCTAssertTrue(exportedFile.waitForExistence(timeout: 8))
        exportedFile.tap()
        assertText("Already in history. No new records to import.", app: app)
        XCTAssertFalse(approve.exists)
        screenshot("exchange-duplicate-preview", app: app)
    }

    @MainActor
    private func launchWorkspace() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["CABINET_UI_TEST_RUN"] = UUID().uuidString
        app.launch()
        return app
    }

    @MainActor
    private func openArea(_ name: String, app: XCUIApplication) {
        let tab = app.tabBars.buttons[name]
        if tab.exists { tab.tap(); return }
        let sidebar = app.buttons[name].firstMatch
        XCTAssertTrue(sidebar.waitForExistence(timeout: 8), "Missing workspace destination \(name)")
        sidebar.tap()
    }

    @MainActor
    private func openDraft(_ app: XCUIApplication) {
        let open = app.buttons["Edit visit draft"]
        XCTAssertTrue(open.waitForExistence(timeout: 8))
        open.tap()
        XCTAssertTrue(app.navigationBars["Visit draft"].waitForExistence(timeout: 8))
    }

    @MainActor
    private func field(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
        let node = app.descendants(matching: .any).matching(identifier: identifier).firstMatch
        XCTAssertTrue(node.waitForExistence(timeout: 8))
        return node
    }

    @MainActor
    private func choose(_ name: String, using identifier: String, app: XCUIApplication) {
        field(identifier, in: app).tap()
        let button = app.buttons[name].firstMatch
        let choice = button.exists ? button : app.staticTexts[name].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 8))
        choice.tap()
    }

    @MainActor
    private func assertText(_ value: String, app: XCUIApplication) {
        XCTAssertTrue(app.staticTexts[value].firstMatch.waitForExistence(timeout: 8), "Missing \(value)")
    }

    @MainActor
    private func screenshot(_ purpose: String, app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = (UIDevice.current.userInterfaceIdiom == .pad ? "iPad-" : "iPhone-") + purpose
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
