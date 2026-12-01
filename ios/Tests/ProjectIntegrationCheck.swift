import Foundation

@main
struct ProjectIntegrationCheck {
    static func main() async throws {
        let inFile = URL(fileURLWithPath: CommandLine.arguments[1])
        let root = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let project = try ProjectPackage.inspect(inFile)
        let catalog = IntegratedProjectCatalog(root: root.appending(path: "projects"))
        let first = try await catalog.preview(inFile)
        let empty = try await catalog.catalog()
        require(first.status == .ready && empty.isEmpty, "preview waits for approval")
        try await catalog.approve(first)
        let entries = try await catalog.catalog()
        require(entries.count == 1 && entries[0].snapshot.name == "Demo Alder Kitchen", "imported project catalog")
        let duplicate = try await catalog.preview(inFile)
        require(duplicate.status == .duplicate, "duplicate issued package")
        await catalog.dismiss(duplicate)
        let snapshot = project.manifest.snapshot!
        let room = snapshot.rooms[0].location
        let extracted = root.appending(path: "original-proposal.pdf")
        let original = project.manifest.assets.first { $0.role == .proposal }!
        try project.extract(asset: original, to: extracted)
        require(try ConsultationExchange.digest(Data(contentsOf: extracted)) == original.sha256, "issued PDF bytes")
        var inputs: [ProjectPackage.Input] = []
        let copy = root.appending(path: "working-copy.pdf")
        // Synthetic channel fixture for transfer only. Native PDF annotations are exercised by simulator UI.
        try (Data(contentsOf: extracted) + Data("\n% fictional annotated copy\n".utf8)).write(to: copy)
        inputs.append(try ProjectPackage.asset(id: "annotated-demo:r1", title: "Annotated proposal", role: .annotatedPDF,
                                               mediaType: "application/pdf", sourceRevisionID: original.id, file: copy))
        let scanJSON = root.appending(path: "roomplan.json")
        let scanUSDZ = root.appending(path: "room.usdz")
        let scanBytes = Data(#"{"fixture":"synthetic native capture","surfaces":[]}"#.utf8)
        let modelBytes = Data([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]) // Opaque binary fixture.
        try scanBytes.write(to: scanJSON)
        try modelBytes.write(to: scanUSDZ)
        inputs.append(try ProjectPackage.asset(id: "scan:r1:json", title: "Original JSON", role: .scanJSON,
                                               mediaType: "application/json", file: scanJSON))
        inputs.append(try ProjectPackage.asset(id: "scan:r1:usdz", title: "Original USDZ", role: .scanUSDZ,
                                               mediaType: "model/vnd.usdz+zip", file: scanUSDZ))
        let day = Date(timeIntervalSince1970: 1_796_056_000)
        let visit = ConsultationExchange.Visit(
            visitID: "CSX-VISIT-1", revisionID: "CSX-VISIT-1:r1", previousRevisionID: nil,
            visitedAt: day, recordedAt: day, issuedDocumentRevisionIDs: [original.id],
            discussion: "Review delivery and pantry hardware", decisions: "Bring finish samples",
            selections: [.init(id: "sel-1", item: "Hardware", choice: "Brushed nickel", status: .selected)],
            measurements: [
                .init(id: "m-1", location: room, label: "Width estimate", value: 94, unit: .inches, provenance: .estimated),
                .init(id: "m-2", location: room, label: "Tape check", value: 2384, unit: .millimeters, provenance: .tapeVerified)],
            utilities: [.init(id: "u-1", location: room, kind: .electrical, description: "Outlet beside pantry")],
            followUps: [.init(id: "f-1", action: "Send hardware samples", owner: "Designer", completed: false)]
        )
        let scan = ProjectPackage.Scan(scanID: "scan-912", revisionID: "scan:r1", previousRevisionID: nil,
                                       location: room, recordedAt: day, format: .roomPlan, standing: .estimated,
                                       jsonAssetID: "scan:r1:json", usdzAssetID: "scan:r1:usdz")
        let manifest = ProjectPackage(direction: .visitReturn, packageID: "mobile-visit-912:r1", createdAt: day,
                                      project: project.manifest.project, projectRevisionID: project.manifest.projectRevisionID,
                                      previousProjectRevisionID: nil, snapshot: nil, assets: inputs.map(\.asset),
                                      visits: [visit], scans: [scan])
        try manifest.validateReturn(against: project.manifest)
        let output = root.appending(path: "swift-return.csx")
        try manifest.write(output, inputs: inputs)
        let returned = try ProjectPackage.inspect(output)
        require(returned.manifest == manifest, "return round trip")
        let originalModel = root.appending(path: "roundtrip.usdz")
        let originalJSON = root.appending(path: "roundtrip.json")
        try returned.extract(asset: inputs[2].asset, to: originalModel)
        try returned.extract(asset: inputs[1].asset, to: originalJSON)
        require(try Data(contentsOf: originalModel) == modelBytes, "USDZ bytes preserved")
        require(try Data(contentsOf: originalJSON) == scanBytes, "JSON bytes preserved")
        let tampered = root.appending(path: "tampered.csx")
        var invalid = try Data(contentsOf: output)
        invalid[invalid.index(before: invalid.endIndex)] ^= 0xff
        try invalid.write(to: tampered)
        do {
            _ = try ProjectPackage.inspect(tampered)
            fatalError("A changed attachment was accepted")
        } catch is ProjectPackage.ManifestError { }

        // A second package with the same project revision may not change issued bytes.
        let changedInput = try ProjectPackage.asset(id: original.id, title: original.title, role: original.role,
                                                   mediaType: original.mediaType, file: copy)
        let changed = ProjectPackage(direction: .project, packageID: "changed-proposal", createdAt: day,
                                     project: project.manifest.project, projectRevisionID: project.manifest.projectRevisionID,
                                     previousProjectRevisionID: nil, snapshot: snapshot, assets: [changedInput.asset],
                                     visits: [], scans: [])
        let changedFile = root.appending(path: "changed.csx")
        try changed.write(changedFile, inputs: [changedInput])
        let conflict = try await catalog.preview(changedFile)
        if case .conflict = conflict.status { } else { fatalError("An issued revision was replaced") }
        await catalog.dismiss(conflict)
        require((try await catalog.catalog()).first?.source.fingerprint == project.fingerprint, "issued history retained")
        if CommandLine.arguments.count > 3 {
            let larger = try ProjectPackage.inspect(URL(fileURLWithPath: CommandLine.arguments[3]))
            require(larger.manifest.assets.contains { $0.byteCount > ConsultationExchange.maxPackageBytes },
                    "stream the larger attachment without the v1 package ceiling")
            print("PASS Swift streamed the issued attachment larger than the entire v1 limit")
        }
        print("PASS project approval, duplicate/conflict, original PDF, structured return, annotation linkage, checksum and original RoomPlan assets")
    }

    static func require(_ condition: Bool, _ message: String) {
        guard condition else { fatalError(message) }
    }
}
