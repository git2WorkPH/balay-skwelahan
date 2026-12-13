import SwiftUI

struct ResourceLibraryScreen: View {
    let client: ResourceClient
    let target: ResourceTarget?
    let objective: String
    @State private var resources: [LearningResource] = []
    @State private var attached: Set<UUID> = []
    @State private var search = ""
    @State private var subject: String
    @State private var stage: String
    @State private var cost = ""
    @State private var kind = ""
    @State private var saved = false
    @State private var errorMessage: String?
    @State private var loading = false
    @State private var addsResource = false
    @State private var selected: LearningResource?

    init(client: ResourceClient, lesson: PlannerOccurrence? = nil, programRevision: UUID? = nil, subject: String = "", stage: String = "", objective: String = "") {
        self.client = client
        self.target = lesson.map { .lesson($0.id) } ?? programRevision.map { .program($0) }
        self.objective = objective
        _subject = State(initialValue: lesson?.subject ?? subject)
        _stage = State(initialValue: stage)
    }

    var body: some View {
        List {
            Section {
                DisclosureGroup("Filters") {
                    TextField("Subject", text: $subject)
                    filter("Stage", value: $stage, options: ResourceClient.stages)
                    filter("Cost", value: $cost, options: ResourceClient.costs)
                    filter("Resource type", value: $kind, options: ResourceClient.kinds)
                    Toggle("Bookmarks only", isOn: $saved)
                }
            }
            if loading { ProgressView() }
            if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
            if let target {
                Section("Linked to " + target.label) {
                    if attached.isEmpty { Text("No resources linked") }
                    ForEach(resources.filter { attached.contains($0.id) }) { resource in row(resource) }
                }
            }
            Section(target == nil ? "Resources" : "Find a resource") {
                let available = resources.filter { !attached.contains($0.id) }
                if !loading && available.isEmpty { Text("No matching resources") }
                ForEach(available) { resource in row(resource) }
            }
        }
        .searchable(text: $search, prompt: "Search titles, providers or topics")
        .navigationTitle(target == nil ? "Resources" : "Linked resources")
        .toolbar { Button("Add link", systemImage: "plus") { addsResource = true } }
        .task(id: queryKey) {
            try? await Task.sleep(for: .milliseconds(250))
            if !Task.isCancelled { await load() }
        }
        .refreshable { await load() }
        .sheet(isPresented: $addsResource, onDismiss: reload) { ManualResourceEditor(client: client) }
        .sheet(item: $selected, onDismiss: reload) { resource in
            ResourceDetails(client: client, resource: resource, target: target, attached: attached.contains(resource.id))
        }
    }

    private var queryKey: [String] { [search, subject, stage, cost, kind, saved.description] }

    private func filter(_ label: String, value: Binding<String>, options: [String]) -> some View {
        Picker(label, selection: value) {
            Text("Any").tag("")
            ForEach(options, id: \.self) { Text(LearningResource.label($0)).tag($0) }
        }
    }

    private func row(_ resource: LearningResource) -> some View {
        Button {
            selected = resource
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(resource.title).font(.headline)
                Text(resource.provider + " · " + resource.costLabel).font(.subheadline)
                if !resource.reasons.isEmpty { Text(resource.reasons.joined(separator: " · ")).font(.caption) }
                if resource.bookmark?.favourite == true { Label("Bookmarked", systemImage: "bookmark.fill").font(.caption) }
            }
        }
    }

    private func reload() { Task { await load() } }

    private func load() async {
        let key = queryKey
        loading = true
        errorMessage = nil
        defer { if key == queryKey { loading = false } }
        do {
            let found = try await client.list(search: search, subject: subject, stage: stage, cost: cost, kind: kind, saved: saved, objective: objective)
            let links = if let target { try await client.attached(to: target) } else { [LearningResource]() }
            guard !Task.isCancelled, key == queryKey else { return }
            attached = Set(links.map(\.id))
            resources = links + found.filter { !attached.contains($0.id) }
        } catch {
            if !Task.isCancelled && key == queryKey { errorMessage = resourceError(error) }
        }
    }
}

private func resourceError(_ error: Error) -> String {
    if case ConnectionError.staleRevision = error { return "This entry changed. Close this screen and reload before saving." }
    if case ConnectionError.rejected = error { return "Check the link and fields. Use a public HTTPS link without a query, fragment, or sign-in details." }
    return (error as? ConnectionError)?.errorDescription ?? "Could not reach the local resource library."
}

