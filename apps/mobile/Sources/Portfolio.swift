import SwiftUI
import AVKit
import UniformTypeIdentifiers

struct JournalNote: Codable {
    var date = LearningDates.day(Date())
    var subject = ""
    var objective = ""
    var note = ""
    var level: String?
    var reviewed = false
    var include = false
    var lesson: UUID?
    var unit: String?
    var revision: Int?
}
struct JournalUnit: Decodable, Identifiable { let id: String; let label: String }
struct JournalItem: Decodable, Identifiable {
    let id: UUID
    let revision: Int
    let content: JournalNote
    let lesson: UUID?
    let lessonTitle: String?
    let unitLabel: String?
}
struct JournalMedia: Decodable {
    let kind: String
    let data: Data
}
struct PortfolioClient {
    let client: FoundationClient
    let token: String
    let learner: UUID
    private var path: String { "v1/learners/" + learner.uuidString + "/portfolio" }
    func units() async throws -> [JournalUnit] {
        try await client.decode([JournalUnit].self, path: path + "/units", token: token)
    }
    func list() async throws -> [JournalItem] {
        try await client.decode([JournalItem].self, path: path, token: token)
    }
    func save(_ note: JournalNote, id: UUID?) async throws {
        try await client.submit(note, path: path + (id.map { "/" + $0.uuidString } ?? ""), token: token, method: id == nil ? "POST" : "PUT")
    }
    func remove(_ item: JournalItem) async throws {
        try await client.send(path + "/" + item.id.uuidString + "/" + String(item.revision), method: "DELETE", token: token)
    }
    func media(_ id: UUID, thumbnail: Bool = false) async throws -> JournalMedia {
        try await client.decode(JournalMedia.self, path: path + "/" + id.uuidString + (thumbnail ? "/thumbnail" : "/media"), token: token)
    }
    func attach(_ id: UUID, kind: String, data: Data, transfer: UUID = UUID(), progress: @MainActor (Double) -> Void) async throws {
        struct Part: Encodable {
            let transfer: UUID
            let kind: String
            let index: Int
            let last: Bool
            let data: Data
        }
        let size = 384 * 1024
        guard (1...64*size).contains(data.count) else { throw ConnectionError.rejected }
        for start in stride(from: 0, to: data.count, by: size) {
            let end = min(data.count, start + size)
            let part = Part(transfer: transfer, kind: kind, index: start / size, last: end == data.count, data: data.subdata(in: start..<end))
            for attempt in 0...2 {
                do {
                    try await client.submit(part, path: path + "/" + id.uuidString + "/media", token: token, method: "PUT")
                    break
                } catch let error as URLError {
                    guard attempt < 2, error.code != .cancelled else { throw error }
                    try await Task.sleep(for: .seconds(attempt + 1))
                }
            }
            await progress(Double(end) / Double(data.count))
        }
    }
}

struct PortfolioScreen: View {
    let client: PortfolioClient
    @State private var items: [JournalItem] = []
    @State private var draft = JournalNote()
    @State private var editing: UUID?
    @State private var search = ""
    @State private var units: [JournalUnit] = []
    @State private var lessons: [PlannerOccurrence] = []
    @State private var message = ""
    @State private var busy = false
    @State private var deleting: JournalItem?
    private let levels = ["Not introduced","Introduced","Developing","Practising","Demonstrated","Mastered"]

