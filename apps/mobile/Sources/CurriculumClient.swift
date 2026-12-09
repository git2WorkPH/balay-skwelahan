import Foundation

struct PlanSettings: Codable {
    var yearLevel = 0
    var mode = "guided"
    var approach = "Flexible"
    var weeks = [10, 10, 10, 10]
    var daysPerWeek = 5
    var christianEducation = false
    var deschoolingWeeks = 0
    var strengths = ""
    var needs = ""
    var goals = ""
    var learningEnvironment = ""
    var supervision = ""
    var assessment = ""
    var resources = ""
    var communityActivities = ""
    var recordKeeping = ""
    var subjectNotes: [String]?
    var expectedRevision: UUID?
}

struct EducationPlan: Decodable {
    struct Mapping: Decodable {
        let outcome: String
        let edition: String
        let source: URL
    }

    struct Unit: Decodable, Identifiable {
        var id: String { subject }
        let subject: String
        let title: String
        let objective: String
        let mapping: Mapping
        let activity: String
        let evidence: String
        let minutes: Int
        let customNote: String
    }

    struct Term: Decodable, Identifiable {
        struct Week: Decodable, Identifiable {
            struct Day: Decodable, Identifiable {
                struct Activity: Decodable, Identifiable {
                    var id: String { subject }
                    let subject: String
                    let title: String
                    let activity: String
                    let evidence: String
                }
                var id: Int { number }
                let number: Int
                let activities: [Activity]
            }
            var id: Int { number }
            let number: Int
            let focus: String
            let days: [Day]?
        }

        var id: Int { number }
        let number: Int
        let units: [Unit]
        let weeks: [Week]
    }

    let academicYear: Int
    let catalogueRelease: String
    let templateRelease: String
    let stage: String
    let settings: PlanSettings
    let terms: [Term]
    let optionalSubjects: [String]
    let approachPrompt: String?
    let deschoolingNote: String?
}

struct ProgramHistory: Decodable {
    struct Revision: Decodable, Identifiable {
        let id: UUID
        let createdAt: String
        let plan: EducationPlan
    }
    let activeRevisionId: UUID?
    let history: [Revision]
}

struct CurriculumCatalogue: Decodable {
    struct Year: Decodable, Identifiable {
        var id: Int { yearLevel }
        let yearLevel: Int
        let stage: String
        let label: String
    }
    struct Subject: Decodable {
        let name: String
    }
    let primaryYears: [Year]
    let approaches: [String]
    let subjects: [Subject]
    let roadmaps: [String: [String]]
}

struct RegistrationChecklist: Decodable {
    struct Item: Decodable, Identifiable {
        let id: String
        let title: String
        let detail: String
        let source: URL
    }
    let applicationDate: String
    let release: String
    let officialApplication: URL
    let items: [Item]
}

struct CurriculumClient {
    private let client: FoundationClient
    private let token: String
    private let learnerID: UUID

    init(client: FoundationClient, token: String, learnerID: UUID) {
        self.client = client
        self.token = token
        self.learnerID = learnerID
    }

    private var program: String { "v1/learners/\(learnerID.uuidString)/program" }

    func load() async throws -> ProgramHistory {
        try await client.decode(ProgramHistory.self, path: program, token: token)
    }

    func catalogue() async throws -> CurriculumCatalogue {
        try await client.decode(CurriculumCatalogue.self, path: "v1/curriculum/catalogue", token: token)
    }

    func save(_ settings: PlanSettings) async throws {
        try await client.submit(settings, path: program + "/revisions", token: token)
    }

    func activate(_ id: UUID) async throws {
        struct Activation: Encodable { let revisionId: UUID }
        try await client.submit(Activation(revisionId: id), path: program + "/activation", token: token)
    }

    func checklist(date: String, kind: String) async throws -> RegistrationChecklist {
        try await client.decode(RegistrationChecklist.self, path: "v1/registration/checklist", token: token, query: [
            URLQueryItem(name: "applicationDate", value: date), URLQueryItem(name: "kind", value: kind),
        ])
    }
}
