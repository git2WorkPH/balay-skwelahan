import Foundation
import Combine

enum EntryMode: String, CaseIterable, Identifiable {
    case signIn = "Sign in"
    case setup = "Create household"
    case invite = "Accept invitation"

    var id: String { rawValue }

    var path: String {
        switch self {
        case .signIn: "v1/sessions"
        case .setup: "v1/setup"
        case .invite: "v1/invitations/redeem"
        }
    }
}

@MainActor
final class FoundationModel: ObservableObject {
    @Published var address = UserDefaults.standard.string(forKey: "homelearn.server") ?? ""
    @Published private var client: FoundationClient?
    @Published private var token: String?

    var isConnected: Bool { client != nil }
    var isSignedIn: Bool { token != nil }
    @Published var mode: EntryMode = .signIn
    @Published var householdName = ""
    @Published var username = ""
    @Published var password = ""
    @Published var code = ""
    @Published var learnerName = ""
    @Published var learners: [Learner] = []
    @Published var invitation: String?
    @Published var errorMessage: String?
    @Published var busy = false

    var planner: PlannerClient? {
        guard let client, let token else { return nil }
        return PlannerClient(client: client, token: token)
    }

    func curriculum(for learnerID: UUID) -> CurriculumClient? {
        guard let client, let token else { return nil }
        return CurriculumClient(client: client, token: token, learnerID: learnerID)
    }

    func changeServer() {
        client = nil
        password = ""
        code = ""
    }

    func addLearner() async throws {
        guard let client, let token else { throw ConnectionError.unauthorised }
        try await client.createLearner(name: learnerName, token: token)
        learnerName = ""
        try await refresh()
    }

    func refresh() async throws {
        guard let client, let token else { throw ConnectionError.unauthorised }
        learners = try await client.learners(token: token)
    }

    func createInvitation() async throws {
        guard let client, let token else { throw ConnectionError.unauthorised }
        invitation = try await client.invite(token: token)
    }

    func signOut() async throws {
        guard let client, let token else { throw ConnectionError.unauthorised }
        try DeviceCredentials.remove(for: client.address)
        resetSession()
        try await client.revoke(token: token)
    }

    private func resetSession() {
        token = nil
        learners = []
        invitation = nil
        learnerName = ""
    }

    func connect() async throws {
        let server = try ServerAddress(address)
        let connection = FoundationClient(address: server)
        try await connection.checkServer()
        UserDefaults.standard.set(server.url.absoluteString, forKey: "homelearn.server")
        client = connection
        if let existing = try DeviceCredentials.load(for: server) {
            do {
                learners = try await connection.learners(token: existing)
                token = existing
            } catch ConnectionError.unauthorised {
                try DeviceCredentials.remove(for: server)
            }
        }
    }

    func authenticate() async throws {
        guard let client else { throw ConnectionError.invalidAddress }
        var fields = ["username": username, "password": password]
        if mode != .signIn { fields["code"] = code.trimmingCharacters(in: .whitespacesAndNewlines) }
        if mode == .setup { fields["householdName"] = householdName }
        defer {
            password = ""
            code = ""
        }
        let result = try await client.signIn(path: mode.path, fields: fields)
        try DeviceCredentials.save(result, for: client.address)
        token = result
        learners = try await client.learners(token: result)
    }

    func run(_ operation: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true
        errorMessage = nil
        Task { @MainActor in
            defer { busy = false }
            do {
                try await operation()
            } catch let error as ConnectionError {
                errorMessage = error.errorDescription
                if case .unauthorised = error, let client, token != nil {
                    do { try DeviceCredentials.remove(for: client.address) }
                    catch { errorMessage = ConnectionError.credentialStorage.errorDescription }
                    resetSession()
                }
            } catch {
                errorMessage = "Cannot reach the trusted local server. Check Wi‑Fi, Local Network permission and certificate trust."
            }
        }
    }
}