private struct ResourceDetails: View {
    let client: ResourceClient
    let resource: LearningResource
    let target: ResourceTarget?
    @State var attached: Bool
    @State private var saved = false
    @State private var notes = ""
    @State private var rating = 0
    @State private var errorMessage: String?
    @State private var busy = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("About this resource") {
                    Text(resource.provider + " · " + resource.costLabel)
                    Text("Account: " + (resource.account == "none" ? "None indicated" : LearningResource.label(resource.account)))
                    if let stage = resource.stage { Text(stage) }
                    if let year = resource.year { Text(year == 0 ? "Suggested for Kindergarten" : "Suggested for Year \(year)") }
                    if !resource.description.isEmpty { Text(resource.description) }
                    if !resource.objective.isEmpty { Text(resource.objective) }
                    Text(resource.licence).font(.footnote)
                    Text(resource.accessibility).font(.footnote)
                    if let verifiedOn = resource.verifiedOn { Text("Access checked " + verifiedOn).font(.caption) }
                    else { Text("Access unverified").font(.caption) }
                    if resource.url.scheme == "https", resource.url.user == nil, resource.url.password == nil,
                       resource.url.query == nil, resource.url.fragment == nil {
                        Link("Open original resource", destination: resource.url)
                    }
                    if resource.brokenLinkReportedAt == nil {
                        Button("Flag broken link") { perform { try await client.report(resource) } }
                    } else { Text("Broken link reported locally") }
                }
                if let target {
                    Section(LearningResource.label(target.label)) {
                        Button(attached ? "Remove from " + target.label : "Attach to " + target.label) {
                            perform { try await client.link(resource.id, to: target, attach: !attached) }
                        }
                    }
                }
                Section("Household bookmark") {
                    Toggle("Bookmark", isOn: $saved)
                    TextField("Private notes", text: $notes, axis: .vertical)
                    Picker("Rating", selection: $rating) {
                        Text("Unrated").tag(0)
                        ForEach(1...5, id: \.self) { Text("\($0) of 5").tag($0) }
                    }
                    Button("Save bookmark details") {
                        perform { try await client.bookmark(resource, saved: saved, note: notes, rating: rating == 0 ? nil : rating) }
                    }
                }
                if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
            }
            .disabled(busy)
            .navigationTitle(resource.title)
            .toolbar { Button("Done") { dismiss() }.disabled(busy) }
            .onAppear {
                saved = resource.bookmark?.favourite ?? false
                notes = resource.bookmark?.notes ?? ""
                rating = resource.bookmark?.rating ?? 0
            }
        }
    }

    private func perform(_ work: @escaping @MainActor () async throws -> Void) {
        busy = true
        errorMessage = nil
        Task {
            defer { busy = false }
            do { try await work(); dismiss() }
            catch { errorMessage = resourceError(error) }
        }
    }
}

private struct ManualResourceEditor: View {
    let client: ResourceClient
    @State private var id = UUID()
    @State private var title = ""
    @State private var provider = ""
    @State private var url = ""
    @State private var description = ""
    @State private var subject = ""
    @State private var stage = ""
    @State private var kind = "teaching_guide"
    @State private var cost = "unverified"
    @State private var account = "unverified"
    @State private var objective = ""
    @State private var busy = false
    @State private var errorMessage: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Public resource link") {
                    TextField("Title", text: $title)
                    TextField("Provider", text: $provider)
                    TextField("HTTPS address", text: $url).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Text("Use a public page address without private identifiers, sign-in codes, or share tokens.").font(.footnote)
                }
                Section("Learning metadata") {
                    TextField("Description", text: $description, axis: .vertical)
                    TextField("Subject", text: $subject)
                    TextField("Learning objective", text: $objective, axis: .vertical)
                    Picker("Stage", selection: $stage) {
                        Text("Unspecified").tag("")
                        ForEach(ResourceClient.stages, id: \.self) { Text($0).tag($0) }
                    }
                    picker("Type", selection: $kind, options: ResourceClient.kinds)
                    picker("Cost", selection: $cost, options: ResourceClient.costs)
                    picker("Account", selection: $account, options: ["unverified", "none", "required"])
                }
                if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
            }
            .disabled(busy)
            .navigationTitle("Add resource link")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .disabled(busy || [title, provider, url, subject].contains(where: { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }))
                }
            }
        }
    }

    private func picker(_ title: String, selection: Binding<String>, options: [String]) -> some View {
        Picker(title, selection: selection) {
            ForEach(options, id: \.self) { Text(LearningResource.label($0)).tag($0) }
        }
    }

    private func save() {
        busy = true
        errorMessage = nil
        Task {
            defer { busy = false }
            do {
                try await client.add(ManualResource(id: id, title: title, provider: provider, description: description,
                                                    url: url, subject: subject, stage: stage.isEmpty ? nil : stage,
                                                    kind: kind, cost: cost, account: account, objective: objective))
                dismiss()
            } catch { errorMessage = resourceError(error) }
        }
    }
}
