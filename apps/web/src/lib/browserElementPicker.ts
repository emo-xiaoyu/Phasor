export interface ElementFrameworkSource {
  framework: 'react' | 'vue' | 'svelte' | 'astro' | 'dom';
  componentName?: string;
  filePath?: string;
  lineNumber?: number;
  columnNumber?: number;
  componentChain?: string[];
}

export interface PickedBrowserElement {
  id: string;
  url: string;
  pageTitle: string;
  tagName: string;
  elementId?: string;
  className?: string;
  selector: string;
  role?: string;
  text: string;
  outerHtml: string;
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  attributes: Record<string, string>;
  computedStyles: Record<string, string>;
  selectOptions?: Array<{ value: string; label: string; selected: boolean }>;
  draggable?: boolean;
  frameworkSource?: ElementFrameworkSource;
  capturedAt: string;
}

export type PickerConsoleEvent =
  | { type: 'picked'; element: PickedBrowserElement }
  | { type: 'cancelled' };

export const PICKER_CONSOLE_PREFIX = '__PHASOR_PICKER_EVENT__:';

/**
 * Shared JS helper snippet (injected inside webview page context) that inspects
 * a DOM element for its exact selector, bounding box, curated computed styles,
 * sanitized outerHTML, dropdown options, and framework source metadata.
 */
