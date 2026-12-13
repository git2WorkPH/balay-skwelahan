import SwiftUI
import PDFKit

struct CurriculumScreen: View {
    let client: CurriculumClient
    let learner: Learner
    let planner: PlannerClient?
    @State private var lessonDraft: LessonDraft?
    @State private var catalogue: CurriculumCatalogue?
    @State private var history: ProgramHistory?
    @State private var selected: ProgramHistory.Revision?
    @State private var settings = PlanSettings()
    @State private var applicationDate = Date()
    @State private var renewal = false
    @State private var checklist: RegistrationChecklist?
    @State private var checked: Set<String> = []
    @State private var includeParentNotes = false
    @State private var export: LocalExport?
    @State private var error: String?
    @State private var busy = false
    @State private var confirmActivation = false

    private struct LocalExport: Identifiable {
        let id = UUID()
        let url: URL
    }

    var body: some View {
        Form {
            if let error { Section { Text(error).foregroundStyle(.red) } }
            if busy { ProgressView() }
            if let catalogue, let history {
                editor(catalogue)
                if let selected {
                    revisions(history, selected)
                    contents(selected.plan)
                    registration(selected.plan)
                }
            }
            Section {
                Button("Reload saved program") { run(load) }
            }
        }
        .task { if catalogue == nil { run(load) } }
        .disabled(busy)
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("Curriculum")
        .confirmationDialog("Activate this revision?", isPresented: $confirmActivation, titleVisibility: .visible) {
            Button("Activate reviewed revision") { run(activate) }
        } message: {
            Text("Previous revisions remain available. Curriculum mappings are still pending human review.")
        }
        .sheet(item: $lessonDraft) { draft in
            if let planner { LessonEditor(client: planner, learners: [learner], draft: draft) }
        }
        .sheet(item: $export) { item in
            NavigationStack {
                PDFPreview(url: item.url).navigationTitle("Education plan")
                    .toolbar { Button("Done") { export = nil } }
            }
        }
    }

    private func editor(_ catalogue: CurriculumCatalogue) -> some View {
        Group {
            Section("NSW primary · 2027") {
                Picker("Year level", selection: $settings.yearLevel) {
                    Text("Kindergarten").tag(0)
                    Text("Year 3").tag(3)
                }
                Picker("Planning mode", selection: $settings.mode) {
                    Text("Guided").tag("guided")
                    Text("Independent").tag("independent")
                }
                Picker("Learning approach", selection: $settings.approach) {
                    ForEach(catalogue.approaches, id: \.self) { Text($0).tag($0) }
                }
                Toggle("Include optional Christian education", isOn: $settings.christianEducation)
                NavigationLink("Other primary year roadmaps") {
                    List(catalogue.primaryYears.filter { catalogue.roadmaps[String($0.yearLevel)] != nil }) { year in
                        Section(year.label + " · " + year.stage) {
                            let goals = catalogue.roadmaps[String(year.yearLevel)] ?? []
                            ForEach(Array(zip(catalogue.subjects.map(\.name), goals)), id: \.0) { subject, goal in
                                VStack(alignment: .leading) {
                                    Text(subject).font(.headline)
                                    Text(goal)
                                }
                            }
                        }
                    }.navigationTitle("Annual roadmaps")
                }
            }
            Section("Flexible learning schedule") {
                ForEach(settings.weeks.indices, id: \.self) { index in
                    Stepper("Term \(index + 1) · \(settings.weeks[index]) weeks", value: $settings.weeks[index], in: 1...16)
                }
                Stepper("\(settings.daysPerWeek) learning days per week", value: $settings.daysPerWeek, in: 1...7)
                Stepper("\(settings.deschoolingWeeks) separate deschooling weeks", value: $settings.deschoolingWeeks, in: 0...12)
            }
            Section("Individual education plan") {
                TextField("Learning strengths", text: $settings.strengths, axis: .vertical)
                TextField("Learning needs", text: $settings.needs, axis: .vertical)
                TextField("Learning goals", text: $settings.goals, axis: .vertical)
                TextField("Learning environment", text: $settings.learningEnvironment, axis: .vertical)
                TextField("Teaching and supervision", text: $settings.supervision, axis: .vertical)
                TextField("Progress and assessment", text: $settings.assessment, axis: .vertical)
                TextField("Available resources", text: $settings.resources, axis: .vertical)
                TextField("Community and practical activities", text: $settings.communityActivities, axis: .vertical)
                TextField("Record keeping", text: $settings.recordKeeping, axis: .vertical)
                DisclosureGroup("Subject adjustments") {
                    ForEach(catalogue.subjects.indices, id: \.self) { index in
                        TextField(catalogue.subjects[index].name, text: subjectNote(index), axis: .vertical)
                    }
                }
                Button(history?.history.isEmpty == false ? "Save new draft revision" : "Generate education plan") { run(save) }
            }
        }
    }

    private func subjectNote(_ index: Int) -> Binding<String> {
        Binding {
            settings.subjectNotes?[index] ?? ""
        } set: { value in
            var notes = settings.subjectNotes ?? Array(repeating: "", count: 6)
            notes[index] = value
            settings.subjectNotes = notes
        }
    }

