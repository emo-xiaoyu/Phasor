import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { session as electronSession, webContents } from 'electron';
import {
  type CompactSnapshotScope,
  type FrameAxPayload,
  type NodeBoxRect,
  type RawCdpAxNode,
  type RefRegistryState,
  type SnapshotRefEntry,
  compactAxSnapshotTree,
  createRefRegistryState,
  resetRefRegistryState
} from './browser-ax-compact';

export interface PendingDialogInfo {
  type: string;
  message: string;
  defaultPrompt: string;
  url: string;
  timestamp: string;
}

export interface PendingFileChooserInfo {
  frameId: string;
  backendNodeId: number;
  mode: string;
  timestamp: string;
}

export interface BrowserDownloadRecord {
  id: string;
  url: string;
  filename: string;
  filePath: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  startedAt: string;
  completedAt?: string;
}

interface AttachedOopif {
  sessionId: string;
  targetId: string;
  url: string;
}

interface ManagedCdpSession {
  webContentsId: number;
  registry: RefRegistryState;
  inFlightRequests: Set<string>;
  lastNetworkActivityAt: number;
  pendingDialog: PendingDialogInfo | null;
  pendingFileChooser: PendingFileChooserInfo | null;
  oopifs: Map<string, AttachedOopif>;
  attached: boolean;
}

interface ResolvedTarget {
  backendNodeId: number;
  frameId: string;
  sessionId?: string;
  ref?: string;
  role?: string;
  name?: string;
}

const KEY_DEFINITIONS: Record<
  string,
  { key: string; code: string; keyCode: number; text?: string }
> = {
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
  PageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ' ': { key: ' ', code: 'Space', keyCode: 32, text: ' ' }
};

function computeModifierMask(modifiers: string[]): number {
  let mask = 0;
  for (const raw of modifiers) {
    const m = raw.toLowerCase();
    if (m === 'alt') mask |= 1;
    else if (m === 'control' || m === 'ctrl') mask |= 2;
    else if (m === 'meta' || m === 'command' || m === 'cmd') mask |= 4;
    else if (m === 'shift') mask |= 8;
    else if (m === 'controlormeta') {
      mask |= process.platform === 'darwin' ? 4 : 2;
    }
  }
  return mask;
}

function parseRoleLocator(raw: string): { role: string; name?: string; partial?: boolean } | null {
  const trimmed = raw.trim().replace(/^loc=/, '');
  const m = /^role:([a-z0-9_-]+)(?:\[name(\*)?=["']([^"']*)["']\])?$/i.exec(trimmed);
  if (!m) return null;
  return {
    role: m[1]!.toLowerCase(),
    ...(m[3] !== undefined ? { name: m[3], partial: m[2] === '*' } : {})
  };
}

function quadToRect(quad: number[]): NodeBoxRect | null {
  if (!Array.isArray(quad) || quad.length < 8) return null;
  const xs = [quad[0]!, quad[2]!, quad[4]!, quad[6]!];
  const ys = [quad[1]!, quad[3]!, quad[5]!, quad[7]!];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY)
  };
}

export class CdpSessionManager {
  private sessions = new Map<number, ManagedCdpSession>();
  private hookedPartitions = new Set<string>();
  private recentDownloads: BrowserDownloadRecord[] = [];
  private readonly downloadsRoot: string;

  constructor(dataDir?: string) {
    const base = dataDir ?? process.env.PHASOR_DATA_DIR ?? path.join(os.homedir(), '.phasor');
    this.downloadsRoot = path.join(base, 'browser-downloads');
  }