export function buildElementExtractFunctionSnippet(): string {
  return `
  function __phasorExtractElement(el) {
    if (!el || el.nodeType !== 1) return null;

    const escapeCss = (val) => {
      if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(val);
      return String(val).replace(/([!"#$%&'()*+,./:;<=>?@[\\\\\\]^\`{|}~])/g, '\\\\$1');
    };

    const buildSelector = (node) => {
      const testId = node.getAttribute('data-testid') || node.getAttribute('data-test-id') || node.getAttribute('data-cy');
      if (testId) {
        const attr = node.hasAttribute('data-testid')
          ? 'data-testid'
          : node.hasAttribute('data-test-id')
            ? 'data-test-id'
            : 'data-cy';
        const candidate = '[' + attr + '=' + JSON.stringify(testId) + ']';
        try {
          if (document.querySelectorAll(candidate).length === 1) return candidate;
        } catch {}
      }
      if (node.id) {
        const byId = '#' + escapeCss(node.id);
        try {
          if (document.querySelectorAll(byId).length === 1) return byId;
        } catch {}
      }
      const parts = [];
      let cur = node;
      let depth = 0;
      while (cur && cur.nodeType === 1 && depth < 6) {
        let seg = cur.tagName.toLowerCase();
        if (cur.id) {
          seg = '#' + escapeCss(cur.id);
          parts.unshift(seg);
          break;
        }
        const clsList = typeof cur.className === 'string'
          ? cur.className.trim().split(/\\s+/).filter((c) => c && !c.startsWith('phasor-picker-')).slice(0, 2)
          : [];
        if (clsList.length > 0) {
          seg += clsList.map((c) => '.' + escapeCss(c)).join('');
        }
        const parent = cur.parentElement;
        if (parent) {
          const sameTag = Array.from(parent.children).filter((child) => child.tagName === cur.tagName);
          if (sameTag.length > 1) {
            const idx = sameTag.indexOf(cur) + 1;
            seg += ':nth-of-type(' + idx + ')';
          }
        }
        parts.unshift(seg);
        const joined = parts.join(' > ');
        try {
          if (document.querySelectorAll(joined).length === 1) return joined;
        } catch {}
        cur = parent;
        depth += 1;
      }
      return parts.join(' > ');
    };

    const detectFrameworkSource = (node) => {
      // 1. Explicit source attributes (Astro / Vite / Babel / custom data-loc)
      const astroFile = node.getAttribute('data-astro-source-file');
      const astroLoc = node.getAttribute('data-astro-source-loc');
      if (astroFile) {
        const [lineRaw, colRaw] = String(astroLoc || '').split(':');
        return {
          framework: 'astro',
          filePath: astroFile,
          ...(Number(lineRaw) > 0 ? { lineNumber: Number(lineRaw) } : {}),
          ...(Number(colRaw) > 0 ? { columnNumber: Number(colRaw) } : {})
        };
      }
      const dataSource = node.getAttribute('data-source') || node.getAttribute('data-loc') || node.getAttribute('data-source-file');
      if (dataSource) {
        const m = String(dataSource).match(/^(.*?):(\\d+)(?::(\\d+))?$/);
        return {
          framework: 'dom',
          filePath: m ? m[1] : dataSource,
          ...(m && Number(m[2]) > 0 ? { lineNumber: Number(m[2]) } : {}),
          ...(m && Number(m[3]) > 0 ? { columnNumber: Number(m[3]) } : {})
        };
      }

      // 2. React Fiber inspection (walk up DOM + Fiber tree for _debugSource and component names)
      let domCur = node;
      let hop = 0;
      while (domCur && hop < 8) {
        const keys = Object.keys(domCur);
        const fiberKey = keys.find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
        if (fiberKey) {
          let fiber = domCur[fiberKey];
          let source = null;
          const chain = [];
          let steps = 0;
          while (fiber && steps < 40) {
            const type = fiber.type || fiber.elementType;
            let compName = '';
            if (typeof type === 'function') {
              compName = type.displayName || type.name || '';
            } else if (type && typeof type === 'object') {
              compName =
                type.displayName ||
                (type.render && (type.render.displayName || type.render.name)) ||
                (type.type && (type.type.displayName || type.type.name)) ||
                '';
            }
            if (compName && chain.length < 6 && !chain.includes(compName)) {
              chain.push(compName);
            }
            if (!source && fiber._debugSource && fiber._debugSource.fileName) {
              source = {
                filePath: String(fiber._debugSource.fileName),
                lineNumber: typeof fiber._debugSource.lineNumber === 'number' ? fiber._debugSource.lineNumber : undefined,
                columnNumber: typeof fiber._debugSource.columnNumber === 'number' ? fiber._debugSource.columnNumber : undefined
              };
            }
            fiber = fiber._debugOwner || fiber.return;
            steps += 1;
          }
          if (source || chain.length > 0) {
            return {
              framework: 'react',
              ...(chain[0] ? { componentName: chain[0] } : {}),
              ...(source ? source : {}),
              ...(chain.length > 0 ? { componentChain: chain } : {})
            };
          }
        }

        // 3. Vue 3 component instance inspection
        const vueComp = domCur.__vueParentComponent || (domCur.__vnode && domCur.__vnode.component);
        if (vueComp && vueComp.type) {
          const chain = [];
          let vc = vueComp;
          let filePath = '';
          let vSteps = 0;
          while (vc && vSteps < 15) {
            const t = vc.type || {};
            const name = t.name || t.__name || '';
            if (name && chain.length < 6 && !chain.includes(name)) chain.push(name);
            if (!filePath && t.__file) filePath = String(t.__file);
            vc = vc.parent;
            vSteps += 1;
          }
          if (filePath || chain.length > 0) {
            return {
              framework: 'vue',
              ...(chain[0] ? { componentName: chain[0] } : {}),
              ...(filePath ? { filePath } : {}),
              ...(chain.length > 0 ? { componentChain: chain } : {})
            };
          }
        }

        // 4. Svelte dev metadata
        if (domCur.__svelte_meta && domCur.__svelte_meta.loc) {
          const loc = domCur.__svelte_meta.loc;
          return {
            framework: 'svelte',
            ...(loc.file ? { filePath: String(loc.file) } : {}),
            ...(typeof loc.line === 'number' ? { lineNumber: loc.line } : {}),
            ...(typeof loc.column === 'number' ? { columnNumber: loc.column } : {})
          };
        }

        domCur = domCur.parentElement;
        hop += 1;
      }
      return undefined;
    };

    const rect = el.getBoundingClientRect();
    const cs = window.getComputedStyle(el);
    const styleProps = [
      'display',
      'position',
      'width',
      'height',
      'padding',
      'margin',
      'gap',
      'flex-direction',
      'justify-content',
      'align-items',
      'grid-template-columns',
      'font-family',
      'font-size',
      'font-weight',
      'line-height',
      'color',
      'background-color',
      'border',
      'border-radius',
      'box-shadow',
      'opacity',
      'z-index',
      'cursor',
      'overflow'
    ];
    const computedStyles = {};
    for (const prop of styleProps) {
      const val = cs.getPropertyValue(prop);
      if (!val) continue;
      if (prop === 'box-shadow' && val === 'none') continue;
      if (prop === 'z-index' && val === 'auto') continue;
      if (prop === 'opacity' && val === '1') continue;
      if (prop === 'gap' && (val === 'normal' || val === '0px')) continue;
      if (prop === 'grid-template-columns' && val === 'none') continue;
      if ((prop === 'flex-direction' || prop === 'justify-content' || prop === 'align-items') && !cs.display.includes('flex') && !cs.display.includes('grid')) {
        continue;
      }
      computedStyles[prop] = val.trim();
    }

    const attrKeys = [
      'type',
      'name',
      'role',
      'placeholder',
      'aria-label',
      'aria-expanded',
      'aria-selected',
      'aria-checked',
      'aria-haspopup',
      'data-testid',
      'data-phasor-ref',
      'href',
      'draggable',
      'disabled',
      'checked',
      'value'
    ];
    const attributes = {};
    for (const k of attrKeys) {
      if (k === 'value') {
        if ('value' in el && typeof el.value === 'string' && el.type !== 'password' && el.value) {
          attributes.value = el.value.slice(0, 120);
        }
        continue;
      }
      if (el.hasAttribute(k)) {
        const v = el.getAttribute(k);
        if (v !== null) attributes[k] = v.slice(0, 160);
      }
    }

    let selectOptions = undefined;
    if (el.tagName === 'SELECT' && el.options) {
      selectOptions = Array.from(el.options).slice(0, 40).map((opt) => ({
        value: String(opt.value || ''),
        label: String((opt.textContent || '').trim()),
        selected: Boolean(opt.selected)
      }));
    }

    let rawHtml = '';
    try {
      const clone = el.cloneNode(true);
      if (clone && clone.querySelectorAll) {
        clone.querySelectorAll('svg path').forEach((p) => {
          const d = p.getAttribute('d');
          if (d && d.length > 80) p.setAttribute('d', d.slice(0, 40) + '...');
        });
      }
      rawHtml = String(clone.outerHTML || el.outerHTML || '');
    } catch {
      rawHtml = String(el.outerHTML || '');
    }
    const outerHtml = rawHtml.length > 1200 ? rawHtml.slice(0, 1200) + '\\n<!-- ...truncated -->' : rawHtml;

    const text = String(
      el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || ''
    )
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 240);

    const frameworkSource = detectFrameworkSource(el);
    return {
      id: 'pick_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      url: location.href,
      pageTitle: document.title || '',
      tagName: el.tagName.toLowerCase(),
      ...(el.id ? { elementId: el.id } : {}),
      ...(typeof el.className === 'string' && el.className.trim() ? { className: el.className.trim().slice(0, 200) } : {}),
      selector: buildSelector(el),
      ...(el.getAttribute('role') ? { role: el.getAttribute('role') } : {}),
      text,
      outerHtml,
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      attributes,
      computedStyles,
      ...(selectOptions ? { selectOptions } : {}),
      ...(el.draggable || el.getAttribute('draggable') === 'true' ? { draggable: true } : {}),
      ...(frameworkSource ? { frameworkSource } : {}),
      capturedAt: new Date().toISOString()
    };
  }`;
}

