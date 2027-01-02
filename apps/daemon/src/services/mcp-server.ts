import {
  CreateSubTopicInputSchema,
  CreateTaskInputSchema,
  HandoverInputSchema,
  StartRunInputSchema,
  UpdateTaskInputSchema
} from '@phasor/protocol';
import type { PhasorRuntime } from '../runtime.js';

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface McpCallContext {
  taskId?: string;
  runId?: string;
  viaStdioBridge?: boolean;
}

export const PHASOR_MCP_PROTOCOL_VERSION = '2024-11-05';

export const PHASOR_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'phasor_get_task_context',
    description:
      'Read the current Phasor task metadata, checklist, parent topic, and child sub-topics.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' }
      }
    }
  },
  {
    name: 'phasor_update_checklist',
    description: 'Update or check off checklist items on the current Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        completeText: {
          type: 'string',
          description: 'Substring of a checklist item to mark as done'
        },
        addItems: {
          type: 'array',
          items: { type: 'string' },
          description: 'New checklist item titles to append'
        },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              text: { type: 'string' },
              done: { type: 'boolean' }
            },
            required: ['text', 'done']
          }
        }
      }
    }
  },
  {
    name: 'phasor_spawn_subtopic',
    description:
      '[EXPLICIT SUB-TOPIC ONLY] Spawn a collaborating sub-topic under the current Phasor task. After spawning all requested sub-topics, briefly tell the user what was created and END YOUR TURN immediately without polling or sleeping — Phasor will collect all results and wake you automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        title: { type: 'string' },
        initialPrompt: { type: 'string' },
        prompt: { type: 'string' },
        agentId: { type: 'string' },
        worktreeMode: { type: 'string', enum: ['shared_parent', 'isolated'] }
      },
      required: ['title']
    }
  },
  {
    name: 'phasor_advance_status',
    description:
      'Advance the current Phasor task status on the Kanban board (e.g. to "review" or "done").',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        status: {
          type: 'string',
          enum: ['todo', 'planning', 'running', 'review', 'done', 'failed']
        }
      },
      required: ['status']
    }
  },
  {
    name: 'phasor_list_tasks',
    description:
      'List tasks on the Phasor workbench board, optionally filtered by status (todo, planning, running, review, done, failed).',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['todo', 'planning', 'running', 'review', 'done', 'failed']
        },
        limit: { type: 'number', minimum: 1, maximum: 200 }
      }
    }
  },
  {
    name: 'phasor_get_task',
    description: 'Get full details of a Phasor task including recent runs and artifacts.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' }
      },
      required: ['taskId']
    }
  },
  {
    name: 'phasor_create_task',
    description:
      'Create a new isolated task card on the Phasor board (optionally starting an agent run immediately).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        prompt: { type: 'string' },
        repoPath: { type: 'string' },
        agentId: {
          type: 'string',
          description:
            'Target agent ID (built-in engine such as antigravity, claude, codex, pi, dsh, gemini, opencode, codebuddy, workbuddy, omp, grok, simulator, or any registered Custom ACP / Plugin agent slug).'
        },
        model: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'normal', 'medium', 'high', 'urgent'] },
        useWorktree: { type: 'boolean' },
        startImmediately: { type: 'boolean' }
      },
      required: ['title', 'prompt', 'repoPath']
    }
  },
  {
    name: 'phasor_update_task_status',
    description: 'Move a Phasor task to a new board column status or update its priority.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        status: {
          type: 'string',
          enum: ['todo', 'planning', 'running', 'review', 'done', 'failed']
        },
        priority: { type: 'string', enum: ['low', 'normal', 'medium', 'high', 'urgent'] }
      },
      required: ['taskId']
    }
  },
  {
    name: 'phasor_start_run',
    description: 'Start a new agent execution run inside an existing Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        prompt: { type: 'string' },
        agentId: {
          type: 'string',
          description:
            'Target agent ID (built-in engine such as antigravity, claude, codex, pi, dsh, gemini, opencode, codebuddy, workbuddy, omp, grok, simulator, or any registered Custom ACP / Plugin agent slug).'
        },
        model: { type: 'string' }
      },
      required: ['taskId', 'prompt']
    }
  },
  {
    name: 'phasor_handover_task',
    description:
      'Package a structured handover summary (goal + worktree diff + recent trajectory) and hand off a task to another agent.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        targetAgentId: {
          type: 'string',
          description:
            'Target agent ID (built-in engine or any registered Custom ACP / Plugin agent slug).'
        },
        note: { type: 'string' },
        reason: { type: 'string' },
        additionalInstruction: { type: 'string' }
      },
      required: ['taskId', 'targetAgentId']
    }
  },
  {
    name: 'phasor_get_orchestration_guide',
    description:
      'Retrieve the live version-matched Phasor multi-agent orchestration guide, including current nesting depth limits, available agents, and coordinator/worker workflows.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'phasor_get_skill_guide',
    description:
      'Retrieve the live version-matched guide for any Phasor built-in skill: "phasor-orchestration", "phasor-browser", or "phasor-computer".',
    inputSchema: {
      type: 'object',
      properties: {
        skillId: {
          type: 'string',
          enum: ['phasor-orchestration', 'phasor-browser', 'phasor-computer'],
          description: 'Built-in skill identifier'
        }
      },
      required: ['skillId']
    }
  },
  {
    name: 'phasor_browser_navigate',
    description:
      "Navigate the Phasor built-in preview browser to an http:// or https:// URL inside this task's isolated tab. Set includeSnapshot=true to return a compact CDP Accessibility/DOM ref tree in the same call (saves a round-trip). Prefer for local dev previews and user-visible web interaction inside Phasor; allow CLI-native browsers for external headless scraping or deep DevTools profiling.",
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target URL (http:// or https://)' },
        taskId: {
          type: 'string',
          description: 'Optional task ID to bind/route to a task-scoped tab'
        },
        tabId: { type: 'string', description: 'Optional specific tab ID to navigate' },
        newTab: {
          type: 'boolean',
          description: 'When true, open in a new tab instead of reusing the task tab'
        },
        profileId: {
          type: 'string',
          description: 'Optional persistent browser profile ID (e.g. "default" or "clean")'
        },
        includeSnapshot: {
          type: 'boolean',
          description:
            'When true, also return a compact viewport DOM/ARIA snapshot immediately after navigation'
        },
        scope: {
          type: 'string',
          enum: ['viewport', 'full_page', 'subtree'],
          description: 'Snapshot scope when includeSnapshot=true (default "viewport")'
        },
        maxElements: {
          type: 'number',
          description: 'Optional maxElements when includeSnapshot=true (default 100)'
        }
      },
      required: ['url']
    }
  },
  {
    name: 'phasor_browser_batch',
    description:
      'Execute up to 20 sequential Phasor built-in browser actions in ONE single bridge round-trip (executed locally next to the webview). Supports navigate, click, type, select, drag, hover, press_key, wait, scroll, snapshot, screenshot, eval, set_files, handle_dialog, fetch, focus_tab, new_tab, close_tab.',
    inputSchema: {
      type: 'object',
      properties: {
        actions: {
          type: 'array',
          description: 'Ordered list of browser actions to execute sequentially',
          items: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: [
                  'navigate',
                  'click',
                  'type',
                  'select',
                  'drag',
                  'hover',
                  'press_key',
                  'wait',
                  'scroll',
                  'snapshot',
                  'screenshot',
                  'eval',
                  'set_files',
                  'handle_dialog',
                  'fetch',
                  'focus_tab',
                  'new_tab',
                  'close_tab',
                  'back',
                  'forward',
                  'reload',
                  'clipboard',
                  'select_text',
                  'find',
                  'zoom',
                  'emulate',
                  'storage'
                ]
              },
              url: { type: 'string' },
              tabId: { type: 'string' },
              ref: { type: 'string' },
              selector: { type: 'string' },
              text: { type: 'string' },
              value: { type: 'string' },
              label: { type: 'string' },
              index: { type: 'number' },
              key: { type: 'string' },
              modifiers: { type: 'array', items: { type: 'string' } },
              clear: { type: 'boolean' },
              pressEnter: { type: 'boolean' },
              state: { type: 'string', enum: ['visible', 'hidden'] },
              networkIdleMs: { type: 'number' },
              scope: { type: 'string', enum: ['viewport', 'full_page', 'subtree'] },
              root: { type: 'string' },
              deltaY: { type: 'number' },
              deltaX: { type: 'number' },
              ms: { type: 'number' },
              timeoutMs: { type: 'number' },
              maxElements: { type: 'number' },
              expression: { type: 'string' },
              files: { type: 'array', items: { type: 'string' } },
              accept: { type: 'boolean' },
              promptText: { type: 'string' }
            },
            required: ['action']
          }
        },
        stopOnError: {
          type: 'boolean',
          description: 'Stop executing remaining steps on first failure (default true)'
        },
        includeFinalSnapshot: {
          type: 'boolean',
          description:
            'When true, append a final compact interactive snapshot after the last action'
        },
        scope: {
          type: 'string',
          enum: ['viewport', 'full_page', 'subtree'],
          description: 'Final snapshot scope when includeFinalSnapshot=true (default "viewport")'
        },
        maxElements: {
          type: 'number',
          description: 'Max elements for includeFinalSnapshot (default 100)'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['actions']
    }
  },
  {
    name: 'phasor_browser_run',
    description:
      "Execute a programmable async JavaScript workflow inside an isolated VM sandbox against Phasor's built-in browser in ONE turn. Ideal for conditional branches, loops, dynamic data extraction, in-page fetch(), and parallel multi-tab workflows (Promise.all). Preloaded globals: `page` (goto, snapshot, click, fill, select, waitForSelector, waitForText, waitForURL, waitForNetworkIdle, evaluate, fetch, setFiles, handleDialog, screenshot), `task` (listTabs, newTab, tab, closeTab, focusTab, handoff), `vars`, `console`, `sleep`.",
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description:
            'Async JavaScript snippet body (top-level await supported). Return a JSON-serializable summary.'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional target tab ID' },
        vars: {
          type: 'object',
          description: 'Optional read-only input variables accessible via `vars`'
        },
        timeoutMs: { type: 'number', description: 'Hard timeout in ms (default 30000, max 60000)' },
        maxOps: {
          type: 'number',
          description: 'Maximum browser operations in this script (default 40, max 80)'
        }
      },
      required: ['code']
    }
  },
  {
    name: 'phasor_browser_snapshot',
    description:
      'Capture a compact CDP Accessibility/DOM semantic tree with persistent refs ([e1], [e2], ...) and unique stable locators (loc=role:...), piercing same-origin iframes and cross-origin OOPIFs. Defaults to viewport scope to minimize token usage.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional specific tab ID' },
        scope: {
          type: 'string',
          enum: ['viewport', 'full_page', 'subtree'],
          description:
            'Capture scope: "viewport" (default), "full_page", or "subtree" (requires root ref)'
        },
        root: {
          type: 'string',
          description:
            'Existing element/iframe ref (e.g. "e7" or "@e7") to scope capture when scope="subtree"'
        },
        maxElements: {
          type: 'number',
          description: 'Maximum interactive refs to return (default 140)'
        }
      }
    }
  },
  {
    name: 'phasor_browser_screenshot',
    description:
      'Capture a PNG screenshot of the Phasor built-in preview browser and return the saved local file path. Supports viewport, full_page, element clip, and optional Set-of-Marks (annotate=true) numbered element overlay.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['viewport', 'full_page', 'element'],
          description: 'Capture mode: viewport (default), full_page, or element clip'
        },
        ref: { type: 'string', description: 'Element ref to crop when mode="element"' },
        selector: { type: 'string', description: 'CSS selector to crop when mode="element"' },
        padding: {
          type: 'number',
          description: 'Optional padding in px around element crop (default 8)'
        },
        annotate: {
          type: 'boolean',
          description:
            'Overlay numbered Set-of-Marks boxes ([e1], [e2]...) onto the screenshot for visual grounding'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_pdf',
    description:
      'Export the current page in the Phasor built-in browser to a local PDF file and return its saved file path.',
    inputSchema: {
      type: 'object',
      properties: {
        landscape: { type: 'boolean', description: 'Use landscape orientation (default false)' },
        printBackground: { type: 'boolean', description: 'Include CSS backgrounds (default true)' },
        pageSize: {
          type: 'string',
          enum: ['A4', 'Letter', 'Legal'],
          description: 'Page size (default A4)'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_ask_user',
    description:
      'Present one or more interactive multiple-choice questions to the user in the Phasor UI (e.g. during planning or architectural decisions) and wait for their structured selections.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Optional current task ID' },
        title: { type: 'string', description: 'Optional card header title' },
        questions: {
          type: 'array',
          description: 'List of questions with selectable options',
          items: {
            type: 'object',
            properties: {
              question: { type: 'string' },
              multiSelect: { type: 'boolean' },
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    description: { type: 'string' },
                    recommended: { type: 'boolean' }
                  },
                  required: ['label']
                }
              }
            },
            required: ['question', 'options']
          }
        }
      },
      required: ['questions']
    }
  },
  {
    name: 'phasor_browser_click',
    description:
      'Click an element in the Phasor built-in preview browser by snapshot ref (e.g. "e3"), CSS selector, or viewport coordinates (x, y). Supports left/right/middle mouse buttons, single/double/triple click, and modifier keys.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: {
          type: 'string',
          description: 'Element ref from phasor_browser_snapshot (e.g. "e3")'
        },
        selector: { type: 'string', description: 'CSS selector fallback' },
        x: { type: 'number', description: 'Optional viewport X coordinate' },
        y: { type: 'number', description: 'Optional viewport Y coordinate' },
        button: {
          type: 'string',
          enum: ['left', 'right', 'middle'],
          description: 'Mouse button (default "left"; use "right" for context menus)'
        },
        clickCount: {
          type: 'number',
          description: 'Number of rapid clicks: 1 (single), 2 (double-click), or 3 (triple-click)'
        },
        modifiers: {
          type: 'array',
          items: { type: 'string', enum: ['shift', 'control', 'alt', 'meta'] },
          description: 'Optional modifier keys held during click (e.g. ["control"] or ["shift"])'
        },
        force: { type: 'boolean', description: 'Bypass disabled/obscured element check' },
        includeSnapshot: {
          type: 'boolean',
          description: 'Return an updated compact viewport snapshot after clicking'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_type',
    description:
      'Type or fill text into an input/textarea/contenteditable element in the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref from phasor_browser_snapshot' },
        selector: { type: 'string', description: 'CSS selector fallback' },
        text: { type: 'string', description: 'Text to type' },
        clear: {
          type: 'boolean',
          description: 'Clear existing value before typing (default true)'
        },
        pressEnter: { type: 'boolean', description: 'Dispatch Enter key after typing' },
        taskId: { type: 'string', description: 'Optional task ID' }
      },
      required: ['text']
    }
  },
  {
    name: 'phasor_browser_select',
    description:
      'Select an option from a native <select> dropdown or custom ARIA combobox/listbox in the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: {
          type: 'string',
          description: 'Dropdown element ref from phasor_browser_snapshot (e.g. "e5")'
        },
        selector: { type: 'string', description: 'CSS selector fallback for the dropdown' },
        value: { type: 'string', description: 'Option value attribute to select' },
        label: { type: 'string', description: 'Visible option label/text to select' },
        index: { type: 'number', description: 'Zero-based option index (for native <select>)' },
        taskId: { type: 'string', description: 'Optional task ID' }
      }
    }
  },
  {
    name: 'phasor_browser_drag',
    description:
      'Drag an element and drop it onto a target element or viewport coordinates in the Phasor built-in browser (supports both HTML5 drag-and-drop and pointer/mouse drag).',
    inputSchema: {
      type: 'object',
      properties: {
        sourceRef: {
          type: 'string',
          description: 'Source element ref from phasor_browser_snapshot'
        },
        sourceSelector: { type: 'string', description: 'Source element CSS selector' },
        fromX: { type: 'number', description: 'Optional start viewport X coordinate' },
        fromY: { type: 'number', description: 'Optional start viewport Y coordinate' },
        targetRef: {
          type: 'string',
          description: 'Target drop element ref from phasor_browser_snapshot'
        },
        targetSelector: { type: 'string', description: 'Target drop element CSS selector' },
        toX: { type: 'number', description: 'Optional destination viewport X coordinate' },
        toY: { type: 'number', description: 'Optional destination viewport Y coordinate' },
        steps: {
          type: 'number',
          description: 'Intermediate pointer move steps for smooth dragging (default 12)'
        },
        mode: {
          type: 'string',
          enum: ['auto', 'pointer', 'html5'],
          description:
            'Drag strategy: auto (default), pointer mouse trajectory, or HTML5 DataTransfer events'
        },
        taskId: { type: 'string', description: 'Optional task ID' }
      }
    }
  },
  {
    name: 'phasor_browser_hover',
    description:
      'Hover the pointer over an element in the Phasor built-in browser to reveal tooltips, hover menus, or hover states.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref from phasor_browser_snapshot' },
        selector: { type: 'string', description: 'CSS selector fallback' },
        x: { type: 'number', description: 'Optional viewport X coordinate' },
        y: { type: 'number', description: 'Optional viewport Y coordinate' },
        taskId: { type: 'string', description: 'Optional task ID' }
      }
    }
  },
  {
    name: 'phasor_browser_press_key',
    description:
      'Send a keyboard key press or shortcut (e.g. "Enter", "Escape", "Tab", "ArrowDown", "a" with modifiers) to the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Key name (e.g. "Enter", "Escape", "Tab", "ArrowDown", "Backspace", "a")'
        },
        modifiers: {
          type: 'array',
          items: { type: 'string', enum: ['shift', 'control', 'alt', 'meta'] },
          description: 'Optional modifier keys'
        },
        ref: { type: 'string', description: 'Optional element ref to focus first' },
        selector: { type: 'string', description: 'Optional CSS selector to focus first' },
        taskId: { type: 'string', description: 'Optional task ID' }
      },
      required: ['key']
    }
  },
  {
    name: 'phasor_browser_wait',
    description:
      'Wait for a CSS selector or text to appear/disappear (state="visible"|"hidden"), wait for a URL match, wait for CDP networkIdle, or wait a fixed duration in milliseconds.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to wait for' },
        text: { type: 'string', description: 'Substring of visible page text to wait for' },
        state: {
          type: 'string',
          enum: ['visible', 'hidden'],
          description: 'Wait until selector/text becomes visible (default) or hidden/gone'
        },
        url: { type: 'string', description: 'Wait until page URL includes this substring' },
        networkIdleMs: {
          type: 'number',
          description:
            'Wait until zero in-flight network requests persist for this many ms (e.g. 500)'
        },
        ms: { type: 'number', description: 'Fixed delay in milliseconds (max 15000)' },
        timeoutMs: {
          type: 'number',
          description: 'Maximum wait timeout in milliseconds (default 10000, max 30000)'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional specific tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_inspect',
    description:
      'Inspect a specific DOM element in the Phasor built-in browser to retrieve its exact HTML, computed CSS styles, bounding box, attributes, and framework component source file/line (React/Vue/Svelte/Astro).',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref from phasor_browser_snapshot' },
        selector: { type: 'string', description: 'CSS selector to inspect' },
        taskId: { type: 'string', description: 'Optional task ID' }
      }
    }
  },
  {
    name: 'phasor_browser_scroll',
    description: 'Scroll the Phasor built-in browser page or a target element.',
    inputSchema: {
      type: 'object',
      properties: {
        deltaY: { type: 'number', description: 'Vertical scroll pixels (positive scrolls down)' },
        deltaX: { type: 'number', description: 'Horizontal scroll pixels' },
        ref: { type: 'string', description: 'Optional element ref to scroll into view' },
        taskId: { type: 'string', description: 'Optional task ID' }
      }
    }
  },
  {
    name: 'phasor_browser_eval',
    description:
      'Evaluate a JavaScript expression inside the Phasor built-in browser page context (requires allowEval setting).',
    inputSchema: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'JavaScript expression to evaluate' },
        taskId: { type: 'string', description: 'Optional task ID' }
      },
      required: ['expression']
    }
  },
  {
    name: 'phasor_browser_console_logs',
    description:
      'Read recent console messages and runtime errors captured from the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Optional task ID filter' },
        level: {
          type: 'string',
          enum: ['log', 'info', 'warn', 'error'],
          description: 'Optional log level filter'
        },
        limit: { type: 'number', description: 'Maximum entries (default 50)' }
      }
    }
  },
  {
    name: 'phasor_browser_tabs',
    description:
      'Manage isolated task-scoped browser tabs in Phasor (list tabs, open a new tab with optional profile, close a tab, or focus a tab).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'new', 'close', 'focus'],
          description: 'Tab operation to perform'
        },
        url: { type: 'string', description: 'Initial URL when action="new"' },
        tabId: { type: 'string', description: 'Target tab ID when action="close" or "focus"' },
        profileId: {
          type: 'string',
          description: 'Optional persistent profile ID when action="new"'
        },
        allTasks: { type: 'boolean', description: 'List tabs across all tasks when action="list"' },
        taskId: { type: 'string', description: 'Optional task ID' }
      },
      required: ['action']
    }
  },
  {
    name: 'phasor_browser_handoff',
    description:
      'Hand browser control over to the human user for steps requiring manual action (login, 2FA, CAPTCHA, payment approval). Locks agent mutating actions until the user clicks Resume Agent, then returns the updated page snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description:
            'Clear human-readable explanation of what the user should complete in the browser'
        },
        waitForResume: {
          type: 'boolean',
          description: 'Wait until the user finishes and hands control back (default true)'
        },
        timeoutMs: { type: 'number', description: 'Maximum wait time in ms (default 300000)' },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional specific tab ID to bring into view' }
      },
      required: ['reason']
    }
  },
  {
    name: 'phasor_browser_set_files',
    description:
      'Attach one or more local workspace files to an <input type="file"> element or active file chooser via native CDP DOM.setFileInputFiles.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'File input ref from phasor_browser_snapshot' },
        selector: { type: 'string', description: 'CSS selector for the file input' },
        files: {
          type: 'array',
          items: { type: 'string' },
          description: 'Absolute paths to files inside the task workspace or Phasor data directory'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['files']
    }
  },
  {
    name: 'phasor_browser_handle_dialog',
    description:
      'Accept or dismiss a JavaScript alert/confirm/prompt dialog reported by the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        accept: {
          type: 'boolean',
          description: 'True to accept/OK (default), false to dismiss/Cancel'
        },
        promptText: {
          type: 'string',
          description: 'Optional text to enter for window.prompt() dialogs'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_fetch',
    description:
      'Run window.fetch() inside the active browser page context so relative URLs, cookies, and Service Workers are preserved automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Relative path (e.g. "/api/items") or http(s) URL' },
        method: { type: 'string', description: 'HTTP method (default GET)' },
        headers: { type: 'object', description: 'Optional HTTP request headers' },
        body: { type: 'string', description: 'Optional request body string' },
        timeoutMs: { type: 'number', description: 'Timeout in ms (default 10000)' },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['url']
    }
  },
  {
    name: 'phasor_browser_recipes',
    description:
      'List, save, or replay reusable project-level browser QA/automation recipes (.phasor/browser-recipes/*.mjs) to run recurring web verification flows in a single turn.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save', 'run'],
          description:
            'Recipe operation: list saved recipes, save a recipe (explicit code or fromTrace), or run a recipe'
        },
        name: { type: 'string', description: 'Recipe slug name (required for save/run)' },
        description: {
          type: 'string',
          description: 'Human-readable description when action="save"'
        },
        code: {
          type: 'string',
          description:
            'Explicit script body when action="save" (omit with fromTrace=true to export recent recorded steps)'
        },
        fromTrace: {
          type: 'boolean',
          description: 'Generate recipe from recent recorded browser steps when code is omitted'
        },
        variables: {
          type: 'array',
          items: { type: 'string' },
          description: 'Declared variable names when action="save"'
        },
        vars: {
          type: 'object',
          description: 'Runtime variables injected into `vars` when action="run"'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['action']
    }
  },
  {
    name: 'phasor_browser_clipboard',
    description:
      'Read or write system clipboard text, copy the active browser selection (or element text), or paste into the active/target browser input.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['read', 'write', 'copy_selection', 'paste'],
          description: 'Clipboard operation'
        },
        text: {
          type: 'string',
          description:
            'Text to write (for mode="write") or paste (optional override for mode="paste")'
        },
        ref: {
          type: 'string',
          description: 'Optional element ref to focus/select before copy_selection or paste'
        },
        selector: { type: 'string', description: 'Optional CSS selector fallback' },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['mode']
    }
  },
  {
    name: 'phasor_browser_select_text',
    description:
      'Select text inside an element (by ref/selector) or drag-select across viewport coordinates (fromX, fromY, toX, toY), optionally copying to clipboard.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref whose text should be selected' },
        selector: { type: 'string', description: 'CSS selector fallback' },
        fromX: { type: 'number', description: 'Start viewport X coordinate for drag selection' },
        fromY: { type: 'number', description: 'Start viewport Y coordinate for drag selection' },
        toX: { type: 'number', description: 'End viewport X coordinate for drag selection' },
        toY: { type: 'number', description: 'End viewport Y coordinate for drag selection' },
        copy: { type: 'boolean', description: 'Also copy the selected text to clipboard' },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_history',
    description: 'Navigate browser tab history (back, forward, or reload).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['back', 'forward', 'reload'],
          description: 'History operation'
        },
        includeSnapshot: {
          type: 'boolean',
          description: 'Return compact viewport snapshot after navigation'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['action']
    }
  },
  {
    name: 'phasor_browser_find',
    description:
      'Find visible text occurrences in the active browser page, highlight and scroll the matched occurrence into view.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Search text to locate on the page' },
        matchCase: { type: 'boolean', description: 'Case-sensitive search (default false)' },
        occurrence: {
          type: 'number',
          description: 'Zero-based match index to highlight (default 0)'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['text']
    }
  },
  {
    name: 'phasor_browser_zoom',
    description: 'Set or reset the page zoom level (0.5 to 2.0) in the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        factor: { type: 'number', description: 'Zoom factor between 0.5 and 2.0 (e.g. 1.25)' },
        reset: { type: 'boolean', description: 'Reset zoom back to 1.0' },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_network_logs',
    description:
      'Inspect captured HTTP network requests (method, URL, status code, duration, failures) from the Phasor built-in browser, or fetch a specific request response body.',
    inputSchema: {
      type: 'object',
      properties: {
        failedOnly: {
          type: 'boolean',
          description: 'Only return failed requests or HTTP >= 400 responses'
        },
        statusMin: { type: 'number', description: 'Minimum HTTP status code filter (e.g. 400)' },
        urlContains: { type: 'string', description: 'Case-insensitive URL substring filter' },
        resourceType: {
          type: 'string',
          description: 'Resource type filter (e.g. Fetch, XHR, Document, Script)'
        },
        limit: { type: 'number', description: 'Maximum entries to return (default 50, max 200)' },
        requestId: {
          type: 'string',
          description: 'Specific requestId to inspect with includeBody=true'
        },
        includeBody: {
          type: 'boolean',
          description: 'Fetch truncated response body for requestId (max 16KB)'
        },
        clear: { type: 'boolean', description: 'Clear captured network logs' },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_downloads',
    description:
      'List recent files downloaded inside the Phasor built-in browser or wait for a newly triggered download to finish.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['list', 'wait'],
          description: 'Operation mode (default "list")'
        },
        limit: { type: 'number', description: 'Maximum records to return (default 15)' },
        timeoutMs: {
          type: 'number',
          description: 'Max wait time in ms when mode="wait" (default 15000)'
        },
        sinceTimestamp: {
          type: 'string',
          description: 'Optional ISO timestamp lower bound when mode="wait"'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_emulate',
    description:
      'Emulate responsive device viewports (desktop/tablet/mobile or custom dimensions) and prefers-color-scheme (light/dark) in the Phasor built-in browser.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['desktop', 'tablet', 'mobile'],
          description: 'Device preset'
        },
        width: { type: 'number', description: 'Custom viewport width in px' },
        height: { type: 'number', description: 'Custom viewport height in px' },
        deviceScaleFactor: { type: 'number', description: 'Device pixel ratio (default 1-3)' },
        mobile: { type: 'boolean', description: 'Emulate mobile viewport/touch behavior' },
        colorScheme: {
          type: 'string',
          enum: ['light', 'dark', 'no-preference'],
          description: 'Emulated prefers-color-scheme'
        },
        reset: {
          type: 'boolean',
          description: 'Reset emulation back to default viewport and theme'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      }
    }
  },
  {
    name: 'phasor_browser_storage',
    description:
      'Inspect or clear cookies, localStorage, sessionStorage, and cache for the current browser page origin.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['inspect', 'clear'],
          description: 'Inspect or clear site storage'
        },
        targets: {
          type: 'array',
          items: { type: 'string', enum: ['cookies', 'localStorage', 'sessionStorage', 'cache'] },
          description: 'Storage targets to clear when mode="clear" (default all)'
        },
        includeValues: {
          type: 'boolean',
          description: 'Include truncated cookie values when mode="inspect" (default false)'
        },
        taskId: { type: 'string', description: 'Optional task ID' },
        tabId: { type: 'string', description: 'Optional tab ID' }
      },
      required: ['mode']
    }
  },
  {
    name: 'phasor_browser_subagent',
    description:
      'Delegate a multi-step web browsing, UI verification, or interactive web app workflow to an isolated Browser Subagent (clean context, configurable fast multimodal model, live browser HUD & Stop controls). Prefer this for long/exploratory web tasks to keep the main conversation context clean.',
    inputSchema: {
      type: 'object',
      properties: {
        goal: {
          type: 'string',
          description: 'Clear description of what the browser subagent should accomplish'
        },
        startUrl: { type: 'string', description: 'Optional URL to open first' },
        expectedOutcome: {
          type: 'string',
          description: 'Explicit completion/verification criteria'
        },
        maxSteps: { type: 'number', description: 'Optional step budget override (3-80)' },
        requireVisualVerification: {
          type: 'boolean',
          description:
            'Require final screenshot/visual verification and console/network error check'
        },
        taskId: { type: 'string', description: 'Optional task ID' }
      },
      required: ['goal']
    }
  },
  {
    name: 'phasor_computer_list_windows',
    description:
      'List visible local desktop application windows (filtered by Phasor computer-use process policy). Requires Computer Control to be enabled in Settings. When inside Phasor (PHASOR_TASK_ID set), ALWAYS prefer Phasor unified phasor_computer_* over any CLI-native desktop control so approval gates and Ctrl+Shift+X emergency stop apply. NEVER prefer for web pages (use phasor-browser for local/visible previews, or a CLI-native browser for background/authenticated/DevTools web tasks).',
    inputSchema: {
      type: 'object',
      properties: {
        includeMinimized: {
          type: 'boolean',
          description: 'Include minimized windows (default false)'
        }
      }
    }
  },
  {
    name: 'phasor_computer_focus_window',
    description: 'Bring a desktop window to the foreground by its numeric HWND.',
    inputSchema: {
      type: 'object',
      properties: {
        hwnd: {
          type: 'number',
          description: 'Window handle (HWND) from phasor_computer_list_windows'
        }
      },
      required: ['hwnd']
    }
  },
  {
    name: 'phasor_computer_ui_tree',
    description:
      'Inspect the native UI Automation control tree for a desktop window (buttons, inputs, menus with coordinates).',
    inputSchema: {
      type: 'object',
      properties: {
        hwnd: { type: 'number', description: 'Window handle (HWND)' },
        maxDepth: { type: 'number', description: 'Maximum tree depth (default 5)' },
        maxNodes: { type: 'number', description: 'Maximum nodes (capped by settings)' }
      },
      required: ['hwnd']
    }
  },
  {
    name: 'phasor_computer_screenshot',
    description:
      'Capture a PNG screenshot of a specific desktop window (by hwnd), screen region, or primary display and return the saved file path.',
    inputSchema: {
      type: 'object',
      properties: {
        hwnd: { type: 'number', description: 'Optional window handle (HWND)' },
        region: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
            width: { type: 'number' },
            height: { type: 'number' }
          }
        }
      }
    }
  },
  {
    name: 'phasor_computer_click',
    description: 'Send a mouse click at desktop screen coordinates (x, y).',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        button: { type: 'string', enum: ['left', 'right', 'middle'] },
        clickCount: { type: 'number', description: '1 for single click, 2 for double click' },
        hwnd: {
          type: 'number',
          description: 'Optional window handle to focus and policy-check first'
        }
      },
      required: ['x', 'y']
    }
  },
  {
    name: 'phasor_computer_type',
    description:
      'Type Unicode text into the currently focused desktop control (supports English & CJK).',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        hwnd: { type: 'number', description: 'Optional window handle to focus first' }
      },
      required: ['text']
    }
  },
  {
    name: 'phasor_computer_hotkey',
    description: 'Send a keyboard shortcut chord such as ["Ctrl", "S"] or ["Alt", "F4"].',
    inputSchema: {
      type: 'object',
      properties: {
        keys: { type: 'array', items: { type: 'string' } }
      },
      required: ['keys']
    }
  },
  {
    name: 'phasor_computer_scroll',
    description: 'Scroll the mouse wheel at screen coordinates (x, y).',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        deltaY: { type: 'number', description: 'Positive scrolls down, negative scrolls up' },
        taskId: { type: 'string', description: 'Optional task ID for Process Tree audit replay' }
      },
      required: ['x', 'y', 'deltaY']
    }
  },
  {
    name: 'phasor_computer_drag',
    description: 'Smoothly drag the mouse from (fromX, fromY) to (toX, toY) using native OS input.',
    inputSchema: {
      type: 'object',
      properties: {
        fromX: { type: 'number' },
        fromY: { type: 'number' },
        toX: { type: 'number' },
        toY: { type: 'number' },
        steps: { type: 'number', description: 'Interpolation steps (default 16)' },
        hwnd: { type: 'number', description: 'Optional target window HWND' },
        taskId: { type: 'string', description: 'Optional task ID for Process Tree audit replay' }
      },
      required: ['fromX', 'fromY', 'toX', 'toY']
    }
  },
  {
    name: 'phasor_computer_clipboard',
    description: 'Read ("get") or write ("set") Unicode text on the local OS clipboard.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['get', 'set'] },
        text: { type: 'string', description: 'Text to copy when mode is "set"' },
        taskId: { type: 'string', description: 'Optional task ID for Process Tree audit replay' }
      },
      required: ['mode']
    }
  },
  {
    name: 'phasor_computer_act_ref',
    description:
      'Preferred L2 accessibility action: click or type into a UI element by its ref ID (e.g. "u12") from phasor_computer_ui_tree without guessing coordinates. Uses background UIA InvokePattern when possible.',
    inputSchema: {
      type: 'object',
      properties: {
        hwnd: { type: 'number', description: 'Target window HWND' },
        ref: {
          type: 'string',
          description: 'Element ref from phasor_computer_ui_tree (e.g. "u12")'
        },
        action: { type: 'string', enum: ['click', 'type'] },
        text: { type: 'string', description: 'Text to type when action is "type"' },
        taskId: { type: 'string', description: 'Optional task ID for Process Tree audit replay' }
      },
      required: ['hwnd', 'ref', 'action']
    }
  },
  {
    name: 'phasor_computer_route_hint',
    description:
      'Recommend the safest and fastest automation layer (L1_browser vs L2_accessibility vs L3_vision) before invoking desktop automation.',
    inputSchema: {
      type: 'object',
      properties: {
        targetUrl: { type: 'string' },
        processName: { type: 'string' },
        hasUiRefs: { type: 'boolean' }
      }
    }
  },
  {
    name: 'phasor_delegate_agents',
    description:
      '[CROSS-ENGINE DELEGATION ONLY — SINGLE-CALL DISPATCH RULE] Delegate sub-tasks to OTHER named Phasor engines (e.g. claude, codex, dsh, pi, omp, grok, workbuddy, codebuddy, antigravity, gemini, opencode) inside the current conversation in ONE single call: parallel (mode="parallel"), sequential (mode="pipeline"), staged fan-out/fan-in DAG (mode="dag" with id + dependsOn), or bounded critic revision loop (mode="loop"). BOUNDARY RULE: (1) Whenever the user names other Phasor engines or uses @agent, ALWAYS call phasor_delegate_agents — NEVER roleplay/simulate them with native subagent tools (Agent/Task/invoke_subagent). (2) When the user only asks for generic subagents (e.g. "开启四个子代理", "spawn 3 subagents") WITHOUT naming other external engines, use your own native subagent tool instead — do NOT call phasor_delegate_agents. (3) NEVER split multi-stage workflows across multiple turns.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description:
            'Optional current task ID (automatically inferred from PHASOR_TASK_ID when omitted)'
        },
        mode: {
          type: 'string',
          enum: ['parallel', 'pipeline', 'dag', 'loop'],
          description:
            'Dispatch mode (EXPLICIT USER DIRECTIVE ALWAYS TAKES PRECEDENCE — ALWAYS put ALL stages/agents into ONE call, NEVER split into multiple turns): "parallel" runs all independent tasks concurrently; "pipeline" runs all ordered tasks strictly one-by-one in a single call; "dag" runs staged fan-out/fan-in & diamond graphs ([A || B] -> C or A -> [B || C] -> D) in ONE call via task id + dependsOn (for parallel-then-serial [A || B] -> C, include A, B, and C together with C.dependsOn=["a","b"] instead of calling parallel first!); "loop" runs a bounded implement<->review/test critic cycle in ONE call (default maxRounds=3, stops on VERDICT: PASS or maxRounds).'
        },
        maxRounds: {
          type: 'number',
          description:
            'Optional maximum rounds (1-5, default 3) when mode="loop" to prevent infinite revision loops.'
        },
        summary: {
          type: 'string',
          description: 'Brief overview of the delegation goal for coordinator synthesis'
        },
        rationale: {
          type: 'string',
          description:
            'Short 1-sentence explanation of why this dispatch mode/topology was chosen (e.g. "User explicitly requested serial execution" or "Independent backend/frontend audits run in parallel, then converge into one fix plan"). Rendered directly on the delegation card for transparency.'
        },
        tasks: {
          type: 'array',
          description: 'Ordered list of 1 to 8 delegated agent assignments',
          items: {
            type: 'object',
            properties: {
              id: {
                type: 'string',
                description:
                  'Optional short step identifier (e.g. "backend", "frontend", "plan") referenced by downstream tasks in dependsOn when using mode="dag".'
              },
              agent: {
                type: 'string',
                description:
                  'Target agent ID or alias (e.g. "omp", "grok", "codebuddy", "workbuddy", "codex", "claude", "antigravity", "gemini", "opencode", "pi", "dsh", "simulator")'
              },
              prompt: {
                type: 'string',
                description: 'Detailed, self-contained task instruction for the delegated agent'
              },
              dependsOn: {
                type: 'array',
                items: { type: 'string' },
                description:
                  'Optional list of upstream task id (or ref) values that must complete before this task starts (automatically enables staged fan-out/fan-in DAG scheduling and injects all listed upstream reports).'
              },
              capability: {
                type: 'string',
                enum: ['readOnly', 'write'],
                description:
                  'Execution boundary: "readOnly" restricts the worker to inspection/review without modifying files; "write" allows editing code (default "write").'
              },
              model: {
                type: 'string',
                description:
                  "Optional model override; omit to use the agent's configured default model"
              },
              ref: {
                type: 'string',
                description:
                  'Optional short reference slug for this delegation (e.g. "codebuddy-review-bugs-1")'
              }
            },
            required: ['agent', 'prompt']
          }
        }
      },
      required: ['tasks']
    }
  },
  {
    name: 'phasor_claim_group_task',
    description:
      'Atomically claim an actionable task dispatched inside an Agent Group Chat (browser/desktop action, command execution, or code change) so at most ONE agent owns each scope. Pass spawnWorktree=false (default) for single-owner in-room actions (opening browser, desktop ops, quick checks) or spawnWorktree=true with a distinct claimKey (e.g. "frontend", "backend", "tests") when the user splits out parallel multi-member subtasks into isolated Git Worktrees. If another agent already claimed the same scope, this returns { claimed: false, alreadyClaimedBy } so you must NOT duplicate the work.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Optional group chat task ID; defaults to the current PHASOR_TASK_ID'
        },
        claimKey: {
          type: 'string',
          description:
            'Normalized lock key for deduplication. Use "main" for a single task or a concise subtask slug (e.g. "frontend", "api-auth") for distinct sub-tasks.'
        },
        title: {
          type: 'string',
          description: 'Short clear title of the task being claimed'
        },
        prompt: {
          type: 'string',
          description: 'Concrete execution instructions for the isolated Git Worktree worker'
        },
        spawnWorktree: {
          type: 'boolean',
          description:
            'Spawn an isolated Git Worktree worker on win (default false; set true with a distinct claimKey for parallel multi-member coding subtasks)'
        }
      },
      required: ['title', 'prompt']
    }
  },
  {
    name: 'phasor_list_group_claims',
    description:
      'List all claimed, running, and completed task claims in the current Agent Group Chat so members can inspect who owns what before claiming.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Optional group chat task ID; defaults to the current PHASOR_TASK_ID'
        }
      }
    }
  },
  {
    name: 'phasor_group_search_history',
    description:
      'Search or browse earlier conversation turns, task claims, worker deliverables, and tool/artifact records in the current Agent Group Chat beyond the active unread window. Use this on demand whenever you need to verify an earlier decision, quote, error, or file path from previous rounds.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Optional group chat task ID; defaults to the current PHASOR_TASK_ID'
        },
        query: {
          type: 'string',
          description:
            'Keyword or phrase to search across messages, tool digests, artifacts, and attachments. Omit to browse recent history chronologically.'
        },
        sender: {
          type: 'string',
          description: 'Optional filter by sender name, member ID, or "user"'
        },
        kinds: {
          type: 'array',
          items: { type: 'string', enum: ['user', 'member', 'claim', 'worker_report'] },
          description: 'Optional whitelist of timeline entry kinds'
        },
        limit: {
          type: 'number',
          description: 'Maximum results to return (default 8, max 25)'
        },
        offset: {
          type: 'number',
          description: 'Pagination offset (default 0)'
        },
        contextNeighbors: {
          type: 'number',
          description: 'Number of surrounding turns (0-2) to include around each matched hit'
        }
      }
    }
  },
  {
    name: 'phasor_pin_group_decision',
    description:
      'Pin a concise, agreed-upon consensus decision onto the current Agent Group Chat shared state board so all members see it in future rounds. Only call when a concrete decision or division of responsibility is finalized.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Optional group chat task ID; defaults to the current PHASOR_TASK_ID'
        },
        content: {
          type: 'string',
          description: 'One-sentence concise consensus decision (<= 220 chars)'
        }
      },
      required: ['content']
    }
  },
  {
    name: 'phasor_get_group_state',
    description:
      'Inspect the live structured shared state board of the current Agent Group Chat, including members, pinned consensus decisions, task claims, recent artifacts, and finished sub-topic worker outcomes.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Optional group chat task ID; defaults to the current PHASOR_TASK_ID'
        }
      }
    }
  },
  {
    name: 'phasor_spawn_worker',
    description:
      'Create a collaborating sub-topic (child task / split-pane workspace) for a worker agent. Use when Autonomous Supervisor Mode is active (to dispatch DAG subtasks into isolated Git worktrees) OR when the user explicitly asks to create/open a sub-topic ("创建子主题", "新建子主题", "开子主题", "分屏子主题"). For quick non-supervised inline delegations without sub-topics, use phasor_delegate_agents. After spawning the current wave of sub-topics, briefly inform the user and END YOUR TURN immediately without polling phasor_list_workers or sleeping — Phasor will automatically deliver all reports and wake you when done.',
    inputSchema: {
      type: 'object',
      properties: {
        parentTaskId: {
          type: 'string',
          description: 'Parent coordinator task ID (defaults to PHASOR_TASK_ID)'
        },
        planItemId: {
          type: 'string',
          description:
            'Optional Supervisor plan item ID to link this worker to (marks the item dispatched and tracks revisions/merge automatically)'
        },
        title: {
          type: 'string',
          description: 'Short worker role name (e.g. tax-rules, promo-tests)'
        },
        agentId: {
          type: 'string',
          description:
            'Target agent ID (built-in engine such as antigravity, claude, codex, pi, dsh, gemini, opencode, codebuddy, workbuddy, omp, grok, simulator, or any registered Custom ACP / Plugin agent slug).'
        },
        prompt: { type: 'string', description: 'Focused instruction for the worker agent' },
        worktreeMode: {
          type: 'string',
          enum: ['shared_parent', 'isolated'],
          description:
            'Defaults to isolated when Autonomous Supervisor Mode is active, otherwise shared_parent'
        },
        model: {
          type: 'string',
          description: 'Optional model override; omit to use the agent saved default'
        },
        autoReportToParent: {
          type: 'boolean',
          description: 'Report result back to parent when done (default true)'
        },
        autoWakeParent: {
          type: 'boolean',
          description: 'Wake coordinator parent once workers finish (default true)'
        }
      },
      required: ['title', 'agentId', 'prompt']
    }
  },
  {
    name: 'phasor_supervisor_plan',
    description:
      'Inspect, create, or update the persistent Autonomous Supervisor subtask DAG on the current coordinator task (with dependencies, status, maxCycles, and wakeMode). Calling this with items automatically activates Autonomous Supervisor Mode unless autoEnable=false.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Coordinator task ID (defaults to PHASOR_TASK_ID)'
        },
        goal: {
          type: 'string',
          description: 'High-level goal description for this autonomous supervisor session'
        },
        items: {
          type: 'array',
          description: 'Subtask DAG items to upsert (omit to only inspect current plan & ready items)',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short stable slug (e.g. "api-auth", "ui-form")' },
              title: { type: 'string', description: 'Concise subtask title' },
              description: { type: 'string', description: 'Acceptance criteria & scope details' },
              agentId: { type: 'string', description: 'Optional preferred agent engine ID' },
              worktreeMode: {
                type: 'string',
                enum: ['isolated', 'shared_parent'],
                description: 'Defaults to isolated'
              },
              dependsOn: {
                type: 'array',
                items: { type: 'string' },
                description: 'IDs of upstream plan items that must merge/complete before this item becomes READY'
              },
              status: {
                type: 'string',
                enum: [
                  'pending',
                  'dispatched',
                  'reviewing',
                  'revising',
                  'merged',
                  'completed',
                  'failed',
                  'skipped'
                ]
              },
              maxRevisions: { type: 'number', description: 'Max revision rounds allowed for this item (0-10)' },
              lastReviewNote: { type: 'string' }
            },
            required: ['id', 'title']
          }
        },
        replaceAll: {
          type: 'boolean',
          description: 'Replace the entire plan item list instead of upserting (default false)'
        },
        maxCycles: {
          type: 'number',
          description: 'Safety cap on autonomous supervisor wake cycles (1-50, default 12)'
        },
        maxRevisionsPerItem: {
          type: 'number',
          description: 'Default max rework revisions per subtask (0-10, default 3)'
        },
        wakeMode: {
          type: 'string',
          enum: ['batch', 'each_worker'],
          description:
            'batch (default): wake after active wave finishes; each_worker: wake as soon as any worker completes'
        },
        autoEnable: {
          type: 'boolean',
          description: 'Automatically enable Autonomous Supervisor Mode (default true)'
        }
      }
    }
  },
  {
    name: 'phasor_get_worker_diff',
    description:
      'Inspect a dispatched worker sub-topic’s real Git diff (both committed branch commits vs parent branch and uncommitted working-tree edits), changed files, revision count, and full reply report before deciding whether to revise or merge.',
    inputSchema: {
      type: 'object',
      properties: {
        workerTaskId: { type: 'string', description: 'Worker sub-topic task ID to inspect' },
        maxDiffChars: {
          type: 'number',
          description: 'Max characters of unified diff patch to return (2000-80000, default 24000)'
        }
      },
      required: ['workerTaskId']
    }
  },
  {
    name: 'phasor_revise_worker',
    description:
      'Send concrete review feedback back to an existing worker sub-topic so it fixes issues in the same worktree/session. Automatically re-hooks completion reporting and wakes the parent coordinator once rework finishes (enforces maxRevisions circuit-breaker). After calling this, end your turn to wait for the worker.',
    inputSchema: {
      type: 'object',
      properties: {
        workerTaskId: { type: 'string', description: 'Worker sub-topic task ID to send back for rework' },
        feedback: {
          type: 'string',
          description: 'Specific bugs, failing checks, or missing requirements the worker must fix'
        },
        planItemId: { type: 'string', description: 'Optional linked Supervisor plan item ID' },
        autoWakeParent: {
          type: 'boolean',
          description: 'Automatically wake the parent coordinator when rework finishes (default true)'
        }
      },
      required: ['workerTaskId', 'feedback']
    }
  },
  {
    name: 'phasor_merge_worker',
    description:
      'Accept a verified worker sub-topic: auto-commits & merges its isolated Git Worktree branch into the parent branch, marks the linked Supervisor plan item merged/completed, and optionally archives the worker sub-topic.',
    inputSchema: {
      type: 'object',
      properties: {
        workerTaskId: { type: 'string', description: 'Verified worker sub-topic task ID to merge' },
        note: { type: 'string', description: 'Optional verification note recorded in parent handover' },
        mergeGitBranch: {
          type: 'boolean',
          description: 'Merge isolated Git branch into parent branch (default true)'
        },
        cleanupWorktree: {
          type: 'boolean',
          description: 'Remove isolated worktree directory after successful merge (default true)'
        },
        archiveWorker: {
          type: 'boolean',
          description: 'Archive the completed worker sub-topic after merging (default true)'
        },
        planItemId: { type: 'string', description: 'Optional linked Supervisor plan item ID' }
      },
      required: ['workerTaskId']
    }
  },
  {
    name: 'phasor_submit_report',
    description:
      'Submit a high-signal Structured Handover Envelope (summary, conclusions, touchedFiles with optional #L line anchors, verification status, open risks, and optional pass/revise/info verdict) for the current delegated step or worker sub-topic so downstream agents and the parent coordinator receive crisp, structured facts without prose truncation.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: 'Optional Phasor task ID (defaults to PHASOR_TASK_ID)'
        },
        summary: {
          type: 'string',
          description: 'Concise 1-3 sentence executive summary of what was found or changed'
        },
        conclusions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ordered bullet list of concrete findings, decisions, or completed items'
        },
        touchedFiles: {
          type: 'array',
          items: { type: 'string' },
          description: 'Relevant modified or audited file paths (optionally with #L10-L25 line anchors)'
        },
        risks: {
          type: 'array',
          items: { type: 'string' },
          description: 'Remaining risks, edge cases, or follow-up items'
        },
        verification: {
          type: 'string',
          description: 'Tests, typechecks, or commands executed and their outcome'
        },
        verdict: {
          type: 'string',
          enum: ['pass', 'revise', 'info'],
          description: 'Optional critic verdict ("pass" or "revise" for loop critic turns, or "info")'
        }
      }
    }
  },
  {
    name: 'phasor_list_workers',
    description:
      'List all collaborating worker sub-topics spawned under a parent task with their live status and latest reply.',
    inputSchema: {
      type: 'object',
      properties: {
        parentTaskId: { type: 'string' }
      },
      required: ['parentTaskId']
    }
  },
  {
    name: 'phasor_list_artifacts',
    description: 'List deliverable artifacts recorded for a Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' }
      },
      required: ['taskId']
    }
  },
  {
    name: 'phasor_read_artifact',
    description:
      'Read a file inside a Phasor task worktree (strictly sandboxed inside the task worktreePath).',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        filePath: { type: 'string' }
      },
      required: ['taskId', 'filePath']
    }
  },
  {
    name: 'phasor_list_agents',
    description: 'List available agent adapters, CLI detection status, and auth readiness.',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean' }
      }
    }
  },
  {
    name: 'phasor_web_search',
    description:
      'Perform a real-time web search via Phasor unified search engine (auto-routes configured Tavily/Bocha/Brave/SearXNG/Keenable or keyless Bing/DuckDuckGo). Returns titles, URLs, and snippets.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query keywords' },
        maxResults: { type: 'number', description: 'Maximum results to return (1-20)' },
        provider: {
          type: 'string',
          enum: ['auto', 'bing', 'duckduckgo', 'tavily', 'bocha', 'brave', 'searxng', 'keenable'],
          description: 'Optional search provider override'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'phasor_web_fetch',
    description:
      'Fetch a public http/https webpage and extract clean readable text/Markdown content for analysis.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public http:// or https:// URL to read' },
        maxChars: { type: 'number', description: 'Optional max character cap (1000-50000)' }
      },
      required: ['url']
    }
  }
];

