import Foundation
import Combine
import UIKit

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

    @Published private(set) var developmentMode = false
    var isConnected: Bool { client != nil }
    var isSignedIn: Bool { token != nil }
    @Published var mode: EntryMode = .signIn {
        didSet {
            guard mode != oldValue else { return }
            code = ""
            password = ""
            errorMessage = nil
        }
    }
    var codeLabel: String { mode == .setup ? "Setup code" : "Invitation code" }
    var cleanedCode: String { code.trimmingCharacters(in: .whitespacesAndNewlines) }
    var codeIsValid: Bool {
        cleanedCode.utf8.count == 64 && cleanedCode.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
    }
    @Published var householdName = ""
    @Published var username = ""
    @Published var password = ""
    @Published var code = ""
    @Published var learnerName = ""
    @Published var learners: [Learner] = []
    @Published var invitation: String?
    @Published var errorMessage: String?
    @Published var busy = false

    var resources: ResourceClient? {
        guard let client, let token else { return nil }
        return ResourceClient(client: client, token: token)
    }

    func portfolio(_ learner: UUID) -> PortfolioClient? {
        guard let client, let token else { return nil }
        return PortfolioClient(client: client, token: token, learner: learner)
    }

    var offline: OfflineClient? {
        guard let client, let token else { return nil }
        return OfflineClient(client: client, token: token)
    }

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
        if developmentMode {
            resetSession()
            self.client = nil
            try await client.revoke(token: token)
            return
        }
        offline?.expire()
        try DeviceCredentials.remove(for: client.address)
        resetSession()
        try await client.revoke(token: token)
    }

    private func resetSession() {
        developmentMode = false
        token = nil
        learners = []
        invitation = nil
        learnerName = ""
    }

    private let scanner = LinkScanner()
    func scanMac() {
        guard !busy,let scene=UIApplication.shared.connectedScenes.compactMap({$0 as? UIWindowScene}).first(where:{$0.activationState == .foregroundActive}),
              let presenter=scene.keyWindow?.rootViewController else {return}
        scanner.scan(from:presenter) { [weak self] result in
            guard let self else {return}
            switch result {
            case .failure(LinkFailure.cancelled): break
            case .failure: self.errorMessage="Camera unavailable. Allow camera access or use manual connection."
            case .success(let ticket): self.run { try await self.pair(ticket) }
            }
        }
    }
    private func pair(_ ticket:MacTicket) async throws {
        let server=try ServerAddress(ticket.origin)
        let connection=FoundationClient(address:server,pin:ticket.pin)
        let session=try await connection.signIn(path:"v1/pair",fields:["code":ticket.code])
        guard MacTicket.validHex(session) else {throw ConnectionError.invalidResponse}
        let profiles=try await connection.learners(token:session)
        try DeviceCredentials.save(session,for:server,pin:ticket.pin)
        UserDefaults.standard.set(ticket.origin,forKey:"homelearn.server")
        address=ticket.origin
        client=connection
        learners=profiles
        token=session
    }
    func restorePairing() {
        guard !busy,client == nil,let saved=try? ServerAddress(address),
              (try? DeviceCredentials.pin(for:saved)) != nil else {return}
        run(connect)
    }
    func connect() async throws {
        let server = try ServerAddress(address)
        let connection = FoundationClient(address: server, pin: try DeviceCredentials.pin(for: server))
        let demo: Bool
        do { demo = try await connection.checkServer() }
        catch let error as URLError {
            guard let existing = try DeviceCredentials.load(for: server),
                  let cached = try OfflineClient(client: connection, token: existing).cached() else { throw error }
            client = connection
            token = existing
            learners = cached.learners.map { Learner(id: $0.id, displayName: $0.displayName) }
            errorMessage = "Offline. Open Offline learning for saved lessons and pending work."
            return
        }
        if demo {
            let temporary = try await connection.signIn(path: "v1/development/session", fields: [:])
            let profiles = try await connection.learners(token: temporary)
            developmentMode = true
            client = connection
            learners = profiles
            token = temporary
            return
        }
        UserDefaults.standard.set(server.url.absoluteString, forKey: "homelearn.server")
        client = connection
        if let existing = try DeviceCredentials.load(for: server) {
            do {
                learners = try await connection.learners(token: existing)
                token = existing
            } catch ConnectionError.unauthorised {
                OfflineClient(client: connection, token: existing).expire()
                try DeviceCredentials.remove(for: server)
            }
        }
    }

    func authenticate() async throws {
        guard let client else { throw ConnectionError.invalidAddress }
        var fields = ["username": username, "password": password]
        if mode != .signIn {
            guard codeIsValid else {
                errorMessage = codeLabel + " must contain 64 characters using 0–9 and lowercase a–f."
                return
            }
            fields["code"] = cleanedCode
        }
        if mode == .setup { fields["householdName"] = householdName }
        defer {
            password = ""
            code = ""
        }
        let result: String
        do { result = try await client.signIn(path: mode.path, fields: fields) }
        catch ConnectionError.rejected where mode == .setup {
            errorMessage = "Could not create the household. Check the setup code and account details. If this server already has a household, choose Sign in or Accept invitation."
            return
        }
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
