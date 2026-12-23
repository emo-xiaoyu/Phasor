import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENT_SKILL_TARGET_SPECS } from '@phasor/adapters';
import type {
  AgentDetection,
  AgentSkillTargetStatus,
  BrowserSkillSettings,
  BuiltinSkillId,
  BuiltinSkillSummary,
  BuiltinSkillsStatusResponse,
  ComputerUseSettings,
  OrchestrationSettings
} from '@phasor/protocol';
import {
  ORCHESTRATION_SKILL_NAME,
  ORCHESTRATION_SKILL_VERSION,
  buildOrchestrationGuide,
  buildOrchestrationSkillStub
} from './orchestration.js';

export const WORKBENCH_SKILL_NAME = 'phasor-workbench';
export const WORKBENCH_SKILL_VERSION = 'phasor-workbench-v4';

export const BROWSER_SKILL_NAME = 'phasor-browser';
export const BROWSER_SKILL_VERSION = 'phasor-browser-v7';

export const COMPUTER_SKILL_NAME = 'phasor-computer';
export const COMPUTER_SKILL_VERSION = 'phasor-computer-v4';

const TARGET_DIR_SPECS = AGENT_SKILL_TARGET_SPECS;

export function buildWorkbenchSkillStub(): string {
  return `---
name: ${WORKBENCH_SKILL_NAME}
description: Interact with the local Phasor multi-agent workbench (task context, checklist, sub-topics, board status) AND render live inline interactive HTML/UI previews, React/JSX/Tailwind component cards, OpenAPI docs, animation demos, design comparison cards, SVG/Mermaid diagrams, and local media directly inside Phasor chat.
---
<!-- ${WORKBENCH_SKILL_VERSION} -->

# Phasor Workbench & Inline Interactive Preview Skill

When running inside Phasor, these environment variables are injected automatically:
- \`PHASOR_TASK_ID\`: Current task ID
- \`PHASOR_RUN_ID\`: Current run ID
- \`PHASOR_DAEMON_URL\`: Local control plane URL (default \`http://127.0.0.1:4318\`)

## Inline Interactive Previews (Rendered Natively by Phasor for ALL Agents)
Phasor's chat stream renders rich interactive cards directly inline for EVERY agent (not just one agent):
- **Interactive HTML/CSS/JS Mockups, Animation Demos & Design Comparisons**: Whenever the user asks to preview, demonstrate, visualize, animate, or compare UI/style/layout variants directly in chat:
  1. Do at most 2–3 quick read-only checks for brand colors/motifs (NEVER write Python scripts to crop or pixel-measure PNGs).
  2. Keep internal reasoning brief (< 500 words). NEVER draft full HTML/CSS/SVG/JS/JSX code inside thinking — write it directly in the final reply so output tokens are never exhausted during thinking.
  3. Output **ONE concise, self-contained fenced \`\`\`html-preview block** (~150–300 lines, pure HTML + inline \`<style>\` + inline \`<script>\` / \`<svg>\`, zero external CDN links) directly in your Markdown reply. Phasor automatically renders it as an interactive sandboxed auto-resizing preview card with Preview / Code / Expand / Copy controls.
- **React / JSX / Tailwind Component Cards**: When the user asks for a React component preview or interactive prototype, you may output a self-contained fenced **\`\`\`tsx-preview** or **\`\`\`jsx-preview** block (exporting a default React component using React hooks \`useState\`/\`useEffect\`/\`useMemo\` and standard Tailwind classes, zero external imports/CDNs). Phasor transpiles and renders it live in an offline sandboxed iframe.
- **OpenAPI / Swagger Interactive Docs**: Output a fenced **\`\`\`openapi** (or **\`\`\`swagger**) YAML/JSON spec block; Phasor renders collapsible tag-grouped endpoints, parameters, request bodies, and responses inline.
- **DO NOT** return third-party cloud preview URLs (e.g. \`workbuddy.link\`) or only save a local \`.html\` / \`.gif\` file and tell the user to open it externally when the user asked to see it directly on this page.
- **Diagrams**: Output standard fenced \`\`\`mermaid or \`\`\`svg blocks; Phasor renders them interactively with zoom & SVG export.
- **Images / Video / Audio / Documents**: Reference generated local files (inside the workspace or artifact folder) using standard Markdown \`![caption](relative/or/absolute/path.png)\` (or \`.mp4\` / \`.mp3\` / \`.xlsx\` / \`.xls\` / \`.docx\` / \`.pptx\` / \`.pdf\` / \`.csv\` / \`.tsv\`); Phasor streams and renders them natively inline in chat (multi-sheet Excel tables, Word documents, PowerPoint slide decks, PDFs, sortable CSVs, media players).
- **Math**: Standard LaTeX inline \`$...$\` and block \`$$...$$\` formulas are rendered via KaTeX.
- **Workspace File Previews**: Files saved inside the workspace — including \`.json\`/\`.yaml\`/\`.toml\` (interactive tree & OpenAPI), \`.xlsx\`/\`.xls\`/\`.docx\`/\`.pptx\`/\`.pdf\`/\`.csv\`, \`.sqlite\`/\`.duckdb\`, \`.glb\`/\`.stl\`/\`.obj\` 3D models, \`.ttf\`/\`.woff2\` fonts, \`.zip\`/\`.tar.gz\` archives — can be referenced via clickable relative links and previewed natively in Phasor's right-hand Files panel.

## Preferred: Native MCP Tools (\`phasor-workbench\`)
- \`phasor_get_task_context\` — Read current task title, description, checklist, parent/sub-topics.
- \`phasor_update_checklist\` — Mark checklist items done (\`completeText\`) or add new items (\`addItems\`).
- \`phasor_spawn_subtopic\` — Create a parallel sub-topic under the current task.
- \`phasor_advance_status\` — Move the task on the Kanban board (e.g. \`review\` or \`done\`).
- \`phasor_ask_user\` — Pause and render an interactive single/multi-select clarification card in chat.
- \`phasor_web_search\` / \`phasor_web_fetch\` — Unified real-time web search and webpage reading.

## Fallback: Local HTTP Endpoints
- \`GET $PHASOR_DAEMON_URL/api/tasks\`
- \`PATCH $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID\`
- \`POST $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID/subtopics\`
`;
}

