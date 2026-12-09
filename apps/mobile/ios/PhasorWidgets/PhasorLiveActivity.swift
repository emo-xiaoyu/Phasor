#if canImport(ActivityKit) && canImport(WidgetKit) && canImport(SwiftUI)
import ActivityKit
import SwiftUI
import WidgetKit

@available(iOS 16.2, *)
public struct PhasorRunActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var statusText: String
        public var progress: Double
        public var pendingApprovals: Int
        public var activeAgent: String

        public init(statusText: String, progress: Double, pendingApprovals: Int, activeAgent: String) {
            self.statusText = statusText
            self.progress = progress
            self.pendingApprovals = pendingApprovals
            self.activeAgent = activeAgent
        }
    }

    public var taskId: String
    public var taskTitle: String

    public init(taskId: String, taskTitle: String) {
        self.taskId = taskId
        self.taskTitle = taskTitle
    }
}

@available(iOS 16.2, *)
public struct PhasorLiveActivityWidget: Widget {
    public init() {}

    public var body: some WidgetConfiguration {
        ActivityConfiguration(for: PhasorRunActivityAttributes.self) { context in
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(context.attributes.taskTitle)
                        .font(.headline)
                        .lineLimit(1)
                    Spacer()
                    Text(context.state.activeAgent)
                        .font(.caption.monospaced())
                        .foregroundColor(.blue)
                }
                ProgressView(value: min(1.0, max(0.0, context.state.progress)))
                    .tint(.blue)
                HStack {
                    Text(context.state.statusText)
                        .font(.caption)
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                    Spacer()
                    if context.state.pendingApprovals > 0 {
                        Text("\(context.state.pendingApprovals) 待审批")
                            .font(.caption2.bold())
                            .foregroundColor(.orange)
                    }
                }
            }
            .padding()
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(context.state.activeAgent)
                        .font(.caption2.bold())
                        .foregroundColor(.blue)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if context.state.pendingApprovals > 0 {
                        Text("\(context.state.pendingApprovals) 审批")
                            .font(.caption2.bold())
                            .foregroundColor(.orange)
                    } else {
                        Text("\(Int(context.state.progress * 100))%")
                            .font(.caption2.monospacedDigit())
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(context.attributes.taskTitle)
                            .font(.caption.bold())
                            .lineLimit(1)
                        Text(context.state.statusText)
                            .font(.caption2)
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    }
                }
            } compactLeading: {
                Image(systemName: "bolt.horizontal.circle.fill")
                    .foregroundColor(.blue)
            } compactTrailing: {
                Text(context.state.pendingApprovals > 0 ? "!\(context.state.pendingApprovals)" : "\(Int(context.state.progress * 100))%")
                    .font(.caption2.monospacedDigit())
            } minimal: {
                Image(systemName: "bolt.horizontal.circle.fill")
                    .foregroundColor(.blue)
            }
            .widgetURL(URL(string: "phasor://task/\(context.attributes.taskId)"))
        }
    }
}
#endif
