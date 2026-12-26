import type { BotMessageTraceStep } from '@phasor/protocol';

export const PHASOR_COMPUTER_ACTION_LABELS: Record<string, { zh: string; en: string }> = {
  list_windows: { zh: '枚举桌面窗口', en: 'List desktop windows' },
  windows: { zh: '枚举桌面窗口', en: 'List desktop windows' },
  focus_window: { zh: '聚焦窗口', en: 'Focus window' },
  focus: { zh: '聚焦窗口', en: 'Focus window' },
  ui_tree: { zh: '读取界面控件树', en: 'Read UI tree' },
  screenshot: { zh: '截取桌面画面', en: 'Capture desktop' },
  click: { zh: '点击界面', en: 'Click screen' },
  act_ref: { zh: '点击界面控件', en: 'Act on UI control' },
  type: { zh: '键盘输入', en: 'Type text' },
  hotkey: { zh: '发送快捷键', en: 'Send hotkey' },
  scroll: { zh: '滚动窗口', en: 'Scroll window' },
  drag: { zh: '拖拽操作', en: 'Drag' },
  clipboard: { zh: '读写剪贴板', en: 'Clipboard' },
  route_hint: { zh: '评估控制层级', en: 'Evaluate control tier' },
  status: { zh: '检查电脑控制状态', en: 'Check computer status' },
  audit: { zh: '查看电脑控制审计', en: 'Read computer audit' }
};

export const PHASOR_BROWSER_ACTION_LABELS: Record<string, { zh: string; en: string }> = {
  navigate: { zh: '打开网页', en: 'Navigate' },
  batch: { zh: '批量执行页面操作', en: 'Run browser batch' },
  run: { zh: '运行浏览器脚本', en: 'Run browser script' },
  snapshot: { zh: '读取页面元素快照', en: 'Read page snapshot' },
  screenshot: { zh: '截取页面画面', en: 'Capture screenshot' },
  click: { zh: '点击页面元素', en: 'Click element' },
  type: { zh: '输入文本', en: 'Type text' },
  select: { zh: '选择下拉选项', en: 'Select option' },
  drag: { zh: '拖拽页面元素', en: 'Drag element' },
  hover: { zh: '悬停页面元素', en: 'Hover element' },
  press_key: { zh: '发送按键', en: 'Press key' },
  wait: { zh: '等待页面状态', en: 'Wait for page' },
  inspect: { zh: '检视元素源码与样式', en: 'Inspect element' },
  scroll: { zh: '滚动页面', en: 'Scroll page' },
  eval: { zh: '执行页面脚本', en: 'Evaluate script' },
  console_logs: { zh: '查看控制台日志', en: 'Read console logs' },
  console: { zh: '查看控制台日志', en: 'Read console logs' },
  tabs: { zh: '管理浏览器标签页', en: 'Manage browser tabs' },
  handoff: { zh: '交由用户接管浏览器', en: 'Hand off browser to user' },
  set_files: { zh: '上传本地文件', en: 'Upload local files' },
  handle_dialog: { zh: '处理页面弹窗', en: 'Handle page dialog' },
  fetch: { zh: '页内发起请求', en: 'Fetch in page context' },
  recipes: { zh: '浏览器自动化脚本', en: 'Browser QA recipes' },
  reload: { zh: '刷新页面', en: 'Reload page' },
  back: { zh: '页面后退', en: 'Navigate back' },
  forward: { zh: '页面前进', en: 'Navigate forward' },
  state: { zh: '读取浏览器状态', en: 'Read browser state' },
  control: { zh: '切换浏览器控制权', en: 'Browser control state' }
};

export function extractPhasorComputerActionKey(
  effectiveToolLower: string,
  lowerName: string,
  shellCommand = '',
  displayTitle = ''
): string {
  return (
    effectiveToolLower.match(/phasor_computer_([a-z0-9_]+)/)?.[1] ??
    lowerName.match(/phasor_computer_([a-z0-9_]+)/)?.[1] ??
    displayTitle.toLowerCase().match(/phasor_computer_([a-z0-9_]+)/)?.[1] ??
    shellCommand.match(/\/api\/computer\/([a-z0-9-]+)/i)?.[1]?.replace(/-/g, '_') ??
    shellCommand.match(/phasor_computer_([a-z0-9_]+)/i)?.[1]?.toLowerCase() ??
    ''
  );
}

export function extractPhasorBrowserActionKey(
  effectiveToolLower: string,
  lowerName: string,
  shellCommand = '',
  displayTitle = ''
): string {
  return (
    effectiveToolLower.match(/phasor_browser_([a-z0-9_]+)/)?.[1] ??
    lowerName.match(/phasor_browser_([a-z0-9_]+)/)?.[1] ??
    displayTitle.toLowerCase().match(/phasor_browser_([a-z0-9_]+)/)?.[1] ??
    shellCommand.match(/\/api\/browser\/([a-z0-9-]+)/i)?.[1]?.replace(/-/g, '_') ??
    shellCommand.match(/phasor_browser_([a-z0-9_]+)/i)?.[1]?.toLowerCase() ??
    ''
  );
}