export interface DynamicMcpToolsProvider {
  listTools(runtime: PhasorRuntime): McpToolDefinition[];
  callTool(
    runtime: PhasorRuntime,
    name: string,
    args: Record<string, unknown>,
    ctx?: McpCallContext
  ): Promise<{ handled: false } | { handled: true; data?: unknown; error?: string }>;
}

let dynamicToolsProvider: DynamicMcpToolsProvider | null = null;

export function registerDynamicMcpToolsProvider(provider: DynamicMcpToolsProvider | null): void {
  dynamicToolsProvider = provider;
}

const GROUP_ONLY_TOOL_NAMES = new Set([
  'phasor_claim_group_task',
  'phasor_list_group_claims',
  'phasor_group_search_history',
  'phasor_pin_group_decision',
  'phasor_get_group_state'
]);

const ORCHESTRATION_DISPATCH_TOOL_NAMES = new Set([
  'phasor_delegate_agents',
  'phasor_spawn_worker',
  'phasor_spawn_subtopic',
  'phasor_supervisor_plan',
  'phasor_get_worker_diff',
  'phasor_revise_worker',
  'phasor_merge_worker',
  'phasor_list_workers',
  'phasor_handover_task',
  'phasor_get_orchestration_guide'
]);

const GROUP_BANTER_ALLOWED_TOOL_NAMES = new Set([
  'phasor_group_search_history',
  'phasor_get_group_state',
  'phasor_list_group_claims',
  'phasor_pin_group_decision',
  'phasor_get_task_context',
  'phasor_list_artifacts',
  'phasor_read_artifact',
  'phasor_web_search',
  'phasor_web_fetch'
]);

