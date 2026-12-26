import { z } from 'zod';
import { type AgentId, ExecutionModeSchema, ReasoningEffortSchema } from './primitives.js';

export const SlashCommandExecutionKindSchema = z.enum([
  'native',
  'compact',
  'clear',
  'context',
  'status',
  'mode',
  'effort',
  'diff',
  'prompt',
  'skill'
]);
export type SlashCommandExecutionKind = z.infer<typeof SlashCommandExecutionKindSchema>;

export const SlashCommandCategorySchema = z.enum(['context', 'mode', 'workflow', 'info']);
export type SlashCommandCategory = z.infer<typeof SlashCommandCategorySchema>;

export const SlashCommandSourceSchema = z.enum(['native', 'workbench', 'skill']);
export type SlashCommandSource = z.infer<typeof SlashCommandSourceSchema>;

export const AgentSlashCommandSchema = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  category: SlashCommandCategorySchema.default('workflow'),
  execution: SlashCommandExecutionKindSchema,
  source: SlashCommandSourceSchema.default('workbench'),
  titleZh: z.string(),
  titleEn: z.string(),
  descZh: z.string(),
  descEn: z.string(),
  argsHintZh: z.string().optional(),
  argsHintEn: z.string().optional(),
  immediate: z.boolean().default(false),
  modeValue: ExecutionModeSchema.optional(),
  effortValue: ReasoningEffortSchema.optional(),
  promptTemplate: z.string().optional(),
  skillPath: z.string().nullable().optional()
});
export type AgentSlashCommand = z.infer<typeof AgentSlashCommandSchema>;

export const ExecuteSlashCommandInputSchema = z.object({
  input: z.string().min(1),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional()
});
export type ExecuteSlashCommandInput = z.infer<typeof ExecuteSlashCommandInputSchema>;

export const ExecuteSlashCommandResultSchema = z.object({
  ok: z.boolean(),
  handled: z.boolean(),
  commandName: z.string(),
  action: z.string(),
  summary: z.string(),
  openInspectorTab: z.enum(['files', 'diff', 'tree']).nullable().default(null)
});
export type ExecuteSlashCommandResult = z.infer<typeof ExecuteSlashCommandResultSchema>;

const CMD_COMPACT: AgentSlashCommand = {
  name: 'compact',
  aliases: ['compress', 'summarize'],
  category: 'context',
  execution: 'compact',
  source: 'native',
  titleZh: '压缩上下文',
  titleEn: 'Compact Context',
  descZh:
    '优先调用当前 Agent 原生压缩命令释放上下文；无活跃原生会话或 CLI 不支持时自动回退为 Phasor 检查点',
  descEn:
    'Invoke the agent’s native compaction when an active session exists; otherwise fall back to a Phasor checkpoint',
  argsHintZh: '[保留重点]',
  argsHintEn: '[focus]',
  immediate: true
};

const CMD_CLEAR: AgentSlashCommand = {
  name: 'clear',
  aliases: ['reset'],
  category: 'context',
  execution: 'clear',
  source: 'workbench',
  titleZh: '清空上下文',
  titleEn: 'Clear Context',
  descZh: '重置当前 Agent 会话记忆，开启干净对话而不携带历史上下文',
  descEn: 'Reset current agent session memory and start fresh',
  immediate: true
};

const CMD_NEW: AgentSlashCommand = {
  name: 'new',
  aliases: ['clear'],
  category: 'context',
  execution: 'clear',
  source: 'native',
  titleZh: '开启新会话',
  titleEn: 'New Session',
  descZh: '结束当前底层线程并开启全新干净会话',
  descEn: 'End current thread and start a clean new session',
  immediate: true
};

const CMD_PLAN: AgentSlashCommand = {
  name: 'plan',
  aliases: [],
  category: 'mode',
  execution: 'mode',
  source: 'native',
  modeValue: 'plan',
  titleZh: '规划模式',
  titleEn: 'Plan Mode',
  descZh: '切换为只读分析与方案规划模式；附带目标时直接开始规划',
  descEn: 'Switch to read-only planning mode; starts planning if a goal is provided',
  argsHintZh: '[任务目标]',
  argsHintEn: '[goal]',
  immediate: false
};