export function formatPhasorComputerTarget(opts: {
  actionKey: string;
  params: Record<string, unknown>;
  isSkillGuide?: boolean;
  fallbackName?: string;
  isZh?: boolean;
}): string {
  const isZh = opts.isZh !== false;
  const p = opts.params;
  const formattedKeys = Array.isArray(p.keys)
    ? p.keys
        .map((k) => String(k).trim())
        .filter(Boolean)
        .join('+')
    : p.keys !== undefined && p.keys !== null
      ? String(p.keys).trim()
      : '';
  const coordDetail =
    opts.actionKey === 'drag' &&
    typeof p.fromX === 'number' &&
    typeof p.fromY === 'number' &&
    typeof p.toX === 'number' &&
    typeof p.toY === 'number'
      ? `(${p.fromX},${p.fromY}) → (${p.toX},${p.toY})`
      : opts.actionKey === 'click' && typeof p.x === 'number' && typeof p.y === 'number'
        ? `(${p.x}, ${p.y})`
        : '';
  const detailArg = String(
    p.ref ??
      p.text ??
      (formattedKeys || undefined) ??
      p.processName ??
      (coordDetail || undefined) ??
      (opts.actionKey === 'clipboard' && typeof p.mode === 'string'
        ? p.mode === 'set'
          ? isZh
            ? '写入'
            : 'write'
          : isZh
            ? '读取'
            : 'read'
        : undefined) ??
      (typeof p.hwnd === 'number' ? `HWND ${p.hwnd}` : '')
  ).trim();
  const mapped = PHASOR_COMPUTER_ACTION_LABELS[opts.actionKey];
  const baseLabel = mapped
    ? isZh
      ? mapped.zh
      : mapped.en
    : opts.isSkillGuide
      ? isZh
        ? '加载电脑控制能力'
        : 'Load computer control skill'
      : opts.actionKey || opts.fallbackName || 'phasor-computer';
  const combined = detailArg ? `${baseLabel} · ${detailArg}` : baseLabel;
  return combined.length > 80 ? `${combined.slice(0, 77)}...` : combined;
}

