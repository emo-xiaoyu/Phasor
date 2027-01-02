import type { AgentDetection, BotStateSnapshot, PhasorSettings, Run, Task } from '@phasor/protocol';

export const PHASOR_LINKS = {
  website: 'https://phasor.asia',
  github: 'https://github.com/emo-xiaoyu/Phasor',
  docs: 'https://phasor.asia/docs/',
  changelog: 'https://github.com/emo-xiaoyu/Phasor/releases',
  issues: 'https://github.com/emo-xiaoyu/Phasor/issues/new',
  mobileDownload: 'https://phasor.asia/#downloads',
  androidApk: 'https://github.com/emo-xiaoyu/Phasor/releases/latest',
  iosIpa: 'https://github.com/emo-xiaoyu/Phasor/releases/latest',
  iosAltStore: 'https://phasor.asia/altstore-source.json'
} as const;

export const ONBOARDING_COMPLETED_KEY = 'phasor_onboarding_completed_v1';
export const MILESTONE_FLAGS_KEY = 'phasor_milestone_flags_v1';

export type MilestoneId =
  | 'onboarding'
  | 'connect_engine'
  | 'first_session'
  | 'first_run'
  | 'multi_agent'
  | 'project_setup'
  | 'spatial_view'
  | 'personal_bot';

export interface MilestoneLocalFlags {
  onboardingCompleted?: boolean;
  visitedBoardOrCanvas?: boolean;
  openedInspector?: boolean;
}

export interface MilestoneItem {
  id: MilestoneId;
  completed: boolean;
}

export interface MilestoneSummary {
  items: MilestoneItem[];
  completedCount: number;
  totalCount: number;
  percent: number;
}

export function isOnboardingCompleted(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_COMPLETED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  try {
    window.localStorage.setItem(ONBOARDING_COMPLETED_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function readMilestoneFlags(): MilestoneLocalFlags {
  try {
    const raw = window.localStorage.getItem(MILESTONE_FLAGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as MilestoneLocalFlags;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function patchMilestoneFlags(patch: Partial<MilestoneLocalFlags>): MilestoneLocalFlags {
  const next: MilestoneLocalFlags = { ...readMilestoneFlags(), ...patch };
  try {
    window.localStorage.setItem(MILESTONE_FLAGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export interface ComputeMilestonesInput {
  agents: AgentDetection[];
  tasks: Task[];
  runsByTask: Record<string, Run[]>;
  canvasItemsCount: number;
  botState: Pick<BotStateSnapshot, 'status' | 'messages'>;
  settings: Pick<PhasorSettings, 'projects' | 'providers'>;
  flags?: MilestoneLocalFlags;
  onboardingCompleted?: boolean;
}

export function computeMilestones(input: ComputeMilestonesInput): MilestoneSummary {
  const flags = input.flags ?? {};
  const onboardingDone = Boolean(input.onboardingCompleted ?? flags.onboardingCompleted);

  const hasReadyEngine = input.agents.some(
    (a) => a.id !== 'simulator' && a.available && a.authStatus === 'ready'
  );
  const hasProvider = (input.settings.providers ?? []).some((p) => p.enabled !== false);
  const connectEngineDone = hasReadyEngine || hasProvider;

  const firstSessionDone = input.tasks.length > 0;

  const allRuns = Object.values(input.runsByTask).flat();
  const distinctAgentsUsed = new Set<string>();
  for (const r of allRuns) {
    if (r.agentId) distinctAgentsUsed.add(r.agentId);
  }
  for (const t of input.tasks) {
    if (t.activeAgentId) distinctAgentsUsed.add(t.activeAgentId);
  }
  const hasSubTopic = input.tasks.some((t) => Boolean(t.parentTaskId));
  const firstRunDone = allRuns.length > 0;
  const multiAgentDone = distinctAgentsUsed.size >= 2 || hasSubTopic;

  const projectSetupDone =
    (input.settings.projects ?? []).length > 0 ||
    input.tasks.some((t) => Boolean(t.repoPath && t.repoPath.trim().length > 0));

  const spatialViewDone =
    input.canvasItemsCount > 0 ||
    Boolean(flags.visitedBoardOrCanvas) ||
    Boolean(flags.openedInspector);

  const personalBotDone =
    Boolean(input.botState.status.enabled) || (input.botState.messages ?? []).length > 0;

  const items: MilestoneItem[] = [
    { id: 'onboarding', completed: onboardingDone },
    { id: 'connect_engine', completed: connectEngineDone },
    { id: 'first_session', completed: firstSessionDone },
    { id: 'first_run', completed: firstRunDone },
    { id: 'multi_agent', completed: multiAgentDone },
    { id: 'project_setup', completed: projectSetupDone },
    { id: 'spatial_view', completed: spatialViewDone },
    { id: 'personal_bot', completed: personalBotDone }
  ];

  const completedCount = items.filter((item) => item.completed).length;
  const totalCount = items.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    items,
    completedCount,
    totalCount,
    percent
  };
}
