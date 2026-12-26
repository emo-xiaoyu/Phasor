import { ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { popoverDownVariants } from '../lib/motion';

export interface ContextMenuActionItem {
  kind?: 'item';
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  accent?: 'violet' | 'emerald' | 'sky' | 'amber';
  active?: boolean;
  onSelect?: () => void;
  children?: ContextMenuEntry[];
}

export interface ContextMenuSeparator {
  kind: 'separator';
  id?: string;
}

export interface ContextMenuSectionLabel {
  kind: 'label';
  id?: string;
  label: string;
}

export type ContextMenuEntry =
  | ContextMenuActionItem
  | ContextMenuSeparator
  | ContextMenuSectionLabel;

export interface ContextMenuState<T = unknown> {
  x: number;
  y: number;
  data: T;
}

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuEntry[];
  onClose: () => void;
  minWidth?: number;
}

const ACCENT_CLASS: Record<NonNullable<ContextMenuActionItem['accent']>, string> = {
  violet: 'font-medium text-violet-700 hover:bg-violet-50',
  emerald: 'font-medium text-emerald-700 hover:bg-emerald-50',
  sky: 'font-medium text-sky-700 hover:bg-sky-50',
  amber: 'font-medium text-amber-700 hover:bg-amber-50'
};

function clampMenuPosition(
  x: number,
  y: number,
  width: number,
  height: number
): { left: number; top: number } {
  const pad = 8;
  const maxLeft = Math.max(pad, window.innerWidth - width - pad);
  const maxTop = Math.max(pad, window.innerHeight - height - pad);
  return {
    left: Math.max(pad, Math.min(x, maxLeft)),
    top: Math.max(pad, Math.min(y, maxTop))
  };
}