export function formatPhasorBrowserTarget(opts: {
  actionKey: string;
  params: Record<string, unknown>;
  isSkillGuide?: boolean;
  fallbackName?: string;
  isZh?: boolean;
}): string {
  const isZh = opts.isZh !== false;
  const p = opts.params;
  const key = opts.actionKey;

  let detailArg = '';
  if (key === 'navigate') {
    detailArg = String(p.url ?? p.Url ?? '').trim();
  } else if (key === 'batch') {
    const steps = Array.isArray(p.steps) ? p.steps : Array.isArray(p.actions) ? p.actions : [];
    if (steps.length > 0) {
      detailArg = isZh ? `${steps.length} 步` : `${steps.length} steps`;
    }
  } else if (key === 'run') {
    detailArg = String(p.code ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
  } else if (key === 'screenshot') {
    if (p.fullPage === true) {
      detailArg = isZh ? '整页' : 'full page';
    }
  } else if (key === 'drag') {
    const from = String(
      p.sourceRef ?? p.fromRef ?? p.sourceSelector ?? p.fromSelector ?? p.source ?? ''
    ).trim();
    const to = String(
      p.targetRef ?? p.toRef ?? p.targetSelector ?? p.toSelector ?? p.target ?? ''
    ).trim();
    if (from && to) detailArg = `${from} → ${to}`;
    else detailArg = String(p.ref ?? p.selector ?? '').trim();
  } else if (key === 'press_key') {
    detailArg = String(p.key ?? p.keys ?? '').trim();
  } else if (key === 'select') {
    detailArg = String(p.label ?? p.value ?? p.ref ?? p.selector ?? '').trim();
  } else if (key === 'wait') {
    detailArg = String(
      p.selector ??
        p.text ??
        p.url ??
        (typeof p.networkIdleMs === 'number'
          ? `networkIdle ${p.networkIdleMs}ms`
          : typeof p.ms === 'number'
            ? `${p.ms}ms`
            : typeof p.timeoutMs === 'number'
              ? `${p.timeoutMs}ms`
              : '')
    ).trim();
  } else if (key === 'scroll') {
    detailArg = String(
      p.direction ??
        (typeof p.deltaY === 'number' ? (p.deltaY > 0 ? 'down' : 'up') : undefined) ??
        p.selector ??
        ''
    ).trim();
  } else if (key === 'eval') {
    detailArg = String(p.script ?? p.expression ?? p.code ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
  } else if (key === 'type') {
    detailArg = String(p.text ?? p.value ?? p.ref ?? p.selector ?? '').trim();
  } else if (key === 'tabs') {
    const tabAction = String(p.action ?? '').trim();
    const tabExtra = String(p.url ?? p.tabId ?? '').trim();
    detailArg = tabAction && tabExtra ? `${tabAction} · ${tabExtra}` : tabAction || tabExtra;
  } else if (key === 'handoff') {
    detailArg = String(p.reason ?? '').trim();
  } else if (key === 'set_files') {
    const files = Array.isArray(p.files) ? p.files : [];
    if (files.length === 1) {
      detailArg = String(files[0]).replace(/\\/g, '/').split('/').pop() || String(files[0]);
    } else if (files.length > 1) {
      detailArg = isZh ? `${files.length} 个文件` : `${files.length} files`;
    }
  } else if (key === 'handle_dialog') {
    const accepted = p.accept !== false;
    detailArg = accepted ? (isZh ? '确认' : 'accept') : isZh ? '取消' : 'dismiss';
  } else if (key === 'fetch') {
    const method = String(p.method ?? 'GET').toUpperCase();
    const url = String(p.url ?? '').trim();
    detailArg = url ? `${method} ${url}` : method;
  } else if (key === 'recipes') {
    const recipeAction = String(p.action ?? '').trim();
    const recipeName = String(p.name ?? '').trim();
    detailArg =
      recipeAction && recipeName ? `${recipeAction} · ${recipeName}` : recipeAction || recipeName;
  } else {
    detailArg = String(p.url ?? p.Url ?? p.ref ?? p.selector ?? p.text ?? '').trim();
  }

  const mapped = PHASOR_BROWSER_ACTION_LABELS[key];
  const baseLabel = mapped
    ? isZh
      ? mapped.zh
      : mapped.en
    : opts.isSkillGuide
      ? isZh
        ? '加载内置浏览器能力'
        : 'Load built-in browser skill'
      : key || opts.fallbackName || 'phasor-browser';

  const combined = detailArg ? `${baseLabel} · ${detailArg}` : baseLabel;
  return combined.length > 80 ? `${combined.slice(0, 77)}...` : combined;
}

export function classifyBotTraceStepDisplay(
  step: BotMessageTraceStep,
  isZh: boolean
): {
  category: 'browser' | 'computer' | 'default';
  prefix: string | null;
  label: string;
} {
  const titleLower = (step.title || '').toLowerCase();
  const detailStr = step.detail || '';
  const detailLower = detailStr.toLowerCase();

  let parsedParams: Record<string, unknown> = {};
  let unwrappedTool = '';
  try {
    const obj = JSON.parse(detailStr) as Record<string, unknown>;
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      unwrappedTool = String(
        obj.ToolName ?? obj.toolName ?? obj.tool_name ?? obj.tool ?? obj.name ?? ''
      ).toLowerCase();
      const nested =
        (obj.Arguments as Record<string, unknown> | undefined) ??
        (obj.arguments as Record<string, unknown> | undefined) ??
        (obj.tool_input as Record<string, unknown> | undefined) ??
        (obj.params as Record<string, unknown> | undefined) ??
        (obj.input as Record<string, unknown> | undefined) ??
        obj;
      if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
        parsedParams = nested;
      }
    }
  } catch {
    // Non-JSON detail text
  }

  const combinedLower = `${titleLower} ${unwrappedTool} ${detailLower}`;
  if (
    combinedLower.includes('phasor_computer_') ||
    combinedLower.includes('/api/computer/') ||
    combinedLower.includes('phasor-computer')
  ) {
    const key = extractPhasorComputerActionKey(unwrappedTool, titleLower, detailStr, step.title);
    const label = formatPhasorComputerTarget({
      actionKey: key,
      params: parsedParams,
      isSkillGuide: combinedLower.includes('phasor-computer'),
      fallbackName: step.title,
      isZh
    });
    return {
      category: 'computer',
      prefix: isZh ? 'Phasor 电脑控制' : 'Phasor Computer',
      label
    };
  }

  if (
    combinedLower.includes('phasor_browser_') ||
    combinedLower.includes('/api/browser/') ||
    combinedLower.includes('phasor-browser')
  ) {
    const key = extractPhasorBrowserActionKey(unwrappedTool, titleLower, detailStr, step.title);
    const label = formatPhasorBrowserTarget({
      actionKey: key,
      params: parsedParams,
      isSkillGuide: combinedLower.includes('phasor-browser'),
      fallbackName: step.title,
      isZh
    });
    return {
      category: 'browser',
      prefix: isZh ? 'Phasor 浏览器' : 'Phasor Browser',
      label
    };
  }

  return {
    category: 'default',
    prefix: null,
    label: step.title
  };
}
