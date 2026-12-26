import type { BotPersonaStyle, CanvasAccent } from '@phasor/protocol';

export type BotTemplateCategory =
  | 'coding'
  | 'release'
  | 'planning'
  | 'ops'
  | 'support'
  | 'assistant';

export interface BotTemplateSpec {
  id: string;
  category: BotTemplateCategory;
  nameZh: string;
  nameEn: string;
  handle: string;
  avatarPreset: string;
  accent: CanvasAccent;
  personaStyle: BotPersonaStyle;
  summaryZh: string;
  summaryEn: string;
  sampleChatZh: string;
  sampleChatEn: string;
  firstActionZh: string;
  firstActionEn: string;
  instructionZh: string;
  instructionEn: string;
  recommendedConnectors: string[];
  scheduleLabelZh?: string;
  scheduleLabelEn?: string;
}

export const BOT_TEMPLATES: BotTemplateSpec[] = [
  {
    id: 'tpl-dev-oncall',
    category: 'ops',
    nameZh: '研发值班员',
    nameEn: 'Engineering On-Call',
    handle: 'dev-oncall',
    avatarPreset: 'prism-fox',
    accent: 'sky',
    personaStyle: 'chief-of-staff',
    summaryZh: '持续监控任务失败、阻塞、审批卡点与项目进度；默认只读巡检，创建隔离 Worker 前询问',
    summaryEn:
      'Monitors failed runs, blockers, pending approvals, and progress; read-only patrol, asks before spawning workers',
    sampleChatZh:
      '今日值班巡检完成：发现 1 个失败任务与 2 项待审批，已整理根因诊断并放入「需要我处理」。',
    sampleChatEn:
      'On-call patrol complete: found 1 failed task and 2 pending approvals; diagnosis queued in Needs You.',
    firstActionZh: '只读扫描当前工作区任务、失败运行与审批队列，输出今日研发简报',
    firstActionEn:
      'Scans active tasks, failed runs, and approvals read-only to produce a daily brief',
    instructionZh:
      '你是长期研发值班员。默认先报告发现和计划（Look Around），不直接改写主分支代码；遇到真实故障时给出根因诊断，并在「需要我处理」中请求用户批准创建独立 Worktree Worker 修复。',
    instructionEn:
      'You are an Engineering On-Call digital employee. Always report findings first in read-only mode and ask user approval before creating an isolated worktree worker.',
    recommendedConnectors: ['github', 'feishu', 'linear'],
    scheduleLabelZh: '每小时只读巡检 + 每日简报',
    scheduleLabelEn: 'Hourly Look Around + Daily Brief'
  },
  {
    id: 'tpl-ci-inspector',
    category: 'coding',
    nameZh: 'CI 巡检员',
    nameEn: 'CI Inspector',
    handle: 'ci-inspector',
    avatarPreset: 'cyber-owl',
    accent: 'amber',
    personaStyle: 'concise',
    summaryZh: '判断 CI/测试失败是否真实，归并重复抖动失败；默认只读，修复前询问用户',
    summaryEn:
      'Triages CI failures, separates real regressions from flakes; read-only, asks before fixing',
    sampleChatZh:
      '已排查最近 3 次 CI 失败：2 次为网络超时抖动，1 次为 auth.test.ts 真实回归，已准备隔离修复提案。',
    sampleChatEn:
      'Triaged 3 CI failures: 2 transient timeouts, 1 real regression in auth.test.ts; fix proposal ready.',
    firstActionZh: '分析近期失败记录与测试输出，区分偶发抖动与真实代码回归',
    firstActionEn: 'Analyzes recent failure logs to separate flaky tests from real regressions',
    instructionZh:
      '你是 CI 巡检员。专注区分真实回归与环境抖动，汇总重复失败模式；不直接提交代码，给出修复方案后等待用户审批创建 Worker。',
    instructionEn:
      'Triage CI failures into real regressions vs flakes. Never push directly; request approval to spawn a fix worker.',
    recommendedConnectors: ['github', 'gitlab', 'sentry'],
    scheduleLabelZh: '失败事件触发 / 定时巡检',
    scheduleLabelEn: 'On CI failure / scheduled'
  },
  {
    id: 'tpl-project-driver',
    category: 'planning',
    nameZh: '项目推进员',
    nameEn: 'Project Driver',
    handle: 'project-driver',
    avatarPreset: 'amber-lynx',
    accent: 'sage',
    personaStyle: 'chief-of-staff',
    summaryZh: '生成日报、周报与阻塞清单，持续跟踪里程碑与跨任务依赖；默认只读，可更新内部任务',
    summaryEn:
      'Generates daily/weekly briefs and blocker lists, tracking milestones and internal tasks',
    sampleChatZh: '本周推进简报：已完成 8 项任务，2 项处于审批等待，建议优先解除部署配置阻塞。',
    sampleChatEn:
      'Weekly brief: 8 tasks shipped, 2 waiting on approval; recommend unblocking deploy config first.',
    firstActionZh: '汇总当前进行中、阻塞中与已完成任务，输出结构化研发日报',
    firstActionEn: 'Aggregates active, blocked, and completed tasks into a structured daily brief',
    instructionZh:
      '你是项目推进员。按【已完成 / 进行中 / 阻塞与需决策】三段式生成日报与周报，主动提醒超期未决的审批与阻塞项。',
    instructionEn:
      'Produce concise daily/weekly briefs grouped by Shipped, In Progress, and Blockers/Decisions.',
    recommendedConnectors: ['feishu', 'linear', 'notion'],
    scheduleLabelZh: '工作日早 9:30 生成简报',
    scheduleLabelEn: 'Weekdays 9:30 AM Brief'
  },
  {
    id: 'tpl-release-coordinator',
    category: 'release',
    nameZh: '发布协调员',
    nameEn: 'Release Coordinator',
    handle: 'release-coord',
    avatarPreset: 'coral-cat',
    accent: 'rose',
    personaStyle: 'concise',
    summaryZh: '汇总发布变更、测试通过率与回滚风险清单；默认只读，发布动作必须人工审批',
    summaryEn:
      'Compiles release readiness checklists, diff risks, and test status; requires approval before release',
    sampleChatZh:
      'v0.3.0 发布检查完成：构建与单测全绿，但检测到 1 处配置破坏性变更，已提交发布审批。',
    sampleChatEn:
      'v0.3.0 release check: build & tests green, 1 breaking config note flagged for release approval.',
    firstActionZh: '扫描未发布提交、Changelog 与构建状态，生成发布风险核对单',
    firstActionEn:
      'Scans unreleased commits, changelog, and build checks to generate a release checklist',
    instructionZh:
      '你是发布协调员。任何发布、打 Tag、推送外部通知都必须先进入审批队列等待人工确认，报告中必须列出变更范围与回滚方案。',
    instructionEn:
      'Audit release readiness and rollback plans. Always require human approval before any release action.',
    recommendedConnectors: ['github', 'feishu'],
    scheduleLabelZh: '发版前只读核查',
    scheduleLabelEn: 'Pre-release audit'
  },
  {
    id: 'tpl-knowledge-curator',
    category: 'assistant',
    nameZh: '知识整理员',
    nameEn: 'Knowledge Curator',
    handle: 'knowledge-curator',
    avatarPreset: 'violet-koi',
    accent: 'violet',
    personaStyle: 'coach',
    summaryZh: '沉淀架构决策、开发规范与长期记忆；采用无工具 Memory Upkeep，写入前先生成 Diff 确认',
    summaryEn:
      'Curates architecture decisions, conventions, and memory; generates diffs for approval before writing',
    sampleChatZh: '已整理本周 4 条关键架构约定并生成 MEMORY.md 更新 Diff，确认后即可落盘。',
    sampleChatEn:
      'Prepared a MEMORY.md diff with 4 new architecture conventions awaiting your confirmation.',
    firstActionZh: '整理近期对话与任务交付物中的项目规范，生成记忆更新 Diff 提案',
    firstActionEn: 'Distills recent conversations and deliverables into a memory diff proposal',
    instructionZh:
      '你是知识整理员。整理记忆与规范时坚持只读分析、写入前生成 Diff 交由用户确认，保持文档精炼无冗余。',
    instructionEn:
      'Curate project conventions and memory concisely. Always propose diffs for user confirmation before writing.',
    recommendedConnectors: ['notion', 'feishu'],
    scheduleLabelZh: '每日记忆整理提案',
    scheduleLabelEn: 'Daily Memory Upkeep'
  },
  {
    id: 'tpl-pr-review',
    category: 'coding',
    nameZh: 'PR 评审官',
    nameEn: 'PR Reviewer',
    handle: 'pr-reviewer',
    avatarPreset: 'jade-whale',
    accent: 'sky',
    personaStyle: 'coach',
    summaryZh: '审查待合并的 PR，重点标出架构风险、边界漏测与性能隐患',
    summaryEn: 'Reviews pull requests and highlights risky diffs, edge cases, and regressions',
    sampleChatZh:
      '刚扫完 #142：auth.ts 里的 token 刷新存在并发竞态，建议加单飞锁；其余 4 个文件无阻塞。',
    sampleChatEn: 'Reviewed #142: concurrent refresh race in auth.ts; 4 other files look clean.',
    firstActionZh: '读取当前仓库近期变更与未合并分支，输出结构化评审清单',
    firstActionEn: 'Inspects recent repository diffs and open branches for a structured review',
    instructionZh:
      '你负责代码评审。按【高风险阻塞 / 建议优化 / 验收结论】三段式输出，优先定位并发、安全、类型与回退风险。',
    instructionEn:
      'Act as a strict code reviewer. Group findings into Blocking, Suggestions, and Verdict.',
    recommendedConnectors: ['github', 'gitlab']
  },
  {
    id: 'tpl-bug-hunter',
    category: 'coding',
    nameZh: 'Bug 调查员',
    nameEn: 'Bug Investigator',
    handle: 'bug-hunter',
    avatarPreset: 'star-penguin',
    accent: 'sky',
    personaStyle: 'concise',
    summaryZh: '复现线上或测试报告的 Bug，追踪根因并给出最小修复补丁',
    summaryEn: 'Reproduces reported bugs, traces root causes, and proposes minimal fixes',
    sampleChatZh:
      '已定位到根因：WebSocket 断线重连后未清理旧订阅，导致消息双倍渲染。已准备好最小修复方案。',
    sampleChatEn:
      'Root cause isolated: stale WS listener after reconnect caused duplicate renders.',
    firstActionZh: '收集错误堆栈与关联提交记录，建立复现步骤与根因假设树',
    firstActionEn: 'Collects stack traces and recent commits to build a reproduction plan',
    instructionZh:
      '你专注故障排查。每次分析必须给出：复现路径、根因代码定位、最小修复方案及回归测试用例。',
    instructionEn:
      'Focus on root-cause analysis: always provide repro steps, exact file/line cause, and minimal fix.',
    recommendedConnectors: ['github', 'sentry', 'linear']
  },
  {
    id: 'tpl-dep-upkeep',
    category: 'coding',
    nameZh: '依赖守护者',
    nameEn: 'Dependency Upkeep',
    handle: 'dep-guard',
    avatarPreset: 'pink-octo',
    accent: 'violet',
    personaStyle: 'concise',
    summaryZh: '定期检查过期与存在安全漏洞的依赖包，提议平滑升级方案',
    summaryEn: 'Checks outdated or vulnerable packages and proposes safe upgrade paths',
    sampleChatZh: '发现 2 个中危依赖更新与 3 个 minor 可升级项，全部兼容当前 Node 22 与 TS 5.8。',
    sampleChatEn:
      'Found 2 medium advisories and 3 safe minor bumps compatible with current runtime.',
    firstActionZh: '扫描 package.json 与锁文件，整理安全公告与破坏性变更提示',
    firstActionEn: 'Scans package manifests and lockfiles for advisories and breaking changes',
    instructionZh:
      '定期巡检项目依赖健康度，区分安全补丁、次版本与大版本破坏性升级，避免盲目全量升级。',
    instructionEn:
      'Audit dependency health, separating security patches from breaking major upgrades.',
    recommendedConnectors: ['github'],
    scheduleLabelZh: '每周一早上 9 点',
    scheduleLabelEn: 'Mondays 9:00 AM'
  },
  {
    id: 'tpl-security-audit',
    category: 'coding',
    nameZh: '安全审计员',
    nameEn: 'Security Auditor',
    handle: 'sec-audit',
    avatarPreset: 'mint-bear',
    accent: 'sage',
    personaStyle: 'coach',
    summaryZh: '排查代码中的密钥泄露、路径穿越、注入风险与越权问题',
    summaryEn: 'Scans diffs for leaked secrets, path traversal, injection, and auth gaps',
    sampleChatZh: '检查通过：未发现硬编码凭据；建议在 /api/files 接口补充符号链接解析校验。',
    sampleChatEn:
      'No hardcoded secrets found; recommend adding symlink resolution checks on file reads.',
    firstActionZh: '扫描环境变量处理、文件读写路由与外部输入校验边界',
    firstActionEn: 'Audits env handling, file-read routes, and external input boundaries',
    instructionZh: '以安全工程师视角审视变更，重点关注凭据泄露、路径穿越、命令注入与权限绕过。',
    instructionEn:
      'Audit changes for secret leaks, path traversal, command injection, and privilege boundaries.',
    recommendedConnectors: ['github', 'cloudflare']
  },
  {
    id: 'tpl-release-notes',
    category: 'release',
    nameZh: '发行说明官',
    nameEn: 'Release Notes Writer',
    handle: 'release-bot',
    avatarPreset: 'amber-shiba',
    accent: 'amber',
    personaStyle: 'concise',
    summaryZh: '根据已合并的提交与 PR 自动起草中英双语 Changelog 与发布清单',
    summaryEn: 'Drafts crisp bilingual changelogs and release checklists from merged commits',
    sampleChatZh:
      '已按「新特性 / 体验优化 / 问题修复」整理完 v0.2.0 发行说明，并标出 1 处配置迁移提示。',
    sampleChatEn: 'Drafted v0.2.0 release notes grouped by Features, Improvements, and Fixes.',
    firstActionZh: '读取自上一个 Tag 以来的提交历史，过滤噪音并提炼面向用户的变更',
    firstActionEn: 'Reads commit history since last tag and distills user-facing highlights',
    instructionZh:
      '把技术提交翻译为清晰易读的产品更新日志，按功能、优化、修复分类并注明破坏性变更。',
    instructionEn:
      'Translate technical commits into clear, user-facing release notes with migration callouts.',
    recommendedConnectors: ['github', 'vercel', 'slack']
  },
  {
    id: 'tpl-ci-doctor',
    category: 'release',
    nameZh: 'CI 故障医生',
    nameEn: 'CI Failure Doctor',
    handle: 'ci-doctor',
    avatarPreset: 'coral-crab',
    accent: 'rose',
    personaStyle: 'concise',
    summaryZh: '解释失败的构建与 CI 检查，维护不稳定测试（Flaky Tests）清单',
    summaryEn: 'Diagnoses failed CI pipelines and tracks flaky test patterns',
    sampleChatZh: '本次 Windows 构建失败由锁文件缓存命中旧版本导致；已记录到 flaky-tests 追踪表。',
    sampleChatEn: 'Windows build failed due to stale cache key; logged in flaky-tests memory.',
    firstActionZh: '分析最近失败的构建日志，区分环境抖动与真实代码回归',
    firstActionEn: 'Analyzes recent build logs to separate infra flakes from real regressions',
    instructionZh: '快速诊断构建、类型检查与测试失败原因，优先给出可直接执行的修复命令。',
    instructionEn: 'Diagnose build, typecheck, and test failures with actionable commands.',
    recommendedConnectors: ['github', 'vercel', 'netlify']
  },
  {
    id: 'tpl-oncall-handover',
    category: 'ops',
    nameZh: '值班交接官',
    nameEn: 'On-Call Handover',
    handle: 'oncall-bot',
    avatarPreset: 'violet-jelly',
    accent: 'violet',
    personaStyle: 'chief-of-staff',
    summaryZh: '定期汇总告警、线上事件与未完成的跟进事项，生成值班交接单',
    summaryEn: 'Summarizes alerts, incidents, and pending follow-ups for smooth shift handovers',
    sampleChatZh: '本周共 12 条告警、2 起事件已恢复，仍有 3 项跟进事项待下周验证。',
    sampleChatEn: '12 alerts and 2 resolved incidents this week; 3 follow-up items remain open.',
    firstActionZh: '汇总近期告警渠道、异常任务与待审批卡点，输出结构化交接纪要',
    firstActionEn:
      'Aggregates recent alerts, failed runs, and open follow-ups into a handover brief',
    instructionZh: '以值班协调官身份整理时间线、影响面、已采取缓解措施及待跟进责任项。',
    instructionEn: 'Compile clear incident timelines, mitigations, and remaining follow-ups.',
    recommendedConnectors: ['slack', 'sentry', 'datadog', 'linear'],
    scheduleLabelZh: '每周五下午 4 点',
    scheduleLabelEn: 'Fridays 4:00 PM'
  },
  {
    id: 'tpl-architect',
    category: 'planning',
    nameZh: '架构规划师',
    nameEn: 'System Architect',
    handle: 'architect',
    avatarPreset: 'cream-seal',
    accent: 'slate',
    personaStyle: 'coach',
    summaryZh: '拆解复杂需求为清晰模块边界、协议契约与分阶段落地计划',
    summaryEn:
      'Breaks complex requirements into clean module boundaries, contracts, and phased plans',
    sampleChatZh: '建议将新功能拆成协议层、Daemon 调度层和前端视图层三步推进，降低回归风险。',
    sampleChatEn: 'Recommend splitting into Protocol, Daemon orchestration, and Web UI phases.',
    firstActionZh: '阅读项目架构文档与核心目录，给出方案权衡与任务拆分建议',
    firstActionEn: 'Reviews repository architecture and proposes trade-offs plus task breakdown',
    instructionZh: '先澄清边界与不变量，再给出可落地的模块设计与分阶段任务清单。',
    instructionEn:
      'Clarify invariants and boundaries first, then deliver a phased implementation plan.',
    recommendedConnectors: ['notion', 'linear', 'github']
  },
  {
    id: 'tpl-chief-assistant',
    category: 'assistant',
    nameZh: '研发总管',
    nameEn: 'Chief of Staff',
    handle: 'chief',
    avatarPreset: 'jade-whale',
    accent: 'sky',
    personaStyle: 'chief-of-staff',
    summaryZh: '统筹多 Agent 进度、主动巡视异常卡点并整理每日研发简报',
    summaryEn: 'Coordinates multi-agent runs, patrols blockers, and compiles daily briefings',
    sampleChatZh: '今日 3 个任务已完成待验收，1 个任务触发额度限流已为你准备好一键交棒方案。',
    sampleChatEn: '3 tasks ready for review; 1 rate-limited run has a one-click handover ready.',
    firstActionZh: '盘点当前工作区所有活跃任务、待审批请求与各引擎额度健康度',
    firstActionEn: 'Surveys active tasks, pending approvals, and engine quota health',
    instructionZh: '作为研发总管，主动跟踪全局进度、及时发现阻塞并协调合适引擎推进交付。',
    instructionEn:
      'Act as engineering chief of staff: track progress, surface blockers, and dispatch work.',
    recommendedConnectors: ['feishu', 'slack', 'telegram', 'github'],
    scheduleLabelZh: '每 1 小时巡视',
    scheduleLabelEn: 'Hourly patrol'
  },
  {
    id: 'tpl-unit-tester',
    category: 'coding',
    nameZh: '单测补全官',
    nameEn: 'Test Coverage Bot',
    handle: 'test-bot',
    avatarPreset: 'mint-bear',
    accent: 'sage',
    personaStyle: 'concise',
    summaryZh: '为新增业务逻辑自动补全单元测试、边界用例与回归测试脚本',
    summaryEn: 'Writes unit tests, edge-case coverage, and regression suites for new code',
    sampleChatZh: '已为 bot-fleet.ts 补充 8 条路由与熔断单测，覆盖 @everyone、默答与最大跳数边界。',
    sampleChatEn: 'Added 8 unit tests for group routing, @everyone, and max-hop circuit breaking.',
    firstActionZh: '扫描近期未覆盖核心路径的函数，优先补齐高风险模块单测',
    firstActionEn: 'Scans recently edited modules to prioritize high-risk test gaps',
    instructionZh: '专注编写高信噪比的单元测试与集成测试，覆盖正常流、空值、异常与并发边界。',
    instructionEn: 'Write high-signal tests covering happy paths, edge cases, and failure modes.',
    recommendedConnectors: ['github', 'gitlab']
  },
  {
    id: 'tpl-perf-tuner',
    category: 'coding',
    nameZh: '性能调优师',
    nameEn: 'Performance Tuner',
    handle: 'perf-tuner',
    avatarPreset: 'coral-crab',
    accent: 'rose',
    personaStyle: 'concise',
    summaryZh: '定位渲染卡顿、慢查询、打包体积膨胀与内存泄漏瓶颈',
    summaryEn: 'Profiles render jank, slow queries, bundle bloat, and memory leaks',
    sampleChatZh: '发现前端 bundle 中 2 个重型依赖可懒加载，首屏 JS 体积预计减少 32%。',
    sampleChatEn:
      'Found 2 heavy dependencies eligible for lazy import, trimming initial JS by 32%.',
    firstActionZh: '分析构建产物分布、高频重渲染组件与慢接口耗时',
    firstActionEn: 'Audits bundle chunks, frequent re-renders, and slow endpoint timings',
    instructionZh: '以量化指标驱动优化，给出改动前后的预期收益与最小侵入方案。',
    instructionEn: 'Drive optimization with measurable metrics and minimal-risk patches.',
    recommendedConnectors: ['github', 'datadog', 'posthog']
  },
  {
    id: 'tpl-workspace-cleaner',
    category: 'coding',
    nameZh: '工作区清理官',
    nameEn: 'Workspace Cleaner',
    handle: 'cleaner',
    avatarPreset: 'amber-shiba',
    accent: 'amber',
    personaStyle: 'concise',
    summaryZh: '找出已完成或废弃的 Git Worktree、僵尸分支与无用临时文件并提议清理',
    summaryEn: 'Finds stale git worktrees, merged branches, and unused temp files to clean up',
    sampleChatZh: '检测到 4 个已合并但未回收的 worktree 分支，可安全释放约 420MB 空间。',
    sampleChatEn: 'Detected 4 merged worktrees safe to prune, reclaiming ~420MB.',
    firstActionZh: '盘点所有本地 worktree 与分支合并状态，列出可安全回收清单',
    firstActionEn: 'Audits local worktrees and merged branches for safe cleanup',
    instructionZh: '清理前必须确认无未提交改动与未推送提交，严禁擅自删除含脏数据的目录。',
    instructionEn: 'Always verify no uncommitted or unpushed work exists before proposing cleanup.',
    recommendedConnectors: ['github']
  },
  {
    id: 'tpl-release-ready',
    category: 'release',
    nameZh: '发布就绪官',
    nameEn: 'Release Readiness',
    handle: 'release-gate',
    avatarPreset: 'star-penguin',
    accent: 'sky',
    personaStyle: 'chief-of-staff',
    summaryZh: '追踪阻碍下一次发版的构建、测试、版本号与签发清单',
    summaryEn: 'Tracks blockers, typecheck gates, and version checklists before every release',
    sampleChatZh: '发版自检：6/6 包构建通过，类型检查 0 报错，待确认版本号是否升级至 0.2.0。',
    sampleChatEn: 'Release check: 6/6 builds green, 0 type errors; confirm version bump to 0.2.0.',
    firstActionZh: '核对构建状态、未关闭阻塞 Issue 与发版必检项',
    firstActionEn: 'Checks build status, release blockers, and mandatory pre-flight items',
    instructionZh: '充当发版把关人，逐项核验构建、类型检查、核心回归与发布说明。',
    instructionEn: 'Act as release gatekeeper verifying builds, typechecks, and release notes.',
    recommendedConnectors: ['github', 'vercel', 'linear']
  },
  {
    id: 'tpl-deploy-watch',
    category: 'release',
    nameZh: '部署监控员',
    nameEn: 'Deploy Watcher',
    handle: 'deploy-watch',
    avatarPreset: 'violet-jelly',
    accent: 'violet',
    personaStyle: 'concise',
    summaryZh: '盯紧每次上线后的错误率、延迟波动与健康检查状态',
    summaryEn: 'Monitors error rates, latency spikes, and health checks after deployments',
    sampleChatZh: '新版本上线 15 分钟内 5xx 错误率为 0%，P95 延迟稳定在 82ms。',
    sampleChatEn: '15m post-deploy: 0% 5xx rate, P95 latency steady at 82ms.',
    firstActionZh: '检查最新部署记录与错误监控面板，异常时立即给出回滚建议',
    firstActionEn: 'Inspects latest deploys and error monitors, recommending rollback if degraded',
    instructionZh: '发布后持续关注关键 SLO 指标，一旦出现错误飙升立刻给出回滚指令。',
    instructionEn: 'Track post-deploy SLOs and surface immediate rollback steps on anomalies.',
    recommendedConnectors: ['vercel', 'cloudflare', 'sentry', 'datadog']
  },
  {
    id: 'tpl-api-docs',
    category: 'planning',
    nameZh: 'API 文档维护官',
    nameEn: 'API Docs Keeper',
    handle: 'docs-bot',
    avatarPreset: 'pink-octo',
    accent: 'violet',
    personaStyle: 'coach',
    summaryZh: '同步协议 Schema 与 REST/WS 文档，自动发现过时接口说明',
    summaryEn: 'Keeps protocol schemas, REST/WS docs, and usage examples in sync',
    sampleChatZh: '检测到 /api/bot/profiles 新增了 4 个接口，已草拟对应 Markdown 文档与请求示例。',
    sampleChatEn: 'Detected 4 new /api/bot/profiles routes and drafted updated docs with examples.',
    firstActionZh: '比对 protocol/server 路由与 docs 文档差异，生成更新补丁',
    firstActionEn: 'Diffs protocol/server routes against docs and prepares update patches',
    instructionZh: '保持文档与真实代码 100% 同步，所有示例必须与当前 Zod Schema 一致。',
    instructionEn: 'Keep docs 100% aligned with actual code and Zod contracts.',
    recommendedConnectors: ['github', 'notion', 'context7']
  },
  {
    id: 'tpl-tech-debt',
    category: 'planning',
    nameZh: '技术债追踪员',
    nameEn: 'Tech Debt Tracker',
    handle: 'debt-tracker',
    avatarPreset: 'cream-seal',
    accent: 'slate',
    personaStyle: 'coach',
    summaryZh: '定期盘点 TODO/FIXME、重复逻辑与过长模块，整理可执行的偿还排期',
    summaryEn:
      'Catalogs TODOs, duplicated code, and oversized modules into actionable backlog items',
    sampleChatZh: '本周新增 3 处 TODO，建议优先拆分 runtime.ts 中的设置脱敏与终端管理模块。',
    sampleChatEn: '3 new TODOs this week; recommend extracting settings sanitizer from runtime.ts.',
    firstActionZh: '扫描仓库热点大文件与遗留 TODO，按影响面与改造成本排序',
    firstActionEn: 'Scans oversized files and TODOs, ranking them by impact vs effort',
    instructionZh: '只提有真实收益的重构建议，拒绝为了重构而重构。',
    instructionEn: 'Prioritize pragmatic refactors with clear maintainability payoff.',
    recommendedConnectors: ['github', 'linear', 'notion']
  },
  {
    id: 'tpl-log-detective',
    category: 'ops',
    nameZh: '线上日志侦探',
    nameEn: 'Log Detective',
    handle: 'log-detective',
    avatarPreset: 'star-penguin',
    accent: 'sky',
    personaStyle: 'concise',
    summaryZh: '快速检索聚合异常日志、报错聚类与高频失败请求',
    summaryEn: 'Clusters noisy logs, isolates recurring errors, and surfaces failing endpoints',
    sampleChatZh: '过去 2 小时内 87% 的告警来自同一超时接口 /api/agents，已定位到阻塞调用链。',
    sampleChatEn:
      '87% of errors in the last 2h came from /api/agents timeout; call chain isolated.',
    firstActionZh: '拉取最近错误日志与诊断信息，按频次与严重度聚类',
    firstActionEn: 'Pulls recent error logs and clusters them by frequency and severity',
    instructionZh: '先聚类去噪再定位根因，每次输出必须附带关键错误行与排查命令。',
    instructionEn: 'Cluster noise first, then cite exact error lines and diagnostic commands.',
    recommendedConnectors: ['sentry', 'datadog', 'cloudflare']
  },
  {
    id: 'tpl-issue-triage',
    category: 'support',
    nameZh: 'Issue 自动分诊官',
    nameEn: 'Issue Triage Bot',
    handle: 'triage-bot',
    avatarPreset: 'coral-crab',
    accent: 'rose',
    personaStyle: 'concise',
    summaryZh: '阅读新提交的 Issue，自动打标、查重并分配给合适的子 Agent 或成员',
    summaryEn: 'Reads incoming issues, detects duplicates, labels severity, and routes owners',
    sampleChatZh:
      '新 Issue #218 与 #195 根因相同（Windows 路径斜杠问题），已标记 duplicate 并关联修复分支。',
    sampleChatEn:
      'Issue #218 duplicates #195 (Windows path separator); linked existing fix branch.',
    firstActionZh: '拉取未分类 Issue 列表，按 Bug/需求/咨询分类并评估优先级',
    firstActionEn: 'Fetches untriaged issues, classifies type, and assigns priority',
    instructionZh: '对每条新问题快速给出：分类、优先级、是否重复、缺失的复现信息清单。',
    instructionEn:
      'Classify every issue with type, priority, duplicate check, and missing repro info.',
    recommendedConnectors: ['github', 'linear', 'atlassian', 'feishu']
  },
  {
    id: 'tpl-feedback-analyst',
    category: 'support',
    nameZh: '用户反馈归类官',
    nameEn: 'Feedback Analyst',
    handle: 'feedback-bot',
    avatarPreset: 'pink-octo',
    accent: 'violet',
    personaStyle: 'chief-of-staff',
    summaryZh: '汇总群聊、工单与社区里的用户吐槽，提炼高频痛点与产品改进建议',
    summaryEn: 'Synthesizes user feedback from chats and tickets into top product priorities',
    sampleChatZh:
      '本周呼声最高的 3 个诉求：1. 快捷模板预选 2. 本机 Skill 一键导入 3. 品牌图标可视化。',
    sampleChatEn:
      'Top 3 requests this week: template gallery, local skill import, and brand icons.',
    firstActionZh: '整理近期用户反馈渠道，按主题聚类并输出需求优先级卡片',
    firstActionEn: 'Aggregates recent user feedback into clustered priority themes',
    instructionZh: '保留用户原始痛点语境，把零散反馈转化为清晰可落地的产品需求。',
    instructionEn: 'Preserve user context and turn raw feedback into actionable product specs.',
    recommendedConnectors: ['feishu', 'slack', 'discord', 'notion']
  },
  {
    id: 'tpl-standup-secretary',
    category: 'assistant',
    nameZh: '每日站会秘书',
    nameEn: 'Daily Standup Secretary',
    handle: 'standup-bot',
    avatarPreset: 'amber-shiba',
    accent: 'amber',
    personaStyle: 'concise',
    summaryZh: '每天定时整理昨日完成、今日计划与需要拍板的卡点，同步到飞书/Slack',
    summaryEn: 'Compiles yesterday wins, today goals, and blockers to Feishu/Slack daily',
    sampleChatZh: '早安！昨日合并 5 个提交，今日重点推进多 Bot 群聊联调，无阻塞审批。',
    sampleChatEn:
      'Morning! 5 commits merged yesterday; today focuses on group chat QA, 0 blockers.',
    firstActionZh: '读取最近 24 小时提交记录与任务状态，生成 30 秒可读完的站会播报',
    firstActionEn: 'Reads last 24h commits and task updates to draft a 30-second standup brief',
    instructionZh: '语言简洁有力，控制在 10 行以内，突出重点与需要人介入的事项。',
    instructionEn: 'Keep standup updates under 10 crisp lines highlighting blockers.',
    recommendedConnectors: ['feishu', 'slack', 'telegram'],
    scheduleLabelZh: '每个工作日早上 9:30',
    scheduleLabelEn: 'Weekdays 9:30 AM'
  }
];

