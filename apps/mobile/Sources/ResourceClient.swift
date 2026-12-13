import Foundation

struct LearningResource: Decodable, Identifiable {
    struct Bookmark: Decodable {
        let favourite: Bool
        let notes: String
        let rating: Int?
        let revision: Int
    }

    let id: UUID
    let title: String
    let provider: String
    let description: String
    let url: URL
    let subject: String
    let stage: String?
    let year: Int?
    let kind: String
    let cost: String
    let account: String
    let objective: String
    let licence: String
    let verifiedOn: String?
    let status: String
    let accessibility: String
    let reasons: [String]
    let bookmark: Bookmark?
    let brokenLinkReportedAt: String?

    var costLabel: String { Self.label(cost) }

    static func label(_ value: String) -> String {
        value.replacingOccurrences(of: "_", with: " ").capitalized
    }
}

struct ManualResource: Encodable {
    let id: UUID
    let title: String
    let provider: String
    let description: String
    let url: String
    let subject: String
    let stage: String?
    let kind: String
    let cost: String
    let account: String
    let objective: String
}

enum ResourceTarget {
    case lesson(UUID)
    case program(UUID)

    var path: String {
        switch self {
        case .lesson(let id): "v1/occurrences/\(id)/resources"
        case .program(let id): "v1/program-revisions/\(id)/resources"
        }
    }

    var label: String {
        switch self {
        case .lesson: "lesson"
        case .program: "program revision"
        }
    }
}

struct ResourceClient {
    static let costs = ["free", "free_with_registration", "freemium", "free_trial", "paid", "unverified"]
    static let kinds = ["worksheet", "video", "book", "interactive", "printable", "lesson_plan", "experiment", "game", "excursion", "teaching_guide"]
    static let stages = ["Early Stage 1", "Stage 1", "Stage 2", "Stage 3"]
    private let client: FoundationClient
    private let token: String

    init(client: FoundationClient, token: String) {
        self.client = client
        self.token = token
    }

    func list(search: String = "", subject: String = "", stage: String = "", cost: String = "", kind: String = "",
              saved: Bool = false, objective: String = "") async throws -> [LearningResource] {
        let query = [("q", search), ("subject", subject), ("stage", stage), ("cost", cost), ("kind", kind),
                     ("saved", saved ? "true" : ""), ("objective", objective)]
            .filter { !$0.1.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            .map { URLQueryItem(name: $0.0, value: $0.1) }
        return try await client.decode([LearningResource].self, path: "v1/resources", token: token, query: query)
    }

    func add(_ resource: ManualResource) async throws {
        try await client.submit(resource, path: "v1/resources", token: token)
    }

    func bookmark(_ resource: LearningResource, saved: Bool, note: String, rating: Int?) async throws {
        struct Input: Encodable {
            let favourite: Bool
            let notes: String
            let rating: Int?
            let expectedRevision: Int
            func encode(to encoder: Encoder) throws {
                var container = encoder.container(keyedBy: CodingKeys.self)
                try container.encode(favourite, forKey: .favourite)
                try container.encode(notes, forKey: .notes)
                try container.encode(rating, forKey: .rating)
                try container.encode(expectedRevision, forKey: .expectedRevision)
            }
            enum CodingKeys: String, CodingKey { case favourite, notes, rating, expectedRevision }
        }
        let input = Input(favourite: saved, notes: note, rating: rating, expectedRevision: resource.bookmark?.revision ?? 0)
        try await client.submit(input, path: "v1/resources/\(resource.id)/bookmark", token: token, method: "PUT")
    }

    func report(_ resource: LearningResource) async throws {
        try await client.send("v1/resources/\(resource.id)/broken-link", method: "PUT", token: token)
    }

    func attached(to target: ResourceTarget) async throws -> [LearningResource] {
        try await client.decode([LearningResource].self, path: target.path, token: token)
    }

    func link(_ resource: UUID, to target: ResourceTarget, attach: Bool) async throws {
        try await client.send(target.path + "/" + resource.uuidString, method: attach ? "PUT" : "DELETE", token: token)
    }
}
