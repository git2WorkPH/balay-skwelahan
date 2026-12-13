import SwiftUI

struct LessonDraft: Identifiable {
    let id = UUID()
    var title = ""
    var subject = ""
    var instructions = ""
    var date = Date()
    var startTime = Date()
    var usesTime = false
    var minutes = 30
    var learnerIDs: Set<UUID> = []
    var weeks = 1
    var programRevisionID: UUID?
}

struct RecordDraft: Identifiable {
    let id = UUID()
    var date = Date()
    var learnerID: UUID?
    var participationID: UUID?
    var kind: String
    var title = ""
    var note = ""
}

struct LessonEditor: View {
    let client: PlannerClient
    let learners: [Learner]
    @State var draft: LessonDraft
    @State private var busy = false
    @State private var errorMessage: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Lesson") {
                    TextField("Title", text: $draft.title)
                    TextField("Subject", text: $draft.subject)
                    TextField("Teaching notes", text: $draft.instructions, axis: .vertical)
                }
                Section("Schedule") {
                    DatePicker("Date", selection: $draft.date, displayedComponents: .date)
                    Toggle("Set a start time", isOn: $draft.usesTime)
                    if draft.usesTime { DatePicker("Start time", selection: $draft.startTime, displayedComponents: .hourAndMinute) }
                    Stepper("\(draft.minutes) planned minutes", value: $draft.minutes, in: 5...600, step: 5)
                    Stepper(draft.weeks == 1 ? "One occurrence" : "Repeat weekly · \(draft.weeks) occurrences", value: $draft.weeks, in: 1...16)
                }
                Section("Learners") {
                    ForEach(learners) { learner in
                        Toggle(learner.displayName, isOn: Binding(
                            get: { draft.learnerIDs.contains(learner.id) },
                            set: { if $0 { draft.learnerIDs.insert(learner.id) } else { draft.learnerIDs.remove(learner.id) } }
                        ))
                    }
                }
                if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
            }
            .disabled(busy)
            .navigationTitle("Schedule lesson")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", action: save).disabled(!canSave || busy) }
            }
        }
        .environment(\.timeZone, LearningDates.timezone)
    }

    private var canSave: Bool {
        !draft.learnerIDs.isEmpty && !draft.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !draft.subject.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func save() {
        busy = true
        errorMessage = nil
        Task {
            defer { busy = false }
            do {
                try await client.create(NewOccurrence(
                    requestId: draft.id, title: draft.title, subject: draft.subject, instructions: draft.instructions, date: LearningDates.day(draft.date),
                    time: draft.usesTime ? LearningDates.time(draft.startTime) : nil, minutes: draft.minutes,
                    learners: Array(draft.learnerIDs), repeatWeeks: draft.weeks, programRevisionId: draft.programRevisionID
                ))
                dismiss()
            } catch { errorMessage = plannerError(error) }
        }
    }
}

struct LearningRecordEditor: View {
    let client: PlannerClient
    let learners: [Learner]
    @State var draft: RecordDraft
    @State private var busy = false
    @State private var errorMessage: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Picker("Learner", selection: $draft.learnerID) {
                    Text("Choose learner").tag(nil as UUID?)
                    ForEach(learners) { Text($0.displayName).tag(Optional($0.id)) }
                }.disabled(draft.participationID != nil)
                DatePicker("Date", selection: $draft.date, displayedComponents: .date)
                TextField("Title", text: $draft.title)
                TextField("Parent notes", text: $draft.note, axis: .vertical)
                if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
            }
            .disabled(busy)
            .navigationTitle(draft.kind == "observation" ? "Add observation" : "Record learning")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .disabled(busy || draft.learnerID == nil || draft.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
        .environment(\.timeZone, LearningDates.timezone)
    }

    private func save() {
        guard let learner = draft.learnerID else { return }
        busy = true
        errorMessage = nil
        Task {
            defer { busy = false }
            do {
                try await client.record(NewLearningRecord(
                    id: draft.id, learnerId: learner, participationId: draft.participationID,
                    date: LearningDates.day(draft.date), kind: draft.kind, title: draft.title, note: draft.note
                ))
                dismiss()
            } catch { errorMessage = plannerError(error) }
        }
    }
}