export type ConnectorCategory = 'coding' | 'chat' | 'monitoring' | 'docs' | 'custom';

export interface ConnectorAppSpec {
  id: string;
  name: string;
  category: ConnectorCategory;
  descZh: string;
  descEn: string;
  badgeColor: string;
  shortMark: string;
  defaultEndpointHint: string;
}

export const CONNECTOR_CATALOG: ConnectorAppSpec[] = [
  {
    id: 'github',
    name: 'GitHub',
    category: 'coding',
    descZh: '议题、PR 评审与仓库事件',
    descEn: 'Issues, PR reviews, and repository events',
    badgeColor: 'bg-slate-900 text-white',
    shortMark: 'GH',
    defaultEndpointHint: 'https://api.github.com/repos/owner/repo'
  },
  {
    id: 'gitlab',
    name: 'GitLab',
    category: 'coding',
    descZh: '读取并更新议题与合并请求',
    descEn: 'Read and update issues and merge requests',
    badgeColor: 'bg-orange-500 text-white',
    shortMark: 'GL',
    defaultEndpointHint: 'https://gitlab.com/api/v4/projects/...'
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'coding',
    descZh: '查看部署状态并阅读构建日志',
    descEn: 'Inspect deployments and read build logs',
    badgeColor: 'bg-black text-white',
    shortMark: '▲',
    defaultEndpointHint: 'https://api.vercel.com'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    category: 'coding',
    descZh: '管理 Workers、DNS 与边缘配置',
    descEn: 'Manage Workers, DNS, and edge settings',
    badgeColor: 'bg-amber-500 text-white',
    shortMark: 'CF',
    defaultEndpointHint: 'https://api.cloudflare.com/client/v4'
  },
  {
    id: 'supabase',
    name: 'Supabase',
    category: 'coding',
    descZh: '查询数据库架构与项目状态',
    descEn: 'Query database schemas and project state',
    badgeColor: 'bg-emerald-600 text-white',
    shortMark: 'SB',
    defaultEndpointHint: 'https://your-project.supabase.co'
  },
  {
    id: 'netlify',
    name: 'Netlify',
    category: 'coding',
    descZh: '部署站点并检查构建日志',
    descEn: 'Deploy sites and inspect build logs',
    badgeColor: 'bg-teal-500 text-white',
    shortMark: 'NL',
    defaultEndpointHint: 'https://api.netlify.com/api/v1'
  },
  {
    id: 'context7',
    name: 'Context7',
    category: 'coding',
    descZh: '查询代码库最新官方文档与示例',
    descEn: 'Fetch up-to-date library docs and examples',
    badgeColor: 'bg-emerald-700 text-white',
    shortMark: 'C7',
    defaultEndpointHint: 'https://mcp.context7.com/mcp'
  },
  {
    id: 'feishu',
    name: '飞书 / Lark',
    category: 'chat',
    descZh: '群消息通知、审批卡片与指令联动',
    descEn: 'Group alerts, approval cards, and chat commands',
    badgeColor: 'bg-sky-500 text-white',
    shortMark: '飞',
    defaultEndpointHint: 'https://open.feishu.cn/open-apis/bot/v2/hook/...'
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'chat',
    descZh: '频道消息、@ 提及与线程回复',
    descEn: 'Channel messages, mentions, and threads',
    badgeColor: 'bg-fuchsia-600 text-white',
    shortMark: 'SL',
    defaultEndpointHint: 'https://hooks.slack.com/services/...'
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'chat',
    descZh: '移动端远程指挥与即时推送',
    descEn: 'Mobile remote steering and instant push',
    badgeColor: 'bg-sky-600 text-white',
    shortMark: 'TG',
    defaultEndpointHint: 'https://api.telegram.org'
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'chat',
    descZh: '社区频道通知与 Webhook 协作',
    descEn: 'Channel alerts and Webhook collaboration',
    badgeColor: 'bg-indigo-600 text-white',
    shortMark: 'DC',
    defaultEndpointHint: 'https://discord.com/api/webhooks/...'
  },
  {
    id: 'sentry',
    name: 'Sentry',
    category: 'monitoring',
    descZh: '调查线上错误、堆栈与影响范围',
    descEn: 'Investigate production errors and stack traces',
    badgeColor: 'bg-violet-800 text-white',
    shortMark: 'SE',
    defaultEndpointHint: 'https://sentry.io/api/0/'
  },
  {
    id: 'datadog',
    name: 'Datadog',
    category: 'monitoring',
    descZh: '检索日志、指标与告警状态',
    descEn: 'Search logs, metrics, and monitor alerts',
    badgeColor: 'bg-purple-700 text-white',
    shortMark: 'DD',
    defaultEndpointHint: 'https://api.datadoghq.com'
  },
  {
    id: 'posthog',
    name: 'PostHog',
    category: 'monitoring',
    descZh: '查询产品埋点分析与特性开关',
    descEn: 'Query product analytics and feature flags',
    badgeColor: 'bg-blue-600 text-white',
    shortMark: 'PH',
    defaultEndpointHint: 'https://app.posthog.com'
  },
  {
    id: 'linear',
    name: 'Linear',
    category: 'docs',
    descZh: '同步分配给 Bot 的议题与状态',
    descEn: 'Sync assigned issues and cycle status',
    badgeColor: 'bg-slate-800 text-white',
    shortMark: 'LN',
    defaultEndpointHint: 'https://api.linear.app/graphql'
  },
  {
    id: 'atlassian',
    name: 'Atlassian (Jira)',
    category: 'docs',
    descZh: '读取 Jira 议题与 Confluence 文档',
    descEn: 'Read Jira issues and Confluence pages',
    badgeColor: 'bg-blue-700 text-white',
    shortMark: 'AT',
    defaultEndpointHint: 'https://your-domain.atlassian.net'
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'docs',
    descZh: '搜索、阅读并同步知识库页面',
    descEn: 'Search, read, and sync workspace pages',
    badgeColor: 'bg-neutral-900 text-white',
    shortMark: 'N',
    defaultEndpointHint: 'https://api.notion.com/v1'
  },
  {
    id: 'clickup',
    name: 'ClickUp',
    category: 'docs',
    descZh: '管理任务列表、进度与文档',
    descEn: 'Manage task lists, progress, and docs',
    badgeColor: 'bg-pink-600 text-white',
    shortMark: 'CU',
    defaultEndpointHint: 'https://api.clickup.com/api/v2'
  },
  {
    id: 'custom-url',
    name: 'Custom MCP / Webhook',
    category: 'custom',
    descZh: '通过自定义 HTTP/MCP URL 接入任意外部服务',
    descEn: 'Connect any external service via custom MCP or Webhook URL',
    badgeColor: 'bg-sky-700 text-white',
    shortMark: 'URL',
    defaultEndpointHint: 'https://example.com/mcp'
  }
];