export function buildBrowserSkillStub(): string {
  return `---
name: ${BROWSER_SKILL_NAME}
description: >-
  Control the built-in preview browser inside Phasor to inspect local dev servers,
  verify UI changes, capture screenshots, read DOM/ARIA element snapshots, click/type
  in live web pages, and check browser console errors. Use whenever the user asks to
  open, test, verify, screenshot, or debug a web page in Phasor's embedded browser.
---
<!-- ${BROWSER_SKILL_VERSION} -->

# Phasor Built-in Browser Control

When running inside Phasor, these environment variables are injected automatically:
- \`PHASOR_TASK_ID\`: Current task ID (routes browser actions to this task's Inspector Browser tab)
- \`PHASOR_DAEMON_URL\`: Local Phasor daemon base URL (default \`http://127.0.0.1:4318\`)

> **Important**: Do **NOT** search the workspace or repository for a \`phasor\` CLI or browser source files. Call the MCP tools or the local Daemon HTTP API below directly.

## Web & Desktop Automation Routing Policy
- **Never prefer \`phasor-computer\` for web pages**: Always automate websites through browser tools rather than desktop mouse/keyboard control.
- **Local preview / user-visible interactive verification → Prefer \`phasor-browser\`**: Use \`phasor_browser_*\` for \`localhost\` dev servers, UI previews, or any page the user wants to watch and interact with directly in Phasor's right-side Inspector panel.
- **Background scraping / external authenticated sites / deep frontend debugging → Allow CLI-native browser**: When the task requires headless background fetching, reusing an external logged-in browser session, or deep DevTools profiling/network inspection, you may use your CLI's built-in browser tool (e.g., native browser subagent, \`agent-browser\`, Playwright, or Chrome DevTools MCP).

## Method 1 (Preferred & Fastest): Native MCP Tools (\`phasor-workbench\`)
- **Fast path (minimize LLM round-trips)**: Call \`phasor_browser_*\` directly — do **NOT** call \`phasor_get_skill_guide\` first unless troubleshooting an error.
  - **Best for long / exploratory / multi-step web workflows**: Use \`phasor_browser_subagent({ goal, startUrl, expectedOutcome, requireVisualVerification })\` to delegate the entire browsing loop to an isolated Browser Subagent (clean context, configurable fast multimodal model, live browser Thinking/Stop HUD) so the main conversation context stays lean.
  - **Best for deterministic branching / loops / multi-tab tasks**: Use \`phasor_browser_run({ code })\` to run an async JS snippet inside Phasor's isolated VM sandbox in **one single turn** (\`page.goto\`, \`page.click\`, \`page.dblclick\`, \`page.rightClick\`, \`page.fill\`, \`page.clipboard\`, \`page.selectText\`, \`page.find\`, \`page.zoom\`, \`page.networkLogs\`, \`page.downloads\`, \`page.emulate\`, \`page.storage\`, \`page.waitForSelector\`, \`page.waitForNetworkIdle\`, \`page.snapshot\`, \`page.screenshot\`, \`page.pdf\`, \`task.newTab\`, \`Promise.all\`).
  - **Best for linear sequences**: Use \`phasor_browser_batch({ actions: [...], includeFinalSnapshot: true })\` (up to 20 actions executed locally in one bridge frame).
  - **Best for quick inspect**: Pass \`includeSnapshot: true\` on \`phasor_browser_navigate\` / \`click\` / \`type\` / \`select\` / \`history\` to receive the updated compact viewport AX/DOM \`ref\` tree in the same turn.
- **Task-Scoped Isolated Tabs**: Actions automatically route to your task's dedicated tab (\`PHASOR_TASK_ID\`) and execute silently without stealing the user's active tab. Use \`phasor_browser_tabs({ action: "list" | "new" | "close" | "focus" })\` for multi-tab flows.
- **Human-Like Mouse & Text Editing**:
  - \`phasor_browser_click({ ref, button: "left" | "right" | "middle", clickCount: 1 | 2 | 3, modifiers })\` — Single/double/triple click, right-click context menus, and modifier-clicks (\`Ctrl+Click\`, \`Shift+Click\`).
  - \`phasor_browser_type\` (CDP \`Input.insertText\` for React, Monaco, CodeMirror, and rich text editors) / \`phasor_browser_press_key\` (with native CDP editing commands for \`Ctrl/Cmd+C/V/X/A/Z/Y\`).
  - \`phasor_browser_clipboard({ mode: "read" | "write" | "copy_selection" | "paste" })\` & \`phasor_browser_select_text({ ref | fromX/fromY/toX/toY, copy })\`.
  - \`phasor_browser_history({ action: "back" | "forward" | "reload" })\` / \`phasor_browser_find({ text })\` / \`phasor_browser_zoom({ factor })\`.
  - \`phasor_browser_select\` / \`phasor_browser_drag\` / \`phasor_browser_hover\` / \`phasor_browser_scroll\`.
- **DevTools Observability & Emulation**:
  - \`phasor_browser_network_logs({ failedOnly, statusMin, urlContains, requestId, includeBody })\` — Inspect HTTP requests, 4xx/5xx failures, timing, and truncated response bodies.
  - \`phasor_browser_console_logs()\` / \`phasor_browser_inspect({ ref, selector })\` (HTML, computed CSS, and React/Vue/Svelte source location).
  - \`phasor_browser_downloads({ mode: "list" | "wait" })\` — Inspect or wait for downloaded files in \`~/.phasor/browser-downloads\`.
  - \`phasor_browser_emulate({ preset: "desktop" | "tablet" | "mobile", width, height, colorScheme: "light" | "dark", reset })\`.
  - \`phasor_browser_storage({ mode: "inspect" | "clear", targets })\` — Inspect or clear cookies, localStorage, sessionStorage, and cache.
- **Visual Perception, Evidence & Handoff**:
  - \`phasor_browser_snapshot({ scope: "viewport" | "full_page" | "subtree", root })\` — Compact CDP Accessibility/DOM tree with persistent \`[e1]\` refs, piercing iframes and OOPIFs.
  - \`phasor_browser_screenshot({ mode: "viewport" | "full_page" | "element", ref, annotate: true })\` — Supports full-page screenshots, element crops, and Set-of-Marks (\`annotate: true\`) numbered bounding boxes for Canvas/visual grounding.
  - \`phasor_browser_pdf({ landscape, pageSize })\` — Export the current page to PDF.
  - \`phasor_browser_wait({ selector, text, state: "visible" | "hidden", url, networkIdleMs, ms })\` — Wait on element appearance/disappearance, URL transitions, or CDP network idle.
  - \`phasor_browser_handoff({ reason, waitForResume: true })\` — Pause and hand browser control to the user for login, 2FA, CAPTCHA, or payment approval; automatically resumes with a fresh snapshot when the user hands control back.
  - \`phasor_browser_set_files({ ref, files })\` / \`phasor_browser_handle_dialog({ accept, promptText })\` / \`phasor_browser_fetch({ url, method, headers, body })\`.
  - \`phasor_browser_recipes({ action: "list" | "save" | "run", name, vars })\` — Replay or save project-level QA scripts (\`.phasor/browser-recipes/*.mjs\`) to verify recurring flows in 1 turn.
  - \`phasor_get_skill_guide({ skillId: "phasor-browser" })\` — Only needed when checking live policy flags or diagnosing errors.

## Method 2 (Direct HTTP Fallback — works from any shell)
If the MCP tools above are not available in your tool list, call the local Phasor daemon directly:
- **Open URL** (\`POST $PHASOR_DAEMON_URL/api/browser/navigate\`):
  - Bash/curl:
    \`curl -sS -X POST "\${PHASOR_DAEMON_URL:-http://127.0.0.1:4318}/api/browser/navigate" -H "Content-Type: application/json" -d "{\\"url\\":\\"https://example.com\\",\\"taskId\\":\\"\${PHASOR_TASK_ID}\\"}"\`
  - PowerShell:
    \`$u = if ($env:PHASOR_DAEMON_URL) { $env:PHASOR_DAEMON_URL } else { 'http://127.0.0.1:4318' }; Invoke-RestMethod -Method Post -Uri "$u/api/browser/navigate" -ContentType 'application/json' -Body (@{ url = 'https://example.com'; taskId = $env:PHASOR_TASK_ID } | ConvertTo-Json)\`
- **DOM Snapshot**: \`POST $PHASOR_DAEMON_URL/api/browser/snapshot\` with \`{}\`
- **Click**: \`POST $PHASOR_DAEMON_URL/api/browser/click\` with \`{"ref":"e1"}\`
- **Type**: \`POST $PHASOR_DAEMON_URL/api/browser/type\` with \`{"ref":"e2","text":"query","pressEnter":true}\`
- **Select Dropdown**: \`POST $PHASOR_DAEMON_URL/api/browser/select\` with \`{"ref":"e3","label":"Option A"}\`
- **Drag & Drop**: \`POST $PHASOR_DAEMON_URL/api/browser/drag\` with \`{"sourceRef":"e4","targetRef":"e7"}\`
- **Hover / Key / Wait / Inspect**: \`POST /api/browser/hover\`, \`/api/browser/press-key\`, \`/api/browser/wait\`, \`/api/browser/inspect\`
- **Screenshot**: \`POST $PHASOR_DAEMON_URL/api/browser/screenshot\` with \`{"taskId":"$PHASOR_TASK_ID"}\`
- **Console Logs**: \`GET $PHASOR_DAEMON_URL/api/browser/console?taskId=$PHASOR_TASK_ID\`
- **Live Guide**: \`GET $PHASOR_DAEMON_URL/api/skills/builtin/phasor-browser/guide\`
`;
}

