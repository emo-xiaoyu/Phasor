import fs from 'node:fs';
import path from 'node:path';
import type { AgentAdapter } from './types.js';

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export const simulatorAdapter: AgentAdapter = {
  id: 'simulator',
  label: 'Phasor Simulator',
  mode: 'builtin',
  transport: 'builtin',
  tier: 'builtin',
  acpProtocolMode: 'builtin',
  capabilities: {
    supportsEffort: false,
    supportsMode: true,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['native']
  },
  defaultModel: 'sim-standard',
  models: [
    {
      id: 'sim-standard',
      label: 'Phasor Sim Standard',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high']
    },
    {
      id: 'sim-deep',
      label: 'Phasor Sim DeepCheck',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high']
    }
  ],
  async run(ctx) {
    const activeModel = ctx.model ?? 'sim-standard';
    const activeMode = ctx.executionMode ?? 'full-auto';

    if (ctx.prompt.includes('[Phasor Group Chat Room:')) {
      const idMatch = ctx.prompt.match(/你的群内(?:身份|昵称)：([^\n(]+)\s*\(@([^)\s，,]+)/);
      const speakerName = idMatch?.[1]?.trim() || 'Sim Member';
      const speakerHandle = idMatch?.[2]?.trim() || 'sim';
      const isBanter =
        ctx.prompt.includes('Ambient Banter') ||
        ctx.prompt.includes('Cross-Talk') ||
        ctx.prompt.includes('Post-Claim Bystander');
      const isContinue = ctx.prompt.includes('+1 深入讨论');
      const userMatch = ctx.prompt.match(/\[User Message\]\s*\r?\n+([\s\S]*)$/i);
      const rawTopic = (userMatch?.[1] ?? ctx.prompt).trim().slice(0, 120);

      if (isBanter) {
        await sleep(120, ctx.signal);
        const banterText = `赞同刚才的分析，从 @${speakerHandle} 的角度补充一点：边界异常处理也记得顺手兜底。<phasor-react emoji="👍"/>`;
        if (ctx.emitDelta) {
          ctx.emitDelta({ channel: 'message', title: speakerName, delta: banterText });
          ctx.emitDelta({ channel: 'message', title: speakerName, delta: '', done: true });
        } else {
          ctx.emit({ type: 'message', title: speakerName, content: banterText });
        }
        return;
      }

      ctx.emit({
        type: 'thought',
        title: 'Group Turn Analysis',
        content: `${speakerName} (@${speakerHandle}) reviewing room context (${activeModel})`
      });
      await sleep(150, ctx.signal);
      const reply = isContinue
        ? `结合前面群友的讨论，我（**${speakerName}**）建议把下一步收敛为独立 Worktree 验证，先把核心路径跑通。`
        : `我是 **${speakerName}**（\`@${speakerHandle}\`），针对「${rawTopic.slice(0, 48)}」给出我的增量建议：优先保持协议契约清晰并隔离状态变更。`;
      if (ctx.emitDelta) {
        const chunks = reply.match(/.{1,16}/gs) ?? [reply];
        for (const chunk of chunks) {
          ctx.emitDelta({ channel: 'message', title: speakerName, delta: chunk });
          await sleep(20, ctx.signal);
        }
        ctx.emitDelta({ channel: 'message', title: speakerName, delta: '', done: true });
      } else {
        ctx.emit({ type: 'message', title: speakerName, content: reply });
      }
      return;
    }

    ctx.emit({
      type: 'thought',
      title: 'Execution Plan',
      content: `Analyzing workspace at ${ctx.cwd}\nModel: ${activeModel} · Mode: ${activeMode}\nObjective: ${ctx.prompt}`
    });
    await sleep(550, ctx.signal);

    if (/quota|rate[\s_-]?limit|exhaust/i.test(ctx.prompt)) {
      ctx.emit({
        type: 'rate_limited',
        title: 'Simulated Quota Ceiling',
        content:
          'Active profile hit simulated rate limit. Use Handover to switch profile or agent seamlessly.'
      });
      return;
    }

    ctx.emit({
      type: 'tool_call',
      title: 'Tool: workspace_scan',
      content: JSON.stringify({ cwd: ctx.cwd, mode: 'inspect' }, null, 2)
    });
    await sleep(450, ctx.signal);

    const outDir = path.join(ctx.cwd, '.phasor-deliverables');
    const stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 6)}`;
    const relPath = `.phasor-deliverables/deliverable-${stamp}.md`;

    if (ctx.requestApproval && /approve|approval|permission|审批|权限/i.test(ctx.prompt)) {
      const decision = await ctx.requestApproval({
        title: `Write Deliverable: ${relPath}`,
        description: `Phasor Simulator requests permission to write deliverable file in ${ctx.cwd}.`,
        toolName: 'write_deliverable',
        rawInput: { filePath: relPath, cwd: ctx.cwd }
      });
      if (!decision.approved) {
        ctx.emit({
          type: 'error',
          title: 'Write Rejected by User',
          content: `Approval denied for ${relPath}. Task stopped safely without modifying files.`
        });
        return;
      }
    }

    if (activeMode === 'plan') {
      ctx.emit({
        type: 'message',
        title: 'Simulator Plan Summary',
        content: `Read-only plan mode active. Analyzed workspace \`${ctx.cwd}\` without writing files.`
      });
      return;
    }

    fs.mkdirSync(outDir, { recursive: true });
    const absPath = path.join(ctx.cwd, relPath);
    const body = [
      `# Phasor Deliverable`,
      ``,
      `- Generated At: ${new Date().toISOString()}`,
      `- Workspace: ${ctx.cwd}`,
      ``,
      `## Prompt`,
      ctx.prompt,
      ``,
      `## Summary`,
      `Completed automated execution step and recorded deliverable lineage in the process tree.`
    ].join('\n');
    fs.writeFileSync(absPath, body, 'utf8');

    ctx.emit({
      type: 'tool_result',
      title: 'Tool Result: write_deliverable',
      content: `Wrote deliverable artifact to ${relPath}`
    });
    await sleep(350, ctx.signal);

    ctx.emit({
      type: 'artifact',
      title: 'Deliverable Created',
      content: `Produced ${relPath} with execution summary.`,
      filePath: relPath,
      changeType: 'report'
    });
    await sleep(250, ctx.signal);

    const summary = `Task step finished cleanly.\n\n- Deliverable: \`${relPath}\`\n- You can inspect it in **Files** or trace its origin directly on the **Process Tree**.`;
    if (ctx.emitDelta) {
      const chunks = summary.match(/.{1,12}/gs) ?? [summary];
      for (const chunk of chunks) {
        ctx.emitDelta({ channel: 'message', title: 'Run Summary', delta: chunk });
        await sleep(35, ctx.signal);
      }
      ctx.emitDelta({ channel: 'message', title: 'Run Summary', delta: '', done: true });
    } else {
      ctx.emit({
        type: 'message',
        title: 'Run Summary',
        content: summary
      });
    }
  }
};