const CMD_AUTO: AgentSlashCommand = {
  name: 'auto',
  aliases: [],
  category: 'mode',
  execution: 'mode',
  source: 'workbench',
  modeValue: 'full-auto',
  titleZh: '全自动执行模式',
  titleEn: 'Full-Auto Mode',
  descZh: '切换为全自动执行模式，减少中断确认',
  descEn: 'Switch execution mode to full-auto',
  immediate: true
};

const CMD_CONTEXT: AgentSlashCommand = {
  name: 'context',
  aliases: [],
  category: 'info',
  execution: 'context',
  source: 'workbench',
  titleZh: '查看上下文用量',
  titleEn: 'Inspect Context',
  descZh: '展示当前上下文 Token 占用、会话 ID、修改文件数与压缩状态',
  descEn: 'Show context window usage, active session ID, changed files, and compaction status',
  immediate: true
};

const CMD_DIFF: AgentSlashCommand = {
  name: 'diff',
  aliases: [],
  category: 'info',
  execution: 'diff',
  source: 'workbench',
  titleZh: '查看代码变更',
  titleEn: 'Inspect Git Diff',
  descZh: '统计当前 Worktree 的 Git 改动并打开右侧 Diff 视图',
  descEn: 'Summarize current worktree Git changes and open the Diff view',
  argsHintZh: '[分析要求]',
  argsHintEn: '[question]',
  immediate: true
};

const CMD_STATUS: AgentSlashCommand = {
  name: 'status',
  aliases: [],
  category: 'info',
  execution: 'status',
  source: 'workbench',
  titleZh: '会话与模型状态',
  titleEn: 'Session Status',
  descZh: '显示当前 Agent、模型、账号/套餐、Token 统计与分支状态',
  descEn: 'Display active agent, model, account/provider, token totals, and branch status',
  immediate: true
};

const CMD_REVIEW: AgentSlashCommand = {
  name: 'review',
  aliases: [],
  category: 'workflow',
  execution: 'prompt',
  source: 'workbench',
  titleZh: '代码审查',
  titleEn: 'Code Review',
  descZh: '审查当前分支改动，重点排查 Bug、边界条件、性能与回归风险',
  descEn: 'Review current changes for bugs, edge cases, regressions, and risks',
  argsHintZh: '[关注范围]',
  argsHintEn: '[scope]',
  immediate: false,
  promptTemplate:
    'Please perform a thorough code review of the current repository / git diff. Focus on correctness bugs, edge cases, security issues, regressions, and actionable fixes.'
};

const CMD_INIT_AGENTS: AgentSlashCommand = {
  name: 'init',
  aliases: [],
  category: 'workflow',
  execution: 'native',
  source: 'native',
  titleZh: '初始化项目指南',
  titleEn: 'Init Project Guide',
  descZh: '原样调用底层 Agent 的 /init，扫描项目结构并生成或更新仓库指南',
  descEn: 'Invoke the native /init command to inspect the repository and generate/update its guide',
  immediate: false
};

const CMD_SUBAGENT: AgentSlashCommand = {
  name: 'subagent',
  aliases: ['agents', 'agent'],
  category: 'workflow',
  execution: 'prompt',
  source: 'workbench',
  titleZh: '唤出子 Agent',
  titleEn: 'Spawn Subagent',
  descZh: '派发独立上下文的子 Agent（原生子代理或 Phasor Worker）执行子任务并回报结果',
  descEn:
    'Spawn an isolated subagent (native subagent or Phasor worker) for a focused subtask and report back',
  argsHintZh: '<子任务描述>',
  argsHintEn: '<subtask>',
  immediate: false,
  promptTemplate:
    'Spawn a focused subagent in an isolated context (using your native subagent tool when available, or Phasor worker orchestration for cross-agent / isolated-worktree work) to execute the requested subtask independently, then review and synthesize the verified result.'
};

