import WidgetKit
import SwiftUI

struct PhasorWidgetSnapshot: TimelineEntry {
    let date: Date
    let runningTasks: Int
    let pendingApprovals: Int
    let latestSummary: String
    let activeTaskId: String?
    let pendingApprovalId: String?
}

struct PhasorStatusProvider: TimelineProvider {
    private let suiteName = "group.dev.phasor.mobile"

    func placeholder(in context: Context) -> PhasorWidgetSnapshot {
        PhasorWidgetSnapshot(
            date: Date(),
            runningTasks: 2,
            pendingApprovals: 1,
            latestSummary: "Codex is running tests on feat/phase7",
            activeTaskId: nil,
            pendingApprovalId: nil
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (PhasorWidgetSnapshot) -> Void) {
        completion(loadSharedSnapshot())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PhasorWidgetSnapshot>) -> Void) {
        let entry = loadSharedSnapshot()
        let nextRefresh = Calendar.current.date(byAdding: .minute, value: 5, to: Date()) ?? Date().addingTimeInterval(300)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }

    private func loadSharedSnapshot() -> PhasorWidgetSnapshot {
        let defaults = UserDefaults(suiteName: suiteName)
        return PhasorWidgetSnapshot(
            date: Date(),
            runningTasks: defaults?.integer(forKey: "phasor.widget.runningTasks") ?? 0,
            pendingApprovals: defaults?.integer(forKey: "phasor.widget.pendingApprovals") ?? 0,
            latestSummary: defaults?.string(forKey: "phasor.widget.summary") ?? "All agents idle",
            activeTaskId: defaults?.string(forKey: "phasor.widget.activeTaskId"),
            pendingApprovalId: defaults?.string(forKey: "phasor.widget.pendingApprovalId")
        )
    }
}

struct PhasorStatusWidgetView: View {
    let entry: PhasorWidgetSnapshot

    var deepLinkUrl: URL {
        if let approvalId = entry.pendingApprovalId, !approvalId.isEmpty,
           let url = URL(string: "phasor://approval/\(approvalId)") {
            return url
        }
        if let taskId = entry.activeTaskId, !taskId.isEmpty,
           let url = URL(string: "phasor://task/\(taskId)") {
            return url
        }
        return URL(string: "phasor://bot")!
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Phasor")
                    .font(.caption.bold())
                    .foregroundColor(Color(red: 0.06, green: 0.09, blue: 0.16))
                Spacer()
                if entry.pendingApprovals > 0 {
                    Text("\(entry.pendingApprovals) Approval")
                        .font(.caption2.bold())
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(Color.orange.opacity(0.16))
                        .foregroundColor(.orange)
                        .clipShape(Capsule())
                }
            }
            Text("\(entry.runningTasks) active agent(s)")
                .font(.headline)
                .foregroundColor(Color(red: 0.06, green: 0.09, blue: 0.16))
            Text(entry.latestSummary)
                .font(.caption2)
                .foregroundColor(.secondary)
                .lineLimit(2)
        }
        .padding(12)
        .containerBackground(Color(red: 0.96, green: 0.965, blue: 0.973), for: .widget)
        .widgetURL(deepLinkUrl)
    }
}

struct PhasorStatusWidget: Widget {
    let kind: String = "PhasorStatusWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PhasorStatusProvider()) { entry in
            PhasorStatusWidgetView(entry: entry)
        }
        .configurationDisplayName("Phasor Agents")
        .description("Monitor active coding agents and jump straight to pending approvals.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct PhasorWidgetsBundle: WidgetBundle {
    var body: some Widget {
        PhasorStatusWidget()
        if #available(iOS 16.2, *) {
            PhasorLiveActivityWidget()
        }
    }
}
