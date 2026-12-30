import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AdapterNativeCommand,
  compactAntigravityConversation,
  detectAgents,
  disposeAcpSessionPool,
  getCachedAgents,
  inferModelContextWindowTokens,
  inferProviderModelSpec,
  parseTokenSpecCount
} from '@phasor/adapters';
import { listGitChangedFiles } from '@phasor/core';
import {
  type AgentId,
  type AgentSlashCommand,
  type DiscoveredSkill,
  type EventNode,
  type ExecuteSlashCommandInput,
  type ExecuteSlashCommandResult,
  getSlashCommandsForAgent,
  type QuotaProfile,
  type Run,
  resolveSlashCommandFromList,
  type StartRunInput,
  type Task,
  type UnifiedProvider,
  type UpdateTaskInput
} from '@phasor/protocol';

export function scanCustomCommandFiles(
  agentId: AgentId,
  worktreePath?: string | null
): AgentSlashCommand[] {
  const home = os.homedir();
  const dirs: string[] = [];
  if (agentId === 'claude') {
    dirs.push(path.join(home, '.claude', 'commands'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.claude', 'commands'));
  } else if (agentId === 'codex') {
    dirs.push(path.join(home, '.codex', 'prompts'));
  } else if (agentId === 'gemini') {
    dirs.push(path.join(home, '.gemini', 'commands'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.gemini', 'commands'));
  } else if (agentId === 'opencode') {
    dirs.push(path.join(home, '.config', 'opencode', 'command'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.opencode', 'command'));
  } else if (agentId === 'codebuddy') {
    dirs.push(path.join(home, '.codebuddy', 'commands'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.codebuddy', 'commands'));
  } else if (agentId === 'workbuddy') {
    dirs.push(path.join(home, '.workbuddy', 'commands'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.workbuddy', 'commands'));
  } else if (agentId === 'omp') {
    dirs.push(path.join(home, '.omp', 'agent', 'commands'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.omp', 'commands'));
  } else if (agentId === 'grok') {
    dirs.push(path.join(home, '.grok', 'commands'));
    if (worktreePath) dirs.push(path.join(worktreePath, '.grok', 'commands'));
  }

  const found: AgentSlashCommand[] = [];
  const seen = new Set<string>();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (ext !== '.md' && ext !== '.toml') continue;
      const slug = entry.name.slice(0, -ext.length).trim();
      if (!slug || seen.has(slug.toLowerCase())) continue;
      seen.add(slug.toLowerCase());
      let desc = '';
      try {
        const raw = fs.readFileSync(path.join(dir, entry.name), 'utf8').slice(0, 600);
        const fmDesc = raw.match(/^description\s*[:=]\s*["']?([^\r\n"']+)["']?/im);
        if (fmDesc?.[1]) {
          desc = fmDesc[1].trim();
        } else {
          const firstLine = raw
            .split(/\r?\n/)
            .map((l) => l.replace(/^#+\s*/, '').trim())
            .find((l) => l && !l.startsWith('---'));
          if (firstLine) desc = firstLine.slice(0, 120);
        }
      } catch {
        // Ignore unreadable custom command file
      }
      found.push({
        name: slug,
        aliases: [],
        category: 'workflow',
        execution: 'native',
        source: 'native',
        titleZh: slug,
        titleEn: slug,
        descZh: desc || `自定义原生命令 (/${slug})`,
        descEn: desc || `Custom native command (/${slug})`,
        argsHintZh: '[参数]',
        argsHintEn: '[args]',
        immediate: false
      });
    }
  }
  return found;
}

export function listMergedAgentSlashCommands(params: {
  agentId: AgentId;
  worktreePath?: string | null;
  dynamicNativeCommands: AdapterNativeCommand[];
  skills: DiscoveredSkill[];
}): AgentSlashCommand[] {
  const { agentId, worktreePath, dynamicNativeCommands, skills } = params;
  const base = getSlashCommandsForAgent(agentId);
  const merged: AgentSlashCommand[] = [...base];
  const seen = new Set<string>();
  for (const cmd of base) {
    seen.add(cmd.name.toLowerCase());
    for (const alias of cmd.aliases) {
      seen.add(alias.toLowerCase());
    }
  }

  for (const dyn of dynamicNativeCommands) {
    const key = dyn.name.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push({
      name: dyn.name,
      aliases: [],
      category: 'workflow',
      execution: 'native',
      source: 'native',
      titleZh: dyn.name,
      titleEn: dyn.name,
      descZh: dyn.description || `原生 ${agentId} 斜杠命令`,
      descEn: dyn.description || `Native ${agentId} slash command`,
      ...(dyn.inputHint ? { argsHintZh: dyn.inputHint, argsHintEn: dyn.inputHint } : {}),
      immediate: false
    });
  }

  for (const custom of scanCustomCommandFiles(agentId, worktreePath ?? null)) {
    const key = custom.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(custom);
  }

  for (const skill of skills) {
    if (skill.enabled === false) continue;
    const rawSlug = path.basename(skill.dirPath || '') || skill.name;
    const slug = rawSlug
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9_.:-]/gi, '');
    const key = slug.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push({
      name: slug,
      aliases: [],
      category: 'workflow',
      execution: 'skill',
      source: 'skill',
      titleZh: skill.name,
      titleEn: skill.name,
      descZh: skill.description || `调用技能 ${skill.name}`,
      descEn: skill.description || `Invoke skill ${skill.name}`,
      argsHintZh: '[任务说明]',
      argsHintEn: '[task]',
      immediate: false,
      skillPath: skill.skillFilePath
    });
  }

  return merged;
}

export interface SlashCommandExecutionHost {
  task: Task;
  input: ExecuteSlashCommandInput;
  effectiveCommands: AgentSlashCommand[];
  allNodes: EventNode[];
  allRuns: Run[];
  providers: UnifiedProvider[];
  getQuotaProfile: (profileId: string) => QuotaProfile | undefined;
  upsertTaskAndBroadcast: (task: Task) => void;
  updateTask: (taskId: string, patch: UpdateTaskInput) => Task | null;
  upsertRunAndBroadcast: (run: Run) => void;
  appendNode: (node: Omit<EventNode, 'id' | 'createdAt'>) => EventNode;
  startRun: (
    taskId: string,
    input: StartRunInput,
    internalOpts?: { displayPromptOverride?: string; isNativeSlashCommand?: boolean }
  ) => Run;
  log: (level: 'info' | 'warn' | 'error', message: string) => void;
}

export async function executeTaskSlashCommand(
  host: SlashCommandExecutionHost
): Promise<ExecuteSlashCommandResult> {
  const { task, input, effectiveCommands, allNodes, allRuns, providers } = host;
  const taskId = task.id;
  const agentId = task.activeAgentId;
  const resolved = resolveSlashCommandFromList(effectiveCommands, input.input);
  if (!resolved) {
    return {
      ok: false,
      handled: false,
      commandName: input.input.trim().split(/\s+/)[0] ?? '',
      action: 'unknown',
      summary: `Unsupported slash command for ${agentId}`,
      openInspectorTab: null
    };
  }

  const { command, rawCommandToken, args } = resolved;
  const parentId = allNodes[allNodes.length - 1]?.id ?? null;
  const profileId = input.profileId !== undefined ? input.profileId : task.activeProfileId;
  const chosenProvider = profileId?.startsWith('provider:')
    ? providers.find((p) => `provider:${p.id}` === profileId)
    : undefined;
  const sessionSlotKey = chosenProvider ? `${agentId}@provider:${chosenProvider.id}` : agentId;
  const activeModel = input.model ?? task.activeModel ?? null;

  const latestTokenRun = [...allRuns].reverse().find((r) => (r.contextUsedTokens ?? 0) > 0);
  const prevContextTokens = latestTokenRun?.contextUsedTokens ?? 0;
  const matchedProvModel = activeModel
    ? chosenProvider?.models.find((m) => m.id === activeModel)
    : undefined;
  const inferredPrevWindow = inferModelContextWindowTokens(latestTokenRun?.model ?? activeModel);
  const providerPrevWindow = matchedProvModel?.contextWindow
    ? parseTokenSpecCount(inferProviderModelSpec(matchedProvModel).contextWindow, 0)
    : 0;
  const prevContextWindow =
    latestTokenRun?.contextWindowSize ??
    (providerPrevWindow > 0
      ? Math.max(providerPrevWindow, inferredPrevWindow)
      : inferredPrevWindow);

  const resetSessionSlots = () => {
    const nextSessionIds = { ...(task.sessionIds ?? {}) };
    delete nextSessionIds[sessionSlotKey];
    delete nextSessionIds[agentId];
    if (task.groupConfig?.enabled) {
      for (const key of Object.keys(nextSessionIds)) {
        if (key.startsWith('member:')) {
          delete nextSessionIds[key];
        }
      }
      task.groupConfig = {
        ...task.groupConfig,
        readCursors: {}
      };
      disposeAcpSessionPool(`${taskId}:`);
    } else {
      disposeAcpSessionPool(`${taskId}:${agentId}:`);
    }
    task.sessionIds = nextSessionIds;
    task.updatedAt = new Date().toISOString();
    host.upsertTaskAndBroadcast(task);
  };

  const appendMarkerRun = (contextUsedTokens: number, label: string) => {
    const now = new Date().toISOString();
    const markerRun: Run = {
      id: `slash-${crypto.randomUUID().slice(0, 8)}`,
      taskId,
      agentId,
      profileId: profileId ?? null,
      model: activeModel,
      executionMode: task.executionMode ?? 'full-auto',
      reasoningEffort: task.reasoningEffort ?? 'medium',
      transportUsed: null,
      prompt: label,
      parentNodeId: parentId,
      sessionId: null,
      status: 'completed',
      errorMessage: null,
      inputTokens: 0,
      outputTokens: 0,
      contextUsedTokens,
      contextWindowSize: prevContextWindow,
      startedAt: now,
      endedAt: now
    };
    host.upsertRunAndBroadcast(markerRun);
    return markerRun;
  };

  switch (command.execution) {
    case 'compact': {
      const resumeSessionId =
        task.sessionIds?.[sessionSlotKey] ?? task.sessionIds?.[agentId] ?? null;
      let nativeFallbackReason: string | null = null;

      if (resumeSessionId && agentId === 'antigravity') {
        const profileEnv =
          profileId && !profileId.startsWith('provider:')
            ? (host.getQuotaProfile(profileId)?.envOverrides ?? {})
            : {};
        const nativeRes = await compactAntigravityConversation(resumeSessionId, profileEnv);
        if (nativeRes.ok) {
          const detailLines = [
            `已调用 Antigravity CLI 原生命令（\`agy conversations compact --yes\`）压缩会话 \`${resumeSessionId}\`。`,
            `- **模式**：Agent 原生压缩（底层会话保持连续，无需重置）`,
            ...(args ? [`- **附加重点**：${args}`] : []),
            ...(nativeRes.output ? ['', '```text', nativeRes.output.slice(0, 600), '```'] : [])
          ];
          host.appendNode({
            taskId,
            runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
            parentId,
            type: 'handover',
            agentId,
            title: `原生上下文已压缩 (/${rawCommandToken})`,
            content: detailLines.join('\n'),
            meta: {
              compacted: true,
              nativeCompacted: true,
              nativeEngine: 'antigravity',
              keptSessionId: resumeSessionId,
              previousContextTokens: prevContextTokens,
              focus: args || null
            }
          });
          return {
            ok: true,
            handled: true,
            commandName: rawCommandToken,
            action: 'compact_native',
            summary: '已通过 Antigravity 原生命令完成压缩，底层会话保持连续',
            openInspectorTab: null
          };
        }
        nativeFallbackReason = nativeRes.error || 'Antigravity 原生压缩未就绪';
        host.log(
          'warn',
          `Antigravity native compact failed, falling back: ${nativeFallbackReason}`
        );
      } else if (
        resumeSessionId &&
        (agentId === 'claude' ||
          agentId === 'gemini' ||
          agentId === 'opencode' ||
          agentId === 'codebuddy' ||
          agentId === 'workbuddy' ||
          agentId === 'omp' ||
          agentId === 'grok')
      ) {
        const nativeToken = agentId === 'gemini' ? 'compress' : 'compact';
        const nativeCmd = `/${nativeToken}${args ? ` ${args}` : ''}`;
        const engineLabel =
          agentId === 'claude'
            ? 'Claude Code'
            : agentId === 'gemini'
              ? 'Gemini CLI'
              : agentId === 'codebuddy'
                ? 'CodeBuddy'
                : agentId === 'workbuddy'
                  ? 'WorkBuddy'
                  : agentId === 'omp'
                    ? 'OMP'
                    : agentId === 'grok'
                      ? 'Grok'
                      : 'OpenCode';
        host.appendNode({
          taskId,
          runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
          parentId,
          type: 'handover',
          agentId,
          title: `原生上下文压缩 (${nativeCmd})`,
          content: [
            `已向 **${engineLabel}** 当前底层会话 \`${resumeSessionId}\` 直接下发原生 \`${nativeCmd}\` 指令。`,
            `- **模式**：Agent 原生压缩（底层会话保持连续，由 ${engineLabel} 自行在窗口内完成压缩）`
          ].join('\n'),
          meta: {
            compacted: true,
            nativeCompacted: true,
            nativeEngine: agentId,
            keptSessionId: resumeSessionId,
            previousContextTokens: prevContextTokens,
            focus: args || null
          }
        });
        host.startRun(
          taskId,
          {
            prompt: nativeCmd,
            profileId,
            model: activeModel
          },
          { displayPromptOverride: nativeCmd, isNativeSlashCommand: true }
        );
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'compact_native',
          summary: `已向 ${engineLabel} 原生会话下发 ${nativeCmd} 压缩指令`,
          openInspectorTab: null
        };
      } else if (!resumeSessionId) {
        nativeFallbackReason = '当前尚无已建立的底层原生会话';
      } else {
        nativeFallbackReason = `${agentId} 暂不支持无头原生压缩指令`;
      }

      let boundaryIdx = -1;
      for (let i = allNodes.length - 1; i >= 0; i -= 1) {
        const m = allNodes[i].meta as Record<string, unknown> | undefined;
        if (m?.sessionCleared || m?.compacted) {
          boundaryIdx = i;
          break;
        }
      }
      const relevantNodes = boundaryIdx >= 0 ? allNodes.slice(boundaryIdx) : allNodes;
      const userPrompts = relevantNodes
        .filter((n) => n.type === 'prompt')
        .slice(-5)
        .map((n) => `- ${n.content.replace(/\s+/g, ' ').trim().slice(0, 220)}`);
      const assistantMsgs = relevantNodes
        .filter((n) => n.type === 'message' || n.type === 'handover')
        .slice(-5)
        .map((n) => {
          const prefix = n.type === 'handover' ? '[交接/摘要]' : `[${n.agentId}]`;
          return `- ${prefix} ${n.content.replace(/\s+/g, ' ').trim().slice(0, 320)}`;
        });
      let changedFiles: string[] = [];
      try {
        changedFiles = listGitChangedFiles(task.worktreePath);
      } catch {
        // Ignore non-git worktree
      }

      const lines: string[] = [
        `### Phasor 摘要检查点 (\`/${rawCommandToken}\`)`,
        `- **任务**：${task.title}（分支 \`${task.branchName}\`）`,
        ...(nativeFallbackReason
          ? [`- **压缩方式**：Phasor 检查点回退（${nativeFallbackReason}）`]
          : []),
        ...(args ? [`- **指定保留重点**：${args}`] : []),
        ...(changedFiles.length > 0
          ? [
              `- **当前变更文件 (${changedFiles.length})**：${changedFiles
                .slice(0, 12)
                .map((f) => `\`${f}\``)
                .join('、')}${changedFiles.length > 12 ? ' 等' : ''}`
            ]
          : []),
        ...(userPrompts.length > 0 ? ['', '**近期指令要点：**', ...userPrompts] : []),
        ...(assistantMsgs.length > 0 ? ['', '**关键进展与结论：**', ...assistantMsgs] : [])
      ];
      const summaryContent = lines.join('\n');
      const estimatedCompactTokens = Math.max(120, Math.round(summaryContent.length / 2.6));

      resetSessionSlots();
      const marker = appendMarkerRun(
        estimatedCompactTokens,
        `/${rawCommandToken}${args ? ` ${args}` : ''}`
      );
      host.appendNode({
        taskId,
        runId: marker.id,
        parentId,
        type: 'handover',
        agentId,
        title: `上下文已压缩 · Phasor 检查点 (/${rawCommandToken})`,
        content: summaryContent,
        meta: {
          compacted: true,
          nativeCompacted: false,
          fallbackReason: nativeFallbackReason,
          clearedSessionKey: sessionSlotKey,
          previousContextTokens: prevContextTokens,
          estimatedCompactTokens,
          focus: args || null
        }
      });

      const beforeText =
        prevContextTokens > 0 ? `${(prevContextTokens / 1000).toFixed(1)}k` : '当前';
      const afterText = `${(estimatedCompactTokens / 1000).toFixed(1)}k`;
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'compact',
        summary: `已完成 Phasor 检查点压缩（${beforeText} → ~${afterText} tokens），下一轮将携带摘要开启新会话`,
        openInspectorTab: null
      };
    }

    case 'clear': {
      resetSessionSlots();
      const marker = appendMarkerRun(0, `/${rawCommandToken}`);
      host.appendNode({
        taskId,
        runId: marker.id,
        parentId,
        type: 'status',
        agentId,
        title: `会话上下文已重置 (/${rawCommandToken})`,
        content: `已清除 \`${agentId}\` 的底层会话记忆，接下来的对话将从全新空白上下文开始。`,
        meta: {
          sessionCleared: true,
          clearedSessionKey: sessionSlotKey
        }
      });
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'clear',
        summary: `已重置 ${agentId} 会话上下文`,
        openInspectorTab: null
      };
    }

    case 'mode': {
      const nextMode = command.modeValue ?? 'plan';
      host.updateTask(taskId, { executionMode: nextMode });
      host.appendNode({
        taskId,
        runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
        parentId,
        type: 'status',
        agentId,
        title: `已切换执行模式 → ${nextMode}`,
        content: `执行模式已切换为 \`${nextMode}\`。${args ? '正在按新模式执行指令...' : ''}`,
        meta: { slashCommand: rawCommandToken, executionMode: nextMode }
      });
      if (args) {
        host.startRun(taskId, {
          prompt: args,
          executionMode: nextMode,
          profileId,
          model: activeModel
        });
      }
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'mode',
        summary: `已切换执行模式为 ${nextMode}`,
        openInspectorTab: null
      };
    }

    case 'effort': {
      const nextEffort = command.effortValue ?? 'high';
      host.updateTask(taskId, { reasoningEffort: nextEffort });
      host.appendNode({
        taskId,
        runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
        parentId,
        type: 'status',
        agentId,
        title: `已切换推理深度 → ${nextEffort}`,
        content: `当前 \`${agentId}\` 推理强度已调整为 \`${nextEffort}\`。${args ? '正在执行指令...' : ''}`,
        meta: { slashCommand: rawCommandToken, reasoningEffort: nextEffort }
      });
      if (args) {
        host.startRun(taskId, {
          prompt: args,
          reasoningEffort: nextEffort,
          profileId,
          model: activeModel
        });
      }
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'effort',
        summary: `已切换推理深度为 ${nextEffort}`,
        openInspectorTab: null
      };
    }

    case 'context': {
      let changedFiles: string[] = [];
      try {
        changedFiles = listGitChangedFiles(task.worktreePath);
      } catch {
        // Ignore non-git worktree
      }
      const pct =
        prevContextWindow > 0
          ? Math.min(100, Math.round((prevContextTokens / prevContextWindow) * 100))
          : 0;
      const activeSid = task.sessionIds?.[sessionSlotKey] ?? null;
      const msgCount = allNodes.filter((n) => n.type === 'prompt' || n.type === 'message').length;
      const toolCount = allNodes.filter((n) => n.type === 'tool_call').length;
      const content = [
        `### 上下文状态 (\`/${rawCommandToken}\`)`,
        `- **当前智能体**：\`${agentId}\` · 模型 \`${activeModel ?? '默认'}\``,
        `- **底层会话 ID**：\`${activeSid ?? '尚未建立 / 新会话'}\``,
        `- **上下文占用**：\`${(prevContextTokens / 1000).toFixed(1)}k / ${(prevContextWindow / 1000).toFixed(0)}k\`（**${pct}%**）`,
        `- **历史节点**：${msgCount} 条对话消息 · ${toolCount} 次工具调用 · ${changedFiles.length} 个变更文件`,
        `- **建议**：当上下文超过 60% 时可输入 \`/${agentId === 'gemini' ? 'compress' : 'compact'}\` 压缩上下文。`
      ].join('\n');
      host.appendNode({
        taskId,
        runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
        parentId,
        type: 'status',
        agentId,
        title: `上下文诊断 (/${rawCommandToken})`,
        content,
        meta: { slashCommand: rawCommandToken }
      });
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'context',
        summary: `上下文已用 ${pct}%`,
        openInspectorTab: command.name === 'tree' ? 'tree' : null
      };
    }

    case 'status': {
      const totalIn = allRuns.reduce((s, r) => s + (r.inputTokens ?? 0), 0);
      const totalOut = allRuns.reduce((s, r) => s + (r.outputTokens ?? 0), 0);
      const detected = (getCachedAgents() ?? detectAgents()).find((a) => a.id === agentId);
      const activeProf =
        profileId && !profileId.startsWith('provider:')
          ? host.getQuotaProfile(profileId)
          : undefined;
      const balanceLine =
        activeProf?.balanceInfo?.summaryText ?? detected?.balanceInfo?.summaryText ?? null;
      const accountLabel = chosenProvider
        ? `${chosenProvider.name} (服务商)`
        : (activeProf?.name ?? detected?.activeAccountLabel ?? '默认账号');
      const content = [
        `### 会话状态与用量 (\`/${rawCommandToken}\`)`,
        `- **Agent / 模型**：\`${detected?.label ?? agentId}\` · \`${activeModel ?? '默认'}\``,
        `- **模式 / 推理**：\`${task.executionMode ?? 'full-auto'}\` · \`${task.reasoningEffort ?? 'medium'}\``,
        `- **当前账号 / 套餐**：${accountLabel}${balanceLine ? `（${balanceLine}）` : ''}`,
        `- **累计 Token**：输入 \`${(totalIn / 1000).toFixed(1)}k\` · 输出 \`${(totalOut / 1000).toFixed(1)}k\`（共 ${allRuns.length} 次运行）`,
        `- **工作区分支**：\`${task.branchName}\``
      ].join('\n');
      host.appendNode({
        taskId,
        runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
        parentId,
        type: 'status',
        agentId,
        title: `会话状态 (/${rawCommandToken})`,
        content,
        meta: { slashCommand: rawCommandToken }
      });
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'status',
        summary: `已输出 ${agentId} 会话状态`,
        openInspectorTab: null
      };
    }

    case 'diff': {
      let changedFiles: string[] = [];
      try {
        changedFiles = listGitChangedFiles(task.worktreePath);
      } catch {
        // Ignore non-git worktree
      }
      const content =
        changedFiles.length > 0
          ? [
              `### Git 变更摘要 (\`/${rawCommandToken}\`)`,
              `当前分支 \`${task.branchName}\` 共检测到 **${changedFiles.length}** 个变更文件：`,
              ...changedFiles.slice(0, 20).map((f) => `- \`${f}\``)
            ].join('\n')
          : `当前工作区（\`${task.branchName}\`）暂无未提交改动。`;
      host.appendNode({
        taskId,
        runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
        parentId,
        type: 'status',
        agentId,
        title: `代码变更概览 (/${rawCommandToken})`,
        content,
        meta: { slashCommand: rawCommandToken }
      });
      if (args) {
        host.startRun(taskId, {
          prompt: `Inspect the current git diff in this workspace and answer:\n${args}`,
          profileId,
          model: activeModel
        });
      }
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'diff',
        summary: `共 ${changedFiles.length} 个变更文件`,
        openInspectorTab: 'diff'
      };
    }

    case 'native': {
      const rawNativePrompt = `/${rawCommandToken}${args ? ` ${args}` : ''}`;
      host.startRun(
        taskId,
        {
          prompt: rawNativePrompt,
          profileId,
          model: activeModel
        },
        {
          displayPromptOverride: rawNativePrompt,
          isNativeSlashCommand: true
        }
      );
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'native',
        summary: `已原样透传原生命令 /${rawCommandToken}`,
        openInspectorTab: null
      };
    }

    case 'skill': {
      const display = `/${rawCommandToken}${args ? ` ${args}` : ''}`;
      const skillPrompt = command.skillPath
        ? `Use the skill "${command.titleEn}" by reading and following its instructions at \`${command.skillPath}\`.${args ? `\n\nUser request:\n${args}` : ''}`
        : `Apply the "${command.titleEn}" skill.${args ? `\n\nUser request:\n${args}` : ''}`;
      host.startRun(
        taskId,
        {
          prompt: skillPrompt,
          profileId,
          model: activeModel
        },
        { displayPromptOverride: display }
      );
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'skill',
        summary: `已调用技能 /${rawCommandToken}`,
        openInspectorTab: null
      };
    }

    case 'prompt': {
      const basePrompt = command.promptTemplate ?? `Execute /${rawCommandToken}`;
      const finalPrompt = args ? `${basePrompt}\n\nUser focus:\n${args}` : basePrompt;
      host.startRun(taskId, {
        prompt: finalPrompt,
        profileId,
        model: activeModel
      });
      return {
        ok: true,
        handled: true,
        commandName: rawCommandToken,
        action: 'prompt',
        summary: `已触发 /${rawCommandToken}`,
        openInspectorTab: null
      };
    }
  }
}
