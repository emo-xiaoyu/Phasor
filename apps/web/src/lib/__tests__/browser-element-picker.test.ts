import { describe, expect, it } from 'vitest';
import {
  buildElementInspectScript,
  buildElementPickerStartScript,
  buildElementPickerStopScript,
  formatPickedElementForPrompt,
  formatPickedElementSummary,
  formatPickedElementsBatchForPrompt,
  formatSourceLocation,
  PICKER_CONSOLE_PREFIX,
  type PickedBrowserElement,
  parsePickerConsoleMessage
} from '../browserElementPicker';

function makeMockElement(overrides: Partial<PickedBrowserElement> = {}): PickedBrowserElement {
  return {
    id: 'pick_1',
    url: 'http://localhost:5173/dashboard',
    pageTitle: 'Phasor Demo',
    tagName: 'button',
    elementId: 'submit-btn',
    className: 'btn-primary rounded-lg',
    selector: '#submit-btn',
    role: 'button',
    text: 'Save Changes',
    outerHtml: '<button id="submit-btn" class="btn-primary rounded-lg">Save Changes</button>',
    rect: { x: 120, y: 240, width: 128, height: 36 },
    attributes: { type: 'submit', 'data-testid': 'save-btn' },
    computedStyles: {
      display: 'inline-flex',
      'font-size': '14px',
      color: 'rgb(255, 255, 255)',
      'background-color': 'rgb(79, 70, 229)',
      'border-radius': '8px'
    },
    frameworkSource: {
      framework: 'react',
      componentName: 'SaveButton',
      filePath: 'src/components/SaveButton.tsx',
      lineNumber: 42,
      columnNumber: 6,
      componentChain: ['SaveButton', 'Toolbar', 'DashboardPage']
    },
    capturedAt: '2026-12-10T06:00:00.000Z',
    ...overrides
  };
}

describe('browserElementPicker', () => {
  it('generates syntactically valid picker and inspect scripts', () => {
    expect(() => new Function(buildElementPickerStartScript())).not.toThrow();
    expect(() => new Function(buildElementPickerStopScript())).not.toThrow();
    expect(() => new Function(buildElementInspectScript('document.body'))).not.toThrow();
  });

  it('parses picker console sentinel messages and ignores unrelated logs', () => {
    const el = makeMockElement();
    const pickedMsg = `${PICKER_CONSOLE_PREFIX}${JSON.stringify({ type: 'picked', element: el })}`;
    const parsed = parsePickerConsoleMessage(pickedMsg);
    expect(parsed).toEqual({ type: 'picked', element: el });

    const cancelledMsg = `${PICKER_CONSOLE_PREFIX}${JSON.stringify({ type: 'cancelled' })}`;
    expect(parsePickerConsoleMessage(cancelledMsg)).toEqual({ type: 'cancelled' });

    expect(parsePickerConsoleMessage('Normal app console log')).toBeNull();
    expect(parsePickerConsoleMessage(`${PICKER_CONSOLE_PREFIX}{invalid-json`)).toBeNull();
  });

  it('formats exact source location, computed styles, dropdown options, and HTML for agent prompts', () => {
    const selectEl = makeMockElement({
      tagName: 'select',
      elementId: 'role-select',
      selector: '#role-select',
      text: 'Admin',
      selectOptions: [
        { value: 'admin', label: 'Admin', selected: true },
        { value: 'member', label: 'Member', selected: false }
      ]
    });

    expect(formatPickedElementSummary(selectEl)).toBe('SaveButton (<select#role-select>)');
    expect(formatSourceLocation(selectEl.frameworkSource)).toBe(
      'src/components/SaveButton.tsx:42:6'
    );

    const zhPrompt = formatPickedElementForPrompt(selectEl, 'zh');
    expect(zhPrompt).toContain('精确源码位置');
    expect(zhPrompt).toContain('src/components/SaveButton.tsx:42:6');
    expect(zhPrompt).toContain('SaveButton > Toolbar > DashboardPage');
    expect(zhPrompt).toContain('#role-select');
    expect(zhPrompt).toContain('background-color: rgb(79, 70, 229);');
    expect(zhPrompt).toContain('*Admin(admin), Member(member)');
    expect(zhPrompt).toContain('```html');

    const enBatch = formatPickedElementsBatchForPrompt([makeMockElement(), selectEl], 'en');
    expect(enBatch).toContain('Picked Element #1');
    expect(enBatch).toContain('Picked Element #2');
    expect(enBatch).toContain('Source Location (REACT)');
  });
});
