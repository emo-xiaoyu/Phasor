export type CompactSnapshotScope = 'viewport' | 'full_page' | 'subtree';

export interface RawCdpAxValue {
  type?: string;
  value?: unknown;
}

export interface RawCdpAxProperty {
  name: string;
  value?: RawCdpAxValue;
}

export interface RawCdpAxNode {
  nodeId: string;
  ignored?: boolean;
  role?: RawCdpAxValue;
  name?: RawCdpAxValue;
  value?: RawCdpAxValue;
  description?: RawCdpAxValue;
  properties?: RawCdpAxProperty[];
  childIds?: string[];
  parentId?: string;
  backendDOMNodeId?: number;
}

export interface FrameAxPayload {
  frameId: string;
  sessionId?: string;
  isMainFrame: boolean;
  /** Optional parent iframe backendDOMNodeId in the parent frame for embedding */
  ownerBackendNodeId?: number;
  ownerFrameId?: string;
  frameUrl?: string;
  frameOffset?: { x: number; y: number };
  nodes: RawCdpAxNode[];
}

export interface NodeBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapshotRefEntry {
  ref: string;
  frameId: string;
  sessionId?: string;
  backendNodeId: number;
  role: string;
  name: string;
  stableLocator?: string;
  box?: NodeBoxRect;
}

export interface RefRegistryState {
  nextRefNum: number;
  byRef: Map<string, SnapshotRefEntry>;
  byNodeKey: Map<string, string>;
}

export function createRefRegistryState(): RefRegistryState {
  return {
    nextRefNum: 0,
    byRef: new Map(),
    byNodeKey: new Map()
  };
}

export function resetRefRegistryState(state: RefRegistryState): void {
  state.nextRefNum = 0;
  state.byRef.clear();
  state.byNodeKey.clear();
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'option',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'slider',
  'spinbutton',
  'treeitem',
  'gridcell'
]);

const SEMANTIC_KEEP_ROLES = new Set([
  'rootwebarea',
  'webarea',
  'main',
  'navigation',
  'dialog',
  'alertdialog',
  'alert',
  'form',
  'table',
  'row',
  'cell',
  'columnheader',
  'rowheader',
  'list',
  'listitem',
  'heading',
  'iframe',
  'img',
  'image',
  'canvas',
  'svg',
  'svgroot',
  'graphics-document',
  'article',
  'region',
  'banner',
  'contentinfo',
  'complementary',
  'tabpanel',
  'menu',
  'menubar',
  'toolbar',
  'status'
]);

const CONTAINER_ROLES = new Set([
  'generic',
  'none',
  'presentation',
  'group',
  'section',
  'div',
  'paragraph',
  'layouttable',
  'layouttablerow',
  'layouttablecell',
  'inlinetextbox'
]);

const TEXT_ROLES = new Set(['statictext', 'inlinetextbox', 'linebreak']);