function MenuPanel({
  items,
  x,
  y,
  minWidth,
  onClose,
  isRoot = true
}: {
  items: ContextMenuEntry[];
  x: number;
  y: number;
  minWidth: number;
  onClose: () => void;
  isRoot?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });
  const [openSubId, setOpenSubId] = useState<string | null>(null);
  const [subAnchor, setSubAnchor] = useState<{ x: number; y: number } | null>(null);
  const [focusIdx, setFocusIdx] = useState<number>(-1);
  const actionableIndices = items
    .map((item, idx) =>
      item.kind !== 'separator' && item.kind !== 'label' && !item.disabled ? idx : -1
    )
    .filter((idx) => idx >= 0);

  const itemCount = items.length;
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el || itemCount === 0) return;
    const rect = el.getBoundingClientRect();
    setPos(clampMenuPosition(x, y, rect.width || minWidth, rect.height || 240));
  }, [x, y, minWidth, itemCount]);

  useEffect(() => {
    if (!isRoot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (actionableIndices.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const curPos = actionableIndices.indexOf(focusIdx);
        const nextPos = curPos < 0 ? 0 : (curPos + 1) % actionableIndices.length;
        setFocusIdx(actionableIndices[nextPos]);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const curPos = actionableIndices.indexOf(focusIdx);
        const nextPos = curPos <= 0 ? actionableIndices.length - 1 : curPos - 1;
        setFocusIdx(actionableIndices[nextPos]);
      } else if (e.key === 'Enter' && focusIdx >= 0) {
        const target = items[focusIdx];
        if (target && target.kind !== 'separator' && target.kind !== 'label' && !target.disabled) {
          if (target.children && target.children.length > 0) {
            setOpenSubId(target.id);
          } else if (target.onSelect) {
            e.preventDefault();
            onClose();
            target.onSelect();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRoot, onClose, focusIdx, actionableIndices, items]);

  const handleOpenSubmenu = useCallback((item: ContextMenuActionItem, el: HTMLElement) => {
    if (!item.children || item.children.length === 0 || item.disabled) {
      setOpenSubId(null);
      setSubAnchor(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const preferRight = rect.right + 208 <= window.innerWidth;
    setOpenSubId(item.id);
    setSubAnchor({
      x: preferRight ? rect.right + 4 : Math.max(8, rect.left - 204),
      y: rect.top - 4
    });
  }, []);

  const openSubItem = openSubId
    ? items.find(
        (it): it is ContextMenuActionItem =>
          it.kind !== 'separator' && it.kind !== 'label' && it.id === openSubId
      )
    : undefined;

  const originX = pos.left < x - 8 ? 'right' : 'left';
  const originY = pos.top < y - 8 ? 'bottom' : 'top';

  return (
    <>
      <motion.div
        ref={panelRef}
        role="menu"
        variants={popoverDownVariants}
        initial="hidden"
        animate="visible"
        exit="exit"
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          left: pos.left,
          top: pos.top,
          minWidth,
          transformOrigin: `${originY} ${originX}`
        }}
        className="fixed z-[110] max-h-[82vh] overflow-y-auto rounded-xl border border-slate-200/90 bg-white/98 p-1.5 text-[12px] shadow-xl ring-1 ring-slate-900/5 backdrop-blur-md"
      >
        {items.map((entry, idx) => {
          if (entry.kind === 'separator') {
            return (
              <div key={entry.id ?? `sep-${idx}`} className="my-1 border-t border-slate-100" />
            );
          }
          if (entry.kind === 'label') {
            return (
              <div
                key={entry.id ?? `lbl-${idx}`}
                className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold tracking-wide text-slate-400 uppercase"
              >
                {entry.label}
              </div>
            );
          }

          const hasChildren = Boolean(entry.children && entry.children.length > 0);
          const isFocused = idx === focusIdx || openSubId === entry.id;
          const toneClass = entry.disabled
            ? 'cursor-not-allowed text-slate-300'
            : entry.danger
              ? 'font-medium text-rose-600 hover:bg-rose-50'
              : entry.accent
                ? ACCENT_CLASS[entry.accent]
                : 'text-slate-700 hover:bg-slate-100/90';

          return (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              onMouseEnter={(e) => {
                setFocusIdx(idx);
                if (hasChildren) {
                  handleOpenSubmenu(entry, e.currentTarget);
                } else {
                  setOpenSubId(null);
                  setSubAnchor(null);
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (entry.disabled) return;
                if (hasChildren) {
                  handleOpenSubmenu(entry, e.currentTarget);
                  return;
                }
                onClose();
                entry.onSelect?.();
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left transition ${toneClass} ${
                isFocused && !entry.disabled ? 'bg-slate-100/80' : ''
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {entry.icon && (
                  <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                    {entry.icon}
                  </span>
                )}
                <span className="truncate">{entry.label}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {entry.active && <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />}
                {entry.hint && <span className="text-[10px] text-slate-400">{entry.hint}</span>}
                {entry.shortcut && (
                  <span className="rounded border border-slate-200/80 bg-slate-50 px-1 py-0.2 font-mono text-[9.5px] text-slate-400">
                    {entry.shortcut}
                  </span>
                )}
                {hasChildren && <ChevronRight className="h-3 w-3 text-slate-400" />}
              </span>
            </button>
          );
        })}
      </motion.div>

      <AnimatePresence>
        {openSubItem?.children && subAnchor && (
          <MenuPanel
            key={openSubItem.id}
            items={openSubItem.children}
            x={subAnchor.x}
            y={subAnchor.y}
            minWidth={184}
            onClose={onClose}
            isRoot={false}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export function ContextMenu({ open, x, y, items, onClose, minWidth = 196 }: ContextMenuProps) {
  const snapshotRef = useRef<{ items: ContextMenuEntry[]; x: number; y: number } | null>(null);
  if (open && items.length > 0) {
    snapshotRef.current = { items, x, y };
  }

  useEffect(() => {
    if (!open) return;
    const close = () => onClose();
    const onScroll = () => onClose();
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;
  const active = open && items.length > 0;
  const snap = active ? { items, x, y } : snapshotRef.current;

  return createPortal(
    <AnimatePresence>
      {active && snap && (
        <MenuPanel
          key="phasor-ctx-root"
          items={snap.items}
          x={snap.x}
          y={snap.y}
          minWidth={minWidth}
          onClose={onClose}
          isRoot
        />
      )}
    </AnimatePresence>,
    document.body
  );
}
