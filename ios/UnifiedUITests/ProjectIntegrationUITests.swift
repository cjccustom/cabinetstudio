import XCTest
import UIKit

final class ProjectIntegrationUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testColdLaunchProjectsAndLocalControls() {
        let app = launchIntegration()
        let projects = app.navigationBars["Projects"]
        XCTAssertTrue(projects.waitForExistence(timeout: 15), "A cold launch must render Projects.")
        XCTAssertTrue(app.buttons["Choose package from Files"].isHittable)
        app.buttons["Lab sync"].tap()
        XCTAssertTrue(app.navigationBars["Lab sync"].waitForExistence(timeout: 8))
        app.buttons["Done"].tap()
        XCTAssertTrue(projects.waitForExistence(timeout: 8))

        let localPackages = app.buttons["Choose from app folder"]
        localPackages.tap()
        XCTAssertTrue(app.navigationBars["App folder"].waitForExistence(timeout: 8))
        app.navigationBars["App folder"].buttons["Close"].tap()

        app.terminate()
        XCTAssertEqual(app.state, .notRunning)
        app.launch()
        XCTAssertTrue(projects.waitForExistence(timeout: 15), "Projects must render after process restart.")
        XCTAssertTrue(localPackages.isHittable)
        XCTAssertTrue(app.buttons["Lab sync"].isHittable)
    }

    @MainActor
    func testProjectImportAndMedia() {
        let app = launchIntegration()
        importProject(app)
        XCTAssertTrue(app.staticTexts["carpenter@example.invalid"].exists)
        app.buttons["asset-proposal"].tap()
        XCTAssertTrue(app.navigationBars["Issued Alder Proposal"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["Annotate copy"].waitForExistence(timeout: 8))
        screenshot("issued-proposal", app)
        back(from: "Issued Alder Proposal", app)
        app.buttons["asset-rendering"].tap()
        XCTAssertTrue(app.images["Pantry rendering fixture"].waitForExistence(timeout: 8))
        back(from: "Pantry rendering fixture", app)
        app.buttons["asset-photograph"].tap()
        XCTAssertTrue(app.images["Site photograph fixture"].waitForExistence(timeout: 8))
        screenshot("imported-photo", app)
    }

    @MainActor
    func testMobileVisitReturn() {
        let app = launchIntegration()
        importProject(app)
        annotate("proposal", title: "Issued Alder Proposal", in: app)
        annotate("drawings", title: "Issued Kitchen Drawing", in: app)
        annotate("rendering", title: "Pantry rendering fixture", in: app)

        let discussion = "Confirm pantry hardware with the customer."
        openDraft(app)
        enter(discussion, into: "visit-discussion", app)
        XCTAssertTrue(app.staticTexts["In-progress edits saved on this device."].waitForExistence(timeout: 20))
        app.buttons["Close"].tap()

        let photos = app.buttons["Site photographs"]
        reveal(photos, in: app)
        photos.tap()
        choose("Sample Property / Main Level / Alder Kitchen", using: "photo-room", app)
        app.buttons["Import fictional photograph"].tap()
        XCTAssertTrue(app.buttons["site-photo"].waitForExistence(timeout: 15))

        app.terminate()
        app.launch()
        openImportedProject(app)
        openDraft(app)
        let recovered = app.descendants(matching: .any)["visit-discussion"].firstMatch
        XCTAssertEqual(recovered.value as? String, discussion)
        app.buttons["Close"].tap()
        let proposal = app.buttons["asset-proposal"]
        reveal(proposal, in: app)
        proposal.tap()
        XCTAssertTrue(app.buttons["Annotate copy"].waitForExistence(timeout: 12))
        app.buttons["Annotate copy"].tap()
        let inkRestored = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"),
                                                     object: app.buttons["Save annotated copy"])
        XCTAssertEqual(XCTWaiter.wait(for: [inkRestored], timeout: 15), .completed)
        app.buttons["Close"].tap()
        back(from: "Issued Alder Proposal", app)
        reveal(photos, in: app)
        photos.tap()
        let photo = app.buttons["site-photo"]
        XCTAssertTrue(photo.waitForExistence(timeout: 10))
        photo.tap()
        XCTAssertTrue(app.images["Alder Kitchen · site photograph"].waitForExistence(timeout: 10))
        screenshot("recovered-site-photo", app)
        back(from: "Alder Kitchen · site photograph", app)
        back(from: "Site photographs", app)
        reveal(app.buttons["Room scans"], in: app)
        app.buttons["Room scans"].tap()
        choose("Sample Property", using: "scan-property", app)
        choose("Main Level", using: "scan-floor", app)
        choose("Alder Kitchen", using: "scan-room", app)
        let scan = app.buttons["Load example scan"]
        XCTAssertTrue(scan.waitForExistence(timeout: 8))
        scan.tap()
        XCTAssertTrue(app.staticTexts["Revision 1"].waitForExistence(timeout: 8))
        back(from: "Room Scans", app)

        reveal(app.buttons["Record visit return"], in: app)
        app.buttons["Record visit return"].tap()
        app.buttons["Record visit"].tap()
        let export = app.buttons["export-visit"].firstMatch
        XCTAssertTrue(export.waitForExistence(timeout: 8))
        reveal(export, in: app)
        export.tap()
        let status = app.staticTexts["visit-return-status"]
        XCTAssertTrue(status.waitForExistence(timeout: 8))
        XCTAssertTrue(status.label.hasPrefix("Exported "))
        screenshot("exported-return", app)
        XCTAssertFalse(app.buttons["Record visit return"].exists)
        let recorded = app.buttons["recorded-consultation"].firstMatch
        reveal(recorded, in: app)
        recorded.tap()
        XCTAssertTrue(app.staticTexts[discussion].waitForExistence(timeout: 10))
        back(from: "Recorded visit", app)
        let separate = app.buttons["Start separate visit"]
        reveal(separate, in: app)
        separate.tap()
        app.buttons["Start new visit"].tap()
        openDraft(app)
        let nextDiscussion = "Second fictional consultation."
        enter(nextDiscussion, into: "visit-discussion", app)
        XCTAssertTrue(app.staticTexts["In-progress edits saved on this device."].waitForExistence(timeout: 20))
        app.buttons["Close"].tap()
        reveal(app.buttons["Record visit return"], in: app)
        app.buttons["Record visit return"].tap()
        app.buttons["Record visit"].tap()
        XCTAssertTrue(app.buttons["Start separate visit"].waitForExistence(timeout: 15))
        let visits = app.buttons.matching(identifier: "recorded-consultation")
        reveal(visits.element(boundBy: 1), in: app)
        XCTAssertEqual(visits.count, 2)

    }

    @MainActor
    func testAppFolderImport() {
        let app = launchIntegration(useFolder: true)
        let fixture = app.buttons["Stage desktop sample"]
        XCTAssertTrue(fixture.waitForExistence(timeout: 8))
        fixture.tap()
        app.buttons["Choose from app folder"].tap()
        let file = app.buttons["M3D-Desktop-Sample.csx"]
        XCTAssertTrue(file.waitForExistence(timeout: 8))
        file.tap()
        let approve = app.buttons["Approve project"]
        XCTAssertTrue(approve.waitForExistence(timeout: 8))
        screenshot("app-folder-preview", app)
        let projectID = app.descendants(matching: .any)["import-project-id"].firstMatch
        XCTAssertTrue(projectID.exists)
        XCTAssertTrue((projectID.label + " " + (projectID.value as? String ?? "")).contains("CSX-DEMO-912"))
        approve.tap()
        let project = app.buttons["Demo Alder Kitchen"]
        XCTAssertTrue(project.waitForExistence(timeout: 8))
        if UIDevice.current.userInterfaceIdiom != .pad { project.tap() }
        XCTAssertTrue(app.staticTexts["Sample Carpenter"].waitForExistence(timeout: 8))
        screenshot("app-folder-import", app)
    }

    @MainActor
    func testSystemFilesImport() {
        let app = XCUIApplication()
        let run = UUID().uuidString
        let name = "Picker-" + run.prefix(8)
        app.launchEnvironment["CABINET_UI_TEST_RUN"] = run
        app.launchEnvironment["CABINET_M3D_TEST"] = "1"
        app.launchEnvironment["CABINET_M3D_FILES_FIXTURE"] = name + ".csx"
        app.launch()

        let stage = app.buttons["Stage Files fixture"]
        XCTAssertTrue(stage.waitForExistence(timeout: 8))
        stage.tap()
        app.buttons["Choose package from Files"].tap()

        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        let file = app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", String(name))).firstMatch
        let folder = app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", "Cabinet Studio Lab")).firstMatch
        let local = app.cells[isPad ? "On My iPad" : "On My iPhone"].firstMatch
        if isPad {
            XCTAssertTrue(local.waitForExistence(timeout: 45), "Files must show the local storage location.")
            local.tap()
        } else {
            let browse = app.buttons["Browse"].firstMatch
            XCTAssertTrue(browse.waitForExistence(timeout: 45), "Files must show its Browse tab.")
            browse.tap()
            if local.isHittable { local.tap() }
        }
        if !file.isHittable {
            XCTAssertTrue(folder.waitForExistence(timeout: 15), "Files must show the Lab folder.")
            folder.tap()
        }
        XCTAssertTrue(file.waitForExistence(timeout: 15), "The staged CSX must be selectable in Files.")
        screenshot("system-files", app)
        file.tap()

        let approve = app.buttons["Approve project"]
        XCTAssertTrue(approve.waitForExistence(timeout: 12))
        let projectID = app.descendants(matching: .any)["import-project-id"].firstMatch
        XCTAssertTrue((projectID.label + " " + (projectID.value as? String ?? "")).contains("CSX-DEMO-912"))
        screenshot("files-preview", app)
        approve.tap()
        let project = app.buttons["Demo Alder Kitchen"]
        XCTAssertTrue(project.waitForExistence(timeout: 8))
        if UIDevice.current.userInterfaceIdiom != .pad { project.tap() }
        XCTAssertTrue(app.staticTexts["Sample Carpenter"].waitForExistence(timeout: 8))
    }

    @MainActor
    private func launchIntegration(useFolder: Bool = false) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["CABINET_UI_TEST_RUN"] = UUID().uuidString
        app.launchEnvironment["CABINET_M3D_TEST"] = "1"
        if useFolder { app.launchEnvironment["CABINET_M3D_FOLDER_TEST"] = "1" }
        app.launch()
        return app
    }

    @MainActor
    private func importProject(_ app: XCUIApplication) {
        XCTAssertTrue(app.staticTexts["No imported projects"].waitForExistence(timeout: 8))
        let sample = app.buttons["Preview desktop sample"]
        XCTAssertTrue(sample.waitForExistence(timeout: 8))
        sample.tap()
        let approve = app.buttons["Approve project"]
        XCTAssertTrue(approve.waitForExistence(timeout: 8))
        approve.tap()
        let project = app.buttons["Demo Alder Kitchen"]
        if UIDevice.current.userInterfaceIdiom != .pad {
            XCTAssertTrue(project.waitForExistence(timeout: 8))
            project.tap()
        }
        XCTAssertTrue(app.staticTexts["Sample Carpenter"].waitForExistence(timeout: 8))
    }

    @MainActor
    private func annotate(_ role: String, title: String, in app: XCUIApplication) {
        let asset = app.buttons["asset-" + role]
        reveal(asset, in: app)
        asset.tap()
        let action = app.buttons["Annotate copy"]
        XCTAssertTrue(action.waitForExistence(timeout: 10))
        action.tap()
        let canvas = app.descendants(matching: .any)["annotation-canvas"].firstMatch
        XCTAssertTrue(canvas.waitForExistence(timeout: 12))
        canvas.coordinate(withNormalizedOffset: CGVector(dx: 0.22, dy: 0.34))
            .press(forDuration: 0.08, thenDragTo: canvas.coordinate(withNormalizedOffset: CGVector(dx: 0.72, dy: 0.62)))
        let save = app.buttons["Save annotated copy"]
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: save)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 15), .completed, "Touch ink must be saved without a typed note.")
        screenshot("ink-" + role, app)
        save.tap()
        XCTAssertTrue(app.staticTexts["Annotated copy saved for the visit return."].waitForExistence(timeout: 15))
        back(from: title, app)
    }

    @MainActor
    private func openDraft(_ app: XCUIApplication) {
        let draft = app.buttons["Edit visit draft"]
        reveal(draft, in: app)
        draft.tap()
        XCTAssertTrue(app.descendants(matching: .any)["visit-discussion"].firstMatch.waitForExistence(timeout: 12))
    }

    @MainActor
    private func openImportedProject(_ app: XCUIApplication) {
        let project = app.buttons["Demo Alder Kitchen"]
        XCTAssertTrue(project.waitForExistence(timeout: 15))
        if !app.staticTexts["Sample Carpenter"].exists { project.tap() }
        XCTAssertTrue(app.staticTexts["Sample Carpenter"].waitForExistence(timeout: 15))
    }

    @MainActor
    private func back(from title: String, _ app: XCUIApplication) {
        app.navigationBars[title].buttons.firstMatch.tap()
    }

    @MainActor
    private func enter(_ value: String, into id: String, _ app: XCUIApplication) {
        let field = app.descendants(matching: .any)[id].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        field.tap()
        field.typeText(value)
    }

    @MainActor
    private func choose(_ label: String, using id: String, _ app: XCUIApplication) {
        let picker = app.descendants(matching: .any)[id].firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout: 8))
        picker.tap()
        let button = app.buttons[label].firstMatch
        let choice = button.exists ? button : app.staticTexts[label].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 8))
        choice.tap()
    }

    @MainActor
    private func reveal(_ element: XCUIElement, in app: XCUIApplication) {
        let list = app.descendants(matching: .any)["integrated-project-content"].firstMatch
        for _ in 0..<4 where !element.isHittable { list.swipeUp() }
        for _ in 0..<4 where !element.isHittable { list.swipeDown() }
        XCTAssertTrue(element.isHittable)
    }

    @MainActor
    private func screenshot(_ label: String, _ app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = (UIDevice.current.userInterfaceIdiom == .pad ? "iPad-" : "iPhone-") + label
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
