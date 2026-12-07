# Phasor ACP 统一接入标准规范 (v1.0)

> **Phasor Unified Agent Client Protocol (ACP) Standard**  
> 面向本地优先多 Agent 编排工作台的统一协议规范，实现“一套执行引擎、一套事件模型、零代码扩展任意 ACP 智能体”，同时保留多账号隔离与订阅配额探测能力。

---

## 1. 设计目标与架构分层

Phasor 将智能体集成划分为两个解耦平面：

1. **执行平面（Execution Plane — 统一 ACP）**
   - 所有智能体的对话、明文思考、工具调用、计划步骤、权限审批、会话恢复与取消，统一归一到 **ACP JSON-RPC 2.0 (stdio)** 标准事件契约。
   - 前端聊天流、过程树（Process Tree）、任务看板与审批中心只消费这一套规范化事件，不再为不同 Agent 编写特判逻辑。
2. **生命周期与配额平面（Lifecycle & Telemetry Plane — 轻量探针）**
   - ACP 协议本身仅上报单次会话的 token 用量（`usage_update`），不涵盖厂商订阅制的 5 小时 / 周剩余额度与本地凭据管理。
   - 因此，CLI 一键安装、版本更新检查、浏览器 OAuth 登录、多账号凭据隔离目录以及状态栏实时配额探测仍由独立的轻量生命周期模块负责，确保统一 ACP 后**零功能倒退**。

---

## 2. 智能体接入分级策略（Hybrid ACP Policy）

| 分级 | 接入方式 | 覆盖智能体 | 说明 |
|---|---|---|---|
| **Tier A：原生 ACP 直连** | 直接拉起目标 CLI 的 ACP 子进程并建立 JSON-RPC 2.0 会话 | `Antigravity (agy acp)`、`Gemini (gemini --acp)`、`OpenCode (opencode acp)`、`DSH (dsh --acp)`、以及所有用户注册的**自定义 ACP Agent** | 默认首选通道，开箱即得标准思考流、工具分类、文件定位与交互审批。 |
| **Tier B：混合 ACP 桥接** | **优先外部 ACP 桥接器**（如检测到 `claude-code-acp` / `claude-agent-acp` / `codex-acp`），否则无缝回落至 **Phasor 内置 ACP 事件转换层** | `Claude Code`、`Codex CLI`、`Pi CLI` | 保证官方 CLI 未原生内置 `--acp` 时依然开箱即用，且对外输出完全一致的 `acpKind` / `toolCallId` / `locations` 规范化事件。 |
| **Tier C：内置模拟引擎** | 进程内模拟 ACP 事件流 | `Phasor Simulator` | 离线调试与工作流演练。 |

---

## 3. 标准 JSON-RPC 2.0 生命周期（stdio）

通信载体为子进程 `stdin` / `stdout` 上的换行分隔 JSON-RPC 2.0（NDJSON），`stderr` 仅用于诊断与限流文本检测。

### 3.1 握手与能力协商
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": 1,
    "clientCapabilities": {
      "fs": { "readTextFile": false, "writeTextFile": false },
      "terminal": false
    },
    "clientInfo": { "name": "phasor", "version": "0.1.0" }
  }
}
```
服务端返回 `agentCapabilities`（含 `loadSession`、`promptCapabilities` 等）与 `agentInfo`。

### 3.2 会话创建与恢复
- 若存在 `resumeSessionId` 且 `agentCapabilities.loadSession !== false`，优先调用 `session/load`；失败时自动降级调用 `session/new`：
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "session/new",
  "params": {
    "cwd": "/abs/path/to/worktree",
    "mcpServers": []
  }
}
```
服务端返回 `sessionId`，并可附带 `modes`、`models`、`configOptions`。

### 3.3 动态参数配置（可选协商）
Phasor 会按序尝试以下标准方法，若服务端不支持则静默忽略：
- **模型切换**：优先 `session/set_model`（`{ sessionId, modelId }`），失败时回落 `session/set_config_option`（`configId: "model"`）。
- **推理强度**：`session/set_config_option`（`configId: "thought_level"`, `value: "low" | "medium" | "high" | "xhigh"`）。
- **执行模式**：优先 `session/set_mode`（`{ sessionId, modeId }`），回落 `session/set_config_option`（`configId: "mode"`），映射规则：
  - `full-auto` → `auto`
  - `accept-edits` → `accept-edits`
  - `plan` → `plan`
  - `ask` → `default`

