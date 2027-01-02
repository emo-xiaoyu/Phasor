import type { PhasorSettings } from './index.js';

export const DEFAULT_SNIPPETS: PhasorSettings['snippets'] = [
  {
    id: 'snip-review',
    trigger: 'review',
    title: '代码审查与边界检查',
    content:
      '请审查当前工作区的代码改动，重点排查边界条件、类型安全、异常处理和潜在回归风险，并给出修复建议。'
  },
  {
    id: 'snip-test',
    trigger: 'test',
    title: '构建与类型自检',
    content: '请运行项目的构建和类型检查命令，验证所有模块零报错；如发现问题请直接定位并修复。'
  },
  {
    id: 'snip-handover',
    trigger: 'handover',
    title: '整理阶段进展摘要',
    content: '请总结当前已完成的核心改动、剩余待办事项与关键注意事项，形成清晰的交接纪要。'
  }
];

export const DEFAULT_SETTINGS: PhasorSettings = {
  engines: {},
  customAcpAgents: [],
  proxy: {
    mode: 'system',
    proxyUrl: 'http://127.0.0.1:7897',
    noProxy: '127.0.0.1,localhost'
  },
  quotaDisplay: {
    showStatusBar: true,
    percentMode: 'used',
    warnThresholdPercent: 85,
    smartRecommendation: true
  },
  accounts: {
    autoSwitchOnExhausted: false,
    autoSwitchPolicyVersion: 2,
    waitOnAllExhausted: true,
    dismissedAccountIds: []
  },
  providers: [],
  notifications: {
    desktopEnabled: true,
    soundEnabled: false,
    chimePreset: 'crystal',
    notifyOnComplete: true,
    notifyOnApproval: true,
    notifyOnRateLimit: true,
    danmakuEnabled: false,
    danmakuScope: 'all',
    danmakuStyle: 'witty',
    danmakuCustomPersona: '',
    danmakuSkin: 'prism',
    danmakuMode: 'island',
    danmakuHeightPercent: 50,
    interactiveActions: true
  },
  taskPlugins: [],
  pluginStates: {},
  pluginRegistries: [],
  permissions: {
    defaultExecutionMode: 'full-auto',
    defaultExecutionModeVersion: 2,
    requireApprovalOnDestructive: true,
    blockedCommandPatterns: [
      'rm\\s+-rf\\s+/',
      'git\\s+reset\\s+--hard',
      'git\\s+push\\s+--force',
      'format\\s+[a-z]:',
      'del\\s+/[fqs]'
    ]
  },
  git: {
    defaultUseWorktree: true,
    branchPrefix: 'task/',
    worktreesRoot: '',
    autoCleanupOnDone: false,
    gitAuthorName: '',
    gitAuthorEmail: ''
  },
  projects: [],
  snippets: DEFAULT_SNIPPETS,
  skills: {
    disabledSkillIds: [],
    extraSkillDirs: []
  },
  mcp: {
    servers: []
  },
  channels: {
    allowLanAccess: false,
    requireAccessToken: false,
    accessToken: '',
    allowedOrigins: [],
    cloudflareNamedToken: '',
    cloudflarePublicUrl: '',
    autoStartNamedTunnel: false,
    webhooks: []
  },
  remote: {
    activeTargetId: 'local',
    preferredWslDistro: null,
    sshHosts: [],
    relay: {
      enabled: false,
      relayUrl: '',
      deviceId: '',
      sharedSecret: '',
      e2eeEnabled: true
    }
  },
  board: {
    autoStartOnRunning: true,
    autoReviewOnReview: false,
    reviewAgentId: null,
    reviewPrompt: '请审查当前工作区的代码变更与架构边界，总结改动亮点、潜在风险及验收结论。',
    pinBlockedFirst: true,
    heartbeatJobs: [],
    workflowTemplates: [],
    columnAgents: {}
  },
  canvasPipelines: [],
  orchestration: {
    maxWorkerDepth: 3,
    autoReportToParent: true,
    autoWakeCoordinator: true,
    autoArchiveCompletedMinutes: 0,
    allowCoordinatorApproveWorker: false
  },
  browserSkill: {
    enabled: true,
    allowEval: true,
    allowScriptRunner: true,
    autoOpenInspector: true,
    backgroundTaskTabs: true,
    defaultProfileId: 'default',
    profiles: [
      { id: 'default', name: 'Default', partition: 'persist:phasor-default' },
      { id: 'clean', name: 'Clean Sandbox', partition: 'persist:phasor-clean' }
    ],
    screenshotRetentionHours: 24,
    captureTimelineFrames: false,
    subagentEnabled: true,
    subagentAgentId: null,
    subagentModel: null,
    subagentMaxSteps: 25,
    originPolicy: 'ask_external',
    allowedOrigins: [],
    autoHandoffSensitivePages: true
  },
  computerUse: {
    enabled: false,
    accessMode: 'denylist',
    allowedProcesses: [],
    deniedProcesses: ['1password', 'bitwarden', 'keepass', 'keepassxc', 'credentialuibroker'],
    requireApprovalForInput: false,
    maxUiTreeNodes: 250,
    preferredDriver: 'auto',
    captureAuditFrames: true,
    emergencyStopHotkey: 'CommandOrControl+Shift+X',
    preferBrowserLayer: true
  },
  webSearch: {
    enabled: true,
    provider: 'auto',
    maxResults: 6,
    timeoutSec: 15,
    enableWebFetch: true,
    maxFetchChars: 16000,
    tavilyApiKey: '',
    bochaApiKey: '',
    braveApiKey: '',
    keenableApiKey: '',
    searxngBaseUrl: ''
  },
  resources: {
    enabled: true,
    showStatusBar: true,
    sampleIntervalMs: 2500,
    cpuWarnPercent: 85,
    memoryWarnPercent: 85,
    diskWarnPercent: 90,
    enableNativeCollector: true
  },
  voice: {
    enabled: true,
    sttEngine: 'browser-speech',
    sttProviderId: null,
    sttModel: 'whisper-1',
    sttLanguage: 'zh-CN',
    customSttUrl: '',
    customSttApiKey: '',
    localWhisperUrl: 'http://127.0.0.1:8178/inference',
    localWhisperCmd: '',
    localWhisperModelPath: '',
    vadEnabled: true,
    vadSilenceMs: 1400,
    globalHotkeyEnabled: false,
    pushToTalkKey: 'Alt+Space',
    autoSubmitAfterVoice: false,
    hotwords: [
      'Phasor',
      'Worktree',
      'ACP',
      'Claude Code',
      'Codex',
      'Antigravity',
      'TypeScript',
      'Vitest'
    ],
    autoProjectHotwords: true,
    ttsEngine: 'off',
    ttsVoice: '',
    ttsRate: 1.05,
    announceOnComplete: false,
    announceOnApproval: false,
    announceOnFailure: false
  },
  miniHud: {
    visibility: 'on-minimize',
    formFactor: 'edge-capsule',
    artStyle: 'vector',
    artStyleDefaultVersion: 2,
    skin: 'alabaster',
    edge: 'right',
    edgeOffsetPercent: 50,
    displayId: null,
    hotkeyEnabled: false,
    hotkeyAccelerator: 'Alt+Shift+H',
    visibleAgents: ['claude', 'codex', 'antigravity', 'dsh', 'gemini', 'codebuddy'],
    displayFilter: 'pinned',
    quotaStyle: 'ring',
    eyeTracking: true,
    showCollabTheater: true,
    autoFoldIdle: false,
    opacity: 96,
    scale: 100,
    deepseekPersona: 'whale-girl',
    idleDisplay: 'sleeping-bot',
    idleDisplayDefaultVersion: 2
  },
  general: {
    surfaceTheme: 'porcelain',
    activePluginThemeId: null,
    uiDensity: 'comfortable',
    laserIntensity: 'standard',
    traceIconPreset: 'porcelain-mono',
    delegationHubPreset: 'mobius-ribbon',
    chatBubbleStyle: 'porcelain-card',
    chatTurnNavStyle: 'tick-minimap',
    desktopNotifications: true,
    soundEffects: false,
    autoCheckAgentUpdates: true,
    launchAtLogin: false,
    multiCursorStage: {
      enabled: false,
      mode: 'swarm',
      showInProcess: true,
      showInBrowserPreview: true,
      showInInlinePreview: true,
      opticalLinksAndNotes: false,
      cursorChatBubbles: false,
      previewRedlines: false
    },
    experimentalLab: {
      previewMarkupSummon: false,
      previewHeatmapReplay: false,
      previewSplitCurtain: false,
      fileTreeHeatRadar: false,
      codeLaserScanDiff: false,
      topologySynapseFlow: false
    }
  },
  bot: {
    enabled: false,
    name: 'Phasor Bot',
    agentId: 'antigravity',
    model: null,
    personaStyle: 'chief-of-staff',
    customInstruction: '',
    autonomyLevel: 'assist',
    patrolIntervalSec: 60,
    autoHealOnFailure: true,
    autoBriefingEnabled: true,
    im: {
      telegramEnabled: false,
      telegramBotToken: '',
      telegramAllowedChatId: '',
      feishuEnabled: false,
      feishuLongConnectionEnabled: true,
      feishuWebhookUrl: '',
      feishuAppId: '',
      feishuAppSecret: '',
      feishuVerificationToken: '',
      feishuChatId: '',
      syncDesktopAndIm: true
    }
  }
};

export function createDefaultSettings(): PhasorSettings {
  return structuredClone(DEFAULT_SETTINGS);
}
