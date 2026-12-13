import SwiftUI
import SQLite3
import CryptoKit

struct OfflineSnapshot: Codable {
    struct Profile: Codable, Identifiable { let id: UUID; let displayName: String; let units: [String] }
    struct Lesson: Codable, Identifiable {
        let id, learner: UUID
        let title, date, state: String
        let revision, occurrenceRevision: Int
    }
    let owner: UUID
    let learners: [Profile]
    let lessons: [Lesson]
    let documents: [String]
}
struct OfflineChange: Codable, Identifiable {
    var id = UUID()
    let learner: UUID
    let kind: String
    let date: String
    var participation: UUID?
    var revision: Int?
    var occurrenceRevision: Int?
    var subject: String?
    var note: String?
    var level: String?
}
struct PendingWork: Codable, Identifiable {
    var id: UUID { change.id }
    let change: OfflineChange
    var mediaKind: String?
    var bytes: Data?
    var conflict = false
}

// Each row is independently durable. File protection also covers the containing directory.
struct OfflineStore {
    let scope: String
    func execute(_ sql: String, key: String = "", data: Data? = nil) throws -> [Data] {
        var folder = URL.applicationSupportDirectory.appending(path: "LearningOffline", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        var db: OpaquePointer?
        guard sqlite3_open_v2(folder.appending(path: scope + ".sqlite").path, &db, SQLITE_OPEN_CREATE | SQLITE_OPEN_READWRITE | SQLITE_OPEN_FILEPROTECTION_COMPLETE, nil) == SQLITE_OK else {
            sqlite3_close(db); throw ConnectionError.credentialStorage
        }
        defer { sqlite3_close(db) }
        guard sqlite3_exec(db, "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS work(k TEXT PRIMARY KEY, payload BLOB NOT NULL)", nil,nil,nil) == SQLITE_OK else { throw ConnectionError.credentialStorage }
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { throw ConnectionError.credentialStorage }
        defer { sqlite3_finalize(stmt) }
        let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        if !key.isEmpty { sqlite3_bind_text(stmt, 1, key, -1, copy) }
        if let data { _ = data.withUnsafeBytes { sqlite3_bind_blob(stmt, 2, $0.baseAddress, Int32($0.count), copy) } }
        var rows: [Data] = []
        while true {
            let result = sqlite3_step(stmt)
            if result == SQLITE_DONE { return rows }
            guard result == SQLITE_ROW, let pointer = sqlite3_column_blob(stmt,0) else { throw ConnectionError.credentialStorage }
            rows.append(Data(bytes: pointer, count: Int(sqlite3_column_bytes(stmt,0))))
        }
    }
    func put<T: Encodable>(_ value: T, key: String) throws {
        _ = try execute("INSERT OR REPLACE INTO work VALUES(?,?)",key:key,data:JSONEncoder().encode(value))
    }
    func pending() throws -> [PendingWork] {
        try execute("SELECT payload FROM work WHERE k!='snapshot' ORDER BY rowid").map { try JSONDecoder().decode(PendingWork.self, from: $0) }
    }
    func remove(_ id: UUID) throws { _ = try execute("DELETE FROM work WHERE k=?",key:id.uuidString) }
}

struct OfflineClient {
    let client: FoundationClient
    let token: String
    private var pointer: String { "offline." + SHA256.hash(data: Data((client.address.url.absoluteString + token).utf8)).map { String(format:"%02x",$0) }.joined() }
    func store(_ owner: UUID) -> OfflineStore {
        OfflineStore(scope: SHA256.hash(data: Data((client.address.url.absoluteString + owner.uuidString).utf8)).map { String(format:"%02x",$0) }.joined())
    }
    func expire() {
        UserDefaults.standard.removeObject(forKey:pointer)
        UserDefaults.standard.removeObject(forKey:pointer+".until")
    }
    func cached() throws -> OfflineSnapshot? {
        guard let owner = UserDefaults.standard.string(forKey:pointer).flatMap(UUID.init),
              let expiry = UserDefaults.standard.object(forKey:pointer+".until") as? Date, expiry > Date(),
              let data = try store(owner).execute("SELECT payload FROM work WHERE k='snapshot'").first else { return nil }
        return try JSONDecoder().decode(OfflineSnapshot.self,from:data)
    }
    func refresh() async throws -> OfflineSnapshot {
        let value = try await client.decode(OfflineSnapshot.self,path:"v1/sync",token:token)
        try store(value.owner).put(value,key:"snapshot")
        UserDefaults.standard.set(value.owner.uuidString,forKey:pointer)
        UserDefaults.standard.set(Date().addingTimeInterval(8*3600),forKey:pointer+".until")
        return value
    }
    func send(_ work: PendingWork, owner: UUID) async throws {
        struct Payload: Encodable { let owner: String; let change: OfflineChange }
        try await client.submit(Payload(owner:owner.uuidString.lowercased(),change:work.change),path:"v1/sync",token:token)
        if let data = work.bytes, let kind = work.mediaKind {
            let portfolio = PortfolioClient(client:client,token:token,learner:work.change.learner)
            try await portfolio.attach(work.id,kind:kind,data:data,transfer:work.id) { _ in }
            _ = try await portfolio.media(work.id,thumbnail:true)
        }
    }
}

struct OfflineScreen: View {
    let api: OfflineClient
    @State private var snapshot: OfflineSnapshot?
    @State private var pending: [PendingWork] = []
    @State private var status = "Loading saved work…"
    @State private var syncing = false
    @State private var learner: UUID?
    @State private var subject = ""
    @State private var note = ""
    @State private var level: String?
    @State private var sample: JournalMedia?
    @State private var picking = false
    @State private var camera = false
    @State private var discard: PendingWork?
    @State private var day = Date()
    var body: some View {
        Form {
            Section("2027 • Saved on device") {
                Text(status)
                Text("Pending: " + String(pending.count))
                Button("Sync now") { Task { await sync() } }.disabled(syncing)
                Text("Automatic retry while this screen is open. Reconnect with the same parent account to recover pending work.").font(.footnote)
            }
            if let snapshot {
                Picker("Learner", selection:$learner) {
                    ForEach(snapshot.learners) { Text($0.displayName).tag(Optional($0.id)) }
                }.disabled(!note.isEmpty || sample != nil)
                DatePicker("Learning date",selection:$day,displayedComponents:.date).environment(\.timeZone,LearningDates.timezone)
                if let profile = snapshot.learners.first(where: { $0.id == learner }) {
                    Section("Observation or assessment") {
                        TextField("Subject",text:$subject)
                        TextField("Observation",text:$note,axis:.vertical)
                        Picker("Assessment",selection:$level) {
                            Text("None").tag(String?.none)
                            ForEach(["Not introduced","Introduced","Developing","Practising","Demonstrated","Mastered"],id:\.self) { Text($0).tag(Optional($0)) }
                        }
                        if UIImagePickerController.isSourceTypeAvailable(.camera) {
                            Button("Capture photo or video") { camera = true; picking = true }
                        }
                        Button("Select photo or video") { camera = false; picking = true }
                        if let sample { Text("Attached: " + sample.kind); Button("Remove draft attachment") { self.sample = nil } }
                        Button("Save to queue") {
                            let change = OfflineChange(learner:profile.id,kind:"journal",date:LearningDates.day(day),subject:subject,note:note,level:level)
                            if enqueue(PendingWork(change:change,mediaKind:sample?.kind,bytes:sample?.data)) {
                                note = ""; subject = ""; level = nil; sample = nil
                            }
                        }.disabled(syncing || subject.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || subject.utf16.count > 100 || note.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || note.utf16.count > 2000)
                    }
                    Section("Scheduled lessons") {
                        ForEach(snapshot.lessons.filter { $0.learner == profile.id }) { lesson in
                            VStack(alignment:.leading) {
                                Text(lesson.date + " • " + lesson.title)
                                Text(lesson.state)
                                if lesson.state != "completed" {
                                    Button("Complete on " + LearningDates.day(day)) {
                                        _ = enqueue(PendingWork(change:OfflineChange(learner:profile.id,kind:"complete",date:LearningDates.day(day),participation:lesson.id,revision:lesson.revision,occurrenceRevision:lesson.occurrenceRevision)))
                                    }.disabled(syncing || pending.contains { $0.change.participation == lesson.id })
                                }
                            }
                        }
                    }
                    DisclosureGroup("Active programme • mappings pending review") {
                        ForEach(profile.units,id:\.self) { Text($0) }
                    }
                }
                DisclosureGroup("2027 renewal checklist") { ForEach(snapshot.documents,id:\.self) { Text($0) } }
                Section("Pending work") {
                    ForEach(pending) { work in
                        Text(snapshot.learners.first { $0.id == work.change.learner }?.displayName ?? "Learner").font(.headline)
                        Text(work.change.date + " • " + (work.change.note ?? snapshot.lessons.first { $0.id == work.change.participation }?.title ?? "Lesson"))
                        if work.conflict {
                            Text("Review against the server copy. No automatic overwrite.")
                            Button("Retry unchanged") { var copy = work; copy.conflict = false; _ = enqueue(copy) }.disabled(syncing)
                            Button("Keep server version",role:.destructive) { discard = work }.disabled(syncing)
                        }
                    }
                }
            }
        }.navigationTitle("Offline learning")
        .sheet(isPresented:$picking) { SamplePicker(camera:camera) { result in picking = false; if let result { sample = result } } }
        .confirmationDialog("Discard this local change and any attachment?",isPresented:Binding(get:{ discard != nil },set:{ if !$0 { discard = nil } }),presenting:discard) { work in
            Button("Discard local change",role:.destructive) {
                if let snapshot {
                    do { try api.store(snapshot.owner).remove(work.id); pending.removeAll { $0.id == work.id } }
                    catch { status = "Unable to update queue." }
                }
            }
        }
        .task {
            while !Task.isCancelled {
                await sync()
                do { try await Task.sleep(for:.seconds(30)) } catch { break }
            }
        }
    }
    private func enqueue(_ work:PendingWork) -> Bool {
        guard let snapshot, !syncing else { return false }
        do {
            if (work.bytes?.count ?? 0) > 24*1024*1024 { status = "Sample exceeds 24 MiB."; return false }
            let db = api.store(snapshot.owner)
            try db.put(work,key:work.id.uuidString)
            pending = try db.pending()
            status = "Saved on this device."
            return true
        } catch { status = "Save failed. Check device storage."; return false }
    }
    private func sync() async {
        guard !syncing else { return }
        syncing = true
        defer { syncing = false }
        do {
            if let cached = try api.cached() { try display(cached) }
            let fresh = try await api.refresh()
            try display(fresh)
            let db = api.store(fresh.owner)
            let queued = pending.filter { !$0.conflict }
            for work in queued {
                do { try await api.send(work,owner:fresh.owner); try db.remove(work.id) }
                catch ConnectionError.staleRevision {
                    var conflict = work; conflict.conflict = true
                    try db.put(conflict,key:work.id.uuidString)
                }
                pending = try db.pending()
            }
            if !queued.isEmpty { try display(try await api.refresh()) }
            status = pending.isEmpty ? "Online • up to date" : "Review pending changes"
        } catch ConnectionError.unauthorised {
            api.expire(); snapshot = nil; pending = []; status = "Sign in again to sync."
        } catch {
            if (try? api.cached()) == nil { snapshot = nil; pending = [] }
            status = "Sync unavailable. Reconnect to refresh saved work."
        }
    }
    private func display(_ value:OfflineSnapshot) throws {
        snapshot = value
        if learner == nil { learner = value.learners.first?.id }
        pending = try api.store(value.owner).pending()
    }
}
