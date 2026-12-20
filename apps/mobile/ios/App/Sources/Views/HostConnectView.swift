import SwiftUI

struct HostConnectView: View {
    @Bindable var store: PhasorAppStore
    var onFinished: (() -> Void)?

    @State private var showScanner = false
    @State private var hostUrl = ""
    @State private var pairingCode = ""
    @State private var accessToken = ""
    @State private var hostAlias = ""
    @State private var useTokenMode = false
    @State private var initialHostId: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("连接桌面端 Phasor")
                            .font(.title2.bold())
                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                        Text("手机端同步查看与下达指令，所有代码仓库与 Agent CLI 仍在桌面端运行。")
                            .font(.footnote)
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                    }

                    if let error = store.errorBanner, !error.isEmpty {
                        Text(error)
                            .font(.footnote)
                            .foregroundStyle(PhasorPorcelain.rose)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(PhasorPorcelain.roseSoft)
                            .clipShape(RoundedRectangle(cornerRadius: 14))
                    }

                    Button {
                        showScanner = true
                    } label: {
                        Label("扫描桌面端配对二维码", systemImage: "qrcode.viewfinder")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.inkPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .disabled(store.pairingBusy)

                    if !store.hosts.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("已保存的桌面主机")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)

                            ForEach(store.hosts) { host in
                                HStack {
                                    Button {
                                        store.selectHost(host)
                                        onFinished?()
                                    } label: {
                                        HStack(spacing: 10) {
                                            Image(systemName: "desktopcomputer")
                                                .foregroundStyle(PhasorPorcelain.sky)
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(host.name)
                                                    .font(.subheadline.weight(.semibold))
                                                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                                                Text(host.baseUrl)
                                                    .font(.caption.monospaced())
                                                    .foregroundStyle(PhasorPorcelain.inkSecondary)
                                                    .lineLimit(1)
                                            }
                                            Spacer()
                                        }
                                    }
                                    Button(role: .destructive) {
                                        store.removeHost(id: host.id)
                                    } label: {
                                        Image(systemName: "trash")
                                            .font(.footnote)
                                    }
                                }
                                .padding(12)
                                .background(PhasorPorcelain.canvas)
                                .clipShape(RoundedRectangle(cornerRadius: 14))
                            }
                        }
                        .padding(16)
                        .background(PhasorPorcelain.card)
                        .overlay(RoundedRectangle(cornerRadius: 20).stroke(PhasorPorcelain.hairline, lineWidth: 1))
                        .clipShape(RoundedRectangle(cornerRadius: 20))
                    }

                    VStack(alignment: .leading, spacing: 12) {
                        Text("手动连接桌面端")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkPrimary)

                        TextField("https://phasor.yourdomain.com", text: $hostUrl)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                            .padding(12)
                            .background(PhasorPorcelain.canvas)
                            .clipShape(RoundedRectangle(cornerRadius: 12))

                        Picker("方式", selection: $useTokenMode) {
                            Text("6 位配对码").tag(false)
                            Text("访问令牌").tag(true)
                        }
                        .pickerStyle(.segmented)

                        if !useTokenMode {
                            TextField("123-456", text: $pairingCode)
                                .keyboardType(.numberPad)
                                .font(.body.monospaced())
                                .padding(12)
                                .background(PhasorPorcelain.canvas)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                        } else {
                            SecureField("粘贴访问令牌", text: $accessToken)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(12)
                                .background(PhasorPorcelain.canvas)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        TextField("主机别名（可选，如 办公室 Mac）", text: $hostAlias)
                            .padding(12)
                            .background(PhasorPorcelain.canvas)
                            .clipShape(RoundedRectangle(cornerRadius: 12))

                        Button {
                            store.pairAndConnect(
                                rawUrl: hostUrl,
                                pairingCode: useTokenMode ? "" : pairingCode,
                                manualToken: useTokenMode ? accessToken : "",
                                customName: hostAlias
                            )
                        } label: {
                            HStack {
                                if store.pairingBusy {
                                    ProgressView().tint(.white)
                                }
                                Text("验证并连接")
                                    .font(.subheadline.weight(.semibold))
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(PhasorPorcelain.inkPrimary)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                        .disabled(
                            store.pairingBusy ||
                                hostUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                                (useTokenMode ? accessToken.isEmpty : pairingCode.isEmpty)
                        )
                    }
                    .padding(16)
                    .background(PhasorPorcelain.card)
                    .overlay(RoundedRectangle(cornerRadius: 20).stroke(PhasorPorcelain.hairline, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 20))
                }
                .padding(20)
            }
            .background(PhasorPorcelain.canvas.ignoresSafeArea())
            .toolbar {
                if let onFinished {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("关闭") {
                            store.errorBanner = nil
                            onFinished()
                        }
                    }
                }
            }
            .onAppear {
                initialHostId = store.activeHost?.id
            }
            .onChange(of: store.activeHost?.id) { _, nextId in
                if let nextId, nextId != initialHostId {
                    onFinished?()
                }
            }
            .fullScreenCover(isPresented: $showScanner) {
                QRScannerView(
                    onScanned: { raw in
                        showScanner = false
                        store.pairFromScannedText(raw)
                    },
                    onCancel: {
                        showScanner = false
                    }
                )
                .ignoresSafeArea()
            }
        }
    }
}
