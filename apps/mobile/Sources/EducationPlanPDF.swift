import UIKit

enum EducationPlanPDF {
    static func text(_ plan: EducationPlan, checklist: RegistrationChecklist, includeParentNotes: Bool) -> String {
        let settings = plan.settings
        var lines = [
            "Individualised education plan",
            "Parent-prepared • Proposed school year 2027",
            "Learner: [Learner]     Parent: [Parent]",
            "NSW • " + (settings.yearLevel == 0 ? "Kindergarten" : "Year 3") + " • " + plan.stage,
            "Catalogue " + plan.catalogueRelease + " · Template " + plan.templateRelease,
            "Draft curriculum mappings pending human review.",
            "",
            "APPROACH AND SCHEDULE",
            settings.approach + " · " + settings.mode.capitalized,
            "Term weeks: " + settings.weeks.map(String.init).joined(separator: ", "),
            "Learning days per week: \(settings.daysPerWeek). Deschooling weeks planned separately: \(settings.deschoolingWeeks).",
        ]
        if let prompt = plan.approachPrompt { lines.append(prompt) }
        if let note = plan.deschoolingNote { lines.append(note) }
        if !plan.optionalSubjects.isEmpty { lines.append("Optional subjects: " + plan.optionalSubjects.joined(separator: ", ")) }
        let notes = [
            ("Strengths", settings.strengths), ("Learning needs", settings.needs), ("Goals", settings.goals),
            ("Learning space", settings.learningEnvironment), ("Teaching and supervision", settings.supervision),
            ("Assessment and progress", settings.assessment), ("Resources", settings.resources),
            ("Community and practical learning", settings.communityActivities), ("Record keeping", settings.recordKeeping),
        ]
        for (name, value) in notes {
            lines.append(name + ": " + (includeParentNotes && !value.isEmpty ? value : "[Parent to complete]"))
        }
        for term in plan.terms {
            lines += ["", "TERM \(term.number) · \(term.weeks.count) learning weeks"]
            for unit in term.units {
                lines += [
                    "", unit.subject + " — " + unit.title, unit.objective,
                    "Suggested activity: " + unit.activity, "Suggested evidence: " + unit.evidence,
                    "Candidate mapping: " + unit.mapping.outcome + " • " + unit.mapping.edition,
                    unit.mapping.source.absoluteString,
                ]
                if includeParentNotes && !unit.customNote.isEmpty { lines.append("Parent adjustment: " + unit.customNote) }
            }
        }
        lines += ["", "REGISTRATION PREPARATION · " + checklist.release, "Application date: " + checklist.applicationDate]
        for item in checklist.items {
            lines += ["", item.title, item.detail, item.source.absoluteString]
        }
        lines += ["", "Parent review and proposed registration period: [Parent to complete]"]
        return lines.joined(separator: "\n")
    }

    @MainActor
    static func save(_ text: String, report: Bool = false) throws -> URL {
        let bounds = CGRect(x: 0, y: 0, width: 595, height: 842)
        let margin: CGFloat = 44
        let content = bounds.insetBy(dx: margin, dy: margin)
        let attributed = NSAttributedString(string: text, attributes: [
            .font: UIFont.systemFont(ofSize: 11), .foregroundColor: UIColor.black,
        ])
        let storage = NSTextStorage(attributedString: attributed)
        let layout = NSLayoutManager()
        storage.addLayoutManager(layout)
        let renderer = UIGraphicsPDFRenderer(bounds: bounds)
        let data = renderer.pdfData { context in
            var drawn = 0
            while drawn < layout.numberOfGlyphs {
                let container = NSTextContainer(size: content.size)
                container.lineFragmentPadding = 0
                layout.addTextContainer(container)
                let range = layout.glyphRange(for: container)
                guard range.length > 0 else { break }
                context.beginPage()
                layout.drawGlyphs(forGlyphRange: range, at: content.origin)
                drawn = NSMaxRange(range)
            }
        }

        let root = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        var directory = root.appending(path: report ? "Learning reports" : "Education plans", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try directory.setResourceValues(resourceValues)
        let file = directory.appending(path: (report ? "Learning report " : "Education plan ") + UUID().uuidString + ".pdf")
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        return file
    }
}