export function buildElementInspectScript(targetExpr: string): string {
  return `(() => {
    ${buildElementExtractFunctionSnippet()}
    const el = ${targetExpr};
    if (!el) return null;
    return __phasorExtractElement(el);
  })()`;
}

export function buildElementPickerStartScript(): string {
  const prefix = JSON.stringify(PICKER_CONSOLE_PREFIX);
  return `(() => {
    if (window.__PHASOR_PICKER_CLEANUP__) {
      try { window.__PHASOR_PICKER_CLEANUP__(); } catch {}
    }
    ${buildElementExtractFunctionSnippet()}

    const OVERLAY_ID = '__phasor_picker_overlay__';
    const BADGE_ID = '__phasor_picker_badge__';
    const BANNER_ID = '__phasor_picker_banner__';

    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    Object.assign(overlay.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483646',
      border: '2px solid #6366f1',
      background: 'rgba(99, 102, 241, 0.14)',
      borderRadius: '4px',
      boxShadow: '0 0 0 1px rgba(255,255,255,0.85), 0 4px 14px rgba(99, 102, 241, 0.25)',
      transition: 'all 55ms ease-out',
      display: 'none'
    });

    const badge = document.createElement('div');
    badge.id = BADGE_ID;
    Object.assign(badge.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483647',
      background: '#0f172a',
      color: '#f8fafc',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: '11px',
      lineHeight: '1.35',
      padding: '3px 8px',
      borderRadius: '6px',
      boxShadow: '0 4px 16px rgba(15, 23, 42, 0.28)',
      maxWidth: '360px',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      display: 'none'
    });

    const banner = document.createElement('div');
    banner.id = BANNER_ID;
    Object.assign(banner.style, {
      position: 'fixed',
      top: '10px',
      left: '50%',
      transform: 'translateX(-50%)',
      pointerEvents: 'none',
      zIndex: '2147483647',
      background: 'rgba(15, 23, 42, 0.92)',
      color: '#ffffff',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '12px',
      fontWeight: '500',
      padding: '6px 12px',
      borderRadius: '999px',
      boxShadow: '0 6px 20px rgba(15, 23, 42, 0.22)'
    });
    banner.textContent = 'Phasor Picker · Click an element to capture source & styles (Esc to cancel)';

    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(badge);
    document.documentElement.appendChild(banner);

    const prevCursor = document.documentElement.style.cursor;
    document.documentElement.style.cursor = 'crosshair';

    let currentTarget = null;

    const isOverlayNode = (n) =>
      n === overlay || n === badge || n === banner || (n && (n.id === OVERLAY_ID || n.id === BADGE_ID || n.id === BANNER_ID));

    const updateHighlight = (target) => {
      if (!target || target.nodeType !== 1 || isOverlayNode(target)) {
        overlay.style.display = 'none';
        badge.style.display = 'none';
        currentTarget = null;
        return;
      }
      currentTarget = target;
      const rect = target.getBoundingClientRect();
      overlay.style.display = 'block';
      overlay.style.left = rect.left + 'px';
      overlay.style.top = rect.top + 'px';
      overlay.style.width = Math.max(2, rect.width) + 'px';
      overlay.style.height = Math.max(2, rect.height) + 'px';

      const tag = target.tagName.toLowerCase();
      const idPart = target.id ? '#' + target.id : '';
      const clsPart = typeof target.className === 'string'
        ? target.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((c) => '.' + c).join('')
        : '';
      const dims = Math.round(rect.width) + '×' + Math.round(rect.height);
      badge.textContent = tag + idPart + clsPart + '  ' + dims;
      badge.style.display = 'block';
      const badgeTop = rect.top > 34 ? rect.top - 28 : Math.min(window.innerHeight - 30, rect.bottom + 6);
      const badgeLeft = Math.max(8, Math.min(window.innerWidth - 260, rect.left));
      badge.style.top = badgeTop + 'px';
      badge.style.left = badgeLeft + 'px';
    };

    const cleanup = () => {
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('mousedown', onBlockEvent, true);
      document.removeEventListener('mouseup', onBlockEvent, true);
      document.removeEventListener('pointerdown', onBlockEvent, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      badge.remove();
      banner.remove();
      document.documentElement.style.cursor = prevCursor;
      delete window.__PHASOR_PICKER_CLEANUP__;
    };

    const onMouseMove = (evt) => {
      const el = document.elementFromPoint(evt.clientX, evt.clientY);
      updateHighlight(el);
    };

    const onBlockEvent = (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      evt.stopImmediatePropagation();
    };

    const onClick = (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      evt.stopImmediatePropagation();
      const pickedNode = currentTarget || document.elementFromPoint(evt.clientX, evt.clientY);
      const extracted = pickedNode ? __phasorExtractElement(pickedNode) : null;
      cleanup();
      if (extracted) {
        window.__PHASOR_LAST_PICKED_ELEMENT__ = extracted;
        console.debug(${prefix} + JSON.stringify({ type: 'picked', element: extracted }));
      } else {
        console.debug(${prefix} + JSON.stringify({ type: 'cancelled' }));
      }
    };

    const onKeyDown = (evt) => {
      if (evt.key === 'Escape') {
        evt.preventDefault();
        evt.stopPropagation();
        cleanup();
        console.debug(${prefix} + JSON.stringify({ type: 'cancelled' }));
      }
    };

    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mousedown', onBlockEvent, true);
    document.addEventListener('mouseup', onBlockEvent, true);
    document.addEventListener('pointerdown', onBlockEvent, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.__PHASOR_PICKER_CLEANUP__ = cleanup;
    return { active: true };
  })()`;
}

