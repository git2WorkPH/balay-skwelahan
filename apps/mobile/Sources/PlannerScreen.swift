import SwiftUI

private enum PlannerPeriod: String, CaseIterable, Identifiable {
    case day = "Day"
    case week = "Week"
    case month = "Month"
    var id: String { rawValue }

    var component: Calendar.Component {
        switch self {
        case .day: .day
        case .week: .weekOfYear
        case .month: .month
        }
    }
}

struct PlannerScreen: View {
    let client: PlannerClient
    let learners: [Learner]
    @State private var period: PlannerPeriod = .week
    @State private var anchor = Date()
    @State private var filter: UUID?
    @State private var calendar: PlannerCalendar?
    @State private var detail: PlannerOccurrence?
    @State private var lesson: LessonDraft?
    @State private var record: RecordDraft?
    @State private var errorMessage: String?
    @State private var loading = false

    var body: some View {
        List {
            Section {
                Picker("Calendar range", selection: $period) {
                    ForEach(PlannerPeriod.allCases) { Text($0.rawValue).tag($0) }
                }.pickerStyle(.segmented)
                DatePicker("Show date", selection: $anchor, displayedComponents: .date)
                Picker("Learner", selection: $filter) {
                    Text("All learners").tag(nil as UUID?)
                    ForEach(learners) { Text($0.displayName).tag(Optional($0.id)) }
                }
            }
            if loading { ProgressView() }
            if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
            Section("Scheduled lessons") {
                if calendar?.occurrences.isEmpty == true { Text("No lessons in this period") }
                ForEach(calendar?.occurrences ?? []) { occurrence in
                    Button {
                        detail = occurrence
                    } label: {
                        VStack(alignment: .leading) {
                            Text(occurrence.title).font(.headline)
                            Text(occurrence.date + (occurrence.time.map { " · " + $0 } ?? "") + " · " + occurrence.subject)
                                .font(.subheadline)
                            if occurrence.cancelled { Text("Cancelled").foregroundStyle(.secondary) }
                            else {
                                Text("\(occurrence.participants.filter { $0.state == "completed" }.count) of \(occurrence.participants.count) recorded")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            Section("Learning records") {
                if calendar?.records.isEmpty == true { Text("No activity or observations in this period") }
                ForEach(calendar?.records ?? []) { entry in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(entry.title).font(.headline)
                        Text(entry.date + " · " + learnerName(entry.learnerId)).font(.subheadline)
                        if !entry.note.isEmpty { Text(entry.note) }
                    }
                }
            }
        }
        .navigationTitle("Planner")
        .environment(\.timeZone, LearningDates.timezone)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu("Add", systemImage: "plus") {
                    Button("Schedule lesson") {
                        lesson = LessonDraft(date: anchor, learnerIDs: Set(filter.map { [$0] } ?? []))
                    }
                    Button("Record unscheduled learning") {
                        record = RecordDraft(date: anchor, learnerID: filter ?? learners.first?.id, kind: "activity")
                    }
                    Button("Add observation") {
                        record = RecordDraft(date: anchor, learnerID: filter ?? learners.first?.id, kind: "observation")
                    }
                }.disabled(learners.isEmpty)
            }
        }
        .task(id: queryKey) { await load() }
        .refreshable { await load() }
        .sheet(item: $lesson, onDismiss: reload) { draft in
            LessonEditor(client: client, learners: learners, draft: draft)
        }
        .sheet(item: $record, onDismiss: reload) { draft in
            LearningRecordEditor(client: client, learners: learners, draft: draft)
        }
        .sheet(item: $detail, onDismiss: reload) { occurrence in
            OccurrenceEditor(client: client, learners: learners, occurrence: occurrence)
        }
    }

    private var queryKey: String { period.rawValue + LearningDates.day(anchor) + (filter?.uuidString ?? "") }

    private func learnerName(_ id: UUID) -> String {
        learners.first { $0.id == id }?.displayName ?? "Learner"
    }

    private func reload() { Task { await load() } }

    private func load() async {
        let requestedKey = queryKey
        guard let range = LearningDates.calendar.dateInterval(of: period.component, for: anchor),
              let lastDay = LearningDates.calendar.date(byAdding: .day, value: -1, to: range.end) else { return }
        loading = true
        errorMessage = nil
        defer { if queryKey == requestedKey { loading = false } }
        do {
            let result = try await client.load(from: range.start, to: lastDay, learner: filter)
            if !Task.isCancelled && queryKey == requestedKey { calendar = result }
        } catch {
            if !Task.isCancelled && queryKey == requestedKey { errorMessage = plannerError(error) }
        }
    }
}

func plannerError(_ error: Error) -> String {
    if case ConnectionError.staleRevision = error {
        return "The lesson changed or has already started. Close this screen and reload the planner."
    }
    return (error as? ConnectionError)?.errorDescription ?? "Could not reach the local planner. Check the connection and try again."
}

struct PlannerHomeSection: View {
    let client: PlannerClient
    let learners: [Learner]
    @State private var today: PlannerCalendar?
    @State private var record: RecordDraft?
    @State private var lesson: LessonDraft?

    var body: some View {
        Section("Today") {
            if let today {
                let scheduled = today.occurrences.filter { !$0.cancelled }
                if scheduled.isEmpty { Text("No lessons scheduled today") }
                ForEach(scheduled.prefix(3)) { occurrence in
                    VStack(alignment: .leading) {
                        Text(occurrence.title).font(.headline)
                        Text("\(occurrence.participants.filter { $0.state == "completed" }.count) of \(occurrence.participants.count) recorded")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
            NavigationLink("Planner") { PlannerScreen(client: client, learners: learners) }
            Button("Add lesson") { lesson = LessonDraft() }.disabled(learners.isEmpty)
            Button("Add observation") {
                record = RecordDraft(learnerID: learners.count == 1 ? learners.first?.id : nil, kind: "observation")
            }.disabled(learners.isEmpty)
        }
        .task { await loadToday() }
        .sheet(item: $lesson, onDismiss: refresh) { draft in
            LessonEditor(client: client, learners: learners, draft: draft)
        }
        .sheet(item: $record, onDismiss: refresh) { draft in
            LearningRecordEditor(client: client, learners: learners, draft: draft)
        }
    }

    private func refresh() { Task { await loadToday() } }

    private func loadToday() async {
        let now = Date()
        do { today = try await client.load(from: now, to: now, learner: nil) }
        catch { today = nil }
    }
}
