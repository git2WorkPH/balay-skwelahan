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
                if model.isSignedIn {
                    household
                } else if model.isConnected {
                    authentication
                } else {
                    Section("Local server") {
                        Button("Scan Mac QR code") { model.scanMac() }
                        Text("On your Mac, run pnpm pair. Scan only the code shown on your own Mac.").font(.footnote)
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
            }
            if model.mode != .signIn {
                let codeLabel = model.mode == .setup ? "Setup code" : "Invitation code"
                Section(codeLabel) {
                    SecureField("Enter code", text: $model.code)
                        .accessibilityLabel(codeLabel)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
            }
            Section("Account details") {
                if model.mode == .setup {
                    TextField("Household label", text: $model.householdName)
                }
                TextField("Username", text: $model.username)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Password", text: $model.password)
                Button(model.mode.rawValue) { model.run(model.authenticate) }
                Button("Change server") { model.changeServer() }
            }
        }
    }

    private var household: some View {
        Group {
            if let planner = model.planner {
                PlannerHomeSection(client: planner, learners: model.learners)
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
            Section("Parent invitation") {
                Button("Create 15-minute invitation") {
                    model.run(model.createInvitation)
                }
                if let invitation = model.invitation { Text(invitation).font(.footnote.monospaced()) }
            }
            Button("Sign out", role: .destructive) {
                model.run(model.signOut)
            }
        }
    }
}