const CMD_TEAMWORK: AgentSlashCommand = {
  name: 'teamwork',
  aliases: ['swarm', 'team'],
  category: 'workflow',
  execution: 'prompt',
  source: 'workbench',
  titleZh: '多子 Agent 并行协作',
  titleEn: 'Multi-Agent Teamwork',
  descZh: '将复杂目标拆分为多条并行轨道，由多个子 Agent 分工执行并统一验收汇总',
  descEn:
    'Split a complex goal into parallel tracks handled by multiple subagents and synthesize verified results',
  argsHintZh: '<协作目标>',
  argsHintEn: '<goal>',
  immediate: false,
  promptTemplate:
    'Decompose this goal into independent parallel tracks, dispatch multiple subagents (or Phasor parallel workers) with clear ownership boundaries and completion criteria, monitor their outputs, and integrate & verify the combined result.'
};

export function getSlashCommandsForAgent(agentId: AgentId): AgentSlashCommand[] {
  switch (agentId) {
    case 'claude':
      return [
        CMD_COMPACT,
        { ...CMD_CLEAR, source: 'native' },
        CMD_PLAN,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 Claude Code 原生 /review 命令执行代码审查',
          descEn: 'Run Claude Code native /review command directly',
          argsHintZh: '[PR 或范围]',
          argsHintEn: '[PR or scope]',
          immediate: false
        },
        {
          name: 'security-review',
          aliases: ['sec'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '安全审计（原生）',
          titleEn: 'Security Review',
          descZh: '原样下发 Claude Code 原生 /security-review 执行安全审查',
          descEn: 'Run Claude Code native /security-review command directly',
          argsHintZh: '[目录或文件]',
          argsHintEn: '[path]',
          immediate: false
        },
        {
          name: 'init',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '初始化 CLAUDE.md（原生）',
          titleEn: 'Init CLAUDE.md',
          descZh: '原样下发 Claude Code 原生 /init 生成或更新 CLAUDE.md',
          descEn: 'Run Claude Code native /init to create or update CLAUDE.md',
          immediate: false
        },
        {
          ...CMD_SUBAGENT,
          name: 'subagent',
          aliases: ['agents', 'agent'],
          titleZh: '唤出 Claude 子 Agent',
          titleEn: 'Claude Subagents',
          descZh: '调用 Claude Code 子 Agent（原生 Agent 工具或 Phasor Worker）并行处理独立子任务',
          descEn: 'Spawn Claude Code subagent(s) or Phasor workers for an isolated subtask',
          promptTemplate:
            'Use Claude Code’s native Agent/subagent tool (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask to a focused subagent, wait for its findings, and present a verified synthesis.'
        },
        CMD_TEAMWORK,
        CMD_CONTEXT,
        {
          name: 'cost',
          aliases: ['status'],
          category: 'info',
          execution: 'status',
          source: 'workbench',
          titleZh: '会话用量与费用',
          titleEn: 'Session Cost & Usage',
          descZh: '查看本次会话的累计输入/输出 Token、运行次数与套餐状态',
          descEn: 'Show cumulative input/output tokens, run count, and active plan status',
          immediate: true
        },
        CMD_DIFF
      ];

    case 'codex':
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_NEW,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 Codex 原生 /review 命令审查当前代码变更',
          descEn: 'Run Codex native /review command directly',
          argsHintZh: '[关注范围]',
          argsHintEn: '[scope]',
          immediate: false
        },
        CMD_INIT_AGENTS,
        CMD_PLAN,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 Codex 子 Agent',
          titleEn: 'Spawn Codex Subagent',
          descZh: '派发 Codex 子代理 / Phasor 独立 Worker 执行调研、审查或并行开发并回报',
          descEn:
            'Dispatch a Codex subagent or Phasor worker for isolated investigation, review, or parallel work'
        },
        CMD_TEAMWORK,
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'antigravity':
      return [
        {
          name: 'boost',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: 'Boost 多智能体编排',
          titleEn: 'Boost Orchestrator',
          descZh: '原样调用 Antigravity 原生 /boost 多智能体编排器，适合复杂编码与深度研究项目',
          descEn: 'Invoke the native Antigravity Boost multi-agent orchestrator for complex tasks',
          argsHintZh: '<复杂任务目标>',
          argsHintEn: '<complex task>',
          immediate: false
        },
        {
          name: 'teamwork',
          aliases: ['swarm', 'team'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '多 Agent 自治团队',
          titleEn: 'Agent Teamwork',
          descZh: '原样调用 Antigravity 原生 /teamwork，拉起自治多 Agent 团队协作攻克大型项目',
          descEn:
            'Invoke the native Antigravity /teamwork command to coordinate a team of autonomous agents',
          argsHintZh: '<项目协作目标>',
          argsHintEn: '<project goal>',
          immediate: false
        },
        CMD_PLAN,
        {
          name: 'grill-me',
          aliases: ['grill'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '方案深度质询',
          titleEn: 'Grill Me',
          descZh: '原样调用 Antigravity 原生 /grill-me，通过交互式追问对齐方案与关键设计决策',
          descEn: 'Invoke native Antigravity /grill-me to interview and align on design decisions',
          argsHintZh: '[设计主题]',
          argsHintEn: '[topic]',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '长程目标攻坚',
          titleEn: 'Goal Mode',
          descZh: '原样调用 Antigravity 原生 /goal，持续彻底推进直至目标完全落地并通过验收',
          descEn: 'Invoke native Antigravity /goal mode for persistent end-to-end execution',
          argsHintZh: '<目标描述>',
          argsHintEn: '<goal>',
          immediate: false
        },
        {
          name: 'browser',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '浏览器代理',
          titleEn: 'Browser Agent',
          descZh: '原样调用 Antigravity 原生 /browser，委派浏览器 Agent 访问网页与执行页面操作',
          descEn: 'Invoke native Antigravity /browser agent for live web browsing and UI tasks',
          argsHintZh: '<网页任务>',
          argsHintEn: '<web task>',
          immediate: false
        },
        {
          name: 'learn',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '沉淀规则与技能',
          titleEn: 'Learn & Persist',
          descZh: '原样调用 Antigravity 原生 /learn，总结近期纠偏与经验并持久化为可复用规则或技能',
          descEn:
            'Invoke native Antigravity /learn to reflect and persist reusable rules or skills',
          argsHintZh: '[沉淀主题]',
          argsHintEn: '[topic]',
          immediate: false
        },
        {
          name: 'schedule',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '定时与周期任务',
          titleEn: 'Schedule Automation',
          descZh: '原样调用 Antigravity 原生 /schedule，创建一次性定时器或周期性执行指令',
          descEn:
            'Invoke native Antigravity /schedule to set a one-shot timer or recurring cron task',
          argsHintZh: '<调度要求>',
          argsHintEn: '<schedule>',
          immediate: false
        },
        CMD_COMPACT,
        CMD_CLEAR,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出子 Agent（工作台）',
          titleEn: 'Spawn Subagent',
          descZh:
            '调用 Antigravity 子 Agent（invoke_subagent）或 Phasor 跨引擎 Worker 并行处理子任务',
          descEn:
            'Invoke an Antigravity subagent or Phasor cross-agent worker for an isolated subtask',
          promptTemplate:
            'Invoke a dedicated Antigravity subagent via invoke_subagent with a clear role and completion criteria to handle the requested subtask in an isolated context, then integrate and report the verified outcome.'
        },
        CMD_CONTEXT,
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'gemini':
      return [
        {
          ...CMD_COMPACT,
          name: 'compress',
          aliases: ['compact'],
          source: 'native',
          titleZh: '压缩对话上下文',
          titleEn: 'Compress Context',
          descZh:
            '优先调用 Gemini CLI 原生 /compress 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn:
            'Invoke Gemini CLI native /compress on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_CLEAR, source: 'native' },
        {
          name: 'init',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '初始化 GEMINI.md（原生）',
          titleEn: 'Init GEMINI.md',
          descZh: '原样下发 Gemini CLI 原生 /init 扫描仓库并生成或更新 GEMINI.md',
          descEn: 'Run Gemini CLI native /init to create or update GEMINI.md',
          immediate: false
        },
        CMD_PLAN,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 Gemini 子 Agent',
          titleEn: 'Spawn Gemini Subagent',
          descZh: '派发 Gemini 子代理或 Phasor Worker 在独立上下文处理子任务并汇总结果',
          descEn:
            'Spawn a Gemini subagent or Phasor worker in an isolated context and synthesize the result'
        },
        {
          name: 'memory',
          aliases: ['context'],
          category: 'info',
          execution: 'context',
          source: 'workbench',
          titleZh: '查看项目记忆与上下文',
          titleEn: 'Inspect Memory & Context',
          descZh: '查看当前会话上下文占用、已同步记忆与修改文件摘要',
          descEn: 'Show current session context usage, synced memory, and changed files',
          immediate: true
        },
        {
          name: 'stats',
          aliases: ['status'],
          category: 'info',
          execution: 'status',
          source: 'workbench',
          titleZh: '会话统计信息',
          titleEn: 'Session Stats',
          descZh: '查看 Gemini 当前模型、账号、累计 Token 与运行次数统计',
          descEn: 'Display Gemini model, account, token totals, and run stats',
          immediate: true
        }
      ];

    case 'opencode':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 OpenCode 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn:
            'Invoke OpenCode native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        CMD_NEW,
        CMD_INIT_AGENTS,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 OpenCode 原生 /review 命令执行变更审查',
          descEn: 'Run OpenCode native /review command directly',
          argsHintZh: '[关注范围]',
          argsHintEn: '[scope]',
          immediate: false
        },
        CMD_PLAN,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 OpenCode 子 Agent',
          titleEn: 'Spawn OpenCode Subagent',
          descZh:
            '调用 OpenCode 原生 Task 子代理（explore / general）或 Phasor Worker 处理独立子任务',
          descEn:
            'Invoke OpenCode native Task subagent (explore/general) or Phasor worker for an isolated subtask'
        },
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'pi':
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_NEW,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 Pi 子 Agent',
          titleEn: 'Spawn Pi Subagent',
          descZh: '通过 Pi 子代理扩展或 Phasor Worker 派发隔离上下文的子任务并回报',
          descEn:
            'Dispatch an isolated subtask via Pi subagent extension or Phasor worker and report back'
        },
        {
          name: 'tree',
          aliases: ['context'],
          category: 'info',
          execution: 'context',
          source: 'workbench',
          titleZh: '查看会话过程树与上下文',
          titleEn: 'Session Tree & Context',
          descZh: '打开过程树视图并输出当前会话节点与上下文占用统计',
          descEn: 'Open Process Tree and report session node & context usage stats',
          immediate: true
        },
        { ...CMD_PLAN, source: 'workbench' },
        CMD_REVIEW,
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'codebuddy':
    case 'workbuddy':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 CodeBuddy 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn:
            'Invoke CodeBuddy native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_CLEAR, aliases: ['new'], source: 'native' },
        {
          ...CMD_PLAN,
          source: 'native',
          descZh: '切换到 CodeBuddy 原生规划模式（仅分析设计不直接改文件）',
          descEn:
            'Switch to CodeBuddy native plan mode (analyze and design without modifying files)'
        },
        {
          name: 'review',
          aliases: ['code-review'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 CodeBuddy 原生 /review 命令审查当前分支变更',
          descEn: 'Run CodeBuddy native /review command directly on current changes',
          argsHintZh: '[PR 或关注范围]',
          argsHintEn: '[PR or scope]',
          immediate: false
        },
        {
          name: 'security-review',
          aliases: ['sec'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '安全审计（原生）',
          titleEn: 'Security Review',
          descZh: '原样下发 CodeBuddy 原生 /security-review 执行安全漏洞排查',
          descEn: 'Run CodeBuddy native /security-review command directly',
          argsHintZh: '[目录或文件]',
          argsHintEn: '[path]',
          immediate: false
        },
        {
          name: 'deep-research',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '深度调研（原生）',
          titleEn: 'Deep Research',
          descZh: '原样下发 CodeBuddy 原生 /deep-research 对复杂技术方案进行系统调研',
          descEn: 'Invoke CodeBuddy native /deep-research for systematic technical analysis',
          argsHintZh: '<调研主题>',
          argsHintEn: '<topic>',
          immediate: false
        },
        {
          name: 'simplify',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码精简重构（原生）',
          titleEn: 'Simplify Code',
          descZh: '原样下发 CodeBuddy 原生 /simplify 精简并优化近期改动的代码质量',
          descEn: 'Run CodeBuddy native /simplify to refine and simplify recent changes',
          argsHintZh: '[文件或范围]',
          argsHintEn: '[scope]',
          immediate: false
        },
        {
          name: 'verify',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '端到端验收（原生）',
          titleEn: 'Verify Changes',
          descZh: '原样下发 CodeBuddy 原生 /verify 执行构建、测试与改动验证',
          descEn: 'Run CodeBuddy native /verify to validate build, tests, and changes',
          argsHintZh: '[验证项]',
          argsHintEn: '[target]',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '长程目标攻坚（原生）',
          titleEn: 'Goal Mode',
          descZh: '原样下发 CodeBuddy 原生 /goal 持续推进直至目标完整交付',
          descEn: 'Invoke CodeBuddy native /goal mode for persistent end-to-end execution',
          argsHintZh: '<目标描述>',
          argsHintEn: '<goal>',
          immediate: false
        },
        {
          name: 'init',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '初始化 CODEBUDDY.md（原生）',
          titleEn: 'Init CODEBUDDY.md',
          descZh: '原样下发 CodeBuddy 原生 /init 扫描项目并生成或更新 CODEBUDDY.md',
          descEn: 'Run CodeBuddy native /init to create or update CODEBUDDY.md',
          immediate: false
        },
        {
          name: 'commit',
          aliases: ['commit-push-pr'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '智能提交变更（原生）',
          titleEn: 'Smart Commit',
          descZh: '原样下发 CodeBuddy 原生 /commit 生成规范提交信息并提交改动',
          descEn: 'Run CodeBuddy native /commit to stage and commit changes cleanly',
          argsHintZh: '[提交说明]',
          argsHintEn: '[message]',
          immediate: false
        },
        {
          name: 'branch',
          aliases: ['fork'],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '分叉会话（原生）',
          titleEn: 'Fork Session Branch',
          descZh: '原样下发 CodeBuddy 原生 /branch 从当前节点分叉出独立对话分支',
          descEn: 'Run CodeBuddy native /branch to fork the conversation from this point',
          argsHintZh: '[分支名]',
          argsHintEn: '[name]',
          immediate: false
        },
        {
          name: 'btw',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '旁路快问（原生）',
          titleEn: 'Side Question (/btw)',
          descZh: '原样下发 CodeBuddy 原生 /btw 在不打断主线任务的前提下快速提问',
          descEn:
            'Ask a quick side question via CodeBuddy native /btw without disrupting the main task',
          argsHintZh: '<问题>',
          argsHintEn: '<question>',
          immediate: false
        },
        {
          ...CMD_SUBAGENT,
          aliases: ['delegate', 'agents', 'agent'],
          titleZh: '唤出 CodeBuddy 子 Agent',
          titleEn: 'CodeBuddy Subagents',
          descZh: '调用 CodeBuddy 原生子代理或 Phasor Worker 并行处理隔离上下文的子任务',
          descEn: 'Spawn CodeBuddy subagents or Phasor workers for isolated subtasks',
          promptTemplate:
            'Use CodeBuddy’s native subagent / delegate capability (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask with clear ownership and return a verified synthesis.'
        },
        {
          ...CMD_TEAMWORK,
          aliases: ['multitask', 'swarm', 'team']
        },
        {
          name: 'doctor',
          aliases: [],
          category: 'info',
          execution: 'native',
          source: 'native',
          titleZh: '环境自检（原生）',
          titleEn: 'Environment Doctor',
          descZh: '原样下发 CodeBuddy 原生 /doctor 检查 CLI 状态、权限与连接健康度',
          descEn: 'Run CodeBuddy native /doctor to inspect CLI health and environment',
          immediate: true
        },
        CMD_CONTEXT,
        {
          name: 'cost',
          aliases: ['status'],
          category: 'info',
          execution: 'status',
          source: 'workbench',
          titleZh: '会话用量与费用',
          titleEn: 'Session Cost & Usage',
          descZh: '查看当前 CodeBuddy 会话的累计输入/输出 Token、模型与账号状态',
          descEn: 'Show cumulative input/output tokens, model, and active account status',
          immediate: true
        },
        CMD_DIFF
      ];
    case 'omp':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 OMP 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn:
            'Invoke OMP native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_NEW, aliases: ['clear'], source: 'native' },
        {
          ...CMD_PLAN,
          source: 'native',
          descZh: '切换到 OMP 原生规划模式（仅分析设计并起草方案，不直接改文件）',
          descEn: 'Switch to OMP native plan mode (analyze and draft plan without modifying files)'
        },
        CMD_AUTO,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 OMP 原生 /review 命令审查当前分支变更',
          descEn: 'Run OMP native /review command directly on current branch changes',
          argsHintZh: '[PR 或关注范围]',
          argsHintEn: '[PR or scope]',
          immediate: false
        },
        {
          name: 'security',
          aliases: ['sec'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '安全审计（原生）',
          titleEn: 'Security Audit',
          descZh: '原样下发 OMP 原生 /security 执行代码安全与漏洞排查',
          descEn: 'Run OMP native /security command directly for vulnerability review',
          argsHintZh: '[目录或文件]',
          argsHintEn: '[path]',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '长程目标攻坚（原生）',
          titleEn: 'Goal Mode',
          descZh: '原样下发 OMP 原生 /goal 持续推进直至目标完整交付',
          descEn: 'Invoke OMP native /goal mode for persistent end-to-end delivery',
          argsHintZh: '<目标描述>',
          argsHintEn: '<goal>',
          immediate: false
        },
        {
          name: 'commit',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '智能提交变更（原生）',
          titleEn: 'Smart Commit',
          descZh: '原样下发 OMP 原生 /commit 生成规范提交信息并提交改动',
          descEn: 'Run OMP native /commit to generate commit messages and commit cleanly',
          argsHintZh: '[提交说明]',
          argsHintEn: '[message]',
          immediate: false
        },
        {
          name: 'branch',
          aliases: ['fork'],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '分叉会话（原生）',
          titleEn: 'Fork Session Branch',
          descZh: '原样下发 OMP 原生 /branch 从当前节点分叉独立对话分支',
          descEn: 'Run OMP native /branch to fork a separate conversation branch from here',
          argsHintZh: '[分支名]',
          argsHintEn: '[name]',
          immediate: false
        },
        CMD_INIT_AGENTS,
        {
          ...CMD_SUBAGENT,
          aliases: ['delegate', 'agents', 'agent', 'task'],
          titleZh: '唤出 OMP 子 Agent',
          titleEn: 'Spawn OMP Subagent',
          descZh:
            '调用 OMP 原生 task 子代理（scout / task / reviewer）或 Phasor Worker 并行处理隔离上下文子任务',
          descEn:
            'Spawn OMP native task subagents (scout/task/reviewer) or Phasor workers for isolated subtasks',
          promptTemplate:
            'Use OMP’s native task subagent capability (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask with clear ownership and return a verified synthesis.'
        },
        {
          ...CMD_TEAMWORK,
          aliases: ['multitask', 'swarm', 'team']
        },
        {
          name: 'tree',
          aliases: ['context'],
          category: 'info',
          execution: 'context',
          source: 'workbench',
          titleZh: '查看会话过程树与上下文',
          titleEn: 'Session Tree & Context',
          descZh: '打开过程树视图并输出当前会话节点与上下文占用统计',
          descEn: 'Open Process Tree and report session node & context usage stats',
          immediate: true
        },
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'grok':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 Grok 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn:
            'Invoke Grok native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_NEW, aliases: ['clear'], source: 'native' },
        {
          ...CMD_PLAN,
          source: 'native',
          descZh: '切换到 Grok 规划模式（仅分析方案，不直接改文件）',
          descEn: 'Switch to Grok plan mode (analyze and draft plan without modifying files)'
        },
        CMD_AUTO,
        {
          name: 'deep-research',
          aliases: ['research'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '深度研究（原生）',
          titleEn: 'Deep Research',
          descZh: '原样下发 Grok 原生 /deep-research，并行代理交叉验证证据并撰写带引用的报告',
          descEn: 'Run Grok native /deep-research with parallel agents and cited report synthesis',
          argsHintZh: '<研究主题>',
          argsHintEn: '<query>',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '自主目标模式（原生）',
          titleEn: 'Autonomous Goal',
          descZh: '原样下发 Grok 原生 /goal 设置、查看或管理自主执行目标',
          descEn: 'Run Grok native /goal to set, check, or manage an autonomous objective',
          argsHintZh: '<目标 | status | pause | resume | clear>',
          argsHintEn: '<objective | status | pause | resume | clear>',
          immediate: false
        },
        {
          name: 'workflow',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '运行工作流（原生）',
          titleEn: 'Grok Workflow',
          descZh: '原样下发 Grok 原生 /workflow 启动或管理已保存的工作流',
          descEn: 'Run Grok native /workflow to launch or manage saved workflow runs',
          argsHintZh: '<工作流名 | runs | pause | resume | stop>',
          argsHintEn: '<name | runs | pause | resume | stop>',
          immediate: false
        },
        {
          name: 'rewind',
          aliases: [],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '回退到历史节点（原生）',
          titleEn: 'Rewind Session',
          descZh: '原样下发 Grok 原生 /rewind 回退到之前的提示并恢复文件状态',
          descEn: 'Run Grok native /rewind to restore an earlier prompt and file snapshot',
          argsHintZh: '[提示关键词]',
          argsHintEn: '[prompt]',
          immediate: false
        },
        {
          name: 'remember',
          aliases: ['memory'],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '写入跨会话记忆（原生）',
          titleEn: 'Remember Note',
          descZh: '原样下发 Grok 原生 /remember 将长期偏好或项目要点写入全局记忆',
          descEn: 'Run Grok native /remember to persist a note into Grok global memory',
          argsHintZh: '<记忆内容>',
          argsHintEn: '<note>',
          immediate: false
        },
        CMD_INIT_AGENTS,
        {
          ...CMD_SUBAGENT,
          aliases: ['delegate', 'agents', 'agent', 'task'],
          titleZh: '唤出 Grok 子 Agent',
          titleEn: 'Spawn Grok Subagent',
          descZh: '调用 Grok 原生子代理或 Phasor Worker 并行处理隔离上下文子任务',
          descEn: 'Spawn Grok native subagents or Phasor workers for isolated subtasks',
          promptTemplate:
            'Use Grok’s native subagent capability (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask with clear ownership and return a verified synthesis.'
        },
        {
          ...CMD_TEAMWORK,
          aliases: ['multitask', 'swarm', 'team']
        },
        {
          name: 'context',
          aliases: ['session-info'],
          category: 'info',
          execution: 'context',
          source: 'native',
          titleZh: '查看上下文与会话统计',
          titleEn: 'Context & Session Info',
          descZh: '查看当前 Grok 会话的上下文窗口占用与 Token 统计',
          descEn: 'Show current Grok context window usage and session stats',
          immediate: true
        },
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'dsh':
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_CLEAR,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 DSH 子 Agent',
          titleEn: 'Invoke DSH Subagent',
          descZh: '调用 DeepSeek Harness 子 Agent 或 Phasor Worker 并行处理子任务并汇总',
          descEn: 'Invoke a DeepSeek Harness subagent or Phasor worker to handle a focused subtask'
        },
        { ...CMD_PLAN, source: 'workbench' },
        CMD_REVIEW,
        CMD_DIFF,
        CMD_STATUS
      ];

    default:
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_CLEAR,
        CMD_SUBAGENT,
        { ...CMD_PLAN, source: 'workbench' },
        CMD_AUTO,
        CMD_REVIEW,
        CMD_CONTEXT,
        CMD_DIFF,
        CMD_STATUS
      ];
  }
}

export function resolveSlashCommandFromList(
  commands: AgentSlashCommand[],
  rawInput: string
): { command: AgentSlashCommand; rawCommandToken: string; args: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) return null;
  const match = trimmed.match(/^\/([a-z0-9_.:-]+)(?:\s+([\s\S]*))?$/i);
  if (!match) return null;
  const token = match[1].toLowerCase();
  const args = (match[2] ?? '').trim();
  const found = commands.find(
    (c) => c.name.toLowerCase() === token || c.aliases.some((a) => a.toLowerCase() === token)
  );
  if (!found) return null;
  return { command: found, rawCommandToken: match[1], args };
}

export function resolveAgentSlashCommand(
  agentId: AgentId,
  rawInput: string
): { command: AgentSlashCommand; rawCommandToken: string; args: string } | null {
  return resolveSlashCommandFromList(getSlashCommandsForAgent(agentId), rawInput);
}
