import SwiftUI

@main
struct SkwelahanBalayApp: App {
    var body: some Scene {
        WindowGroup { FoundationScreen() }
    }
}

private struct FoundationScreen: View {
    @StateObject private var model = FoundationModel()

    var body: some View {
        NavigationStack {
            Form {
                if let errorMessage = model.errorMessage { Text(errorMessage).foregroundStyle(.red) }
                if model.busy { ProgressView() }
                if model.developmentMode {
                    Label("Development Mode • Shared sample data only", systemImage: "hammer.fill")
                        .font(.headline).foregroundStyle(.orange)
                }
                if model.isSignedIn {
                    household
                } else if model.isConnected {
                    authentication
                } else {
                    Section("Pair with your Mac") {
                        Button("Scan Mac QR code") { model.scanMac() }
                            .buttonStyle(.borderedProminent)
                        Text("On your Mac, run pnpm pair. Scan only the code shown on your own Mac.").font(.footnote)
                    }
                    Section("Manual connection") {
                        TextField("HTTPS server address", text: $model.address)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                        Button("Connect") { model.run(model.connect) }.disabled(model.address.isEmpty)
                        Text("If access is denied, enable Local Network for Skwelahan-Balay in Settings. Confirm the Mac is awake and its certificate is trusted.")
                            .font(.footnote)
                    }
                }
            }
            .disabled(model.busy)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Skwelahan-Balay")
            .task { model.restorePairing() }
        }
    }

    private var authentication: some View {
        Group {
            Section("Parent access") {
                Picker("Action", selection: $model.mode) {
                    ForEach(EntryMode.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.inline)
                .accessibilityIdentifier("parent-action")
            }
            if model.mode != .signIn {
                let codeLabel = model.codeLabel
                Section {
                    SecureField(codeLabel, text: $model.code)
                        .accessibilityIdentifier(model.mode == .setup ? "setup-code" : "invitation-code")
                        .textContentType(.oneTimeCode)
                        .accessibilityLabel(codeLabel)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: { Text(codeLabel) } footer: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(model.mode == .setup
                             ? "Paste the 64-character setup code from your Mac. Use it only to create the first household."
                             : "Paste the 64-character invitation code from an existing parent.")
                        if !model.code.isEmpty && !model.codeIsValid {
                            Text("Use 64 characters, 0–9 and lowercase a–f.").foregroundStyle(.red)
                        }
                    }
                }
            }
            Section("Account details") {
                if model.mode == .setup {
                    TextField("Household label", text: $model.householdName)
                }
                TextField("Username", text: $model.username)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Password", text: $model.password)
                if model.mode != .signIn {
                    Text("Username: 3–40 letters, numbers, underscores or hyphens. Password: 12–128 characters.").font(.footnote)
                }
                Button(model.mode.rawValue) { model.run(model.authenticate) }
                Button("Change server") { model.changeServer() }
            }
        }
    }

    private var household: some View {
        Group {
            if let offline = model.offline {
                Section("On this device") { NavigationLink("Offline learning and sync") { OfflineScreen(api: offline) } }
            }
            if let planner = model.planner {
                PlannerHomeSection(client: planner, learners: model.learners)
            }
            if let resources = model.resources {
                Section("Learning resources") {
                    NavigationLink("Resource library") { ResourceLibraryScreen(client: resources) }
                }
            }
            Section("Portfolio and assessments") {
                ForEach(model.learners) { learner in
                    if let client = model.portfolio(learner.id) {
                        NavigationLink(learner.displayName + " • Portfolio") { PortfolioScreen(client: client) }
                        NavigationLink(learner.displayName + " • Progress and reports") { ReportsScreen(client: client) }
                    }
                }
            }
            Section("Learners") {
                if model.learners.isEmpty { Text("No learners yet") }
                ForEach(model.learners) { learner in
                    if let client = model.curriculum(for: learner.id) {
                        NavigationLink(learner.displayName) { CurriculumScreen(client: client, learner: learner, planner: model.planner) }
                    }
                }
                TextField("Anonymous display name", text: $model.learnerName)
                Button("Add learner") {
                    model.run(model.addLearner)
                }.disabled(model.learnerName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Button("Refresh") { model.run(model.refresh) }
            }
            if !model.developmentMode {
            Section("Parent invitation") {
                Button("Create 15-minute invitation") {
                    model.run(model.createInvitation)
                }
                if let invitation = model.invitation { Text(invitation).font(.footnote.monospaced()) }
            }
            }
            Button(model.developmentMode ? "Leave demo" : "Sign out", role: .destructive) {
                model.run(model.signOut)
            }
        }
    }
}
