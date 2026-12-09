import ImageIO
import PhotosUI
import UniformTypeIdentifiers
import SwiftUI

struct ConsultationPhotosView: View {
    let project: IntegratedProject
    let meeting: ConsultationMeeting

    @State private var room: ConsultationExchange.Location?
    @State private var photos: [IntegratedProjectFiles.Photo] = []
    @State private var picked: PhotosPickerItem?
    @State private var showCamera = false
    @State private var busy = false
    @State private var error: String?
    private let files = IntegratedProjectFiles.local

    var body: some View {
        List {
            Section("Add site photograph") {
                Picker("Room", selection: $room) {
                    Text("Choose a room").tag(nil as ConsultationExchange.Location?)
                    ForEach(project.entry.snapshot.rooms, id: \.location) { item in
                        Text(label(item)).tag(Optional(item.location))
                    }
                }
                .accessibilityIdentifier("photo-room")
                PhotosPicker(selection: $picked, matching: .images, preferredItemEncoding: .current) {
                    Label("Import from Photos", systemImage: "photo.on.rectangle")
                }
                .disabled(room == nil || busy)
                Text("Imported JPEG, PNG and HEIF files keep their original bytes, including any location metadata. A visit export includes these files.")
                    .font(.footnote).foregroundStyle(.secondary)
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button("Take photograph", systemImage: "camera") { showCamera = true }
                        .disabled(room == nil || busy)
                }
                #if DEBUG && targetEnvironment(simulator)
                if ProcessInfo.processInfo.environment["CABINET_M3D_TEST"] == "1" {
                    Button("Import fictional photograph") {
                        save { try photoFixture() }
                    }
                    .disabled(room == nil || busy)
                }
                #endif
                if busy { ProgressView("Saving photograph") }
                if let error { Text(error).foregroundStyle(.red) }
            }
            Section("This visit") {
                if photos.isEmpty { Text("No site photographs") }
                ForEach(photos) { photo in
                    NavigationLink {
                        ConsultationPhotoPreview(title: photo.asset.title) {
                            try await files.photoFile(photo, project: project, meeting: meeting)
                        }
                    } label: {
                        VStack(alignment: .leading) {
                            Text(photo.asset.title)
                            if let place = project.entry.snapshot.rooms.first(where: { $0.location == photo.metadata.location }) {
                                Text(label(place)).font(.caption)
                            }
                        }
                    }
                    .accessibilityIdentifier("site-photo")
                }
            }
        }
        .navigationTitle("Site photographs")
        .task {
            do { photos = try await files.photos(in: project, meeting: meeting) }
            catch { self.error = error.localizedDescription }
        }
        .onChange(of: picked) { _, item in
            guard let item else { return }
            picked = nil
            save {
                guard let photo = try await item.loadTransferable(type: ImportedPhotograph.self) else {
                    throw ProjectPackage.ManifestError("The selected photograph is unavailable offline.")
                }
                return photo
            }
        }
        .fullScreenCover(isPresented: $showCamera) {
            SitePhotoCamera { image in
                showCamera = false
                if let image {
                    save {
                        let maximum: CGFloat = 2800
                        let ratio = min(1, maximum / max(image.size.width, image.size.height))
                        let size = CGSize(width: image.size.width * ratio, height: image.size.height * ratio)
                        let format = UIGraphicsImageRendererFormat()
                        format.scale = 1
                        let bytes = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.86) { _ in
                            image.draw(in: CGRect(origin: .zero, size: size))
                        }
                        return ImportedPhotograph(jpeg: bytes)
                    }
                }
            }.ignoresSafeArea()
        }
    }

    private func label(_ room: ProjectPackage.Snapshot.Room) -> String {
        [room.propertyName, room.floorName, room.roomName].joined(separator: " / ")
    }

    private func save(_ load: @escaping () async throws -> ImportedPhotograph) {
        guard let room, !busy else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                let image = try await load()
                try await files.savePhoto(image.bytes, mediaType: image.mediaType, location: room, project: project, meeting: meeting)
                photos = try await files.photos(in: project, meeting: meeting)
            } catch { self.error = error.localizedDescription }
        }
    }

    #if DEBUG && targetEnvironment(simulator)
    private func photoFixture() throws -> ImportedPhotograph {
        let sample = project.entry.source.manifest.assets.first { $0.role == .photograph }
        guard let sample else { throw ProjectPackage.ManifestError("The fictional project has no photograph.") }
        let scratch = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: scratch) }
        try project.entry.source.extract(asset: sample, to: scratch)
        return try ImportedPhotograph(url: scratch)
    }
    #endif
}

private struct ImportedPhotograph: Transferable {
    let bytes: Data
    let mediaType: String

    private init(bytes: Data, mediaType: String) {
        self.bytes = bytes
        self.mediaType = mediaType
    }

    init(jpeg: Data) { self.init(bytes: jpeg, mediaType: "image/jpeg") }

    init(url: URL) throws {
        let info = try url.resourceValues(forKeys: [.fileSizeKey])
        guard let size = info.fileSize, (1...ProjectPackage.assetLimit).contains(size),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let type = CGImageSourceGetType(source),
              let image = ConsultationImages.thumbnail(url) else {
            throw ProjectPackage.ManifestError("Choose a readable photograph under 128 MiB.")
        }
        let originalTypes = [
            UTType.jpeg.identifier: "image/jpeg", UTType.png.identifier: "image/png",
            UTType.heic.identifier: "image/heic", UTType.heif.identifier: "image/heif",
        ]
        if let type = originalTypes[type as String] {
            self.init(bytes: try Data(contentsOf: url), mediaType: type)
        } else {
            guard let converted = image.jpegData(compressionQuality: 0.86) else {
                throw ProjectPackage.ManifestError("The photograph could not be converted to JPEG.")
            }
            self.init(jpeg: converted)
        }
    }

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .image) { received in
            try ImportedPhotograph(url: received.file)
        }
    }
}

private struct SitePhotoCamera: UIViewControllerRepresentable {
    let finished: (UIImage?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(finished: finished) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let camera = UIImagePickerController()
        camera.sourceType = .camera
        camera.delegate = context.coordinator
        return camera
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let finished: (UIImage?) -> Void
        init(finished: @escaping (UIImage?) -> Void) { self.finished = finished }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { finished(nil) }
        func imagePickerController(_ picker: UIImagePickerController,
                                   didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            finished(info[.originalImage] as? UIImage)
        }
    }
}

struct ConsultationPhotoPreview: View {
    let title: String
    let file: () async throws -> URL
    @State private var image: UIImage?
    @State private var error: String?

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().scaledToFit().accessibilityLabel(title)
            } else if let error {
                ContentUnavailableView(error, systemImage: "photo")
            } else {
                ProgressView("Opening photograph")
            }
        }
        .navigationTitle(title)
        .task {
            do {
                image = ConsultationImages.thumbnail(try await file())
                if image == nil { error = "Photograph unavailable" }
            } catch { self.error = error.localizedDescription }
        }
    }
}