    private func revisions(_ history: ProgramHistory, _ selected: ProgramHistory.Revision) -> some View {
        Section("Saved revisions") {
            Picker("View revision", selection: Binding(
                get: { selected.id },
                set: { revisionID in
                    self.selected = history.history.first { $0.id == revisionID }
                    checklist = nil
                    checked = []
                }
            )) {
                ForEach(Array(history.history.enumerated()), id: \.element.id) { offset, revision in
                    let version = history.history.count - offset
                    Text("Revision \(version)" + (revision.id == history.activeRevisionId ? " · Active" : "")).tag(revision.id)
                }
            }
            if selected.id == history.history.first?.id && selected.id != history.activeRevisionId {
                Button("Review and activate") { confirmActivation = true }
            }
            Text("Draft curriculum mappings pending human review.")
                .font(.footnote)
        }
    }

    private func contents(_ plan: EducationPlan) -> some View {
        Section("Scope and sequence") {
            Text(plan.stage + " · " + plan.catalogueRelease)
            if let prompt = plan.approachPrompt { Text(prompt) }
            if let note = plan.deschoolingNote { Text(note).font(.footnote) }
            ForEach(plan.terms) { term in
                NavigationLink("Term \(term.number) · \(term.weeks.count) weeks") {
                    List {
                        Section("Learning areas") {
                            ForEach(term.units) { unit in
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(unit.subject).font(.headline)
                                    Text(unit.title).font(.subheadline)
                                    Text(unit.objective)
                                    Text(unit.activity)
                                    Text("Suggested time: \(unit.minutes) minutes")
                                    Text(unit.evidence).font(.footnote)
                                    if !unit.customNote.isEmpty { Text(unit.customNote) }
                                    Link(unit.mapping.outcome + " · NESA", destination: unit.mapping.source)
                                    if let planner {
                                        NavigationLink("Find resources") {
                                            ResourceLibraryScreen(client: planner.resources, programRevision: selected?.id, subject: unit.subject,
                                                                  stage: plan.stage, objective: String(unit.objective.prefix(120)))
                                        }
                                    }
                                }.padding(.vertical, 4)
                            }
                        }
                        Section("Weekly focus") {
                            ForEach(term.weeks) { week in
                                NavigationLink("Week \(week.number)") {
                                    List {
                                        Section("Weekly focus") { Text(week.focus) }
                                        ForEach(week.days ?? []) { day in
                                            Section("Learning day \(day.number)") {
                                                if day.activities.isEmpty { Text("Open planning day") }
                                                ForEach(day.activities) { activity in
                                                    VStack(alignment: .leading) {
                                                        Text(activity.subject + " · " + activity.title).font(.headline)
                                                        Text(activity.activity)
                                                        Text(activity.evidence).font(.footnote)
                                                        if planner != nil, let revision = selected?.id {
                                                            Button("Schedule activity") {
                                                                lessonDraft = LessonDraft(title: activity.title, subject: activity.subject,
                                                                                          instructions: activity.activity, learnerIDs: [learner.id],
                                                                                          programRevisionID: revision)
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }.navigationTitle("Week \(week.number)")
                                }
                            }
                        }
                    }.navigationTitle("Term \(term.number)")
                }
            }
        }
    }

    private func registration(_ plan: EducationPlan) -> some View {
        Section("Registration Centre") {
            DatePicker("Proposed application date", selection: $applicationDate, displayedComponents: .date)
            Toggle("Renewal", isOn: $renewal)
            Button("Load NSW preparation checklist") { run(loadChecklist) }
            if let checklist {
                Text(checklist.release).font(.caption)
                ForEach(checklist.items) { item in
                    VStack(alignment: .leading, spacing: 6) {
                        Toggle(item.title, isOn: Binding(
                            get: { checked.contains(item.id) },
                            set: { if $0 { checked.insert(item.id) } else { checked.remove(item.id) } }
                        ))
                        Text(item.detail).font(.footnote)
                        Link("Official source", destination: item.source)
                    }
                }
                Link("Official NSW home schooling site", destination: checklist.officialApplication)
                Toggle("Include notes from this revision", isOn: $includeParentNotes)
                Button("Save and preview local PDF") {
                    do {
                        let text = EducationPlanPDF.text(plan, checklist: checklist, includeParentNotes: includeParentNotes)
                        export = LocalExport(url: try EducationPlanPDF.save(text))
                    }
                    catch { self.error = "Could not save the education plan on this device." }
                }
                Text("The PDF uses name placeholders and leaves out your notes by default. Find saved plans under On My iPhone or On My iPad in Files.")
                    .font(.footnote)
            }
        }
        .onChange(of: applicationDate) { checklist = nil; checked = [] }
        .onChange(of: renewal) { checklist = nil; checked = [] }
    }

    private func load() async throws {
        catalogue = try await client.catalogue()
        let current = try await client.load()
        history = current
        selected = current.history.first
        if let selected { settings = selected.plan.settings }
    }

    private func save() async throws {
        var input = settings
        input.expectedRevision = history?.history.first?.id
        try await client.save(input)
        try await load()
    }

    private func activate() async throws {
        guard let selected else { return }
        try await client.activate(selected.id)
        try await load()
    }

    private func loadChecklist() async throws {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        checklist = try await client.checklist(date: formatter.string(from: applicationDate), kind: renewal ? "renewal" : "initial")
        checked = []
    }

    private func run(_ operation: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do { try await operation() }
            catch let failure as ConnectionError { error = failure.errorDescription }
            catch { self.error = "Could not complete the curriculum request." }
        }
    }
}

private struct PDFPreview: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.document = PDFDocument(url: url)
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {}
}