export function buildComputerSkillStub(): string {
  return `---
name: ${COMPUTER_SKILL_NAME}
description: >-
  Control local desktop application windows through Phasor: enumerate windows, inspect
  native UI Automation trees, capture window/screen screenshots, and send mouse/keyboard
  actions. Only use when the task requires interacting with a native desktop GUI that
  cannot be completed via CLI, filesystem, git, or HTTP APIs.
---
<!-- ${COMPUTER_SKILL_VERSION} -->

# Phasor Computer Control

When running inside Phasor:
- \`PHASOR_DAEMON_URL\`: Local Phasor daemon base URL (default \`http://127.0.0.1:4318\`)

## Fast Direct-Call MCP Tools (\`phasor-workbench\`)
Call \`phasor_computer_*\` tools **directly** — do **NOT** call \`phasor_get_skill_guide\` first unless you hit a policy/permission error:
- \`phasor_computer_list_windows({ includeMinimized })\` — Enumerate visible desktop windows and get \`hwnd\`.
- \`phasor_computer_ui_tree({ hwnd })\` — Inspect native UI Automation controls (\`u1\`, \`u2\`, ...) before raw coordinate clicks.
- \`phasor_computer_act_ref({ hwnd, ref, action, text })\` — Preferred L2 click/type by element \`ref\` (background UIA when supported).
- \`phasor_computer_focus_window({ hwnd })\` / \`phasor_computer_screenshot({ hwnd })\` — Focus a window or capture PNG screenshot.
- \`phasor_computer_click({ x, y, hwnd })\` / \`phasor_computer_type({ text, hwnd })\` / \`phasor_computer_hotkey({ keys })\` / \`phasor_computer_scroll({ x, y, deltaY })\` / \`phasor_computer_drag({ fromX, fromY, toX, toY })\` / \`phasor_computer_clipboard({ mode, text })\`.
- Only call \`phasor_get_skill_guide({ skillId: "phasor-computer" })\` (or \`GET $PHASOR_DAEMON_URL/api/skills/builtin/phasor-computer/guide\`) when checking policy/emergency-stop status.

## Policy Reminder
- **\`PHASOR_TASK_ID\` Priority — Always prefer Phasor unified \`phasor-computer\`**: Whenever running inside Phasor (\`PHASOR_TASK_ID\` / \`PHASOR_DAEMON_URL\` is set), ALWAYS use Phasor's unified \`phasor_computer_*\` tools for native desktop GUI control instead of any CLI-native or third-party computer-use tool so Phasor's approval gates, process allowlist/denylist, execution trace badges, and global \`Ctrl+Shift+X\` Emergency Stop remain enforced.
- **Never prefer \`phasor-computer\` for web pages**: Use \`phasor-browser\` for local previews or user-visible web interaction, and allow the CLI's native browser for background scraping, external authenticated websites, or deep frontend DevTools debugging. Reserve \`phasor-computer\` strictly for native desktop GUI applications.
- Computer control is disabled by default and requires explicit user opt-in in Phasor Settings.
- Prefer UI Automation tree inspection (\`phasor_computer_ui_tree\`) before raw coordinate clicks.
- Respect user process denylist/allowlist and stop immediately if Emergency Stop is triggered.
`;
}

