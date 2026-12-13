import SwiftUI

private struct LearningReport: Decodable {
    struct Outcome: Decodable, Identifiable {
        let subject, edition, outcome, latest, source: String
        let delivered, achieved: Bool
        let evidence: Int
        let units, gaps: [String]
        var id: String { subject + edition + outcome }
    }
    let heading, csv: String
    let subjects, summary, lines: [String]
    let rows: [Outcome]

    @MainActor func export(pdf: Bool) throws -> URL {
        if pdf { return try EducationPlanPDF.save(lines.joined(separator: "\n"), report: true) }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".csv")
        try Data(csv.utf8).write(to: file, options: [.atomic, .completeFileProtection])
        return file
    }
}

private struct ReportSelection: Equatable {
    var refresh = 0
    var term = 0
    var subject = ""
    var kind = "Progress"
    var notes = false
    var query: [URLQueryItem] {
        [URLQueryItem(name: "kind", value: kind), URLQueryItem(name: "term", value: String(term)),
         URLQueryItem(name: "subject", value: subject), URLQueryItem(name: "notes", value: notes && kind != "Coverage" ? "yes" : "no")]
    }
}

private extension PortfolioClient {
    func report(_ selection: ReportSelection) async throws -> LearningReport {
        try await client.decode(LearningReport.self, path: "v1/learners/" + learner.uuidString + "/reports",
                                token: token, query: selection.query)
    }
}

struct ReportsScreen: View {
    let client: PortfolioClient
    @State private var selection = ReportSelection()
    @State private var loaded: ReportSelection?
    @State private var draft: LearningReport?
    @State private var file: URL?
    @State private var gapsOnly = false
    @State private var error = ""

    var body: some View {
        Form {
            Section("2027 • Parent-prepared draft") {
                Picker("Report", selection: $selection.kind) {
                    ForEach(["Progress","Coverage","Portfolio","Renewal"], id: \.self) { Text($0) }
                }
                Picker("Period", selection: $selection.term) {
                    Text("Annual").tag(0)
                    ForEach(1...4, id: \.self) { Text("Term " + String($0)).tag($0) }
                }
                Picker("Subject", selection: $selection.subject) {
                    Text("All subjects").tag("")
                    ForEach(draft?.subjects ?? [], id: \.self) { Text($0) }
                }
                if selection.kind != "Coverage" {
                    Toggle("Include reviewed notes marked for reports", isOn: $selection.notes)
                }
                Button("Refresh") { selection.refresh += 1 }
                if !error.isEmpty { Text(error).foregroundStyle(.red) }
            }
            if let draft, loaded == selection {
                Section("Coverage • Mappings pending review") {
                    ForEach(draft.summary, id: \.self) { Text($0) }
                    Toggle("Show gaps only in this view", isOn: $gapsOnly)
                    ForEach(draft.rows.filter { !gapsOnly || !$0.gaps.isEmpty }) { row in
                        DisclosureGroup(row.subject + " • " + row.outcome) {
                            Text(row.latest + " • Evidence entries: " + String(row.evidence))
                            Text(row.delivered ? "Linked completion" : "No linked completion")
                            Text(row.achieved ? "Previously demonstrated" : "No recorded demonstration")
                            ForEach(row.gaps, id: \.self) { Text($0).foregroundStyle(.secondary) }
                            ForEach(row.units, id: \.self) { Text($0) }
                            Text(row.edition + " • " + row.source).font(.footnote)
                        }
                    }
                }
                Section("Preview and export") {
                    NavigationLink("Review report") {
                        ScrollView { Text(draft.lines.joined(separator: "\n")).padding().textSelection(.enabled) }
                            .navigationTitle("Report preview")
                    }
                    Text("Review before exporting. Choose a private local destination. No photos or videos are included.")
                    Button("Save local PDF") { save(draft, pdf: true) }
                    Button("Prepare CSV") { save(draft, pdf: false) }
                    if let file { ShareLink(item: file) { Text("Choose destination for " + file.pathExtension.uppercased()) } }
                }
            } else if error.isEmpty { ProgressView("Preparing report") }
        }
        .navigationTitle("Progress and reports")
        .task(id: selection) { await load() }
    }
    private func load() async {
        let request = selection
        loaded = nil
        file = nil
        error = ""
        do {
            let result = try await client.report(request)
            guard !Task.isCancelled, selection == request else { return }
            draft = result
            loaded = request
        } catch {
            if !Task.isCancelled { self.error = "Report unavailable. Check your connection and refresh." }
        }
    }
    private func save(_ draft: LearningReport, pdf: Bool) {
        file = nil
        do { file = try draft.export(pdf: pdf) }
        catch { self.error = "Could not prepare the file." }
    }
}