struct OccurrenceEditor: View {
    let client: PlannerClient
    let learners: [Learner]
    let occurrence: PlannerOccurrence
    @State private var newDate = Date()
    @State private var newTime = Date()
    @State private var usesTime = false
    @State private var actualDate = Date()
    @State private var actualMinutes = 30
    @State private var observation: RecordDraft?
    @State private var duplicate: LessonDraft?
    @State private var showsResources = false
    @State private var showCancelConfirmation = false
    @State private var busy = false
    @State private var errorMessage: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Lesson") {
                    Text(occurrence.subject + " · " + occurrence.date)
                    if let time = occurrence.time { Text("Start time: " + time) }
                    Text("\(occurrence.minutes) planned minutes")
                    if !occurrence.instructions.isEmpty { Text(occurrence.instructions) }
                    if occurrence.cancelled { Text("Cancelled") }
                }
                if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
                if !occurrence.cancelled {
                    Section("Actual learning") {
                        DatePicker("Date delivered", selection: $actualDate, displayedComponents: .date)
                        Stepper("\(actualMinutes) actual minutes", value: $actualMinutes, in: 1...600)
                    }
                }
                ForEach(occurrence.participants) { learner in
                    Section(learnerName(learner.learnerId)) {
                        Text(learner.state.replacingOccurrences(of: "_", with: " ").capitalized)
                        if let date = learner.actualDate { Text("Delivered " + date) }
                        if let minutes = learner.actualMinutes { Text("\(minutes) minutes") }
                        if !occurrence.cancelled && learner.state != "completed" {
                            Menu("Record for " + learnerName(learner.learnerId)) {
                                Button("Mark completed") { change(learner, state: "completed") }
                                Button("Mark in progress") { change(learner, state: "in_progress") }
                                Button("Mark skipped") { change(learner, state: "skipped") }
                                Button("Return to planned") { change(learner, state: "planned") }
                            }
                        }
                        Button("Add observation") {
                            observation = RecordDraft(learnerID: learner.learnerId, participationID: learner.id, kind: "observation", title: occurrence.title)
                        }
                    }
                }
                if canReschedule {
                    Section("Reschedule") {
                        DatePicker("New date", selection: $newDate, displayedComponents: .date)
                        Toggle("Set a start time", isOn: $usesTime)
                        if usesTime { DatePicker("New start time", selection: $newTime, displayedComponents: .hourAndMinute) }
                        Button("Move lesson") { perform { try await client.move(occurrence, date: newDate, time: usesTime ? newTime : nil) } }
                        Button("Cancel lesson", role: .destructive) { showCancelConfirmation = true }
                    }
                }
                Section("Resources") {
                    Button("Manage linked resources") { showsResources = true }
                }
                Section("Lesson history") {
                    Button("Duplicate as new lesson") {
                        duplicate = LessonDraft(title: occurrence.title, subject: occurrence.subject, instructions: occurrence.instructions,
                                                date: newDate, startTime: newTime, usesTime: usesTime, minutes: occurrence.minutes,
                                                learnerIDs: Set(occurrence.participants.map(\.learnerId)), programRevisionID: occurrence.programRevisionId)
                    }
                    ForEach(occurrence.scheduleHistory) { change in
                        Text("Originally scheduled " + change.previousDate + (change.previousTime.map { " at " + $0 } ?? ""))
                    }
                }
            }
            .disabled(busy)
            .navigationTitle(occurrence.title)
            .toolbar { Button("Done") { dismiss() }.disabled(busy) }
            .confirmationDialog("Cancel this occurrence?", isPresented: $showCancelConfirmation) {
                Button("Cancel lesson", role: .destructive) { perform { try await client.cancel(occurrence) } }
            }
            .onAppear { prepareDrafts() }
            .sheet(item: $observation) { draft in LearningRecordEditor(client: client, learners: learners, draft: draft) }
            .sheet(isPresented: $showsResources) {
                NavigationStack {
                    ResourceLibraryScreen(client: client.resources, lesson: occurrence)
                        .toolbar { Button("Done") { showsResources = false } }
                }
            }
            .sheet(item: $duplicate) { draft in LessonEditor(client: client, learners: learners, draft: draft) }
        }
        .environment(\.timeZone, LearningDates.timezone)
    }

    private var canReschedule: Bool {
        !occurrence.cancelled && occurrence.participants.allSatisfy { $0.state != "completed" && $0.state != "in_progress" }
    }

    private func learnerName(_ id: UUID) -> String {
        learners.first { $0.id == id }?.displayName ?? "Learner"
    }

    private func prepareDrafts() {
        actualMinutes = occurrence.minutes
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.calendar = LearningDates.calendar
        parser.timeZone = LearningDates.timezone
        parser.dateFormat = "yyyy-MM-dd HH:mm"
        usesTime = occurrence.time != nil
        if let date = parser.date(from: occurrence.date + " " + (occurrence.time ?? "12:00")) {
            newDate = date
            newTime = date
        }
    }

    private func change(_ learner: PlannerOccurrence.Participation, state: String) {
        perform {
            try await client.change(learner, state: state, date: state == "completed" ? actualDate : nil,
                                    minutes: state == "completed" ? actualMinutes : nil, occurrenceRevision: occurrence.revision)
        }
    }

    private func perform(_ operation: @escaping @MainActor () async throws -> Void) {
        busy = true
        errorMessage = nil
        Task {
            defer { busy = false }
            do { try await operation(); dismiss() }
            catch { errorMessage = plannerError(error) }
        }
    }
}
