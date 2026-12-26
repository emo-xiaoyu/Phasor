import { describe, expect, it } from 'vitest';
import {
  compactAxSnapshotTree,
  createRefRegistryState,
  type FrameAxPayload,
  type NodeBoxRect,
  resetRefRegistryState
} from '../browser-ax-compact';

describe('Electron CDP Compact AX Snapshot & Persistent Ref Registry', () => {
  it('collapses unnamed containers, strips blank/zero-width text, and preserves semantic groups', () => {
    const registry = createRefRegistryState();
    const frames: FrameAxPayload[] = [
      {
        frameId: 'main',
        isMainFrame: true,
        nodes: [
          { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3', '9', '10'] },
          // Empty unnamed generic container with whitespace/zero-width text -> dropped
          { nodeId: '2', role: { value: 'generic' }, childIds: ['2a', '2b'] },
          { nodeId: '2a', role: { value: 'StaticText' }, name: { value: '   \u00A0\n  ' } },
          { nodeId: '2b', role: { value: 'StaticText' }, name: { value: '\u200B\uFEFF' } },
          // Single-child unnamed generic wrapper -> unwrapped directly to child
          { nodeId: '3', role: { value: 'generic' }, childIds: ['4'] },
          { nodeId: '4', role: { value: 'generic' }, childIds: ['5'] },
          {
            nodeId: '5',
            role: { value: 'button' },
            name: { value: 'Save Changes' },
            backendDOMNodeId: 101,
            childIds: ['5t']
          },
          // Redundant text identical to parent button name -> deduplicated
          { nodeId: '5t', role: { value: 'StaticText' }, name: { value: 'Save Changes' } },
          // Unnamed container with 2+ children -> preserved as group
          { nodeId: '9', role: { value: 'generic' }, childIds: ['9a', '9b'] },
          { nodeId: '9a', role: { value: 'StaticText' }, name: { value: 'Status: Ready' } },
          { nodeId: '9b', role: { value: 'image' }, name: { value: 'Avatar' } },
          // Semantic canvas & cell kept
          { nodeId: '10', role: { value: 'canvas' }, name: { value: 'Chart' } }
        ]
      }
    ];

    const first = compactAxSnapshotTree({
      url: 'http://localhost:5173/app',
      title: 'App',
      scope: 'full_page',
      frames,
      registry
    });

    expect(first.elementCount).toBe(1);
    expect(first.refs[0]).toMatchObject({
      ref: 'e1',
      frameId: 'main',
      backendNodeId: 101,
      role: 'button',
      name: 'Save Changes',
      stableLocator: 'role:button[name="Save Changes"]'
    });
    expect(first.treeText).toContain(
      '[e1] button "Save Changes" loc=role:button[name="Save Changes"]'
    );
    expect(first.treeText).toContain('group');
    expect(first.treeText).toContain('text "Status: Ready"');
    expect(first.treeText).toContain('image "Avatar"');
    expect(first.treeText).toContain('canvas "Chart"');
    expect(first.treeText).not.toContain('\u200B');

    // Second pass preserves identical compact output and identical ref IDs
    const second = compactAxSnapshotTree({
      url: 'http://localhost:5173/app',
      title: 'App',
      scope: 'full_page',
      frames,
      registry
    });
    expect(second.treeText).toBe(first.treeText);
    expect(second.refs[0]?.ref).toBe('e1');
  });

  it('disambiguates repeated backendDOMNodeId across iframes/OOPIFs and omits ambiguous locators', () => {
    const registry = createRefRegistryState();
    const frames: FrameAxPayload[] = [
      {
        frameId: 'main',
        isMainFrame: true,
        nodes: [
          { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3'] },
          {
            nodeId: '2',
            role: { value: 'button' },
            name: { value: 'Submit' },
            backendDOMNodeId: 21
          },
          {
            nodeId: '3',
            role: { value: 'iframe' },
            name: { value: 'Checkout Frame' },
            backendDOMNodeId: 50
          }
        ]
      },
      {
        frameId: 'oopif-frame-1',
        sessionId: 'sess-oop-1',
        isMainFrame: false,
        ownerFrameId: 'main',
        ownerBackendNodeId: 50,
        nodes: [
          { nodeId: 'f1', role: { value: 'RootWebArea' }, childIds: ['f2', 'f3'] },
          // Same backendDOMNodeId (21) AND same role/name ("Submit") as top frame
          {
            nodeId: 'f2',
            role: { value: 'button' },
            name: { value: 'Submit' },
            backendDOMNodeId: 21
          },
          {
            nodeId: 'f3',
            role: { value: 'textbox' },
            name: { value: 'Card Number' },
            backendDOMNodeId: 22
          }
        ]
      }
    ];

    const out = compactAxSnapshotTree({
      url: 'https://shop.example.com/pay',
      title: 'Checkout',
      scope: 'full_page',
      frames,
      registry
    });

    // Main Submit, iframe element, OOPIF Submit, OOPIF Card Number -> 4 distinct refs
    expect(out.elementCount).toBe(4);
    const submitRefs = out.refs.filter((r) => r.name === 'Submit');
    expect(submitRefs).toHaveLength(2);
    expect(submitRefs[0]?.ref).not.toBe(submitRefs[1]?.ref);
    expect(submitRefs[0]?.frameId).toBe('main');
    expect(submitRefs[1]?.frameId).toBe('oopif-frame-1');
    expect(submitRefs[1]?.sessionId).toBe('sess-oop-1');
    // Ambiguous "Submit" must NOT advertise a stableLocator
    expect(submitRefs[0]?.stableLocator).toBeUndefined();
    expect(submitRefs[1]?.stableLocator).toBeUndefined();
    // Unique "Card Number" DOES advertise a stableLocator
    const cardRef = out.refs.find((r) => r.name === 'Card Number');
    expect(cardRef?.stableLocator).toBe('role:textbox[name="Card Number"]');

    // Subtree snapshot rooted at the iframe ref returns only iframe descendants while preserving ref IDs
    const iframeRef = out.refs.find((r) => r.role === 'iframe')!;
    const sub = compactAxSnapshotTree({
      url: 'https://shop.example.com/pay',
      title: 'Checkout',
      scope: 'subtree',
      rootRef: iframeRef.ref,
      frames,
      registry
    });
    expect(sub.refs.map((r) => r.ref)).toContain(cardRef!.ref);
    expect(sub.refs.some((r) => r.frameId === 'main' && r.name === 'Submit')).toBe(false);

    // Navigation resets ref registry cleanly
    resetRefRegistryState(registry);
    expect(registry.byRef.size).toBe(0);
    expect(() =>
      compactAxSnapshotTree({
        url: 'https://shop.example.com/pay',
        title: 'Checkout',
        scope: 'subtree',
        rootRef: iframeRef.ref,
        frames,
        registry
      })
    ).toThrow(/SNAPSHOT_ROOT_NOT_FOUND/);
  });

  it('filters out strictly offscreen leaf controls in viewport scope', () => {
    const registry = createRefRegistryState();
    const frames: FrameAxPayload[] = [
      {
        frameId: 'main',
        isMainFrame: true,
        nodes: [
          { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3'] },
          {
            nodeId: '2',
            role: { value: 'button' },
            name: { value: 'Visible Btn' },
            backendDOMNodeId: 10
          },
          {
            nodeId: '3',
            role: { value: 'button' },
            name: { value: 'Below Fold Btn' },
            backendDOMNodeId: 11
          }
        ]
      }
    ];
    const boxes = new Map<string, NodeBoxRect>([
      ['main:10', { x: 40, y: 120, width: 100, height: 36 }],
      ['main:11', { x: 40, y: 1800, width: 100, height: 36 }]
    ]);

    const vp = compactAxSnapshotTree({
      url: 'http://localhost:3000',
      title: 'Viewport Test',
      scope: 'viewport',
      viewport: { x: 0, y: 0, width: 1280, height: 800 },
      boxesByNodeKey: boxes,
      frames,
      registry
    });
    expect(vp.elementCount).toBe(1);
    expect(vp.refs[0]?.name).toBe('Visible Btn');
  });
});