export function buildBrowserGuide(params: {
  daemonUrl: string;
  settings: BrowserSkillSettings;
  bridgeConnected: boolean;
}): string {
  return `# Phasor Built-in Browser Control Guide (${BROWSER_SKILL_VERSION})

## Runtime Status & Policy
- Daemon URL: \`${params.daemonUrl}\`
- Browser skill enabled: \`${params.settings.enabled}\`
- Desktop browser bridge connected: \`${params.bridgeConnected}\`
- JS eval allowed: \`${params.settings.allowEval}\`
- Programmable script runner (\`phasor_browser_run\`) allowed: \`${params.settings.allowScriptRunner !== false}\`
- Background task-scoped tabs (non-intrusive): \`${params.settings.backgroundTaskTabs !== false}\`
- Auto-open Inspector Browser tab on navigate: \`${params.settings.autoOpenInspector}\`
- Default persistent profile: \`${params.settings.defaultProfileId || 'default'}\`

## Routing Policy (Browser vs CLI Browser vs Computer Control)
- **Never prefer \`phasor-computer\` for web pages**: Always operate web pages via browser tools instead of desktop GUI control.
- **Local preview / user-visible interaction → Prefer \`phasor-browser\`**: Use \`phasor_browser_*\` when opening local dev servers, visually verifying UI changes, or collaborating live in Phasor's Inspector panel.
- **Background scraping / external logged-in sites / deep DevTools debugging → Allow CLI-native browser**: Use the CLI's own browser tool (built-in browser subagent, \`agent-browser\`, Playwright, or Chrome DevTools MCP) when headless execution, external browser cookies/auth, or DevTools profiling is needed.

## Recommended Verification Loop
1. **Open target page**:
   - MCP: \`phasor_browser_navigate({ url: "http://localhost:5173" })\`
   - HTTP: \`POST ${params.daemonUrl}/api/browser/navigate\` with JSON body \`{"url":"http://localhost:5173"}\`
2. **Inspect interactive elements (Ref-based)**:
   - MCP: \`phasor_browser_snapshot()\` -> returns compact numbered elements like \`[e1] button "Save"\`.
   - HTTP: \`POST ${params.daemonUrl}/api/browser/snapshot\` with \`{}\`
3. **Interact & Automate**:
   - Click by ref or selector: \`phasor_browser_click({ ref: "e1" })\` (HTTP: \`POST ${params.daemonUrl}/api/browser/click\`)
   - Fill input: \`phasor_browser_type({ ref: "e2", text: "hello", clear: true })\` (HTTP: \`POST ${params.daemonUrl}/api/browser/type\`)
   - Select dropdown option: \`phasor_browser_select({ ref: "e3", label: "Pro" })\` (HTTP: \`POST ${params.daemonUrl}/api/browser/select\`)
   - Drag & drop element: \`phasor_browser_drag({ sourceRef: "e4", targetRef: "e8" })\` (HTTP: \`POST ${params.daemonUrl}/api/browser/drag\`)
   - Hover / Key / Wait: \`phasor_browser_hover({ ref: "e5" })\`, \`phasor_browser_press_key({ key: "Escape" })\`, \`phasor_browser_wait({ text: "Saved" })\`
   - Inspect exact styles & component source: \`phasor_browser_inspect({ ref: "e1" })\` (HTTP: \`POST ${params.daemonUrl}/api/browser/inspect\`)
   - Scroll: \`phasor_browser_scroll({ deltaY: 400 })\` (HTTP: \`POST ${params.daemonUrl}/api/browser/scroll\`)
4. **Verify visually & check console**:
   - Screenshot: \`phasor_browser_screenshot()\` (HTTP: \`POST ${params.daemonUrl}/api/browser/screenshot\`) -> returns local PNG \`filePath\` you can inspect.
   - Console logs: \`phasor_browser_console_logs()\` (HTTP: \`GET ${params.daemonUrl}/api/browser/console\`) -> check for runtime errors or failed renders.
`;
}

