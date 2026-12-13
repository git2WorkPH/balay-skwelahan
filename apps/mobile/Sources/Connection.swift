import Foundation
import Security

enum ConnectionError: LocalizedError {
    case invalidAddress, rejected, unauthorised, invalidResponse, credentialStorage, staleRevision

    var errorDescription: String? {
        switch self {
        case .invalidAddress: "Enter an HTTPS address for a .local name or private IPv4 address."
        case .rejected: "The server rejected the request. Check the details and try again."
        case .unauthorised: "The credentials were rejected or the session expired."
        case .invalidResponse: "The server response was unexpected."
        case .staleRevision: "Another revision was saved. Reload the program before trying again."
        case .credentialStorage: "The device could not update its secure credential storage."
        }
    }
}

struct ServerAddress {
    let url: URL

    init(_ address: String) throws {
        guard let parts = URLComponents(string: address.trimmingCharacters(in: .whitespacesAndNewlines)),
              parts.scheme?.lowercased() == "https", let host = parts.host?.lowercased(),
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.path.isEmpty || parts.path == "/", Self.isLocalHost(host),
              let url = parts.url else { throw ConnectionError.invalidAddress }
        self.url = url
    }

    private static func isLocalHost(_ host: String) -> Bool {
        if host.hasSuffix(".local") || host == "localhost" { return true }
        let octets = host.split(separator: ".", omittingEmptySubsequences: false)
        let values = octets.compactMap { UInt8($0) }
        guard octets.count == 4, values.count == 4,
              zip(octets, values).allSatisfy({ $0.0 == String($0.1) }) else { return false }
        return values[0] == 10 || values[0] == 127
            || (values[0] == 192 && values[1] == 168)
            || (values[0] == 172 && (16...31).contains(values[1]))
    }
}

final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

struct Learner: Decodable, Identifiable, Sendable {
    let id: UUID
    let displayName: String
}

struct FoundationClient {
    let address: ServerAddress
    private let session: URLSession

    init(address: ServerAddress, pin: String? = nil) {
        self.address = address
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 12
        config.httpShouldSetCookies = false
        if let pin {
            session = URLSession(configuration:config,delegate:MacPin(pin:pin,host:address.url.host ?? ""),delegateQueue:nil)
        } else {
            session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
        }
    }

    func checkServer() async throws -> Bool {
        struct Health: Decodable { let status: String; let developmentMode: Bool? }
        let bytes = try await request("healthz")
        let health = try JSONDecoder().decode(Health.self, from: bytes)
        guard health.status == "ok" else {
            throw ConnectionError.invalidResponse
        }
        return health.developmentMode == true
    }

    func signIn(path: String, fields: [String: String]) async throws -> String {
        struct Session: Decodable { let token: String }
        let bytes = try await request(path, method: "POST", body: JSONEncoder().encode(fields))
        return try JSONDecoder().decode(Session.self, from: bytes).token
    }

    func learners(token: String) async throws -> [Learner] {
        try JSONDecoder().decode([Learner].self, from: await request("v1/learners", token: token))
    }

    func createLearner(name: String, token: String) async throws {
        _ = try await request("v1/learners", method: "POST", token: token, body: JSONEncoder().encode(["displayName": name]))
    }

    func invite(token: String) async throws -> String {
        struct Invitation: Decodable { let code: String }
        let bytes = try await request("v1/invitations", method: "POST", token: token)
        return try JSONDecoder().decode(Invitation.self, from: bytes).code
    }

    func revoke(token: String) async throws {
        _ = try await request("v1/sessions/current", method: "DELETE", token: token)
    }

    func decode<T: Decodable>(_ type: T.Type, path: String, token: String, query: [URLQueryItem] = []) async throws -> T {
        try JSONDecoder().decode(type, from: await request(path, token: token, query: query))
    }

    func submit<T: Encodable>(_ body: T, path: String, token: String, method: String = "POST") async throws {
        _ = try await request(path, method: method, token: token, body: JSONEncoder().encode(body))
    }

    func send(_ path: String, method: String, token: String) async throws {
        _ = try await request(path, method: method, token: token)
    }

    private func request(
        _ path: String, method: String = "GET", token: String? = nil, body: Data? = nil, query: [URLQueryItem] = []
    ) async throws -> Data {
        var endpoint = address.url.appending(path: path)
        if !query.isEmpty { endpoint = endpoint.appending(queryItems: query) }
        var request = URLRequest(url: endpoint)
        request.httpMethod = method
        if path.hasSuffix("/media") { request.timeoutInterval = 75 }
        if let token { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        let (bytes, response) = try await session.data(for: request)
        guard let response = response as? HTTPURLResponse else { throw ConnectionError.invalidResponse }
        if response.statusCode == 409 { throw ConnectionError.staleRevision }
        if response.statusCode == 401 { throw ConnectionError.unauthorised }
        guard (200..<300).contains(response.statusCode) else { throw ConnectionError.rejected }
        return bytes
    }
}

enum DeviceCredentials {
    private static func query(for address: ServerAddress) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "HomeLearn.session",
            kSecAttrAccount as String: address.url.absoluteString
        ]
    }

    private static func raw(for address: ServerAddress) throws -> String? {
        var request = query(for: address)
        request[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data,
              let token = String(data: data, encoding: .utf8) else { throw ConnectionError.credentialStorage }
        return token
    }

    static func load(for address:ServerAddress) throws -> String? {
        guard let value = try raw(for:address) else { return nil }
        let token = String(value.prefix(64))
        guard MacTicket.validHex(token),value.count==64 || (value.count==128 && MacTicket.validHex(String(value.suffix(64)))) else { throw ConnectionError.credentialStorage }
        return token
    }
    static func pin(for address:ServerAddress) throws -> String? {
        guard let value=try raw(for:address),value.count != 64 else { return nil }
        guard value.count==128, MacTicket.validHex(String(value.suffix(64))) else {throw ConnectionError.credentialStorage}
        return String(value.suffix(64))
    }
    static func save(_ token: String, for address: ServerAddress, pin: String? = nil) throws {
        let token = token + (pin ?? "")
        let lookup = query(for: address)
        var request = lookup
        request[kSecValueData as String] = Data(token.utf8)
        request[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let added = SecItemAdd(request as CFDictionary, nil)
        if added == errSecDuplicateItem {
            let update = [kSecValueData as String: Data(token.utf8)]
            guard SecItemUpdate(lookup as CFDictionary, update as CFDictionary) == errSecSuccess else {
                throw ConnectionError.credentialStorage
            }
        } else if added != errSecSuccess {
            throw ConnectionError.credentialStorage
        }
    }

    static func remove(for address: ServerAddress) throws {
        let status = SecItemDelete(query(for: address) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw ConnectionError.credentialStorage }
    }
}