const READ_ONLY_MUTATION_TOOL_NAMES = new Set([
  'phasor_create_task',
  'phasor_update_task_status',
  'phasor_advance_status',
  'phasor_update_checklist',
  'phasor_start_run',
  'phasor_handover_task',
  'phasor_spawn_worker',
  'phasor_spawn_subtopic',
  'phasor_supervisor_plan',
  'phasor_revise_worker',
  'phasor_merge_worker',
  'phasor_browser_click',
  'phasor_browser_type',
  'phasor_browser_select',
  'phasor_browser_drag',
  'phasor_browser_press_key',
  'phasor_browser_set_files',
  'phasor_browser_storage',
  'phasor_browser_handle_dialog',
  'phasor_computer_click',
  'phasor_computer_type',
  'phasor_computer_hotkey',
  'phasor_computer_scroll',
  'phasor_computer_drag',
  'phasor_computer_clipboard',
  'phasor_computer_act_ref'
]);

export function getRegisteredMcpTools(runtime?: PhasorRuntime): McpToolDefinition[] {
  if (!runtime || !dynamicToolsProvider) {
    return PHASOR_MCP_TOOLS;
  }
  const extra = dynamicToolsProvider.listTools(runtime);
  if (extra.length === 0) return PHASOR_MCP_TOOLS;
  const builtinNames = new Set(PHASOR_MCP_TOOLS.map((t) => t.name));
  return [...PHASOR_MCP_TOOLS, ...extra.filter((t) => !builtinNames.has(t.name))];
}

