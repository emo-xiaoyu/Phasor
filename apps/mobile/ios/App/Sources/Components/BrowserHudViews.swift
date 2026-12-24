import SwiftUI

struct BrowserActivityHudBanner: View {
    let activity: BrowserActivityState
    let busy: Bool
    let onStop: () -> Void

    private var waitingOrigin: Bool {
        activity.status == "waiting_origin"
    }

    private var accent: Color {
        waitingOrigin ? PhasorPorcelain.amber : PhasorPorcelain.sky
    }

    private var softBg: Color {
        waitingOrigin ? PhasorPorcelain.amberSoft : PhasorPorcelain.skySoft
    }

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "globe")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(accent)
                .frame(width: 32, height: 32)
                .background(softBg, in: Circle())

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(waitingOrigin ? "浏览器等待站点放行" : "浏览器代理操作中")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                    if activity.stepCount > 0 {
                        Text("第 \(activity.stepCount) 步")
                            .font(.caption2.monospaced())
                            .foregroundStyle(accent)
                    }
                }
                Text((activity.actionLabel?.isEmpty == false ? activity.actionLabel! : "桌面端内置浏览器实时执行中"))
                    .font(.caption)
                    .foregroundStyle(PhasorPorcelain.inkSecondary)
                    .lineLimit(1)
            }

            Spacer(minLength: 4)

            Button {
                onStop()
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: "stop.circle.fill")
                        .font(.system(size: 13))
                    Text("急停")
                        .font(.caption.weight(.semibold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(PhasorPorcelain.rose, in: Capsule())
            }
            .disabled(busy)
            .opacity(busy ? 0.55 : 1)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(accent.opacity(0.35), lineWidth: 1)
        )
    }
}

struct BrowserOriginApprovalCard: View {
    let request: BrowserOriginApprovalRequest
    let busy: Bool
    let onDecide: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "lock.shield.fill")
                    .font(.system(size: 15))
                    .foregroundStyle(PhasorPorcelain.amber)
                    .frame(width: 28, height: 28)
                    .background(PhasorPorcelain.amberSoft, in: Circle())

                VStack(alignment: .leading, spacing: 2) {
                    Text("浏览器外部站点访问审批")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                    Text(request.origin)
                        .font(.caption.monospaced())
                        .foregroundStyle(PhasorPorcelain.amber)
                        .lineLimit(1)
                }
            }

            if !request.url.isEmpty {
                Text(request.url)
                    .font(.caption2.monospaced())
                    .foregroundStyle(PhasorPorcelain.inkSecondary)
                    .lineLimit(2)
            }

            if !request.reason.isEmpty {
                Text(request.reason)
                    .font(.caption)
                    .foregroundStyle(PhasorPorcelain.inkMuted)
            }

            HStack(spacing: 8) {
                Button {
                    onDecide("deny")
                } label: {
                    Text("拒绝")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(PhasorPorcelain.rose)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(PhasorPorcelain.roseSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .disabled(busy)

                Button {
                    onDecide("allow_once")
                } label: {
                    Text("本次放行")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.appleBlue)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(PhasorPorcelain.appleBlueSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .disabled(busy)

                Button {
                    onDecide("allow_always")
                } label: {
                    Text("始终信任")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(PhasorPorcelain.emerald, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .disabled(busy)
            }
        }
        .padding(14)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(PhasorPorcelain.amber.opacity(0.45), lineWidth: 1)
        )
    }
}