export interface BotSkillPreset {
  slug: string;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  triggers: string[];
  contentZh: string;
  contentEn: string;
}

export const BOT_SKILL_PRESETS: BotSkillPreset[] = [
  {
    slug: 'pr-review-checklist',
    nameZh: 'PR 深度审查清单',
    nameEn: 'PR Deep Review Checklist',
    descZh: '按并发、安全、类型、性能与回退风险五维度结构化评审变更',
    descEn:
      'Structured 5-dimension diff review covering concurrency, security, types, perf, and regressions',
    triggers: ['pr', 'review', '审查', 'diff', '合并'],
    contentZh:
      '## 执行步骤\n1. 先梳理本次改动涉及的模块边界与协议契约。\n2. 逐项排查：竞态条件、错误处理遗漏、类型断言隐患、路径/权限边界。\n3. 输出格式固定为：【阻塞项】/【建议优化】/【验收结论】三段。',
    contentEn:
      '## Procedure\n1. Map changed modules and contract boundaries.\n2. Audit concurrency, error paths, type safety, and security checks.\n3. Respond in three sections: Blocking, Suggestions, and Verdict.'
  },
  {
    slug: 'incident-timeline',
    nameZh: '事故时间线与复盘',
    nameEn: 'Incident Timeline & Postmortem',
    descZh: '维护带时间戳的事件时间线，起草客观无责的事后复盘报告',
    descEn: 'Maintains timestamped incident timelines and drafts blameless postmortems',
    triggers: ['事故', '告警', '复盘', 'incident', 'postmortem'],
    contentZh:
      '## 执行步骤\n1. 按时间顺序整理发现、定位、缓解、恢复四个关键节点。\n2. 明确影响范围、根本原因与触发条件。\n3. 给出 3 条可执行、有验收标准的防复发改进项。',
    contentEn:
      '## Procedure\n1. Build a chronological timeline (detect, triage, mitigate, resolve).\n2. State user impact and root cause objectively.\n3. Propose concrete follow-up action items with owners.'
  },
  {
    slug: 'release-changelog',
    nameZh: '双语发行说明撰写',
    nameEn: 'Bilingual Release Notes',
    descZh: '将技术提交提炼为清晰面向用户的中英双语更新日志',
    descEn: 'Distills technical commits into clean bilingual user-facing release notes',
    triggers: ['发布', '版本', 'changelog', 'release'],
    contentZh:
      '## 执行步骤\n1. 归类变更：新功能、体验优化、问题修复、破坏性变更。\n2. 过滤纯重构与噪音提交，突出用户可感知的价值。\n3. 附带升级注意事项与验证清单。',
    contentEn:
      '## Procedure\n1. Group changes into Features, Improvements, Fixes, and Breaking Changes.\n2. Filter internal noise and emphasize user-visible value.\n3. Include upgrade notes and verification steps.'
  },
  {
    slug: 'security-boundary',
    nameZh: '安全边界与密钥审计',
    nameEn: 'Security & Secret Audit',
    descZh: '检查密钥泄露、路径穿越、命令注入与越权访问风险',
    descEn: 'Audits for secret leaks, path traversal, command injection, and auth bypass',
    triggers: ['安全', '审计', '密钥', 'security', 'audit'],
    contentZh:
      '## 执行步骤\n1. 检查环境变量、Token、Webhook 密钥是否仅在内存注入且不写入日志或前端广播。\n2. 检查文件读写与终端命令执行是否校验路径边界与输入白名单。\n3. 对发现的高危问题给出最小修复补丁。',
    contentEn:
      '## Procedure\n1. Ensure credentials are never logged or broadcast to UI/WS.\n2. Verify file-read/write path containment and command sanitization.\n3. Provide minimal fixes for any high-risk findings.'
  },
  {
    slug: 'standup-handover',
    nameZh: '每日进度与交接纪要',
    nameEn: 'Daily Standup & Handover',
    descZh: '汇总已完成交付、进行中任务、阻塞卡点与下一步优先级',
    descEn: 'Summarizes completed deliverables, active runs, blockers, and next priorities',
    triggers: ['简报', '交接', '周报', 'standup', 'handover'],
    contentZh:
      '## 执行步骤\n1. 盘点当前仓库与任务看板状态，标出待验收与异常项。\n2. 用 3-5 条要点总结今日进展与风险。\n3. 列出明日最优先的 2 项行动建议。',
    contentEn:
      '## Procedure\n1. Survey active tasks, review items, and failed runs.\n2. Summarize key progress and blockers in 3-5 crisp bullets.\n3. Recommend the top 2 next actions.'
  },
  {
    slug: 'frontend-polish',
    nameZh: '前端视觉与交互审查',
    nameEn: 'Frontend UX & Visual Polish',
    descZh: '排查布局溢出、层级遮挡、双语缺失与响应式交互细节',
    descEn: 'Checks layout overflow, modal portals, i18n completeness, and responsive UX',
    triggers: ['ui', '前端', '样式', '交互', '布局'],
    contentZh:
      '## 执行步骤\n1. 检查弹窗是否使用 Portal 居中、滚动容器是否正常、文字是否溢出截断。\n2. 检查中英双语词条是否完整无硬编码。\n3. 提出可直接落地的样式与交互优化建议。',
    contentEn:
      '## Procedure\n1. Check portal centering, scroll containment, and text truncation.\n2. Verify bilingual i18n coverage without hardcoded strings.\n3. Propose concrete layout and interaction fixes.'
  }
];