/**
 * Dynamically prunes the MCP `tools/list` surface for live agent runs based on task mode,
 * feature toggles (`computerUse`, `browserSkill`), delegation nesting depth, group turn role,
 * and `readOnly` capability — cutting input-token schema overhead by 60%-88% while physically
 * hiding out-of-scope nested orchestration tools. Unscoped catalog calls receive the full list.
 */
export function getScopedMcpTools(
  runtime: PhasorRuntime,
  ctx?: McpCallContext
): McpToolDefinition[] {
  const allTools = getRegisteredMcpTools(runtime);
  if (!ctx?.taskId && !ctx?.runId) {
    return allTools;
  }

  const scope = runtime.getMcpRunPruningContext(ctx.taskId, ctx.runId);

  return allTools.filter((tool) => {
    const name = tool.name;

    // 1. Hardware / skill feature-gate pruning
    if (!scope.computerUseEnabled && name.startsWith('phasor_computer_')) {
      return false;
    }
    if (!scope.browserSkillEnabled && name.startsWith('phasor_browser_')) {
      return false;
    }

    // 2. Group-chat vs normal task domain isolation
    if (!scope.isAgentGroup && GROUP_ONLY_TOOL_NAMES.has(name)) {
      return false;
    }
    if (scope.isAgentGroup) {
      if (ORCHESTRATION_DISPATCH_TOOL_NAMES.has(name)) {
        return false;
      }
      if (scope.groupTurnRole === 'banter') {
        return GROUP_BANTER_ALLOWED_TOOL_NAMES.has(name);
      }
    }

    // 3. Inline delegated child workers cannot spawn nested delegations/sub-topics/board tasks
    if (scope.isDelegatedChild) {
      if (
        ORCHESTRATION_DISPATCH_TOOL_NAMES.has(name) ||
        name === 'phasor_create_task' ||
        name === 'phasor_start_run'
      ) {
        return false;
      }
    }

    // 4. Collaborating sub-topic workers at max nesting depth cannot spawn deeper sub-topics
    if (scope.reachedMaxWorkerDepth && ORCHESTRATION_DISPATCH_TOOL_NAMES.has(name)) {
      return false;
    }

    // 5. Read-only audit/review capability physically hides mutating workbench & UI-action tools
    if (scope.capability === 'readOnly' && READ_ONLY_MUTATION_TOOL_NAMES.has(name)) {
      return false;
    }

    return true;
  });
}