export function buildComputerGuide(params: {
  daemonUrl: string;
  settings: ComputerUseSettings;
  emergencyStopped: boolean;
  availableOnPlatform: boolean;
}): string {
  return `# Phasor Computer Control Guide (${COMPUTER_SKILL_VERSION})

## Runtime Status & Safety Guardrails
- Daemon URL: \`${params.daemonUrl}\`
- Platform supported: \`${params.availableOnPlatform}\` (${process.platform})
- Computer control enabled: \`${params.settings.enabled}\`
- Emergency stop active: \`${params.emergencyStopped}\`
- Access mode: \`${params.settings.accessMode}\`
- Denied processes: ${params.settings.deniedProcesses.map((p) => `\`${p}\``).join(', ') || 'none'}
- Allowed processes: ${params.settings.allowedProcesses.map((p) => `\`${p}\``).join(', ') || 'all (denylist mode)'}

## Routing Boundary (Strict)
- **\`PHASOR_TASK_ID\` Priority — Always prefer Phasor unified \`phasor-computer\`**: When \`PHASOR_TASK_ID\` / \`PHASOR_DAEMON_URL\` is set, ALWAYS route native desktop GUI automation through Phasor's \`phasor_computer_*\` tools rather than any CLI-native desktop-control tool so approval gates, process policies, trace indicators, and global \`Ctrl+Shift+X\` Emergency Stop are consistently enforced.
- **Never prefer \`phasor-computer\` for web pages**: Route local previews and user-visible web interaction to \`phasor-browser\`, and allow CLI-native browsers for background scraping, external authenticated websites, or deep frontend DevTools debugging.
- Reserve \`phasor-computer\` strictly for native desktop GUI applications that CLI, filesystem, git, HTTP, or browser tools cannot control.

## Recommended Desktop Control Workflow
1. List visible windows with \`phasor_computer_list_windows\`.
2. Inspect target window controls via \`phasor_computer_ui_tree({ hwnd })\` before clicking raw coordinates.
3. Capture visual confirmation with \`phasor_computer_screenshot({ hwnd })\`.
4. Execute targeted actions via \`phasor_computer_click\`, \`phasor_computer_type\`, \`phasor_computer_hotkey\`, or \`phasor_computer_scroll\`.
`;
}