    var body: some View {
        Form {
            Section(editing == nil ? "New evidence" : "Edit evidence") {
                TextField("Date (YYYY-MM-DD)", text: $draft.date)
                TextField("Subject", text: $draft.subject)
                TextField("Learning objective (optional)", text: $draft.objective)
                TextField("What did you observe?", text: $draft.note, axis: .vertical)
                Picker("Lesson", selection: $draft.lesson) {
                    Text("Unscheduled").tag(UUID?.none)
                    if let id = draft.lesson, !lessons.contains(where: { $0.id == id }) {
                        Text("Linked lesson").tag(Optional(id))
                    }
                    ForEach(lessons) { Text($0.title).tag(Optional($0.id)) }
                }
                Picker("Unit and outcome", selection: $draft.unit) {
                    Text("No mapping").tag(String?.none)
                    if let unit = draft.unit, !units.contains(where: { $0.id == unit }) {
                        Text("Previous programme").tag(Optional(unit))
                    }
                    ForEach(units) { Text($0.label).tag(Optional($0.id)) }
                }
                Text("Active programme only. Mappings await human review.").font(.footnote)
                Picker("Assessment", selection: $draft.level) {
                    Text("No assessment").tag(String?.none)
                    ForEach(levels, id: \.self) { Text($0).tag(Optional($0)) }
                }
                Toggle("Parent reviewed", isOn: $draft.reviewed)
                Toggle("Include in future reports", isOn: $draft.include)
                Button("Save entry") { perform { try await client.save(draft, id: editing); reset() } }
                    .disabled(draft.subject.isEmpty || draft.note.isEmpty)
                if editing != nil { Button("Cancel edit") { reset() } }
                Text("Save first, then attach a work sample below.").font(.footnote)
            }
            if !message.isEmpty { Text(message).foregroundStyle(.red) }
            Section("Learning history") {
                Button("Refresh") { perform {} }
                TextField("Search evidence", text: $search)
                if items.isEmpty { Text("No entries yet.") }
                ForEach(items.filter { matches($0) }) { item in
                    VStack(alignment: .leading, spacing: 10) {
                        Text(item.content.date + " • " + item.content.subject).font(.headline)
                        if let title = item.lessonTitle { Text(title) }
                        if let label = item.unitLabel { Text(label + " • Review pending") }
                        Text(item.content.objective)
                        Text(item.content.note)
                        Text(item.content.level ?? "No assessment").foregroundStyle(.secondary)
                        NavigationLink("Work sample") { SampleScreen(client: client, id: item.id) }
                        HStack {
                            Button("Edit") {
                                draft = item.content
                                draft.lesson = item.lesson
                                draft.revision = item.revision
                                editing = item.id
                            }
                            Spacer()
                            Button("Delete", role: .destructive) { deleting = item }
                        }.buttonStyle(.borderless)
                    }
                }
            }
        }.navigationTitle("Portfolio").disabled(busy)
        .task { perform {} }
        .task(id: draft.date) {
            lessons = []
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.timeZone = LearningDates.timezone
            formatter.dateFormat = "yyyy-MM-dd"
            guard let day = formatter.date(from: draft.date) else { return }
            let planner = PlannerClient(client: client.client, token: client.token)
            let result = try? await planner.load(from: day, to: day, learner: client.learner)
            if !Task.isCancelled { lessons = result?.occurrences ?? [] }
        }
        .confirmationDialog("Delete entry and work sample?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting) { item in
            Button("Delete permanently", role: .destructive) {
                perform { try await client.remove(item); if editing == item.id { reset() } }
            }
        }
    }
    private func matches(_ item: JournalItem) -> Bool {
        let c = item.content
        return search.isEmpty || [c.date,c.subject,c.note,c.objective,c.level ?? "",item.lessonTitle ?? "",item.unitLabel ?? ""].joined(separator: " ").localizedCaseInsensitiveContains(search)
    }
    private func reset() { editing = nil; draft = JournalNote() }
    private func perform(_ action: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true
        message = ""
        Task { @MainActor in
            defer { busy = false }
            do { try await action(); items = try await client.list(); units = try await client.units() }
            catch { message = "Could not finish. Refresh and check for changes before retrying." }
        }
    }
}

private struct SampleScreen: View {
    let client: PortfolioClient
    let id: UUID
    @State private var camera = false
    @State private var picking = false
    @State private var document = false
    @State private var image: UIImage?
    @State private var player: AVPlayer?
    @State private var message = ""
    @State private var progress: Double?
    @State private var pending: JournalMedia?
    var body: some View {
        Form {
            if let image { Image(uiImage: image).resizable().scaledToFit() }
            if let player { VideoPlayer(player: player).frame(height: 280) }
            if let progress { ProgressView(value: progress) }
            Text(message)
            if image == nil && player == nil && progress == nil {
                Text("One sample up to 24 MiB. PDF saves page one only. Use synthetic samples during testing.")
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button("Take photo or record video") { camera = true; picking = true }
                }
                Button("Choose photo or video") { camera = false; picking = true }
                Button("Choose PDF worksheet") { document = true }
                if let pending { Button("Retry upload") { upload(pending) } }
            }
        }.navigationTitle("Work sample")
        .task { await load() }
        .onDisappear { player?.pause() }
        .sheet(isPresented: $picking) {
            SamplePicker(camera: camera) { sample in
                picking = false
                if let sample { upload(sample) } else { message = "No supported sample selected." }
            }
        }
        .fileImporter(isPresented: $document, allowedContentTypes: [.pdf]) { result in
            guard let url = try? result.get(), url.startAccessingSecurityScopedResource() else { return }
            defer { url.stopAccessingSecurityScopedResource() }
            if let data = sampleBytes(url) { upload(JournalMedia(kind: "worksheet", data: data)) }
            else { message = "Check file size and access." }
        }
    }
    private func upload(_ sample: JournalMedia) {
        pending = sample
        progress = 0
        Task {
            defer { progress = nil }
            do {
                try await client.attach(id, kind: sample.kind, data: sample.data) { progress = $0 }
                await load()
            } catch { message = "Upload unsuccessful. Check size, connection and whether a sample already exists." }
        }
    }
    private func load() async {
        do {
            let media = try await client.media(id)
            if media.kind == "video" {
                let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
                try media.data.write(to: url, options: [.completeFileProtection])
                player = AVPlayer(url: url)
            } else { image = UIImage(data: media.data) }
            pending = nil
            message = ""
        } catch { message = "No sample available. Check the connection if one was saved." }
    }
}
private func sampleBytes(_ url: URL) -> Data? {
    guard let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 24*1024*1024 else { return nil }
    return try? Data(contentsOf: url)
}
struct SamplePicker: UIViewControllerRepresentable {
    let camera: Bool
    let finish: (JournalMedia?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(finish) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = camera ? .camera : .photoLibrary
        picker.mediaTypes = [UTType.image.identifier, UTType.movie.identifier]
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ picker: UIImagePickerController, context: Context) {}
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let finish: (JournalMedia?) -> Void
        init(_ finish: @escaping (JournalMedia?) -> Void) { self.finish = finish }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { finish(nil) }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let url = info[.mediaURL] as? URL, let data = sampleBytes(url) { finish(JournalMedia(kind: "video", data: data)) }
            else if let data = (info[.originalImage] as? UIImage)?.jpegData(compressionQuality: 0.94) { finish(JournalMedia(kind: "photo", data: data)) }
            else { finish(nil) }
        }
    }
}