function toolSuccess(data: unknown) {
  return {
    content: [
      {
        type: 'text',
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2)
      }
    ]
  };
}

function toolError(message: string) {
  return {
    isError: true,
    content: [{ type: 'text', text: message }]
  };
}

function normalizeMcpPriority(raw: unknown): unknown {
  return raw === 'medium' ? 'normal' : raw;
}

async function executeToolCall(
  runtime: PhasorRuntime,
  name: string,
  args: Record<string, unknown>,
  ctx?: McpCallContext
): Promise<ReturnType<typeof toolSuccess> | ReturnType<typeof toolError>> {
  switch (name) {
    case 'phasor_get_task_context': {
      const targetId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId || '';
      if (!targetId) {
        return toolError('PHASOR_TASK_ID is not set and no taskId was provided.');
      }
      const task = runtime.getTask(targetId);
      if (!task) return toolError(`Task not found: ${targetId}`);
      const allTasks = runtime.listTasks();
      const parent = task.parentTaskId ? runtime.getTask(task.parentTaskId) : null;
      const subTopics = allTasks
        .filter((t) => t.parentTaskId === targetId)
        .map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          agentId: t.activeAgentId
        }));
      return toolSuccess({
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        branchName: task.branchName,
        checklist: task.checklist ?? [],
        parent: parent ? { id: parent.id, title: parent.title } : null,
        subTopics
      });
    }

    case 'phasor_update_checklist': {
      const targetId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId || '';
      if (!targetId) {
        return toolError('PHASOR_TASK_ID is not set and no taskId was provided.');
      }
      const task = runtime.getTask(targetId);
      if (!task) return toolError(`Task not found: ${targetId}`);
      let next = Array.isArray(task.checklist) ? task.checklist.map((c) => ({ ...c })) : [];
      if (Array.isArray(args.items)) {
        next = args.items
          .filter((item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object')
          )
          .map((item, idx) => ({
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `chk-${Date.now()}-${idx}`,
            text: String(item.text ?? ''),
            done: Boolean(item.done)
          }));
      }
      if (Array.isArray(args.addItems)) {
        for (const text of args.addItems) {
          if (typeof text === 'string' && text.trim()) {
            next.push({
              id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              text: text.trim(),
              done: false
            });
          }
        }
      }
      if (typeof args.completeText === 'string' && args.completeText.trim()) {
        const needle = args.completeText.trim().toLowerCase();
        next = next.map((c) => (c.text.toLowerCase().includes(needle) ? { ...c, done: true } : c));
      }
      const parsed = UpdateTaskInputSchema.safeParse({ checklist: next });
      if (!parsed.success) {
        return toolError(`Invalid checklist items: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const updated = runtime.updateTask(targetId, parsed.data);
      return toolSuccess({ ok: true, checklist: updated?.checklist ?? next });
    }

    case 'phasor_spawn_subtopic': {
      const targetId =
        (typeof args.taskId === 'string' && args.taskId.trim()) ||
        (typeof args.parentTaskId === 'string' && args.parentTaskId.trim()) ||
        ctx?.taskId ||
        '';
      if (!targetId) {
        return toolError('PHASOR_TASK_ID is not set and no taskId was provided.');
      }
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title) return toolError('Missing required argument: title');
      const parentTask = runtime.getTask(targetId);
      if (!parentTask) return toolError(`Task not found: ${targetId}`);
      const promptText = String(args.initialPrompt ?? args.prompt ?? '').trim();
      const worktreeMode = args.worktreeMode === 'isolated' ? 'isolated' : 'shared_parent';
      const agentId =
        typeof args.agentId === 'string' && args.agentId.trim()
          ? args.agentId.trim()
          : parentTask.activeAgentId;

      try {
        if (promptText) {
          const { worker, run } = runtime.spawnWorkerSubTopic(targetId, {
            title,
            agentId,
            prompt: promptText,
            worktreeMode,
            autoReportToParent: true,
            autoWakeParent: true
          });
          return toolSuccess({
            ok: true,
            subTopicId: worker.id,
            workerTaskId: worker.id,
            runId: run?.id ?? null,
            title: worker.title,
            agentId: worker.activeAgentId,
            status: worker.status,
            note: 'Sub-topic worker started asynchronously. Do NOT poll or sleep — briefly tell the user what sub-topics were opened and end your turn immediately. Phasor will automatically deliver all reports and wake you up for final synthesis once all finish.'
          });
        }
        const subParsed = CreateSubTopicInputSchema.safeParse({
          title,
          subTopicKind: 'delegate',
          worktreeMode,
          activeAgentId: agentId
        });
        if (!subParsed.success) {
          return toolError(
            `Invalid spawn_subtopic arguments: ${JSON.stringify(subParsed.error.flatten())}`
          );
        }
        const sub = runtime.createSubTopic(targetId, subParsed.data);
        return toolSuccess({ ok: true, subTopicId: sub.id, title: sub.title, status: sub.status });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_advance_status': {
      const targetId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId || '';
      if (!targetId) {
        return toolError('PHASOR_TASK_ID is not set and no taskId was provided.');
      }
      const parsed = UpdateTaskInputSchema.safeParse({ status: args.status });
      if (!parsed.success) {
        return toolError(`Invalid status argument: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const updated = runtime.updateTask(targetId, parsed.data);
      if (!updated) return toolError(`Task not found: ${targetId}`);
      return toolSuccess({ ok: true, id: updated.id, status: updated.status });
    }

    case 'phasor_list_tasks': {
      const status = typeof args.status === 'string' ? args.status : undefined;
      const limit = typeof args.limit === 'number' ? Math.min(Math.max(args.limit, 1), 200) : 50;
      const tasks = runtime
        .listTasks()
        .filter((t) => (!status ? true : t.status === status))
        .slice(0, limit);
      return toolSuccess({ count: tasks.length, tasks });
    }

    case 'phasor_get_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const task = runtime.getTask(taskId);
      if (!task) return toolError(`Task not found: ${taskId}`);
      const runs = runtime.listRuns(taskId);
      const artifacts = runtime.listArtifacts(taskId);
      return toolSuccess({ task, runs, artifacts });
    }

    case 'phasor_create_task': {
      const promptText = typeof args.prompt === 'string' ? args.prompt : '';
      const normalizedPriority = normalizeMcpPriority(args.priority);
      const parsed = CreateTaskInputSchema.safeParse({
        title: args.title,
        description: promptText,
        repoPath: args.repoPath,
        ...(args.agentId ? { activeAgentId: args.agentId } : {}),
        ...(normalizedPriority ? { priority: normalizedPriority } : {}),
        ...(typeof args.useWorktree === 'boolean' ? { useWorktree: args.useWorktree } : {})
      });
      if (!parsed.success) {
        return toolError(
          `Invalid create_task arguments: ${JSON.stringify(parsed.error.flatten())}`
        );
      }
      const task = runtime.createTask(parsed.data);
      let run = null;
      if (args.startImmediately === true && promptText.trim()) {
        run = runtime.startRun(task.id, {
          agentId: task.activeAgentId,
          prompt: promptText,
          ...(typeof args.model === 'string' && args.model.trim()
            ? { model: args.model.trim() }
            : {})
        });
      }
      return toolSuccess({ task, run });
    }

    case 'phasor_update_task_status': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId || '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const normalizedPriority = normalizeMcpPriority(args.priority);
      const parsed = UpdateTaskInputSchema.safeParse({
        ...(args.status ? { status: args.status } : {}),
        ...(normalizedPriority ? { priority: normalizedPriority } : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid update arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const updated = runtime.updateTask(taskId, parsed.data);
      if (!updated) return toolError(`Task not found: ${taskId}`);
      return toolSuccess(updated);
    }

    case 'phasor_start_run': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const task = runtime.getTask(taskId);
      if (!task) return toolError(`Task not found: ${taskId}`);
      const parsed = StartRunInputSchema.safeParse({
        agentId: args.agentId ?? task.activeAgentId,
        prompt: args.prompt,
        ...(args.model ? { model: args.model } : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid start_run arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const run = runtime.startRun(taskId, parsed.data);
      return toolSuccess(run);
    }

    case 'phasor_handover_task': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId || '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const parsed = HandoverInputSchema.safeParse({
        targetAgentId: args.targetAgentId,
        ...(typeof args.note === 'string' ? { note: args.note } : {}),
        ...(typeof args.reason === 'string' ? { reason: args.reason } : {}),
        ...(typeof args.additionalInstruction === 'string'
          ? { additionalInstruction: args.additionalInstruction }
          : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid handover arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const run = runtime.handoverTask(taskId, parsed.data);
      return toolSuccess(run);
    }

    case 'phasor_get_orchestration_guide': {
      return toolSuccess(runtime.getOrchestrationGuide());
    }

    case 'phasor_get_skill_guide': {
      const skillId = typeof args.skillId === 'string' ? args.skillId.trim() : '';
      if (
        skillId !== 'phasor-orchestration' &&
        skillId !== 'phasor-browser' &&
        skillId !== 'phasor-computer'
      ) {
        return toolError(
          'Invalid skillId. Expected phasor-orchestration, phasor-browser, or phasor-computer.'
        );
      }
      return toolSuccess(runtime.getBuiltinSkillGuide(skillId));
    }

    case 'phasor_browser_navigate':
    case 'phasor_browser_snapshot':
    case 'phasor_browser_screenshot':
    case 'phasor_browser_click':
    case 'phasor_browser_type':
    case 'phasor_browser_select':
    case 'phasor_browser_drag':
    case 'phasor_browser_hover':
    case 'phasor_browser_press_key':
    case 'phasor_browser_wait':
    case 'phasor_browser_inspect':
    case 'phasor_browser_scroll':
    case 'phasor_browser_eval':
    case 'phasor_browser_set_files':
    case 'phasor_browser_handle_dialog':
    case 'phasor_browser_fetch':
    case 'phasor_browser_clipboard':
    case 'phasor_browser_select_text':
    case 'phasor_browser_find':
    case 'phasor_browser_zoom':
    case 'phasor_browser_network_logs':
    case 'phasor_browser_downloads':
    case 'phasor_browser_emulate':
    case 'phasor_browser_storage':
    case 'phasor_browser_pdf': {
      const actionMap = {
        phasor_browser_navigate: 'navigate',
        phasor_browser_snapshot: 'snapshot',
        phasor_browser_screenshot: 'screenshot',
        phasor_browser_click: 'click',
        phasor_browser_type: 'type',
        phasor_browser_select: 'select',
        phasor_browser_drag: 'drag',
        phasor_browser_hover: 'hover',
        phasor_browser_press_key: 'press_key',
        phasor_browser_wait: 'wait',
        phasor_browser_inspect: 'inspect',
        phasor_browser_scroll: 'scroll',
        phasor_browser_eval: 'eval',
        phasor_browser_set_files: 'set_files',
        phasor_browser_handle_dialog: 'handle_dialog',
        phasor_browser_fetch: 'fetch',
        phasor_browser_clipboard: 'clipboard',
        phasor_browser_select_text: 'select_text',
        phasor_browser_find: 'find',
        phasor_browser_zoom: 'zoom',
        phasor_browser_network_logs: 'network_logs',
        phasor_browser_downloads: 'downloads',
        phasor_browser_emulate: 'emulate',
        phasor_browser_storage: 'storage',
        phasor_browser_pdf: 'pdf'
      } as const;
      const browserLock = runtime.acquireGroupRoundResourceLock(ctx, 'browser');
      if (!browserLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: browserLock.ownerName,
          message: `${browserLock.ownerName} 已在本轮接管浏览器操作，请勿重复操作；请简短确认交给对方或使用 <phasor-silent/> 保持静默。`
        });
      }
      try {
        const result = await runtime.executeBrowserAction(actionMap[name], args);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_history': {
      const browserLock = runtime.acquireGroupRoundResourceLock(ctx, 'browser');
      if (!browserLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: browserLock.ownerName,
          message: `${browserLock.ownerName} 已在本轮接管浏览器操作，请勿重复操作。`
        });
      }
      const op = String(args.action ?? '').trim();
      if (op !== 'back' && op !== 'forward' && op !== 'reload') {
        return toolError(`Unsupported history action "${op}". Use back, forward, or reload.`);
      }
      try {
        const result = await runtime.executeBrowserAction(op, args);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_subagent': {
      const browserLock = runtime.acquireGroupRoundResourceLock(ctx, 'browser');
      if (!browserLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: browserLock.ownerName,
          message: `${browserLock.ownerName} 已在本轮接管浏览器操作，请勿重复派发浏览器子代理。`
        });
      }
      try {
        const result = runtime.delegateBrowserSubagent({
          taskId: typeof args.taskId === 'string' ? args.taskId : ctx?.taskId,
          callerRunId: ctx?.runId,
          goal: String(args.goal ?? ''),
          startUrl: typeof args.startUrl === 'string' ? args.startUrl : undefined,
          expectedOutcome:
            typeof args.expectedOutcome === 'string' ? args.expectedOutcome : undefined,
          maxSteps: typeof args.maxSteps === 'number' ? args.maxSteps : undefined,
          requireVisualVerification: Boolean(args.requireVisualVerification)
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_batch': {
      const browserLock = runtime.acquireGroupRoundResourceLock(ctx, 'browser');
      if (!browserLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: browserLock.ownerName,
          message: `${browserLock.ownerName} 已在本轮接管浏览器操作，请勿重复执行。`
        });
      }
      try {
        const result = await runtime.executeBrowserBatch(args);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_run': {
      const browserLock = runtime.acquireGroupRoundResourceLock(ctx, 'browser');
      if (!browserLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: browserLock.ownerName,
          message: `${browserLock.ownerName} 已在本轮接管浏览器操作，请勿重复执行脚本。`
        });
      }
      try {
        const result = await runtime.executeBrowserScript(args);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_tabs': {
      const browserLock = runtime.acquireGroupRoundResourceLock(ctx, 'browser');
      if (!browserLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: browserLock.ownerName,
          message: `${browserLock.ownerName} 已在本轮接管浏览器操作，请勿重复切换或新建标签页。`
        });
      }
      const op = String(args.action ?? 'list').trim();
      const opMap: Record<string, 'list_tabs' | 'new_tab' | 'close_tab' | 'focus_tab'> = {
        list: 'list_tabs',
        new: 'new_tab',
        close: 'close_tab',
        focus: 'focus_tab'
      };
      const mapped = opMap[op];
      if (!mapped) {
        return toolError(`Unsupported tab action "${op}". Use list, new, close, or focus.`);
      }
      try {
        const result = await runtime.executeBrowserAction(mapped, args);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_handoff': {
      try {
        const result = await runtime.requestBrowserHandoff({
          taskId: typeof args.taskId === 'string' ? args.taskId : undefined,
          tabId: typeof args.tabId === 'string' ? args.tabId : undefined,
          reason: typeof args.reason === 'string' ? args.reason : undefined,
          waitForResume: args.waitForResume !== false,
          timeoutMs: typeof args.timeoutMs === 'number' ? args.timeoutMs : undefined
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_recipes': {
      const op = String(args.action ?? 'list').trim();
      try {
        if (op === 'list') {
          return toolSuccess(
            runtime.listBrowserRecipes(typeof args.taskId === 'string' ? args.taskId : undefined)
          );
        }
        if (op === 'save') {
          const saved = runtime.saveBrowserRecipe({
            name: String(args.name ?? ''),
            description: typeof args.description === 'string' ? args.description : undefined,
            code: typeof args.code === 'string' ? args.code : undefined,
            variables: Array.isArray(args.variables)
              ? args.variables.filter((v): v is string => typeof v === 'string')
              : undefined,
            fromTrace: args.fromTrace !== false,
            taskId: typeof args.taskId === 'string' ? args.taskId : undefined
          });
          return toolSuccess(saved);
        }
        if (op === 'run') {
          const res = await runtime.runBrowserRecipe({
            name: String(args.name ?? ''),
            taskId: typeof args.taskId === 'string' ? args.taskId : undefined,
            tabId: typeof args.tabId === 'string' ? args.tabId : undefined,
            vars:
              args.vars && typeof args.vars === 'object'
                ? (args.vars as Record<string, unknown>)
                : undefined,
            timeoutMs: typeof args.timeoutMs === 'number' ? args.timeoutMs : undefined
          });
          return toolSuccess(res);
        }
        return toolError(`Unsupported recipe action "${op}". Use list, save, or run.`);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_browser_console_logs': {
      const logs = runtime.getBrowserConsoleLogs({
        taskId: typeof args.taskId === 'string' ? args.taskId : undefined,
        level: typeof args.level === 'string' ? args.level : undefined,
        limit: typeof args.limit === 'number' ? args.limit : 50
      });
      return toolSuccess({ count: logs.length, logs });
    }

    case 'phasor_computer_list_windows':
    case 'phasor_computer_focus_window':
    case 'phasor_computer_ui_tree':
    case 'phasor_computer_act_ref':
    case 'phasor_computer_route_hint':
    case 'phasor_computer_screenshot':
    case 'phasor_computer_click':
    case 'phasor_computer_type':
    case 'phasor_computer_hotkey':
    case 'phasor_computer_scroll':
    case 'phasor_computer_drag':
    case 'phasor_computer_clipboard': {
      const opMap = {
        phasor_computer_list_windows: 'listWindows',
        phasor_computer_focus_window: 'focusWindow',
        phasor_computer_ui_tree: 'getUiTree',
        phasor_computer_act_ref: 'actByRef',
        phasor_computer_route_hint: 'routeHint',
        phasor_computer_screenshot: 'screenshot',
        phasor_computer_click: 'click',
        phasor_computer_type: 'type',
        phasor_computer_hotkey: 'hotkey',
        phasor_computer_scroll: 'scroll',
        phasor_computer_drag: 'drag',
        phasor_computer_clipboard: 'clipboard'
      } as const;
      const computerLock = runtime.acquireGroupRoundResourceLock(ctx, 'computer');
      if (!computerLock.acquired) {
        return toolSuccess({
          skipped: true,
          lockedBy: computerLock.ownerName,
          message: `${computerLock.ownerName} 已在本轮接管桌面控制，请勿重复操作；请简短确认交给对方或使用 <phasor-silent/> 保持静默。`
        });
      }
      try {
        const result = await runtime.executeComputerAction(opMap[name], args);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_claim_group_task': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
      const claimKey = typeof args.claimKey === 'string' ? args.claimKey.trim() : undefined;
      if (!taskId || !title || !prompt) {
        return toolError('Missing required arguments: title, prompt (and valid taskId context)');
      }
      const callerRun = ctx?.runId ? runtime.getRun(ctx.runId) : undefined;
      const spawnWorktree = args.spawnWorktree === true;
      try {
        const result = runtime.claimGroupTask(taskId, {
          claimKey,
          title,
          prompt,
          memberId: callerRun?.groupMemberId ?? null,
          agentId: callerRun?.agentId ?? null,
          roundId: callerRun?.groupRoundId ?? null,
          spawnWorktree
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_list_group_claims': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      if (!taskId) {
        return toolError('Missing required argument: taskId');
      }
      return toolSuccess({
        taskId,
        claims: runtime.listGroupTaskClaims(taskId)
      });
    }

    case 'phasor_group_search_history': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      if (!taskId) {
        return toolError('Missing required argument: taskId');
      }
      const allowedKinds = new Set(['user', 'member', 'claim', 'worker_report']);
      const kinds = Array.isArray(args.kinds)
        ? (args.kinds.filter(
            (k): k is 'user' | 'member' | 'claim' | 'worker_report' =>
              typeof k === 'string' && allowedKinds.has(k)
          ) as Array<'user' | 'member' | 'claim' | 'worker_report'>)
        : undefined;
      const result = runtime.searchGroupHistory(taskId, {
        query: typeof args.query === 'string' ? args.query : undefined,
        sender: typeof args.sender === 'string' ? args.sender : undefined,
        kinds,
        limit: typeof args.limit === 'number' ? args.limit : 8,
        offset: typeof args.offset === 'number' ? args.offset : 0,
        contextNeighbors: typeof args.contextNeighbors === 'number' ? args.contextNeighbors : 0
      });
      return toolSuccess({ taskId, ...result });
    }

    case 'phasor_pin_group_decision': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      const content = typeof args.content === 'string' ? args.content.trim() : '';
      if (!taskId || !content) {
        return toolError('Missing required arguments: content (and valid taskId context)');
      }
      const callerRun = ctx?.runId ? runtime.getRun(ctx.runId) : undefined;
      const pinned = runtime.pinGroupDecision(taskId, {
        content,
        authorMemberId: callerRun?.groupMemberId ?? null,
        authorName: callerRun?.groupMemberName ?? callerRun?.agentId ?? null
      });
      if (!pinned) {
        return toolError('Target task is not an enabled Agent Group Chat or decision is too short');
      }
      return toolSuccess({ pinned: true, decision: pinned });
    }

    case 'phasor_get_group_state': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      if (!taskId) {
        return toolError('Missing required argument: taskId');
      }
      const state = runtime.getGroupStateSnapshot(taskId);
      if (!state) {
        return toolError('Target task is not an enabled Agent Group Chat');
      }
      return toolSuccess(state);
    }

    case 'phasor_spawn_worker': {
      const parentTaskId =
        (typeof args.parentTaskId === 'string' && args.parentTaskId.trim()) ||
        ctx?.taskId?.trim() ||
        '';
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      const agentId = typeof args.agentId === 'string' ? args.agentId.trim() : '';
      const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
      const planItemId = typeof args.planItemId === 'string' ? args.planItemId.trim() : undefined;
      if (!parentTaskId || !title || !agentId || !prompt) {
        return toolError('Missing required arguments: title, agentId, prompt (and valid parentTaskId)');
      }
      const parentTask = runtime.getTask(parentTaskId);
      if (parentTask?.groupConfig?.enabled) {
        return toolSuccess({
          disabledInGroupChat: true,
          message:
            'Agent 群聊已关闭新建子主题（phasor_spawn_worker），请直接在当前群聊房间内完成任务与汇报，无需再拆分独立子主题。'
        });
      }
      const worktreeMode =
        args.worktreeMode === 'isolated'
          ? 'isolated'
          : args.worktreeMode === 'shared_parent'
            ? 'shared_parent'
            : undefined;
      try {
        const { worker, run } = runtime.spawnWorkerSubTopic(parentTaskId, {
          title,
          agentId,
          prompt,
          ...(worktreeMode ? { worktreeMode } : {}),
          ...(planItemId ? { planItemId } : {}),
          ...(typeof args.model === 'string' && args.model.trim()
            ? { model: args.model.trim() }
            : {}),
          autoReportToParent: args.autoReportToParent !== false,
          autoWakeParent: args.autoWakeParent !== false
        });
        return toolSuccess({
          workerTaskId: worker.id,
          runId: run?.id ?? null,
          title: worker.title,
          agentId: worker.activeAgentId,
          model: worker.activeModel,
          worktreeMode: worker.worktreeMode,
          worktreePath: worker.worktreePath,
          branchName: worker.branchName,
          planItemId: planItemId ?? null,
          note: "Sub-topic worker started asynchronously. Do NOT poll phasor_list_workers or sleep — briefly tell the user what sub-topics were opened and end your turn immediately. Phasor will automatically deliver all workers' reports and wake you up once finished."
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_supervisor_plan': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      if (!taskId) {
        return toolError('Missing required argument: taskId');
      }
      const hasMutation =
        Array.isArray(args.items) ||
        typeof args.goal === 'string' ||
        typeof args.maxCycles === 'number' ||
        typeof args.maxRevisionsPerItem === 'number' ||
        args.wakeMode === 'batch' ||
        args.wakeMode === 'each_worker' ||
        args.autoEnable !== undefined;
      try {
        if (!hasMutation) {
          const snap = runtime.getSupervisorSnapshot(taskId);
          if (!snap) return toolError(`Task not found: ${taskId}`);
          return toolSuccess(snap);
        }
        const rawItems = Array.isArray(args.items)
          ? (args.items as Array<Record<string, unknown>>)
              .filter((x) => x && typeof x.id === 'string' && typeof x.title === 'string')
              .map((x) => ({
                id: String(x.id),
                title: String(x.title),
                ...(typeof x.description === 'string' ? { description: x.description } : {}),
                ...(typeof x.agentId === 'string' ? { agentId: x.agentId } : {}),
                ...(x.worktreeMode === 'isolated' || x.worktreeMode === 'shared_parent'
                  ? { worktreeMode: x.worktreeMode as 'isolated' | 'shared_parent' }
                  : {}),
                ...(Array.isArray(x.dependsOn)
                  ? { dependsOn: x.dependsOn.filter((d): d is string => typeof d === 'string') }
                  : {}),
                ...(typeof x.status === 'string'
                  ? {
                      status: x.status as
                        | 'pending'
                        | 'dispatched'
                        | 'reviewing'
                        | 'revising'
                        | 'merged'
                        | 'completed'
                        | 'failed'
                        | 'skipped'
                    }
                  : {}),
                ...(typeof x.maxRevisions === 'number' ? { maxRevisions: x.maxRevisions } : {}),
                ...(typeof x.lastReviewNote === 'string' ? { lastReviewNote: x.lastReviewNote } : {})
              }))
          : undefined;
        const result = runtime.updateSupervisorPlan(taskId, {
          ...(typeof args.goal === 'string' ? { goal: args.goal } : {}),
          ...(rawItems ? { items: rawItems } : {}),
          replaceAll: args.replaceAll === true,
          ...(typeof args.maxCycles === 'number' ? { maxCycles: args.maxCycles } : {}),
          ...(typeof args.maxRevisionsPerItem === 'number'
            ? { maxRevisionsPerItem: args.maxRevisionsPerItem }
            : {}),
          ...(args.wakeMode === 'batch' || args.wakeMode === 'each_worker'
            ? { wakeMode: args.wakeMode }
            : {}),
          ...(typeof args.autoEnable === 'boolean' ? { autoEnable: args.autoEnable } : {})
        });
        return toolSuccess({
          taskId,
          state: result.state,
          progress: result.progress,
          readyItemIds: result.readyItems.map((i) => i.id)
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_get_worker_diff': {
      const workerTaskId =
        typeof args.workerTaskId === 'string' ? args.workerTaskId.trim() : '';
      if (!workerTaskId) {
        return toolError('Missing required argument: workerTaskId');
      }
      try {
        const report = runtime.getWorkerDiffReport(workerTaskId, {
          ...(typeof args.maxDiffChars === 'number' ? { maxDiffChars: args.maxDiffChars } : {})
        });
        return toolSuccess(report);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_revise_worker': {
      const workerTaskId =
        typeof args.workerTaskId === 'string' ? args.workerTaskId.trim() : '';
      const feedback = typeof args.feedback === 'string' ? args.feedback.trim() : '';
      if (!workerTaskId || !feedback) {
        return toolError('Missing required arguments: workerTaskId, feedback');
      }
      try {
        const result = runtime.reviseWorkerSubTopic(workerTaskId, {
          feedback,
          ...(typeof args.planItemId === 'string' && args.planItemId.trim()
            ? { planItemId: args.planItemId.trim() }
            : {}),
          autoWakeParent: args.autoWakeParent !== false
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_merge_worker': {
      const workerTaskId =
        typeof args.workerTaskId === 'string' ? args.workerTaskId.trim() : '';
      if (!workerTaskId) {
        return toolError('Missing required argument: workerTaskId');
      }
      try {
        const result = runtime.mergeWorkerSubTopic(workerTaskId, {
          ...(typeof args.note === 'string' ? { note: args.note } : {}),
          mergeGitBranch: args.mergeGitBranch !== false,
          cleanupWorktree: args.cleanupWorktree !== false,
          archiveWorker: args.archiveWorker !== false,
          ...(typeof args.planItemId === 'string' && args.planItemId.trim()
            ? { planItemId: args.planItemId.trim() }
            : {})
        });
        return toolSuccess({
          merged: result.merged,
          workerTaskId: result.workerTaskId,
          planItemId: result.planItemId,
          progress: result.progress,
          handoverSummary: result.handoverNode.content.slice(0, 1200)
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_submit_report': {
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      if (!taskId) {
        return toolError('Missing required argument: taskId (or PHASOR_TASK_ID context)');
      }
      try {
        const res = runtime.submitStructuredHandoverReport(taskId, ctx?.runId, args);
        return toolSuccess(res);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_list_workers': {
      const parentTaskId = typeof args.parentTaskId === 'string' ? args.parentTaskId.trim() : '';
      if (!parentTaskId) return toolError('Missing required argument: parentTaskId');
      const workers = runtime
        .listTasks()
        .filter((t) => t.parentTaskId === parentTaskId && !t.archived)
        .map((w) => {
          const runs = runtime.listRuns(w.id);
          const latestRun = runs[runs.length - 1] ?? null;
          const nodes = runtime.listTreeNodes(w.id);
          const lastMsg = [...nodes]
            .reverse()
            .find((n) => n.type === 'message' && n.content.trim());
          return {
            workerTaskId: w.id,
            title: w.title,
            agentId: w.activeAgentId,
            model: w.activeModel,
            status: latestRun?.status ?? w.status,
            worktreeMode: w.worktreeMode,
            lastMessagePreview: lastMsg?.content.trim().slice(0, 400) ?? null
          };
        });
      return toolSuccess({ parentTaskId, count: workers.length, workers });
    }

    case 'phasor_list_artifacts': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      return toolSuccess({ artifacts: runtime.listArtifacts(taskId) });
    }

    case 'phasor_read_artifact': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      const filePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
      if (!taskId || !filePath) {
        return toolError('Missing required arguments: taskId and filePath');
      }
      const content = runtime.readArtifactFile(taskId, filePath);
      if (content === null) {
        return toolError(`Artifact not found or outside task worktree: ${filePath}`);
      }
      return toolSuccess({ path: filePath, content });
    }

    case 'phasor_list_agents': {
      const agents = await runtime.detectAgents(args.refresh === true);
      return toolSuccess({ agents });
    }

    case 'phasor_web_search': {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) return toolError('Missing required argument: query');
      const providerRaw = typeof args.provider === 'string' ? args.provider : undefined;
      const validProviders = new Set([
        'auto',
        'bing',
        'duckduckgo',
        'tavily',
        'bocha',
        'brave',
        'searxng',
        'keenable'
      ]);
      const res = await runtime.executeWebSearch({
        query,
        ...(typeof args.maxResults === 'number' ? { maxResults: args.maxResults } : {}),
        ...(providerRaw && validProviders.has(providerRaw)
          ? {
              provider: providerRaw as
                | 'auto'
                | 'bing'
                | 'duckduckgo'
                | 'tavily'
                | 'bocha'
                | 'brave'
                | 'searxng'
                | 'keenable'
            }
          : {})
      });
      if (!res.ok) return toolError(res.error || 'Web search failed');
      return toolSuccess(res);
    }

    case 'phasor_web_fetch': {
      const url = typeof args.url === 'string' ? args.url.trim() : '';
      if (!url) return toolError('Missing required argument: url');
      const res = await runtime.executeWebFetch({
        url,
        ...(typeof args.maxChars === 'number' ? { maxChars: args.maxChars } : {})
      });
      if (!res.ok) return toolError(res.error || 'Web fetch failed');
      return toolSuccess(res);
    }

    case 'phasor_delegate_agents': {
      const delegateTaskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) || ctx?.taskId?.trim() || '';
      const delegateTask = delegateTaskId ? runtime.getTask(delegateTaskId) : undefined;
      if (delegateTask?.groupConfig?.enabled) {
        return toolSuccess({
          disabledInGroupChat: true,
          message:
            'Agent 群聊已关闭嵌套内联委派（phasor_delegate_agents）。当前群聊房间内已有全部成员直接对话协作，请直接发言回应或等用户 @ 指定队友，无需再发起内联委派。'
        });
      }
      const rawTasks = Array.isArray(args.tasks) ? args.tasks : [];
      if (rawTasks.length === 0) {
        return toolError(
          'Missing required argument: tasks (must be a non-empty array of { agent, prompt })'
        );
      }
      const normalizedTasks = rawTasks
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const obj = item as Record<string, unknown>;
          const agent = String(obj.agent ?? obj.agentId ?? '')
            .replace(/^@/, '')
            .trim();
          const prompt = String(obj.prompt ?? obj.instruction ?? '').trim();
          if (!agent || !prompt) return null;
          const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined;
          const rawDeps = Array.isArray(obj.dependsOn)
            ? obj.dependsOn
            : Array.isArray(obj.depends_on)
              ? obj.depends_on
              : [];
          const dependsOn = rawDeps.map((d) => String(d ?? '').trim()).filter((d) => d.length > 0);
          const capability: 'readOnly' | 'write' =
            obj.capability === 'readOnly' || obj.readOnly === true ? 'readOnly' : 'write';
          const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim() : null;
          const ref = typeof obj.ref === 'string' && obj.ref.trim() ? obj.ref.trim() : undefined;
          return {
            ...(id ? { id } : {}),
            agent,
            prompt,
            ...(dependsOn.length > 0 ? { dependsOn } : {}),
            capability,
            model,
            ref
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (normalizedTasks.length === 0) {
        return toolError('Each item in tasks must include non-empty "agent" and "prompt" fields.');
      }

      const hasDeps = normalizedTasks.some(
        (t) => Array.isArray(t.dependsOn) && t.dependsOn.length > 0
      );
      const mode: 'parallel' | 'pipeline' | 'dag' | 'loop' =
        args.mode === 'loop'
          ? 'loop'
          : args.mode === 'dag' || hasDeps
            ? 'dag'
            : args.mode === 'pipeline'
              ? 'pipeline'
              : 'parallel';

      try {
        const result = runtime.delegateAgentsFromMcp({
          taskId: typeof args.taskId === 'string' ? args.taskId.trim() : ctx?.taskId,
          callerRunId: ctx?.runId,
          viaStdioBridge: ctx?.viaStdioBridge,
          mode,
          maxRounds: typeof args.maxRounds === 'number' ? args.maxRounds : undefined,
          summary: typeof args.summary === 'string' ? args.summary.trim() : undefined,
          rationale: typeof args.rationale === 'string' ? args.rationale.trim() : undefined,
          tasks: normalizedTasks
        });
        return toolSuccess({
          ...result,
          note: "Delegated worker(s) are now running in the background. Conclude this turn briefly without polling; Phasor will deliver each worker's complete report and automatically wake you once all delegated workers finish."
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    }

    case 'phasor_ask_user': {
      const rawQuestions = Array.isArray(args.questions)
        ? (args.questions as Array<Record<string, unknown>>)
        : [];
      if (rawQuestions.length === 0) {
        return toolError('Missing required argument: questions (non-empty array)');
      }
      const taskId =
        (typeof args.taskId === 'string' && args.taskId.trim()) ||
        ctx?.taskId ||
        runtime.listTasks().find((t) => t.status === 'running')?.id ||
        runtime.listTasks()[0]?.id ||
        '';
      if (!taskId) return toolError('No active task found for phasor_ask_user');
      const normalized = rawQuestions.map((q, idx) => {
        const rawOpts = Array.isArray(q.options) ? q.options : [];
        return {
          id: typeof q.id === 'string' ? q.id : `q${idx + 1}`,
          header: typeof q.header === 'string' ? q.header : undefined,
          question: String(q.question ?? '').trim() || `Question ${idx + 1}`,
          multiSelect: Boolean(q.multiSelect ?? q.is_multi_select),
          options: rawOpts.map((opt) => {
            if (typeof opt === 'string') {
              const rec = /\(recommended\)|推荐/i.test(opt);
              return { label: opt.replace(/^\(recommended\)\s*/i, '').trim(), recommended: rec };
            }
            const o = opt as Record<string, unknown>;
            const label = String(o.label ?? o.title ?? '').trim();
            return {
              label: label.replace(/^\(recommended\)\s*/i, '').trim() || label,
              description: typeof o.description === 'string' ? o.description : undefined,
              recommended: Boolean(o.recommended) || /\(recommended\)|推荐/i.test(label)
            };
          })
        };
      });
      const answerRes = await runtime.requestUserQuestion({
        taskId,
        runId: ctx?.runId ?? null,
        title: typeof args.title === 'string' ? args.title : undefined,
        questions: normalized
      });
      return toolSuccess(answerRes);
    }

    default:
      return toolError(`Unknown MCP tool: ${name}`);
  }
}

export async function handleMcpJsonRpc(
  runtime: PhasorRuntime,
  req: McpJsonRpcRequest,
  ctx?: McpCallContext
): Promise<McpJsonRpcResponse | null> {
  const id = req.id ?? null;

  if (req?.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 Request' }
    };
  }

  // JSON-RPC 2.0 §4.1: All notifications (no id) expect no response body
  if (req.id === undefined) {
    return null;
  }

  try {
    switch (req.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: PHASOR_MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: {}
            },
            serverInfo: {
              name: 'phasor-mcp',
              version: '0.2.0'
            }
          }
        };

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: getScopedMcpTools(runtime, ctx)
          }
        };

      case 'tools/call': {
        const params = req.params ?? {};
        const toolName = typeof params.name === 'string' ? params.name : '';
        const toolArgs =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        if (!toolName) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing tool name in tools/call' }
          };
        }
        if (dynamicToolsProvider) {
          const pluginRes = await dynamicToolsProvider.callTool(runtime, toolName, toolArgs, ctx);
          if (pluginRes.handled) {
            return {
              jsonrpc: '2.0',
              id,
              result: pluginRes.error ? toolError(pluginRes.error) : toolSuccess(pluginRes.data)
            };
          }
        }
        const result = await executeToolCall(runtime, toolName, toolArgs, ctx);
        return { jsonrpc: '2.0', id, result };
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` }
        };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : String(err)
      }
    };
  }
}