export function getBuiltinSkillMeta(skillId: BuiltinSkillId): {
  id: BuiltinSkillId;
  dirName: string;
  version: string;
  stub: () => string;
} {
  switch (skillId) {
    case 'phasor-workbench':
      return {
        id: 'phasor-workbench',
        dirName: WORKBENCH_SKILL_NAME,
        version: WORKBENCH_SKILL_VERSION,
        stub: buildWorkbenchSkillStub
      };
    case 'phasor-orchestration':
      return {
        id: 'phasor-orchestration',
        dirName: ORCHESTRATION_SKILL_NAME,
        version: ORCHESTRATION_SKILL_VERSION,
        stub: buildOrchestrationSkillStub
      };
    case 'phasor-browser':
      return {
        id: 'phasor-browser',
        dirName: BROWSER_SKILL_NAME,
        version: BROWSER_SKILL_VERSION,
        stub: buildBrowserSkillStub
      };
    case 'phasor-computer':
      return {
        id: 'phasor-computer',
        dirName: COMPUTER_SKILL_NAME,
        version: COMPUTER_SKILL_VERSION,
        stub: buildComputerSkillStub
      };
  }
}

export const ALL_BUILTIN_SKILL_IDS: BuiltinSkillId[] = [
  'phasor-workbench',
  'phasor-orchestration',
  'phasor-browser',
  'phasor-computer'
];

export function inspectSingleBuiltinSkill(params: {
  skillId: BuiltinSkillId;
  homeDir?: string;
  detectedAgents: AgentDetection[];
  enabled: boolean;
  availableOnPlatform?: boolean;
}): BuiltinSkillSummary {
  const home = params.homeDir ?? os.homedir();
  const meta = getBuiltinSkillMeta(params.skillId);
  const marker = `<!-- ${meta.version} -->`;
  const availableAgentIds = new Set(
    params.detectedAgents.filter((a) => a.available).map((a) => a.id)
  );

  const targets: AgentSkillTargetStatus[] = TARGET_DIR_SPECS.map((spec) => {
    const skillsRoot = path.join(home, ...spec.relRoot);
    const skillFilePath = path.join(skillsRoot, meta.dirName, 'SKILL.md');
    const parentRoot = path.dirname(skillsRoot);
    const detected = Boolean(
      spec.alwaysDetected || availableAgentIds.has(spec.agentId) || fs.existsSync(parentRoot)
    );
    let installed = false;
    let upToDate = false;
    try {
      if (fs.existsSync(skillFilePath)) {
        installed = true;
        const content = fs.readFileSync(skillFilePath, 'utf8');
        upToDate = content.includes(marker);
      }
    } catch {
      installed = false;
      upToDate = false;
    }
    return {
      id: spec.id,
      agentId: spec.agentId,
      label: spec.label,
      skillFilePath,
      installed,
      upToDate,
      detected
    };
  });

  const detectedTargets = targets.filter((t) => t.detected);
  return {
    id: params.skillId,
    version: meta.version,
    enabled: params.enabled,
    availableOnPlatform: params.availableOnPlatform ?? true,
    detectedCount: detectedTargets.length,
    installedCount: detectedTargets.filter((t) => t.installed).length,
    upToDateCount: detectedTargets.filter((t) => t.upToDate).length,
    targets
  };
}

