import Foundation

enum LearningDates {
    static let timezone = TimeZone(identifier: "Australia/Sydney") ?? .current

    static var calendar: Calendar {
        var calendar = Calendar(identifier: .iso8601)
        calendar.timeZone = timezone
        return calendar
    }

    static func day(_ date: Date) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func time(_ date: Date) -> String {
        let components = calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", components.hour ?? 0, components.minute ?? 0)
    }
}

struct PlannerOccurrence: Decodable, Identifiable {
    struct Participation: Decodable, Identifiable {
        let id: UUID
        let learnerId: UUID
        let state: String
        let revision: Int
        let actualDate: String?
        let actualMinutes: Int?
    }

    struct ScheduleChange: Decodable, Identifiable {
        var id: Int { revision }
        let previousDate: String
        let previousTime: String?
        let revision: Int
    }

    let id: UUID
    let title: String
    let subject: String
    let instructions: String
    let date: String
    let time: String?
    let minutes: Int
    let revision: Int
    let cancelled: Bool
    let programRevisionId: UUID?
    let participants: [Participation]
    let scheduleHistory: [ScheduleChange]
}

struct PlannerRecord: Decodable, Identifiable {
    let id: UUID
    let learnerId: UUID
    let participationId: UUID?
    let date: String
    let kind: String
    let title: String
    let note: String
}

struct PlannerCalendar: Decodable {
    let occurrences: [PlannerOccurrence]
    let records: [PlannerRecord]
}

struct NewOccurrence: Encodable {
    let requestId: UUID
    var title: String
    var subject: String
    var instructions: String
    var date: String
    var time: String?
    var minutes: Int
    var learners: [UUID]
    var repeatWeeks: Int
    var programRevisionId: UUID?

    func encode(to encoder: Encoder) throws {
        var values = encoder.container(keyedBy: CodingKeys.self)
        try values.encode(requestId, forKey: .requestId)
        try values.encode(title, forKey: .title)
        try values.encode(subject, forKey: .subject)
        try values.encode(instructions, forKey: .instructions)
        try values.encode(date, forKey: .date)
        try values.encode(time, forKey: .time)
        try values.encode(minutes, forKey: .minutes)
        try values.encode(learners, forKey: .learners)
        try values.encode(repeatWeeks, forKey: .repeatWeeks)
        try values.encodeIfPresent(programRevisionId, forKey: .programRevisionId)
    }

    private enum CodingKeys: String, CodingKey {
        case requestId, title, subject, instructions, date, time, minutes, learners, repeatWeeks, programRevisionId
    }
}

struct NewLearningRecord: Encodable {
    let id: UUID
    let learnerId: UUID
    let participationId: UUID?
    let date: String
    let kind: String
    let title: String
    let note: String
}

struct PlannerClient {
    private let client: FoundationClient
    private let token: String

    init(client: FoundationClient, token: String) {
        self.client = client
        self.token = token
    }

    var resources: ResourceClient { ResourceClient(client: client, token: token) }

    func load(from: Date, to: Date, learner: UUID?) async throws -> PlannerCalendar {
        var query = [
            URLQueryItem(name: "from", value: LearningDates.day(from)),
            URLQueryItem(name: "to", value: LearningDates.day(to)),
        ]
        if let learner { query.append(URLQueryItem(name: "learnerId", value: learner.uuidString)) }
        return try await client.decode(PlannerCalendar.self, path: "v1/planner", token: token, query: query)
    }

    func create(_ occurrence: NewOccurrence) async throws {
        try await client.submit(occurrence, path: "v1/occurrences", token: token)
    }

    func move(_ occurrence: PlannerOccurrence, date: Date, time: Date?) async throws {
        struct Schedule: Encodable {
            let date: String
            let time: String?
            let expectedRevision: Int
            func encode(to encoder: Encoder) throws {
                var values = encoder.container(keyedBy: CodingKeys.self)
                try values.encode(date, forKey: .date)
                try values.encode(time, forKey: .time)
                try values.encode(expectedRevision, forKey: .expectedRevision)
            }
            enum CodingKeys: String, CodingKey { case date, time, expectedRevision }
        }
        let input = Schedule(date: LearningDates.day(date), time: time.map(LearningDates.time), expectedRevision: occurrence.revision)
        try await client.submit(input, path: "v1/occurrences/\(occurrence.id)/reschedule", token: token)
    }

    func cancel(_ occurrence: PlannerOccurrence) async throws {
        struct Cancellation: Encodable { let expectedRevision: Int }
        try await client.submit(Cancellation(expectedRevision: occurrence.revision), path: "v1/occurrences/\(occurrence.id)/cancel", token: token)
    }

    func record(_ entry: NewLearningRecord) async throws {
        try await client.submit(entry, path: "v1/learning-records", token: token)
    }

    func change(_ participation: PlannerOccurrence.Participation, state: String, date: Date?, minutes: Int?, occurrenceRevision: Int) async throws {
        struct StateChange: Encodable {
            let state: String
            let actualDate: String?
            let actualMinutes: Int?
            let expectedRevision: Int
            let expectedOccurrenceRevision: Int
            func encode(to encoder: Encoder) throws {
                var values = encoder.container(keyedBy: CodingKeys.self)
                try values.encode(state, forKey: .state)
                try values.encode(actualDate, forKey: .actualDate)
                try values.encode(actualMinutes, forKey: .actualMinutes)
                try values.encode(expectedOccurrenceRevision, forKey: .expectedOccurrenceRevision)
                try values.encode(expectedRevision, forKey: .expectedRevision)
            }
            enum CodingKeys: String, CodingKey { case state, actualDate, actualMinutes, expectedRevision, expectedOccurrenceRevision }
        }
        let input = StateChange(state: state, actualDate: date.map(LearningDates.day), actualMinutes: minutes, expectedRevision: participation.revision, expectedOccurrenceRevision: occurrenceRevision)
        try await client.submit(input, path: "v1/participations/\(participation.id)/state", token: token)
    }
}
