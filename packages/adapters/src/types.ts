import type {
  AcpProtocolMode,
  AcpToolKind,
  AgentCapabilities,
  AgentId,
  AgentModelOption,
  ApprovalOption,
  ExecutionMode,
  ProviderModelSpec,
  ProviderProtocol,
  ReasoningEffort,
  TransportKind,
  TransportPreference
} from '@phasor/protocol';

export interface AdapterProviderConfig {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  models: ProviderModelSpec[];
  defaultModelId?: string;
  smallModelId?: string;
}

export interface AdapterStreamEvent {
  type: 'thought' | 'tool_call' | 'tool_result' | 'message' | 'artifact' | 'error' | 'rate_limited';
  title: string;
  content: string;
  filePath?: string;
  changeType?: 'added' | 'modified' | 'deleted' | 'report';
  meta?: Record<string, unknown>;
}

export interface AdapterDeltaEvent {
  channel: 'message' | 'thought';
  title: string;
  delta: string;
  done?: boolean;
}

export interface AdapterApprovalRequest {
  title: string;
  description: string;
  toolName?: string;
  acpKind?: AcpToolKind;
  locations?: Array<{ path: string; line?: number }>;
  rawInput?: unknown;
  options?: ApprovalOption[];
}

export interface AdapterApprovalResult {
  approved: boolean;
  optionId?: string;
  rememberAlways?: boolean;
}

export interface AdapterUsageReport {
  inputTokens?: number | null;
  outputTokens?: number | null;
  contextUsedTokens?: number | null;
  contextWindowSize?: number | null;
}

export interface AdapterNativeCommand {
  name: string;
  description?: string;
  inputHint?: string | null;
}

export interface AdapterMcpServerSpec {
  name: string;
  command: string;
  args: string[];
  env: Array<{ name: string; value: string }>;
}

export interface AdapterRunContext {
  cwd: string;
  prompt: string;
  envOverrides: Record<string, string>;
  providerConfig?: AdapterProviderConfig | null;
  signal: AbortSignal;
  model?: string | null;
  executionMode?: ExecutionMode;
  reasoningEffort?: ReasoningEffort;
  preferredTransport?: TransportPreference;
  autoAcpFallback?: boolean;
  isolateSkills?: boolean;
  resumeSessionId?: string | null;
  sessionPoolKey?: string;
  mcpServers?: AdapterMcpServerSpec[];
  onSessionId?: (sessionId: string) => void;
  onSessionTitle?: (title: string) => void;
  onTransportUsed?: (transport: TransportKind) => void;
  onUsage?: (usage: AdapterUsageReport) => void;
  onCommandsUpdate?: (commands: AdapterNativeCommand[]) => void;
  emit: (event: AdapterStreamEvent) => void;
  emitDelta?: (event: AdapterDeltaEvent) => void;
  requestApproval?: (req: AdapterApprovalRequest) => Promise<AdapterApprovalResult>;
}

export interface AgentAdapter {
  id: AgentId;
  label: string;
  mode: 'cli' | 'builtin';
  transport: TransportKind;
  tier: 'primary' | 'extended' | 'builtin';
  acpProtocolMode?: AcpProtocolMode;
  isCustomAcp?: boolean;
  acpCommandArgs?: string[];
  description?: string | null;
  installCommandHint?: string | null;
  capabilities?: AgentCapabilities;
  commandName?: string;
  models?: AgentModelOption[];
  defaultModel?: string | null;
  run: (ctx: AdapterRunContext) => Promise<void>;
}
