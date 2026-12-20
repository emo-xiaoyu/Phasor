import SwiftUI

struct MobilePluginMarketplaceView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: PhasorAppStore

    @State private var tab = 0 // 0 = 插件商店, 1 = 已安装
    @State private var searchText = ""
    @State private var editingPluginId: String?
    @State private var configDrafts: [String: String] = [:]

    private var installedIds: Set<String> {
        Set(store.installedPlugins.map(\.id))
    }

    private var filteredStore: [MobileMarketplaceEntry] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return store.marketplacePlugins }
        return store.marketplacePlugins.filter { item in
            item.id.lowercased().contains(q)
                || item.name.pick().lowercased().contains(q)
                || item.description.pick().lowercased().contains(q)
                || (item.categories ?? []).contains { $0.lowercased().contains(q) }
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 10) {
                Picker("视图", selection: $tab) {
                    Text("插件商店 (\(store.marketplacePlugins.count))").tag(0)
                    Text("已安装 (\(store.installedPlugins.count))").tag(1)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.top, 8)

                if let msg = store.pluginStatusMessage, !msg.isEmpty {
                    Text(msg)
                        .font(.caption)
                        .foregroundStyle(PhasorPorcelain.appleBlue)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(PhasorPorcelain.appleBlueSoft, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .padding(.horizontal, 16)
                }

                if tab == 0 {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .font(.subheadline)
                            .foregroundStyle(PhasorPorcelain.inkMuted)
                        TextField("搜索 GitHub / Jira / Linear / 飞书项目 / 禅道...", text: $searchText)
                            .font(.subheadline)
                            .textInputAutocapitalization(.never)
                        if !searchText.isEmpty {
                            Button {
                                searchText = ""
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(PhasorPorcelain.inkMuted)
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .padding(.horizontal, 16)
                }

                if store.loadingPlugins && store.marketplacePlugins.isEmpty && store.installedPlugins.isEmpty {
                    Spacer()
                    ProgressView("正在加载桌面端插件市场...")
                    Spacer()
                } else if tab == 0 {
                    ScrollView {
                        LazyVStack(spacing: 10) {
                            ForEach(filteredStore) { item in
                                marketplaceCard(item)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.bottom, 24)
                    }
                } else {
                    if store.installedPlugins.isEmpty {
                        Spacer()
                        Text("桌面端暂未安装任何插件，可在「插件商店」一键安装")
                            .font(.footnote)
                            .foregroundStyle(PhasorPorcelain.inkMuted)
                        Spacer()
                    } else {
                        ScrollView {
                            LazyVStack(spacing: 10) {
                                ForEach(store.installedPlugins) { pl in
                                    installedPluginCard(pl)
                                }
                            }
                            .padding(.horizontal, 16)
                            .padding(.bottom, 24)
                        }
                    }
                }
            }
            .background(PhasorPorcelain.canvas.ignoresSafeArea())
            .navigationTitle("桌面端插件市场")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        Task { await store.refreshPlugins(forceMarketplace: true) }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .disabled(store.loadingPlugins)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
            .task {
                await store.refreshPlugins()
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private func marketplaceCard(_ item: MobileMarketplaceEntry) -> some View {
        let isInstalled = installedIds.contains(item.id)
        let isBusy = store.pluginBusyId == item.id

        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 5) {
                        Text(item.name.pick())
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                        if item.verified == true {
                            Image(systemName: "checkmark.seal.fill")
                                .font(.caption)
                                .foregroundStyle(PhasorPorcelain.appleBlue)
                        }
                    }
                    Text("v\(item.version) · \(item.author.name)")
                        .font(.caption2.monospaced())
                        .foregroundStyle(PhasorPorcelain.inkMuted)
                }

                Spacer()

                if isInstalled {
                    Label("已安装", systemImage: "checkmark")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.emerald)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(PhasorPorcelain.emeraldSoft, in: Capsule())
                } else {
                    Button {
                        store.installMarketplacePlugin(id: item.id)
                    } label: {
                        if isBusy {
                            ProgressView().controlSize(.mini)
                        } else {
                            Label("安装", systemImage: "arrow.down.circle")
                                .font(.caption.weight(.semibold))
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.appleBlue)
                    .controlSize(.small)
                    .clipShape(Capsule())
                    .disabled(isBusy)
                }
            }

            Text(item.description.pick())
                .font(.caption)
                .foregroundStyle(PhasorPorcelain.inkSecondary)

            if let perms = item.permissions, !perms.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(perms, id: \.self) { perm in
                            Text(perm)
                                .font(.system(size: 10, design: .monospaced))
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2.5)
                                .background(PhasorPorcelain.surfaceMuted, in: Capsule())
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(PhasorPorcelain.hairline, lineWidth: 0.8))
    }

    private func installedPluginCard(_ pl: MobileRuntimePlugin) -> some View {
        let isEditing = editingPluginId == pl.id
        let isBusy = store.pluginBusyId == pl.id
        let sourceLabel: String = {
            switch pl.source {
            case "marketplace": return "官方商店"
            case "local-workspace": return "仓库插件"
            default: return "本地热加载"
            }
        }()

        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(pl.manifest.name?.pick().isEmpty == false ? pl.manifest.name!.pick() : pl.id)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                        Text(sourceLabel)
                            .font(.system(size: 10, weight: .medium))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(PhasorPorcelain.surfaceMuted, in: Capsule())
                    }
                    Text("v\(pl.manifest.version ?? "1.0.0") · \(pl.id)")
                        .font(.caption2.monospaced())
                        .foregroundStyle(PhasorPorcelain.inkMuted)
                }

                Spacer()

                if !pl.trusted {
                    Button("信任启用") {
                        store.trustPlugin(id: pl.id)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.amber)
                    .controlSize(.small)
                    .disabled(isBusy)
                } else {
                    Toggle(
                        "",
                        isOn: Binding(
                            get: { pl.enabled },
                            set: { store.togglePluginEnabled(id: pl.id, enabled: $0) }
                        )
                    )
                    .labelsHidden()
                    .tint(PhasorPorcelain.appleBlue)
                }
            }

            if let desc = pl.manifest.description?.pick(), !desc.isEmpty {
                Text(desc)
                    .font(.caption)
                    .foregroundStyle(PhasorPorcelain.inkSecondary)
            }

            if let err = pl.lastError, !err.isEmpty {
                Text(err)
                    .font(.caption2)
                    .foregroundStyle(PhasorPorcelain.rose)
            }

            HStack(spacing: 8) {
                if let schema = pl.manifest.configSchema, !schema.isEmpty, pl.trusted {
                    Button {
                        if isEditing {
                            editingPluginId = nil
                        } else {
                            configDrafts = pl.config ?? [:]
                            editingPluginId = pl.id
                        }
                    } label: {
                        Label("配置", systemImage: "slider.horizontal.3")
                            .font(.caption.weight(.medium))
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                }

                if pl.manifest.contributes?.hasTaskSources == true && pl.enabled && pl.trusted {
                    Button {
                        store.syncTaskPlugin(id: pl.id)
                    } label: {
                        Label(isBusy ? "同步中..." : "同步任务", systemImage: "arrow.triangle.2.circlepath")
                            .font(.caption.weight(.semibold))
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.appleBlue)
                    .controlSize(.small)
                    .disabled(isBusy)
                }

                Spacer()

                Button(role: .destructive) {
                    store.uninstallPlugin(id: pl.id)
                } label: {
                    Image(systemName: "trash")
                        .font(.footnote)
                }
                .disabled(isBusy)
            }

            if isEditing, let schema = pl.manifest.configSchema {
                Divider()
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(schema) { field in
                        let title = (field.label?.pick() ?? field.key) + (field.required == true ? " *" : "")
                        let binding = Binding<String>(
                            get: { configDrafts[field.key] ?? field.defaultValue ?? "" },
                            set: { configDrafts[field.key] = $0 }
                        )
                        VStack(alignment: .leading, spacing: 3) {
                            Text(title)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkSecondary)
                            if field.type == "secret" || field.secret == true {
                                SecureField(field.placeholder ?? "", text: binding)
                                    .font(.caption.monospaced())
                                    .padding(8)
                                    .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 8))
                            } else {
                                TextField(field.placeholder ?? "", text: binding)
                                    .font(.caption.monospaced())
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .padding(8)
                                    .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 8))
                            }
                        }
                    }

                    HStack {
                        Spacer()
                        Button("取消") {
                            editingPluginId = nil
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.small)

                        Button("保存配置") {
                            store.savePluginConfig(id: pl.id, config: configDrafts)
                            editingPluginId = nil
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(PhasorPorcelain.appleBlue)
                        .controlSize(.small)
                    }
                }
            }
        }
        .padding(14)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(PhasorPorcelain.hairline, lineWidth: 0.8))
    }
}