### 3.4 发送指令与优雅取消
- **执行**：`session/prompt`（`{ sessionId, prompt: [{ type: "text", text }] }`），返回 `stopReason` 与可选 `usage`。
- **取消**：用户点击停止时先发送通知 `session/cancel`（`{ sessionId }`），等待宽限期（250ms）后终止子进程树。

---

## 4. 双向请求：`session/request_permission`

当 Agent 需要执行敏感操作时，向 Phasor 发起 JSON-RPC 请求 `session/request_permission`：
- `params.toolCall`：`{ toolCallId, title, kind, rawInput, locations }`
- `params.options`：可选数组，每项包含 `optionId`、`name`、`kind`（`allow_once` | `allow_always` | `reject_once` | `reject_always`）

Phasor 响应规则：
- `executionMode === 'full-auto'`：自动选择首个 `allow_once` / `allow_always` 选项。
- 其他模式：挂起当前调用并在工作台弹出审批卡片；用户决策后回传：
  - 允许：`{ outcome: { outcome: "selected", optionId } }`
  - 拒绝/取消：`{ outcome: { outcome: "cancelled" } }`

---

## 5. 规范化流式通知：`session/update`

Phasor ACP 客户端将 `session/update` 中的所有 `sessionUpdate` 类型统一映射为内部 `AdapterStreamEvent` / `AdapterDeltaEvent`：

| `sessionUpdate` | Phasor 事件映射 | 说明与字段约定 |
|---|---|---|
| `agent_thought_chunk` | `emitDelta({ channel: 'thought', delta })` | 实时明文思考流，展示在可折叠思考区与顶部滑过状态条。 |
| `agent_message_chunk` | `emitDelta({ channel: 'message', delta })` | 实时回复正文 Markdown 流。 |
| `tool_call` | `emit({ type: 'tool_call', meta })` | 工具开始执行；记录 `toolCallId`、`toolName`、`acpKind`、`displayTitle`、`locations`、`rawInput`。 |
| `tool_call_update` | 合并增量元数据；在 `completed` / `failed` / `error` 时发出 `tool_result` | 支持增量补充 `locations`、`diff`、`content`（支持 `text` 与 `diff` 块）及 `rawOutput`。 |
| `plan` | `emit({ type: 'thought', title: '... Plan', meta: { acpPlan: entries } })` | 将 Agent 上报的计划列表格式化为清晰的步骤清单。 |
| `usage_update` | `onUsage({ contextUsedTokens, contextWindowSize, inputTokens })` | 实时更新上下文占用进度。 |
| `session_info_update` | `onSessionTitle(title)` | 自动同步会话标题。 |
| `available_commands_update` | 记录可用斜杠命令元信息 | 供前端快捷命令提示使用。 |

### 5.1 标准工具分类（`acpKind`）
所有原生 ACP Agent 与混合桥接器均应将工具归类至以下标准枚举之一：
- `read`：读取文件 / 目录结构
- `edit`：修改 / 创建文件
- `delete`：删除文件
- `move`：移动 / 重命名文件
- `search`：代码检索 / grep / glob
- `execute`：运行终端命令 / 测试 / 构建
- `think`：规划 / 内部推理工具
- `fetch`：网页抓取 / 网络搜索
- `other`：其他自定义或 MCP 工具

---

## 6. 声明式自定义 ACP Agent 清单（`CustomAcpAgentConfig`）

任何实现了 ACP JSON-RPC 2.0 stdio 协议的外部 CLI 或本地脚本，均可通过声明式配置零代码接入 Phasor（设置中心 → 外部智能体与引擎 → 添加自定义 ACP Agent）：

```json
{
  "id": "kimi-acp",
  "label": "Kimi CLI (ACP)",
  "command": "kimi",
  "args": ["acp"],
  "env": {},
  "defaultModel": "",
  "models": [],
  "description": "通过标准 ACP 协议接入 Kimi CLI",
  "installCommand": "uv tool install kimi-cli",
  "enabled": true,
  "showInStatusBar": false
}
```

### 6.1 接入校验要求
1. `id` 须匹配 `^[a-z0-9][a-z0-9._-]{0,63}$` 且不与内置 Agent ID 冲突。
2. `command` 须为可执行命令名（在 `PATH` 中可解析）或绝对路径。
3. 启动参数 `args` 须使目标进程进入 ACP stdio 模式（例如 `["acp"]` 或 `["--acp"]`）。
4. 目标进程须响应 `initialize` → `session/new` → `session/prompt`，并遵循第 5 节 `session/update` 通知规范。