function cleanText(raw: unknown, maxLen = 140): string {
  if (typeof raw !== 'string') return '';
  // Remove zero-width chars and normalize NBSP/whitespace
  const stripped = raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen - 1)}…` : stripped;
}

function normalizeRole(raw: unknown): string {
  if (typeof raw !== 'string') return 'generic';
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'generic';
  if (lower === 'rootwebarea' || lower === 'webarea') return 'root';
  if (lower === 'statictext') return 'text';
  if (lower === 'img') return 'image';
  if (lower === 'svgroot') return 'svg_root';
  return lower;
}

function readProp(node: RawCdpAxNode, propName: string): unknown {
  if (!Array.isArray(node.properties)) return undefined;
  const found = node.properties.find((p) => p.name === propName);
  return found?.value?.value;
}

function boxesIntersect(a: NodeBoxRect, b: NodeBoxRect): boolean {
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

interface CompactTreeNode {
  role: string;
  rawRole: string;
  name: string;
  value: string;
  flags: string[];
  ref?: string;
  stableLocator?: string;
  frameId: string;
  sessionId?: string;
  backendNodeId?: number;
  box?: NodeBoxRect;
  children: CompactTreeNode[];
}

export interface CompactSnapshotOptions {
  url: string;
  title: string;
  scope: CompactSnapshotScope;
  rootRef?: string;
  maxElements?: number;
  viewport?: NodeBoxRect;
  /** Optional map of `${frameId}:${backendNodeId}` -> viewport-relative bounding box */
  boxesByNodeKey?: Map<string, NodeBoxRect>;
  frames: FrameAxPayload[];
  registry: RefRegistryState;
  tabId?: string;
}

export interface CompactSnapshotOutput {
  url: string;
  title: string;
  scope: CompactSnapshotScope;
  elementCount: number;
  refs: SnapshotRefEntry[];
  treeText: string;
}

function escapeLocatorValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function compactAxSnapshotTree(opts: CompactSnapshotOptions): CompactSnapshotOutput {
  const maxElements = Math.max(10, Math.min(400, opts.maxElements ?? 160));
  const boxes = opts.boxesByNodeKey ?? new Map<string, NodeBoxRect>();
  const viewport = opts.viewport;

  // Resolve target root when scope === 'subtree'
  let subtreeRootTarget: { frameId: string; backendNodeId: number } | null = null;
  if (opts.scope === 'subtree' && opts.rootRef) {
    const cleanRef = opts.rootRef.replace(/^@/, '').trim();
    const existing = opts.registry.byRef.get(cleanRef);
    if (!existing) {
      throw new Error(
        `SNAPSHOT_ROOT_NOT_FOUND: Subtree root ref "${opts.rootRef}" does not exist in the active snapshot registry.`
      );
    }
    subtreeRootTarget = {
      frameId: existing.frameId,
      backendNodeId: existing.backendNodeId
    };
  }

  // Index child frames by owner node key (`${ownerFrameId}:${ownerBackendNodeId}`)
  const childFramesByOwner = new Map<string, FrameAxPayload[]>();
  const orphanChildFrames: FrameAxPayload[] = [];
  let mainFrame: FrameAxPayload | null = null;

  for (const frame of opts.frames) {
    if (frame.isMainFrame && !mainFrame) {
      mainFrame = frame;
    } else if (frame.ownerFrameId && typeof frame.ownerBackendNodeId === 'number') {
      const ownerKey = `${frame.ownerFrameId}:${frame.ownerBackendNodeId}`;
      const list = childFramesByOwner.get(ownerKey) ?? [];
      list.push(frame);
      childFramesByOwner.set(ownerKey, list);
    } else {
      orphanChildFrames.push(frame);
    }
  }

  if (!mainFrame) {
    mainFrame = opts.frames[0] ?? {
      frameId: 'main',
      isMainFrame: true,
      nodes: []
    };
  }

  const capturedRefs: SnapshotRefEntry[] = [];
  const capturedByKey = new Map<string, SnapshotRefEntry>();

  const allocateRef = (
    frameId: string,
    sessionId: string | undefined,
    backendNodeId: number,
    role: string,
    name: string,
    box?: NodeBoxRect
  ): SnapshotRefEntry | null => {
    const nodeKey = `${frameId}:${backendNodeId}`;
    const alreadyInPass = capturedByKey.get(nodeKey);
    if (alreadyInPass) return alreadyInPass;
    if (capturedRefs.length >= maxElements) return null;

    let ref = opts.registry.byNodeKey.get(nodeKey);
    if (!ref) {
      opts.registry.nextRefNum += 1;
      ref = `e${opts.registry.nextRefNum}`;
    }
    const entry: SnapshotRefEntry = {
      ref,
      frameId,
      ...(sessionId ? { sessionId } : {}),
      backendNodeId,
      role,
      name,
      ...(box ? { box } : {})
    };
    capturedRefs.push(entry);
    capturedByKey.set(nodeKey, entry);
    return entry;
  };

  const buildFrameTree = (
    frame: FrameAxPayload,
    insideMatchedSubtree: boolean
  ): CompactTreeNode[] => {
    const nodeMap = new Map<string, RawCdpAxNode>();
    for (const n of frame.nodes) {
      nodeMap.set(n.nodeId, n);
    }

    const roots = frame.nodes.filter((n) => !n.parentId || !nodeMap.has(n.parentId));
    const visited = new Set<string>();

    const visit = (nodeId: string, inSubtree: boolean): CompactTreeNode[] => {
      if (visited.has(nodeId)) return [];
      visited.add(nodeId);
      const raw = nodeMap.get(nodeId);
      if (!raw) return [];

      const rawRoleLower = String(raw.role?.value ?? 'generic').trim().toLowerCase();
      const role = normalizeRole(raw.role?.value);
      const backendNodeId =
        typeof raw.backendDOMNodeId === 'number' && raw.backendDOMNodeId > 0
          ? raw.backendDOMNodeId
          : undefined;
      const nodeKey = backendNodeId ? `${frame.frameId}:${backendNodeId}` : '';

      const matchesSubtreeRoot = Boolean(
        subtreeRootTarget &&
          backendNodeId &&
          frame.frameId === subtreeRootTarget.frameId &&
          backendNodeId === subtreeRootTarget.backendNodeId
      );
      const nextInSubtree = inSubtree || matchesSubtreeRoot;

      // Collect children from current frame
      const childIds = Array.isArray(raw.childIds) ? raw.childIds : [];
      let children: CompactTreeNode[] = [];
      for (const cid of childIds) {
        const sub = visit(cid, nextInSubtree);
        if (sub.length > 0) {
          children.push(...sub);
        }
      }

      // Also splice embedded child frames belonging to this iframe element
      if (nodeKey && childFramesByOwner.has(nodeKey)) {
        const ownedFrames = childFramesByOwner.get(nodeKey) ?? [];
        for (const cf of ownedFrames) {
          const cfChildren = buildFrameTree(cf, nextInSubtree);
          if (cfChildren.length > 0) {
            children.push(...cfChildren);
          }
        }
      }

      // If we are in subtree mode and haven't reached the root yet, bubble up matched descendants
      if (subtreeRootTarget && !nextInSubtree) {
        return children;
      }

      // Skip ignored nodes while preserving non-ignored descendants
      if (raw.ignored) {
        return children;
      }

      const name = cleanText(raw.name?.value);
      const value = cleanText(raw.value?.value, 80);

      // Pure text nodes: drop empty/whitespace-only/zero-width text
      if (TEXT_ROLES.has(rawRoleLower)) {
        if (!name) return [];
        return [
          {
            role: 'text',
            rawRole: rawRoleLower,
            name,
            value: '',
            flags: [],
            frameId: frame.frameId,
            ...(frame.sessionId ? { sessionId: frame.sessionId } : {}),
            ...(backendNodeId ? { backendNodeId } : {}),
            children: []
          }
        ];
      }

      const box = nodeKey ? boxes.get(nodeKey) : undefined;
      const isInteractive =
        INTERACTIVE_ROLES.has(rawRoleLower) ||
        rawRoleLower === 'iframe' ||
        Boolean(readProp(raw, 'editable'));

      // Viewport filtering (only drop leaf/interactive nodes strictly outside viewport; keep containers with inside children)
      if (opts.scope === 'viewport' && viewport && box && !boxesIntersect(box, viewport)) {
        if (children.length === 0) {
          return [];
        }
        // Keep children that survived viewport checks without emitting out-of-viewport wrapper unless semantic
        if (!SEMANTIC_KEEP_ROLES.has(rawRoleLower)) {
          return children;
        }
      }

      // Collapse redundant unnamed containers
      const isSemantic = SEMANTIC_KEEP_ROLES.has(rawRoleLower);
      const isContainer = CONTAINER_ROLES.has(rawRoleLower) || (!isInteractive && !isSemantic);
      if (isContainer && !name && !value && !isInteractive) {
        if (children.length === 0) return [];
        if (children.length === 1) return children;
        // Unnamed container with >=2 children stays as "group" to preserve grouping
        return [
          {
            role: 'group',
            rawRole: rawRoleLower,
            name: '',
            value: '',
            flags: [],
            frameId: frame.frameId,
            ...(frame.sessionId ? { sessionId: frame.sessionId } : {}),
            children
          }
        ];
      }

      // Deduplicate redundant static text child identical to parent interactive/heading accessible name
      if (
        name &&
        children.length === 1 &&
        children[0]?.role === 'text' &&
        children[0].name === name
      ) {
        children = [];
      }

      const flags: string[] = [];
      if (value) flags.push(`value=${JSON.stringify(value)}`);
      if (readProp(raw, 'disabled') === true) flags.push('disabled');
      const checked = readProp(raw, 'checked');
      if (checked === 'true' || checked === true) flags.push('checked');
      else if (checked === 'mixed') flags.push('mixed');
      if (readProp(raw, 'selected') === true) flags.push('selected');
      if (readProp(raw, 'expanded') === true) flags.push('expanded');
      if (readProp(raw, 'required') === true) flags.push('required');
      if (readProp(raw, 'focused') === true) flags.push('focused');
      const level = readProp(raw, 'level');
      if (role === 'heading' && typeof level === 'number') {
        flags.push(`level=${level}`);
      }
      const urlProp = readProp(raw, 'url');
      if (role === 'link' && typeof urlProp === 'string' && urlProp.trim()) {
        flags.push(`href=${JSON.stringify(urlProp.trim().slice(0, 100))}`);
      }

      let assignedRef: string | undefined;
      if (isInteractive && backendNodeId) {
        const entry = allocateRef(
          frame.frameId,
          frame.sessionId,
          backendNodeId,
          role,
          name,
          box
        );
        assignedRef = entry?.ref;
      }

      return [
        {
          role,
          rawRole: rawRoleLower,
          name,
          value,
          flags,
          ...(assignedRef ? { ref: assignedRef } : {}),
          frameId: frame.frameId,
          ...(frame.sessionId ? { sessionId: frame.sessionId } : {}),
          ...(backendNodeId ? { backendNodeId } : {}),
          ...(box ? { box } : {}),
          children
        }
      ];
    };

    const out: CompactTreeNode[] = [];
    for (const root of roots) {
      const built = visit(root.nodeId, insideMatchedSubtree);
      if (built.length > 0) out.push(...built);
    }
    return out;
  };

  const forest = buildFrameTree(mainFrame, !subtreeRootTarget);

  // Append any unattached OOPIFs (when owner backend node wasn't resolved) unless in non-matching subtree mode
  if (orphanChildFrames.length > 0) {
    for (const orphan of orphanChildFrames) {
      const orphanTree = buildFrameTree(orphan, !subtreeRootTarget);
      if (orphanTree.length > 0) {
        forest.push({
          role: 'iframe',
          rawRole: 'iframe',
          name: cleanText(orphan.frameUrl ?? orphan.frameId, 80),
          value: '',
          flags: [],
          frameId: orphan.frameId,
          ...(orphan.sessionId ? { sessionId: orphan.sessionId } : {}),
          children: orphanTree
        });
      }
    }
  }

  // Compute strictly unique stable locators across all captured refs
  const locatorCounts = new Map<string, number>();
  for (const r of capturedRefs) {
    if (!r.name) continue;
    const key = `${r.role}::${r.name}`;
    locatorCounts.set(key, (locatorCounts.get(key) ?? 0) + 1);
  }
  const locatorByRef = new Map<string, string>();
  for (const r of capturedRefs) {
    if (!r.name) continue;
    const key = `${r.role}::${r.name}`;
    if (locatorCounts.get(key) === 1) {
      const loc = `role:${r.role}[name="${escapeLocatorValue(r.name)}"]`;
      r.stableLocator = loc;
      locatorByRef.set(r.ref, loc);
    }
  }

  // Update persistent registry:
  // - full_page replaces active map (preserving surviving ref numbers)
  // - viewport / subtree merges into active map so consecutive actions keep prior refs alive
  if (opts.scope === 'full_page') {
    opts.registry.byRef.clear();
    opts.registry.byNodeKey.clear();
  }
  for (const r of capturedRefs) {
    const nodeKey = `${r.frameId}:${r.backendNodeId}`;
    opts.registry.byRef.set(r.ref, r);
    opts.registry.byNodeKey.set(nodeKey, r.ref);
  }

  // Serialize compact indented tree
  const lines: string[] = [
    `URL: ${opts.url}`,
    `Title: ${opts.title}`,
    `[${opts.tabId ? `tab=${opts.tabId} ` : ''}scope=${opts.scope} refs=${capturedRefs.length}]`
  ];

  const renderNode = (node: CompactTreeNode, depth: number) => {
    // Skip redundant top-level root wrapper indentation
    if (node.role === 'root' && depth === 0) {
      for (const child of node.children) {
        renderNode(child, 0);
      }
      return;
    }
    const indent = '  '.repeat(Math.min(depth, 10));
    const parts: string[] = [];
    if (node.ref) {
      parts.push(`[${node.ref}]`);
    }
    parts.push(node.role);
    if (node.name) {
      parts.push(JSON.stringify(node.name));
    }
    if (node.flags.length > 0) {
      parts.push(node.flags.join(' '));
    }
    const loc = node.ref ? locatorByRef.get(node.ref) : undefined;
    if (loc) {
      parts.push(`loc=${loc}`);
    }
    lines.push(`${indent}${parts.join(' ')}`);
    for (const child of node.children) {
      renderNode(child, depth + 1);
    }
  };

  for (const root of forest) {
    renderNode(root, 0);
  }

  return {
    url: opts.url,
    title: opts.title,
    scope: opts.scope,
    elementCount: capturedRefs.length,
    refs: capturedRefs,
    treeText: lines.join('\n')
  };
}