export function buildElementPickerStopScript(): string {
  return `(() => {
    if (typeof window.__PHASOR_PICKER_CLEANUP__ === 'function') {
      window.__PHASOR_PICKER_CLEANUP__();
    }
    return { active: false };
  })()`;
}

export function parsePickerConsoleMessage(message: string): PickerConsoleEvent | null {
  if (!message || !message.startsWith(PICKER_CONSOLE_PREFIX)) return null;
  const raw = message.slice(PICKER_CONSOLE_PREFIX.length);
  try {
    const parsed = JSON.parse(raw) as PickerConsoleEvent;
    if (parsed && (parsed.type === 'picked' || parsed.type === 'cancelled')) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function formatPickedElementSummary(el: PickedBrowserElement): string {
  const comp = el.frameworkSource?.componentName;
  const tagDesc = `<${el.tagName}${el.elementId ? `#${el.elementId}` : ''}>`;
  if (comp) return `${comp} (${tagDesc})`;
  return tagDesc;
}

export function formatSourceLocation(source?: ElementFrameworkSource): string | null {
  if (!source?.filePath) return null;
  const linePart = typeof source.lineNumber === 'number' ? `:${source.lineNumber}` : '';
  const colPart =
    typeof source.lineNumber === 'number' && typeof source.columnNumber === 'number'
      ? `:${source.columnNumber}`
      : '';
  return `${source.filePath}${linePart}${colPart}`;
}

export function formatPickedElementForPrompt(
  el: PickedBrowserElement,
  locale: 'zh' | 'en' = 'zh',
  index?: number
): string {
  const isZh = locale === 'zh';
  const heading =
    typeof index === 'number'
      ? isZh
        ? `### 拾取元素 #${index + 1}: ${formatPickedElementSummary(el)}`
        : `### Picked Element #${index + 1}: ${formatPickedElementSummary(el)}`
      : isZh
        ? `### 内置浏览器拾取元素: ${formatPickedElementSummary(el)}`
        : `### Picked Browser Element: ${formatPickedElementSummary(el)}`;

  const lines: string[] = [heading];
  lines.push(`- ${isZh ? '页面 URL' : 'Page URL'}: \`${el.url}\`${el.pageTitle ? ` (${el.pageTitle})` : ''}`);

  const sourceLoc = formatSourceLocation(el.frameworkSource);
  if (el.frameworkSource) {
    const fw = el.frameworkSource.framework.toUpperCase();
    if (sourceLoc) {
      lines.push(`- ${isZh ? '精确源码位置' : 'Source Location'} (${fw}): \`${sourceLoc}\``);
    }
    if (el.frameworkSource.componentChain && el.frameworkSource.componentChain.length > 0) {
      lines.push(
        `- ${isZh ? '组件层级' : 'Component Chain'}: \`${el.frameworkSource.componentChain.join(' > ')}\``
      );
    }
  }

  lines.push(`- ${isZh ? 'CSS 选择器' : 'CSS Selector'}: \`${el.selector}\``);
  if (el.role) {
    lines.push(`- Role: \`${el.role}\``);
  }
  if (el.text) {
    lines.push(`- ${isZh ? '文本内容' : 'Text'}: ${JSON.stringify(el.text)}`);
  }
  lines.push(
    `- ${isZh ? '位置与尺寸' : 'Bounding Box'}: \`x=${el.rect.x}, y=${el.rect.y}, width=${el.rect.width}px, height=${el.rect.height}px\``
  );
  if (el.draggable) {
    lines.push(`- ${isZh ? '可拖拽' : 'Draggable'}: \`true\``);
  }

  const attrEntries = Object.entries(el.attributes);
  if (attrEntries.length > 0) {
    lines.push(
      `- ${isZh ? '关键属性' : 'Attributes'}: ${attrEntries
        .map(([k, v]) => `\`${k}=${JSON.stringify(v)}\``)
        .join(', ')}`
    );
  }

  if (el.selectOptions && el.selectOptions.length > 0) {
    const optsPreview = el.selectOptions
      .slice(0, 12)
      .map((o) => `${o.selected ? '*' : ''}${o.label || o.value}(${o.value})`)
      .join(', ');
    lines.push(`- ${isZh ? '下拉选项' : 'Dropdown Options'}: ${optsPreview}`);
  }

  const styleEntries = Object.entries(el.computedStyles);
  if (styleEntries.length > 0) {
    lines.push('');
    lines.push(isZh ? '**计算样式 (Computed Styles):**' : '**Computed Styles:**');
    lines.push('```css');
    for (const [prop, val] of styleEntries) {
      lines.push(`${prop}: ${val};`);
    }
    lines.push('```');
  }

  if (el.outerHtml) {
    lines.push('');
    lines.push(isZh ? '**元素 HTML:**' : '**Element HTML:**');
    lines.push('```html');
    lines.push(el.outerHtml);
    lines.push('```');
  }

  return lines.join('\n');
}

export function formatPickedElementsBatchForPrompt(
  elements: PickedBrowserElement[],
  locale: 'zh' | 'en' = 'zh'
): string {
  if (elements.length === 0) return '';
  if (elements.length === 1) {
    return formatPickedElementForPrompt(elements[0], locale);
  }
  return elements.map((el, i) => formatPickedElementForPrompt(el, locale, i)).join('\n\n---\n\n');
}