export function inspectAllBuiltinSkills(params: {
  homeDir?: string;
  detectedAgents: AgentDetection[];
  orchestration: OrchestrationSettings;
  browserSkill: BrowserSkillSettings;
  computerUse: ComputerUseSettings;
  browserBridgeConnected: boolean;
  computerEmergencyStopped: boolean;
}): BuiltinSkillsStatusResponse {
  const isWin = process.platform === 'win32';
  const skills: BuiltinSkillSummary[] = [
    inspectSingleBuiltinSkill({
      skillId: 'phasor-workbench',
      homeDir: params.homeDir,
      detectedAgents: params.detectedAgents,
      enabled: true,
      availableOnPlatform: true
    }),
    inspectSingleBuiltinSkill({
      skillId: 'phasor-orchestration',
      homeDir: params.homeDir,
      detectedAgents: params.detectedAgents,
      enabled: true,
      availableOnPlatform: true
    }),
    inspectSingleBuiltinSkill({
      skillId: 'phasor-browser',
      homeDir: params.homeDir,
      detectedAgents: params.detectedAgents,
      enabled: params.browserSkill.enabled,
      availableOnPlatform: true
    }),
    inspectSingleBuiltinSkill({
      skillId: 'phasor-computer',
      homeDir: params.homeDir,
      detectedAgents: params.detectedAgents,
      enabled: params.computerUse.enabled,
      availableOnPlatform: isWin
    })
  ];

  return {
    skills,
    browserBridgeConnected: params.browserBridgeConnected,
    computerEmergencyStopped: params.computerEmergencyStopped,
    orchestration: params.orchestration,
    browserSkill: params.browserSkill,
    computerUse: params.computerUse
  };
}

export function installBuiltinSkills(params: {
  homeDir?: string;
  detectedAgents: AgentDetection[];
  orchestration: OrchestrationSettings;
  browserSkill: BrowserSkillSettings;
  computerUse: ComputerUseSettings;
  browserBridgeConnected: boolean;
  computerEmergencyStopped: boolean;
  skillIds?: BuiltinSkillId[];
  targetIds?: string[];
}): BuiltinSkillsStatusResponse {
  const home = params.homeDir ?? os.homedir();
  const targetSkillIds: BuiltinSkillId[] =
    Array.isArray(params.skillIds) && params.skillIds.length > 0
      ? params.skillIds.filter((id): id is BuiltinSkillId => ALL_BUILTIN_SKILL_IDS.includes(id))
      : ['phasor-orchestration', 'phasor-browser'];

  const explicitTargets =
    Array.isArray(params.targetIds) && params.targetIds.length > 0
      ? new Set(params.targetIds)
      : null;

  for (const skillId of targetSkillIds) {
    const meta = getBuiltinSkillMeta(skillId);
    const summary = inspectSingleBuiltinSkill({
      skillId,
      homeDir: home,
      detectedAgents: params.detectedAgents,
      enabled: true
    });
    const content = meta.stub();
    for (const target of summary.targets) {
      const shouldWrite = explicitTargets ? explicitTargets.has(target.id) : target.detected;
      if (!shouldWrite) continue;
      try {
        fs.mkdirSync(path.dirname(target.skillFilePath), { recursive: true });
        fs.writeFileSync(target.skillFilePath, content, 'utf8');
      } catch {
        // Ignore unwritable target directories without aborting other agents
      }
    }
  }

  return inspectAllBuiltinSkills({
    homeDir: home,
    detectedAgents: params.detectedAgents,
    orchestration: params.orchestration,
    browserSkill: params.browserSkill,
    computerUse: params.computerUse,
    browserBridgeConnected: params.browserBridgeConnected,
    computerEmergencyStopped: params.computerEmergencyStopped
  });
}