  hookDownloadPartition(partition: string): void {
    const key = partition || 'default';
    if (this.hookedPartitions.has(key)) return;
    this.hookedPartitions.add(key);

    try {
      const ses = partition
        ? electronSession.fromPartition(partition)
        : electronSession.defaultSession;
      ses.on('will-download', (_event, item) => {
        const id = `dl_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
        const safeName =
          path.basename(item.getFilename() || 'download.bin').replace(/[^a-zA-Z0-9._-]/g, '_') ||
          'download.bin';
        const dir = path.join(this.downloadsRoot, key.replace(/[^a-zA-Z0-9_-]/g, '_'));
        fs.mkdirSync(dir, { recursive: true });
        const filePath = path.join(dir, `${Date.now()}_${safeName}`);
        item.setSavePath(filePath);

        const record: BrowserDownloadRecord = {
          id,
          url: item.getURL(),
          filename: item.getFilename(),
          filePath,
          totalBytes: item.getTotalBytes(),
          receivedBytes: 0,
          state: 'progressing',
          startedAt: new Date().toISOString()
        };
        this.recentDownloads.push(record);
        if (this.recentDownloads.length > 50) {
          this.recentDownloads.splice(0, this.recentDownloads.length - 50);
        }

        item.on('updated', () => {
          record.receivedBytes = item.getReceivedBytes();
          record.totalBytes = item.getTotalBytes();
        });
        item.once('done', (_doneEvent, state) => {
          record.receivedBytes = item.getReceivedBytes();
          record.state =
            state === 'completed'
              ? 'completed'
              : state === 'cancelled'
                ? 'cancelled'
                : 'interrupted';
          record.completedAt = new Date().toISOString();
        });
      });
    } catch {
      // Ignore unsupported session hooks
    }
  }

  getRecentDownloads(limit = 15): BrowserDownloadRecord[] {
    return this.recentDownloads.slice(-Math.max(1, Math.min(50, limit)));
  }

  private getWebContents(webContentsId: number): Electron.WebContents {
    const wc = webContents.fromId(webContentsId);
    if (!wc || wc.isDestroyed()) {
      throw new Error(`BROWSER_WEBCONTENTS_UNAVAILABLE: webContents ${webContentsId} is not available.`);
    }
    return wc;
  }

  async ensureAttached(
    webContentsId: number
  ): Promise<{ ok: true; session: ManagedCdpSession } | { ok: false; fallbackRequired: true; reason: string }> {
    const existing = this.sessions.get(webContentsId);
    const wc = this.getWebContents(webContentsId);

    if (existing?.attached && wc.debugger.isAttached()) {
      return { ok: true, session: existing };
    }

    if (wc.debugger.isAttached() && !existing?.attached) {
      return {
        ok: false,
        fallbackRequired: true,
        reason: 'Another debugger (e.g. DevTools) is already attached to this webview.'
      };
    }

    try {
      wc.debugger.attach('1.3');
    } catch (err) {
      return {
        ok: false,
        fallbackRequired: true,
        reason: err instanceof Error ? err.message : String(err)
      };
    }

    const managed: ManagedCdpSession = existing ?? {
      webContentsId,
      registry: createRefRegistryState(),
      inFlightRequests: new Set<string>(),
      lastNetworkActivityAt: Date.now(),
      pendingDialog: null,
      pendingFileChooser: null,
      oopifs: new Map(),
      attached: true
    };
    managed.attached = true;
    this.sessions.set(webContentsId, managed);

    const onMessage = (
      _event: Electron.Event,
      method: string,
      params: Record<string, unknown>,
      sessionId?: string
    ) => {
      if (method === 'Page.javascriptDialogOpening') {
        managed.pendingDialog = {
          type: String(params.type ?? 'alert'),
          message: String(params.message ?? ''),
          defaultPrompt: String(params.defaultPrompt ?? ''),
          url: String(params.url ?? ''),
          timestamp: new Date().toISOString()
        };
      } else if (method === 'Page.javascriptDialogClosed') {
        managed.pendingDialog = null;
      } else if (method === 'Page.fileChooserOpened') {
        managed.pendingFileChooser = {
          frameId: String(params.frameId ?? ''),
          backendNodeId: Number(params.backendNodeId ?? 0),
          mode: String(params.mode ?? 'selectSingle'),
          timestamp: new Date().toISOString()
        };
      } else if (method === 'Page.frameNavigated') {
        const frame = params.frame as { parentId?: string } | undefined;
        if (!sessionId && frame && !frame.parentId) {
          resetRefRegistryState(managed.registry);
          managed.pendingDialog = null;
          managed.pendingFileChooser = null;
        }
      } else if (method === 'Network.requestWillBeSent') {
        const reqId = typeof params.requestId === 'string' ? params.requestId : '';
        if (reqId) {
          managed.inFlightRequests.add(reqId);
          managed.lastNetworkActivityAt = Date.now();
        }
      } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
        const reqId = typeof params.requestId === 'string' ? params.requestId : '';
        if (reqId) {
          managed.inFlightRequests.delete(reqId);
          managed.lastNetworkActivityAt = Date.now();
        }
      } else if (method === 'Target.attachedToTarget') {
        const childSid = typeof params.sessionId === 'string' ? params.sessionId : '';
        const targetInfo = params.targetInfo as { targetId?: string; type?: string; url?: string } | undefined;
        if (childSid && targetInfo?.type === 'iframe' && targetInfo.targetId) {
          managed.oopifs.set(childSid, {
            sessionId: childSid,
            targetId: targetInfo.targetId,
            url: targetInfo.url ?? ''
          });
          // Enable DOM & Accessibility inside the attached OOPIF best-effort
          void this.sendRaw(wc, 'DOM.enable', {}, childSid).catch(() => {});
          void this.sendRaw(wc, 'Accessibility.enable', {}, childSid).catch(() => {});
          void this.sendRaw(wc, 'Network.enable', {}, childSid).catch(() => {});
        }
      } else if (method === 'Target.detachedFromTarget') {
        const childSid = typeof params.sessionId === 'string' ? params.sessionId : '';
        if (childSid) managed.oopifs.delete(childSid);
      }
    };

    const cleanup = () => {
      managed.attached = false;
      wc.debugger.removeListener('message', onMessage);
      this.sessions.delete(webContentsId);
    };

    wc.debugger.on('message', onMessage);
    wc.debugger.once('detach', cleanup);
    wc.once('destroyed', cleanup);

    await Promise.allSettled([
      this.sendRaw(wc, 'Page.enable'),
      this.sendRaw(wc, 'DOM.enable'),
      this.sendRaw(wc, 'Accessibility.enable'),
      this.sendRaw(wc, 'Network.enable'),
      this.sendRaw(wc, 'Target.setAutoAttach', {
        autoAttach: true,
        waitForDebuggerOnStart: false,
        flatten: true
      })
    ]);

    return { ok: true, session: managed };
  }

  private async sendRaw<T = Record<string, unknown>>(
    wc: Electron.WebContents,
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string
  ): Promise<T> {
    return (await wc.debugger.sendCommand(method, params, sessionId)) as T;
  }

  private async collectFrameRects(
    wc: Electron.WebContents,
    frameId: string,
    nodes: RawCdpAxNode[],
    sessionId: string | undefined,
    offset: { x: number; y: number },
    outBoxes: Map<string, NodeBoxRect>
  ): Promise<void> {
    const candidateBackendIds = new Set<number>();
    for (const n of nodes) {
      if (n.ignored) continue;
      if (typeof n.backendDOMNodeId === 'number' && n.backendDOMNodeId > 0) {
        const role = String(n.role?.value ?? '').toLowerCase();
        if (role !== 'rootwebarea' && role !== 'statictext' && role !== 'inlinetextbox') {
          candidateBackendIds.add(n.backendDOMNodeId);
        }
      }
    }

    const ids = Array.from(candidateBackendIds).slice(0, 260);
    const BATCH_SIZE = 24;
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const slice = ids.slice(i, i + BATCH_SIZE);
      await Promise.all(
        slice.map(async (backendNodeId) => {
          try {
            const boxRes = await this.sendRaw<{ model?: { border?: number[]; content?: number[] } }>(
              wc,
              'DOM.getBoxModel',
              { backendNodeId },
              sessionId
            );
            const quad = boxRes?.model?.border ?? boxRes?.model?.content;
            if (!quad) return;
            const rect = quadToRect(quad);
            if (!rect) return;
            outBoxes.set(`${frameId}:${backendNodeId}`, {
              x: rect.x + offset.x,
              y: rect.y + offset.y,
              width: rect.width,
              height: rect.height
            });
          } catch {
            // Node may have no layout box (hidden/detached)
          }
        })
      );
    }
  }

  async captureSnapshot(
    webContentsId: number,
    options: {
      scope?: CompactSnapshotScope;
      rootRef?: string;
      maxElements?: number;
      tabId?: string;
    } = {}
  ): Promise<Record<string, unknown>> {
    const attach = await this.ensureAttached(webContentsId);
    if (!attach.ok) {
      return { fallbackRequired: true, reason: attach.reason };
    }
    const { session } = attach;
    const wc = this.getWebContents(webContentsId);
    const scope: CompactSnapshotScope = options.scope ?? 'viewport';

    // Get viewport metrics
    let viewport: NodeBoxRect | undefined;
    if (scope === 'viewport') {
      try {
        const metrics = await this.sendRaw<{
          cssVisualViewport?: { clientWidth?: number; clientHeight?: number };
          layoutViewport?: { clientWidth?: number; clientHeight?: number };
        }>(wc, 'Page.getLayoutMetrics');
        const vp = metrics.cssVisualViewport ?? metrics.layoutViewport;
        if (vp && typeof vp.clientWidth === 'number' && typeof vp.clientHeight === 'number') {
          viewport = { x: 0, y: 0, width: vp.clientWidth, height: vp.clientHeight };
        }
      } catch {
        viewport = undefined;
      }
    }

    // Collect frame tree for same-origin child iframes
    const frames: FrameAxPayload[] = [];
    const boxesByNodeKey = new Map<string, NodeBoxRect>();
    const frameOffsets = new Map<string, { x: number; y: number }>();

    let mainFrameId = 'main';
    const childFrames: Array<{ id: string; parentId: string; url?: string }> = [];
    try {
      const ftRes = await this.sendRaw<{
        frameTree?: {
          frame: { id: string; url?: string };
          childFrames?: Array<{
            frame: { id: string; parentId?: string; url?: string };
            childFrames?: unknown[];
          }>;
        };
      }>(wc, 'Page.getFrameTree');
      if (ftRes.frameTree?.frame?.id) {
        mainFrameId = ftRes.frameTree.frame.id;
        const walkFrames = (
          node: {
            frame: { id: string; parentId?: string; url?: string };
            childFrames?: unknown[];
          },
          parentId: string
        ) => {
          childFrames.push({
            id: node.frame.id,
            parentId,
            url: node.frame.url
          });
          const subs = (node.childFrames ?? []) as Array<{
            frame: { id: string; parentId?: string; url?: string };
            childFrames?: unknown[];
          }>;
          for (const sub of subs) {
            walkFrames(sub, node.frame.id);
          }
        };
        for (const cf of ftRes.frameTree.childFrames ?? []) {
          walkFrames(cf, mainFrameId);
        }
      }
    } catch {
      // Fallback to single main frame
    }

    frameOffsets.set(mainFrameId, { x: 0, y: 0 });

    // Main frame AX tree
    const mainAxRes = await this.sendRaw<{ nodes?: RawCdpAxNode[] }>(
      wc,
      'Accessibility.getFullAXTree',
      mainFrameId !== 'main' ? { frameId: mainFrameId } : {}
    );
    const mainNodes = Array.isArray(mainAxRes?.nodes) ? mainAxRes.nodes : [];
    frames.push({
      frameId: mainFrameId,
      isMainFrame: true,
      frameUrl: wc.getURL(),
      frameOffset: { x: 0, y: 0 },
      nodes: mainNodes
    });

    if (scope === 'viewport') {
      await this.collectFrameRects(wc, mainFrameId, mainNodes, undefined, { x: 0, y: 0 }, boxesByNodeKey);
    }

    // Same-origin child frames
    const seenFrameIds = new Set<string>([mainFrameId]);
    for (const cf of childFrames) {
      if (seenFrameIds.has(cf.id)) continue;
      seenFrameIds.add(cf.id);
      try {
        let ownerBackendNodeId: number | undefined;
        let offset = { x: 0, y: 0 };
        try {
          const ownerRes = await this.sendRaw<{ backendNodeId?: number }>(wc, 'DOM.getFrameOwner', {
            frameId: cf.id
          });
          ownerBackendNodeId = ownerRes?.backendNodeId;
          if (ownerBackendNodeId) {
            const ownerBox = await this.sendRaw<{ model?: { content?: number[] } }>(
              wc,
              'DOM.getBoxModel',
              { backendNodeId: ownerBackendNodeId }
            );
            const rect = ownerBox?.model?.content ? quadToRect(ownerBox.model.content) : null;
            const parentOffset = frameOffsets.get(cf.parentId) ?? { x: 0, y: 0 };
            if (rect) {
              offset = { x: parentOffset.x + rect.x, y: parentOffset.y + rect.y };
            }
          }
        } catch {
          // Cross-origin frame owner may be in OOPIF
        }
        frameOffsets.set(cf.id, offset);

        const cfAx = await this.sendRaw<{ nodes?: RawCdpAxNode[] }>(
          wc,
          'Accessibility.getFullAXTree',
          { frameId: cf.id }
        );
        const cfNodes = Array.isArray(cfAx?.nodes) ? cfAx.nodes : [];
        if (cfNodes.length > 0) {
          frames.push({
            frameId: cf.id,
            isMainFrame: false,
            ownerFrameId: cf.parentId,
            ownerBackendNodeId,
            frameUrl: cf.url,
            frameOffset: offset,
            nodes: cfNodes
          });
          if (scope === 'viewport') {
            await this.collectFrameRects(wc, cf.id, cfNodes, undefined, offset, boxesByNodeKey);
          }
        }
      } catch {
        // Cross-origin frame will be picked up via OOPIF sessions below
      }
    }

    // Cross-origin OOPIF sessions
    for (const oopif of session.oopifs.values()) {
      if (seenFrameIds.has(oopif.targetId)) continue;
      seenFrameIds.add(oopif.targetId);
      try {
        let ownerBackendNodeId: number | undefined;
        let offset = { x: 0, y: 0 };
        try {
          const ownerRes = await this.sendRaw<{ backendNodeId?: number }>(wc, 'DOM.getFrameOwner', {
            frameId: oopif.targetId
          });
          ownerBackendNodeId = ownerRes?.backendNodeId;
          if (ownerBackendNodeId) {
            const ownerBox = await this.sendRaw<{ model?: { content?: number[] } }>(
              wc,
              'DOM.getBoxModel',
              { backendNodeId: ownerBackendNodeId }
            );
            const rect = ownerBox?.model?.content ? quadToRect(ownerBox.model.content) : null;
            if (rect) offset = { x: rect.x, y: rect.y };
          }
        } catch {
          // Ignore unresolved OOPIF owner
        }

        const oopAx = await this.sendRaw<{ nodes?: RawCdpAxNode[] }>(
          wc,
          'Accessibility.getFullAXTree',
          {},
          oopif.sessionId
        );
        const oopNodes = Array.isArray(oopAx?.nodes) ? oopAx.nodes : [];
        if (oopNodes.length > 0) {
          frames.push({
            frameId: oopif.targetId,
            sessionId: oopif.sessionId,
            isMainFrame: false,
            ownerFrameId: ownerBackendNodeId ? mainFrameId : undefined,
            ownerBackendNodeId,
            frameUrl: oopif.url,
            frameOffset: offset,
            nodes: oopNodes
          });
          if (scope === 'viewport') {
            await this.collectFrameRects(
              wc,
              oopif.targetId,
              oopNodes,
              oopif.sessionId,
              offset,
              boxesByNodeKey
            );
          }
        }
      } catch {
        // Skip detached OOPIF
      }
    }

    const compact = compactAxSnapshotTree({
      url: wc.getURL(),
      title: wc.getTitle(),
      scope,
      rootRef: options.rootRef,
      maxElements: options.maxElements,
      viewport,
      boxesByNodeKey,
      frames,
      registry: session.registry,
      tabId: options.tabId
    });

    return {
      ...compact,
      engine: 'cdp',
      ...(session.pendingDialog ? { pendingDialog: session.pendingDialog } : {})
    };
  }

  private async resolveTarget(
    wc: Electron.WebContents,
    session: ManagedCdpSession,
    params: { ref?: string; selector?: string }
  ): Promise<ResolvedTarget> {
    const rawRef = typeof params.ref === 'string' ? params.ref.trim().replace(/^@/, '') : '';
    const rawSelector = typeof params.selector === 'string' ? params.selector.trim() : '';

    if (rawRef) {
      const entry = session.registry.byRef.get(rawRef);
      if (!entry) {
        throw new Error(
          `STALE_OR_UNKNOWN_REF: Ref "${rawRef}" is not in the current snapshot registry. Capture a fresh snapshot first.`
        );
      }
      return {
        backendNodeId: entry.backendNodeId,
        frameId: entry.frameId,
        sessionId: entry.sessionId,
        ref: entry.ref,
        role: entry.role,
        name: entry.name
      };
    }

    if (rawSelector) {
      // Support role locators like `loc=role:button[name="Save"]` or `role:button[name*="Save"]`
      const parsedRole = parseRoleLocator(rawSelector);
      if (parsedRole) {
        const matches: SnapshotRefEntry[] = [];
        for (const entry of session.registry.byRef.values()) {
          if (entry.role.toLowerCase() !== parsedRole.role) continue;
          if (parsedRole.name !== undefined) {
            const actual = entry.name.trim();
            const want = parsedRole.name.trim();
            const matched = parsedRole.partial
              ? actual.toLowerCase().includes(want.toLowerCase())
              : actual === want;
            if (!matched) continue;
          }
          matches.push(entry);
        }
        if (matches.length === 1) {
          const hit = matches[0]!;
          return {
            backendNodeId: hit.backendNodeId,
            frameId: hit.frameId,
            sessionId: hit.sessionId,
            ref: hit.ref,
            role: hit.role,
            name: hit.name
          };
        }
        if (matches.length > 1) {
          throw new Error(
            `AMBIGUOUS_LOCATOR: "${rawSelector}" matched ${matches.length} elements (${matches
              .slice(0, 4)
              .map((m) => m.ref)
              .join(', ')}). Use a specific ref instead.`
          );
        }
      }

      // CSS selector via CDP DOM.querySelector
      const css = rawSelector.replace(/^css=/i, '');
      const doc = await this.sendRaw<{ root?: { nodeId?: number } }>(wc, 'DOM.getDocument', {
        depth: 1
      });
      if (!doc?.root?.nodeId) {
        throw new Error('Could not resolve document root via CDP');
      }
      const q = await this.sendRaw<{ nodeId?: number }>(wc, 'DOM.querySelector', {
        nodeId: doc.root.nodeId,
        selector: css
      });
      if (!q?.nodeId) {
        throw new Error(`Element not found for selector="${rawSelector}"`);
      }
      const desc = await this.sendRaw<{ node?: { backendNodeId?: number; localName?: string } }>(
        wc,
        'DOM.describeNode',
        { nodeId: q.nodeId }
      );
      if (!desc?.node?.backendNodeId) {
        throw new Error(`Unable to describe DOM node for selector="${rawSelector}"`);
      }
      return {
        backendNodeId: desc.node.backendNodeId,
        frameId: 'main',
        role: desc.node.localName
      };
    }

    throw new Error('Provide ref or selector to target an element.');
  }

  private async getFrameOffset(wc: Electron.WebContents, target: ResolvedTarget): Promise<{ x: number; y: number }> {
    if (!target.frameId || target.frameId === 'main') return { x: 0, y: 0 };
    try {
      const owner = await this.sendRaw<{ backendNodeId?: number }>(wc, 'DOM.getFrameOwner', {
        frameId: target.frameId
      });
      if (!owner?.backendNodeId) return { x: 0, y: 0 };
      const box = await this.sendRaw<{ model?: { content?: number[] } }>(wc, 'DOM.getBoxModel', {
        backendNodeId: owner.backendNodeId
      });
      const rect = box?.model?.content ? quadToRect(box.model.content) : null;
      return rect ? { x: rect.x, y: rect.y } : { x: 0, y: 0 };
    } catch {
      return { x: 0, y: 0 };
    }
  }

  private async computeTargetPoint(
    wc: Electron.WebContents,
    target: ResolvedTarget
  ): Promise<{ x: number; y: number; rect: { left: number; top: number; width: number; height: number } }> {
    try {
      await this.sendRaw(
        wc,
        'DOM.scrollIntoViewIfNeeded',
        { backendNodeId: target.backendNodeId },
        target.sessionId
      );
    } catch {
      // Ignore if element is already in view or fixed
    }

    const boxRes = await this.sendRaw<{ model?: { border?: number[]; content?: number[] } }>(
      wc,
      'DOM.getBoxModel',
      { backendNodeId: target.backendNodeId },
      target.sessionId
    );
    const quad = boxRes?.model?.border ?? boxRes?.model?.content;
    const localRect = quad ? quadToRect(quad) : null;
    if (!localRect || localRect.width <= 0 || localRect.height <= 0) {
      throw new Error(
        `ELEMENT_NOT_VISIBLE: Target ${target.ref ?? target.backendNodeId} has zero bounding box.`
      );
    }
    const offset = await this.getFrameOffset(wc, target);
    const left = Math.round(localRect.x + offset.x);
    const top = Math.round(localRect.y + offset.y);
    const width = Math.round(localRect.width);
    const height = Math.round(localRect.height);
    return {
      x: Math.round(left + width / 2),
      y: Math.round(top + height / 2),
      rect: { left, top, width, height }
    };
  }

  private async resolveRemoteObject(
    wc: Electron.WebContents,
    target: ResolvedTarget
  ): Promise<string> {
    const resolved = await this.sendRaw<{ object?: { objectId?: string } }>(
      wc,
      'DOM.resolveNode',
      { backendNodeId: target.backendNodeId },
      target.sessionId
    );
    const objectId = resolved?.object?.objectId;
    if (!objectId) {
      throw new Error(`Unable to resolve JS object for target ${target.ref ?? target.backendNodeId}`);
    }
    return objectId;
  }

  async executeAction(
    webContentsId: number,
    action: string,
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    const attach = await this.ensureAttached(webContentsId);
    if (!attach.ok) {
      return { fallbackRequired: true, reason: attach.reason };
    }
    const { session } = attach;
    const wc = this.getWebContents(webContentsId);

    if (action === 'handle_dialog') {
      const accept = params.accept !== false;
      const promptText = typeof params.promptText === 'string' ? params.promptText : undefined;
      await this.sendRaw(wc, 'Page.handleJavaScriptDialog', {
        accept,
        ...(promptText !== undefined ? { promptText } : {})
      });
      const handled = session.pendingDialog;
      session.pendingDialog = null;
      return { ok: true, handledDialog: handled, accept };
    }

    if (action === 'get_state') {
      return {
        ok: true,
        url: wc.getURL(),
        title: wc.getTitle(),
        pendingDialog: session.pendingDialog,
        inFlightRequests: session.inFlightRequests.size,
        downloads: this.getRecentDownloads(10)
      };
    }

    if (action === 'click') {
      let x = typeof params.x === 'number' ? params.x : NaN;
      let y = typeof params.y === 'number' ? params.y : NaN;
      let rect: { left: number; top: number; width: number; height: number } | undefined;
      let targetSummary = '';

      if (params.ref || params.selector) {
        const target = await this.resolveTarget(wc, session, {
          ref: typeof params.ref === 'string' ? params.ref : undefined,
          selector: typeof params.selector === 'string' ? params.selector : undefined
        });
        const objectId = await this.resolveRemoteObject(wc, target);
        // Check disabled state before clicking
        const stateCheck = await this.sendRaw<{
          result?: { value?: { disabled?: boolean; summary?: string } };
        }>(
          wc,
          'Runtime.callFunctionOn',
          {
            objectId,
            functionDeclaration: `function() {
              const disabled = Boolean(this.disabled || this.getAttribute?.('aria-disabled') === 'true');
              const summary = (this.tagName ? this.tagName.toLowerCase() : 'node') + ' ' +
                ((this.innerText || this.getAttribute?.('aria-label') || '').trim().slice(0, 60));
              return { disabled, summary };
            }`,
            returnByValue: true
          },
          target.sessionId
        );
        if (stateCheck?.result?.value?.disabled && !params.force) {
          throw new Error(
            `ELEMENT_DISABLED: Target ${target.ref ?? params.selector} is disabled and cannot be clicked.`
          );
        }
        targetSummary = stateCheck?.result?.value?.summary ?? `${target.role ?? ''} ${target.name ?? ''}`.trim();
        const pt = await this.computeTargetPoint(wc, target);
        x = pt.x;
        y = pt.y;
        rect = pt.rect;

        // Verify hit-target on top frame if not forced
        if (!target.sessionId && !params.force) {
          try {
            const hit = await this.sendRaw<{ backendNodeId?: number }>(wc, 'DOM.getNodeForLocation', {
              x,
              y,
              includeUserAgentShadowDOM: true,
              ignorePointerEventsNone: true
            });
            if (hit?.backendNodeId && hit.backendNodeId !== target.backendNodeId) {
              // Verify hit node is at least a descendant of target (e.g. <span> inside <button>)
              const hitObj = await this.sendRaw<{ object?: { objectId?: string } }>(
                wc,
                'DOM.resolveNode',
                { backendNodeId: hit.backendNodeId }
              );
              if (hitObj?.object?.objectId) {
                const relation = await this.sendRaw<{ result?: { value?: { ok: boolean; blocker?: string } } }>(
                  wc,
                  'Runtime.callFunctionOn',
                  {
                    objectId,
                    arguments: [{ objectId: hitObj.object.objectId }],
                    functionDeclaration: `function(hitEl) {
                      if (!hitEl || hitEl === this || this.contains(hitEl) || hitEl.contains(this)) {
                        return { ok: true };
                      }
                      const desc = (hitEl.tagName ? hitEl.tagName.toLowerCase() : 'node') +
                        (hitEl.id ? '#' + hitEl.id : '') +
                        (typeof hitEl.className === 'string' && hitEl.className.trim() ? '.' + hitEl.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
                      return { ok: false, blocker: desc };
                    }`,
                    returnByValue: true
                  }
                );
                if (relation?.result?.value && !relation.result.value.ok) {
                  throw new Error(
                    `ELEMENT_OBSCURED: Target ${target.ref ?? params.selector} at (${x}, ${y}) is covered by "${relation.result.value.blocker}".`
                  );
                }
              }
            }
          } catch (err) {
            if (err instanceof Error && err.message.startsWith('ELEMENT_OBSCURED')) {
              throw err;
            }
          }
        }
      }

      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error('Provide ref, selector, or numeric (x, y) coordinates to click.');
      }

      // Strictly serial pointer events via CDP Input domain
      await this.sendRaw(wc, 'Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x,
        y,
        button: 'none'
      });
      await this.sendRaw(wc, 'Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        clickCount: 1,
        buttons: 1
      });
      await this.sendRaw(wc, 'Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        clickCount: 1,
        buttons: 0
      });

      return {
        ok: true,
        x,
        y,
        ...(rect ? { rect } : {}),
        targetSummary,
        ...(session.pendingDialog ? { dialog: session.pendingDialog } : {})
      };
    }

    if (action === 'type') {
      const text = String(params.text ?? '');
      const clear = params.clear !== false;
      const pressEnter = Boolean(params.pressEnter);
      let pt: { x: number; y: number; rect: { left: number; top: number; width: number; height: number } } | undefined;

      if (params.ref || params.selector) {
        const target = await this.resolveTarget(wc, session, {
          ref: typeof params.ref === 'string' ? params.ref : undefined,
          selector: typeof params.selector === 'string' ? params.selector : undefined
        });
        pt = await this.computeTargetPoint(wc, target);
        // Click & focus target so Monaco / CodeMirror / contenteditable / controlled inputs receive real keyboard focus
        await this.sendRaw(wc, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
        await this.sendRaw(wc, 'Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: pt.x,
          y: pt.y,
          button: 'left',
          clickCount: 1,
          buttons: 1
        });
        await this.sendRaw(wc, 'Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: pt.x,
          y: pt.y,
          button: 'left',
          clickCount: 1,
          buttons: 0
        });
        try {
          await this.sendRaw(
            wc,
            'DOM.focus',
            { backendNodeId: target.backendNodeId },
            target.sessionId
          );
        } catch {
          // Focus already handled by click
        }
      }

      if (clear) {
        const selectAllMask = process.platform === 'darwin' ? 4 : 2;
        await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
          type: 'rawKeyDown',
          key: 'a',
          code: 'KeyA',
          windowsVirtualKeyCode: 65,
          modifiers: selectAllMask
        });
        await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'a',
          code: 'KeyA',
          windowsVirtualKeyCode: 65,
          modifiers: selectAllMask
        });
        await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
          type: 'rawKeyDown',
          key: 'Backspace',
          code: 'Backspace',
          windowsVirtualKeyCode: 8
        });
        await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'Backspace',
          code: 'Backspace',
          windowsVirtualKeyCode: 8
        });
      }

      if (text.length > 0) {
        await this.sendRaw(wc, 'Input.insertText', { text });
      }

      if (pressEnter) {
        await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
          type: 'rawKeyDown',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          text: '\r'
        });
        await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13
        });
      }

      return {
        ok: true,
        ...(pt ? { x: pt.x, y: pt.y, rect: pt.rect } : {}),
        ...(session.pendingDialog ? { dialog: session.pendingDialog } : {})
      };
    }

    if (action === 'hover') {
      let x = typeof params.x === 'number' ? params.x : NaN;
      let y = typeof params.y === 'number' ? params.y : NaN;
      if (params.ref || params.selector) {
        const target = await this.resolveTarget(wc, session, {
          ref: typeof params.ref === 'string' ? params.ref : undefined,
          selector: typeof params.selector === 'string' ? params.selector : undefined
        });
        const pt = await this.computeTargetPoint(wc, target);
        x = pt.x;
        y = pt.y;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error('Provide ref, selector, or numeric (x, y) coordinates to hover.');
      }
      await this.sendRaw(wc, 'Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x,
        y,
        button: 'none'
      });
      return { ok: true, x, y };
    }

    if (action === 'press_key') {
      const keyRaw = typeof params.key === 'string' ? params.key.trim() : '';
      if (!keyRaw) throw new Error('key is required for press_key');
      const modifiers = Array.isArray(params.modifiers)
        ? params.modifiers.filter((m): m is string => typeof m === 'string')
        : [];
      if (params.ref || params.selector) {
        const target = await this.resolveTarget(wc, session, {
          ref: typeof params.ref === 'string' ? params.ref : undefined,
          selector: typeof params.selector === 'string' ? params.selector : undefined
        });
        try {
          await this.sendRaw(wc, 'DOM.focus', { backendNodeId: target.backendNodeId }, target.sessionId);
        } catch {
          // Ignore focus error
        }
      }
      const def = KEY_DEFINITIONS[keyRaw] ?? {
        key: keyRaw,
        code: keyRaw.length === 1 ? `Key${keyRaw.toUpperCase()}` : keyRaw,
        keyCode: keyRaw.length === 1 ? keyRaw.toUpperCase().charCodeAt(0) : 0,
        ...(keyRaw.length === 1 ? { text: keyRaw } : {})
      };
      const mask = computeModifierMask(modifiers);
      await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
        type: def.text && mask === 0 ? 'keyDown' : 'rawKeyDown',
        key: def.key,
        code: def.code,
        windowsVirtualKeyCode: def.keyCode,
        modifiers: mask,
        ...(def.text && mask === 0 ? { text: def.text } : {})
      });
      await this.sendRaw(wc, 'Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: def.key,
        code: def.code,
        windowsVirtualKeyCode: def.keyCode,
        modifiers: mask
      });
      return {
        ok: true,
        key: keyRaw,
        modifiers,
        ...(session.pendingDialog ? { dialog: session.pendingDialog } : {})
      };
    }

    if (action === 'set_files') {
      const files = Array.isArray(params.files)
        ? params.files.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        : [];
      if (files.length === 0) {
        throw new Error('files array must contain at least one absolute file path.');
      }
      let backendNodeId: number;
      let sessionId: string | undefined;
      if (params.ref || params.selector) {
        const target = await this.resolveTarget(wc, session, {
          ref: typeof params.ref === 'string' ? params.ref : undefined,
          selector: typeof params.selector === 'string' ? params.selector : undefined
        });
        backendNodeId = target.backendNodeId;
        sessionId = target.sessionId;
      } else if (session.pendingFileChooser?.backendNodeId) {
        backendNodeId = session.pendingFileChooser.backendNodeId;
      } else {
        throw new Error('Provide ref/selector for <input type="file"> or trigger a file chooser first.');
      }

      await this.sendRaw(
        wc,
        'DOM.setFileInputFiles',
        { backendNodeId, files },
        sessionId
      );
      session.pendingFileChooser = null;
      return {
        ok: true,
        filesCount: files.length,
        ...(session.pendingDialog ? { dialog: session.pendingDialog } : {})
      };
    }

    if (action === 'wait') {
      const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
      const text = typeof params.text === 'string' ? params.text.trim() : '';
      const urlIncludes =
        typeof params.url === 'string' && params.url.trim()
          ? params.url.trim()
          : typeof params.urlIncludes === 'string' && params.urlIncludes.trim()
            ? params.urlIncludes.trim()
            : '';
      const state: 'visible' | 'hidden' = params.state === 'hidden' ? 'hidden' : 'visible';
      const networkIdleMs =
        typeof params.networkIdleMs === 'number' && params.networkIdleMs > 0
          ? Math.min(10000, params.networkIdleMs)
          : 0;
      const ms = typeof params.ms === 'number' ? Math.max(0, Math.min(15000, params.ms)) : 0;
      const timeoutMs = Math.max(
        500,
        Math.min(30000, typeof params.timeoutMs === 'number' ? params.timeoutMs : 10000)
      );

      if (!selector && !text && !urlIncludes && networkIdleMs <= 0) {
        const delay = ms > 0 ? ms : 500;
        await new Promise((r) => setTimeout(r, delay));
        return { ok: true, waitedMs: delay };
      }

      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        if (urlIncludes) {
          const curUrl = wc.getURL();
          if (curUrl.includes(urlIncludes)) {
            return { ok: true, matched: 'url', url: curUrl, waitedMs: Date.now() - startedAt };
          }
        }
        if (networkIdleMs > 0) {
          if (
            session.inFlightRequests.size === 0 &&
            Date.now() - session.lastNetworkActivityAt >= networkIdleMs
          ) {
            return { ok: true, matched: 'networkIdle', waitedMs: Date.now() - startedAt };
          }
        }
        if (selector || text) {
          const evalRes = await this.sendRaw<{ result?: { value?: boolean } }>(
            wc,
            'Runtime.evaluate',
            {
              expression: `(() => {
                const wantHidden = ${state === 'hidden'};
                let found = false;
                if (${Boolean(selector)}) {
                  const el = document.querySelector(${JSON.stringify(selector)});
                  if (el) {
                    const rect = el.getBoundingClientRect();
                    const st = window.getComputedStyle(el);
                    if ((rect.width > 0 || rect.height > 0) && st.display !== 'none' && st.visibility !== 'hidden') {
                      found = true;
                    }
                  }
                }
                if (!found && ${Boolean(text)}) {
                  const bodyText = (document.body?.innerText || '').toLowerCase();
                  if (bodyText.includes(${JSON.stringify(text.toLowerCase())})) found = true;
                }
                return wantHidden ? !found : found;
              })()`,
              returnByValue: true
            }
          );
          if (evalRes?.result?.value === true) {
            return {
              ok: true,
              matched: selector ? 'selector' : 'text',
              state,
              waitedMs: Date.now() - startedAt
            };
          }
        }
        await new Promise((r) => setTimeout(r, 80));
      }
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for ${
          urlIncludes
            ? `url="${urlIncludes}"`
            : networkIdleMs > 0
              ? `networkIdle(${networkIdleMs}ms)`
              : selector
                ? `selector="${selector}" (${state})`
                : `text="${text}" (${state})`
        }`
      );
    }

    if (action === 'fetch') {
      const targetUrl = typeof params.url === 'string' ? params.url.trim() : '';
      if (!targetUrl) throw new Error('url is required for browser fetch');
      const method = typeof params.method === 'string' ? params.method.toUpperCase() : 'GET';
      const headers =
        params.headers && typeof params.headers === 'object' ? params.headers : undefined;
      const body = typeof params.body === 'string' ? params.body : undefined;
      const timeoutMs = Math.max(
        500,
        Math.min(30000, typeof params.timeoutMs === 'number' ? params.timeoutMs : 10000)
      );

      const evalRes = await this.sendRaw<{
        result?: { value?: Record<string, unknown> };
        exceptionDetails?: { text?: string };
      }>(wc, 'Runtime.evaluate', {
        expression: `(async () => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), ${timeoutMs});
          try {
            const res = await window.fetch(${JSON.stringify(targetUrl)}, {
              method: ${JSON.stringify(method)},
              ${headers ? `headers: ${JSON.stringify(headers)},` : ''}
              ${body !== undefined ? `body: ${JSON.stringify(body)},` : ''}
              credentials: 'include',
              signal: ctrl.signal
            });
            const hdrs = {};
            res.headers.forEach((v, k) => { hdrs[k] = v; });
            const text = await res.text();
            return {
              ok: res.ok,
              status: res.status,
              statusText: res.statusText,
              url: res.url,
              headers: hdrs,
              body: text.slice(0, 65536),
              truncated: text.length > 65536
            };
          } finally {
            clearTimeout(t);
          }
        })()`,
        awaitPromise: true,
        returnByValue: true
      });
      if (evalRes?.exceptionDetails) {
        throw new Error(evalRes.exceptionDetails.text || 'Page fetch failed');
      }
      return evalRes?.result?.value ?? { ok: false };
    }

    return { fallbackRequired: true, reason: `Action "${action}" not handled by CDP direct path.` };
  }

  dispose(): void {
    for (const wcId of Array.from(this.sessions.keys())) {
      try {
        const wc = webContents.fromId(wcId);
        if (wc && !wc.isDestroyed() && wc.debugger.isAttached()) {
          wc.debugger.detach();
        }
      } catch {
        // Ignore detach failures on shutdown
      }
    }
    this.sessions.clear();
  }
}
