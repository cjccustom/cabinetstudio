import PDFKit
import SwiftUI

struct ProjectConsultationView: View {
    let project: WorkspaceProject
    @Environment(\.horizontalSizeClass) private var width
    @State private var showingDraftSheet = false
    @State private var showingFullScreenDraft = false

    var body: some View {
        List {
            Section("Selected project") {
                LabeledContent("Project", value: project.name)
                    .accessibilityIdentifier("selected-project")
            }
            Section("Meeting documents") {
                NavigationLink {
                    ConsultationDocumentView(project: project, kind: .proposal)
                } label: {
                    Label("Issued proposal", systemImage: "doc.text")
                }
                NavigationLink {
                    ConsultationDocumentView(project: project, kind: .drawings)
                } label: {
                    Label("Drawings", systemImage: "square.on.square")
                }
                Text("Fictional documents · read-only copies")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Section("Site visit") {
                NavigationLink {
                    ConsultationExchangeView(project: project)
                } label: {
                    Label("Exchange packages", systemImage: "arrow.left.arrow.right")
                }
                Button {
                    if width == .regular {
                        showingFullScreenDraft = true
                    } else {
                        showingDraftSheet = true
                    }
                } label: {
                    Label("Edit visit draft", systemImage: "square.and.pencil")
                }
                NavigationLink {
                    ProjectRoomScans(project: project)
                } label: {
                    Label("Review room scans", systemImage: "viewfinder")
                }
            }
        }
        .sheet(isPresented: $showingDraftSheet) { draftEditor }
        .fullScreenCover(isPresented: $showingFullScreenDraft) { draftEditor }
    }

    private var draftEditor: some View {
        NavigationStack { VisitDraftView(project: project) }
    }
}

private struct ConsultationDocumentView: View {
    enum Kind: String {
        case proposal, drawings
        var title: String { self == .proposal ? "Issued proposal" : "Drawings" }
    }

    let project: WorkspaceProject
    let kind: Kind

    var body: some View {
        Group {
            if let url = Bundle.main.url(forResource: project.id.rawValue + "-" + kind.rawValue, withExtension: "pdf"),
               let document = PDFDocument(url: url), document.pageCount > 0 {
                ReadOnlyPDF(document: document)
                    .accessibilityIdentifier("consultation-pdf")
            } else {
                ContentUnavailableView("Document unavailable", systemImage: "doc",
                                       description: Text("This project’s local PDF could not be opened."))
            }
        }
        .navigationTitle(kind.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct ReadOnlyPDF: UIViewRepresentable {
    let document: PDFDocument

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.document = document
        view.accessibilityIdentifier = "consultation-pdf"
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {}
}

struct ProjectRoomScans: View {
    let project: WorkspaceProject

    var body: some View {
        RoomScanLibraryView(library: ProjectScanLibraries.forProject(project), allowsLocationCreation: false,
                            sample: Bundle.main.url(forResource: "fictional-room-scan", withExtension: "json"),
                            projectName: project.name)
    }
}

enum ProjectScanLibraries {
    private static let libraries = Dictionary(uniqueKeysWithValues: WorkspaceProject.fixtures.map { project in
        let floors = Dictionary(grouping: project.rooms, by: \.floorCode)
        let property = RoomScanCatalog.Property(
            id: locationID(project.fixtureCode, 0, 0), label: project.property,
            floors: floors.keys.sorted().compactMap { code in
                guard let rooms = floors[code], let first = rooms.first else { return nil }
                return RoomScanCatalog.Floor(id: locationID(project.fixtureCode, code, 0), label: first.floor,
                                            rooms: rooms.map {
                    .init(id: locationID(project.fixtureCode, code, $0.roomCode), label: $0.name)
                })
            }
        )
        let folder = ConsultationStorage.root.appending(path: "Lab Room Scans", directoryHint: .isDirectory)
            .appending(path: project.id.rawValue, directoryHint: .isDirectory)
        return (project.id, RoomScanLibrary(root: folder, initialCatalog: RoomScanCatalog(properties: [property])))
    })

    static func forProject(_ project: WorkspaceProject) -> RoomScanLibrary {
        // This view accepts only the finite fixture catalog.
        libraries[project.id]!
    }

    static func location(for room: WorkspaceProject.Room, in project: WorkspaceProject) -> RoomScanLocation {
        RoomScanLocation(propertyID: locationID(project.fixtureCode, 0, 0),
                         floorID: locationID(project.fixtureCode, room.floorCode, 0),
                         roomID: locationID(project.fixtureCode, room.floorCode, room.roomCode))
    }

    private static func locationID(_ project: UInt8, _ floor: UInt8, _ room: UInt8) -> UUID {
        UUID(uuid: (0x43, 0x4A, 0x43, 0, 0, 0, 0x40, 0, 0x80, 0, 0, 0, 0, project, floor, room))
    }
}