export function syncWorkbenchSkillToAllAgents(skillContent: string, homeDir?: string): string[] {
  const home = homeDir ?? os.homedir();
  const writtenPaths: string[] = [];
  for (const spec of TARGET_DIR_SPECS) {
    const skillsRoot = path.join(home, ...spec.relRoot);
    const parentRoot = path.dirname(skillsRoot);
    const shouldSync =
      Boolean(spec.alwaysDetected) || fs.existsSync(skillsRoot) || fs.existsSync(parentRoot);
    if (!shouldSync) continue;
    const skillDir = path.join(skillsRoot, 'phasor-workbench');
    const skillFile = path.join(skillDir, 'SKILL.md');
    try {
      fs.mkdirSync(skillDir, { recursive: true });
      const prev = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, 'utf8') : null;
      if (prev !== skillContent) {
        fs.writeFileSync(skillFile, skillContent, 'utf8');
      }
      writtenPaths.push(skillFile);
    } catch {
      // Ignore unwritable target directories without affecting other agents
    }
  }

  // Also sync into isolated multi-account credential slots (~/.phasor/accounts/<agent>/<slot>/skills)
  // and runtime provider config dirs (~/.phasor/runtime-configs/codebuddy/<slug>/skills) so agents
  // launched with overridden CONFIG_DIR / HOME still discover phasor-workbench natively.
  const phasorRoot = process.env.PHASOR_DATA_DIR || path.join(home, '.phasor');
  const dynamicSkillRoots: string[] = [];
  const collectSubdirSkills = (baseDir: string, nestedSubdir?: string) => {
    try {
      if (!fs.existsSync(baseDir)) return;
      for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const root = nestedSubdir
          ? path.join(baseDir, entry.name, nestedSubdir, 'skills')
          : path.join(baseDir, entry.name, 'skills');
        dynamicSkillRoots.push(root);
      }
    } catch {
      // Ignore unreadable account/runtime directories
    }
  };
  const accountsRoot = path.join(phasorRoot, 'accounts');
  try {
    if (fs.existsSync(accountsRoot)) {
      for (const agentEntry of fs.readdirSync(accountsRoot, { withFileTypes: true })) {
        if (!agentEntry.isDirectory()) continue;
        const agentDir = path.join(accountsRoot, agentEntry.name);
        if (agentEntry.name === 'gemini') {
          collectSubdirSkills(agentDir, '.gemini');
        } else {
          collectSubdirSkills(agentDir);
        }
      }
    }
  } catch {
    // Ignore
  }
  collectSubdirSkills(path.join(phasorRoot, 'runtime-configs', 'codebuddy'));

  for (const skillsRoot of dynamicSkillRoots) {
    const skillDir = path.join(skillsRoot, 'phasor-workbench');
    const skillFile = path.join(skillDir, 'SKILL.md');
    try {
      fs.mkdirSync(skillDir, { recursive: true });
      const prev = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, 'utf8') : null;
      if (prev !== skillContent) {
        fs.writeFileSync(skillFile, skillContent, 'utf8');
      }
      writtenPaths.push(skillFile);
    } catch {
      // Ignore unwritable isolated slot directories
    }
  }
  return writtenPaths;
}

export function syncInstalledBuiltinSkills(homeDir?: string): string[] {
  const home = homeDir ?? os.homedir();
  const updatedPaths: string[] = [];
  for (const skillId of ALL_BUILTIN_SKILL_IDS) {
    const meta = getBuiltinSkillMeta(skillId);
    const marker = `<!-- ${meta.version} -->`;
    const content = meta.stub();
    for (const spec of TARGET_DIR_SPECS) {
      const skillFilePath = path.join(home, ...spec.relRoot, meta.dirName, 'SKILL.md');
      try {
        if (!fs.existsSync(skillFilePath)) continue;
        const current = fs.readFileSync(skillFilePath, 'utf8');
        if (current.includes(marker)) continue;
        fs.writeFileSync(skillFilePath, content, 'utf8');
        updatedPaths.push(skillFilePath);
      } catch {
        // Ignore unwritable skill directories
      }
    }
  }
  return updatedPaths;
}

export function buildBuiltinSkillGuide(params: {
  skillId: BuiltinSkillId;
  daemonUrl: string;
  availableAgents: AgentDetection[];
  orchestration: OrchestrationSettings;
  browserSkill: BrowserSkillSettings;
  computerUse: ComputerUseSettings;
  browserBridgeConnected: boolean;
  computerEmergencyStopped: boolean;
}): string {
  switch (params.skillId) {
    case 'phasor-workbench':
      return buildWorkbenchSkillStub();
    case 'phasor-orchestration':
      return buildOrchestrationGuide({
        daemonUrl: params.daemonUrl,
        settings: params.orchestration,
        availableAgents: params.availableAgents
      });
    case 'phasor-browser':
      return buildBrowserGuide({
        daemonUrl: params.daemonUrl,
        settings: params.browserSkill,
        bridgeConnected: params.browserBridgeConnected
      });
    case 'phasor-computer':
      return buildComputerGuide({
        daemonUrl: params.daemonUrl,
        settings: params.computerUse,
        emergencyStopped: params.computerEmergencyStopped,
        availableOnPlatform: process.platform === 'win32'
      });
  }
}
