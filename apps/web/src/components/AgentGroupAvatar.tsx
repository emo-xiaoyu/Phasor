import type { AgentId } from '@phasor/protocol';
import { AgentBrandIcon } from './AgentBrandIcon';

export interface AgentGroupAvatarMember {
  id?: string;
  agentId: AgentId;
  name?: string;
}

export function AgentGroupAvatar({
  members,
  size = 'sm',
  className = ''
}: {
  members: ReadonlyArray<AgentGroupAvatarMember>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  // Prioritize distinct brand icons so the composite avatar showcases maximum engine variety
  const ordered: AgentGroupAvatarMember[] = [];
  const seenEngines = new Set<string>();
  const duplicates: AgentGroupAvatarMember[] = [];
  for (const m of members) {
    if (!seenEngines.has(m.agentId)) {
      seenEngines.add(m.agentId);
      ordered.push(m);
    } else {
      duplicates.push(m);
    }
  }
  const uniqueFirst = [...ordered, ...duplicates];
  const displayList = uniqueFirst.slice(0, 4);
  const count = displayList.length;

  const boxClass =
    size === 'xs'
      ? 'h-6 w-6 rounded-[6px] p-[1px]'
      : size === 'sm'
        ? 'h-8 w-8 rounded-[8px] p-[1.5px]'
        : size === 'md'
          ? 'h-9 w-9 rounded-[9px] p-[2px]'
          : 'h-11 w-11 rounded-[10px] p-[2px]';

  if (count <= 1) {
    const singleIconSize = size === 'xs' ? 18 : size === 'sm' ? 22 : size === 'md' ? 26 : 32;
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-transparent ${boxClass} ${className}`}
      >
        <AgentBrandIcon
          agentId={displayList[0]?.agentId ?? 'antigravity'}
          size={singleIconSize}
          className="rounded-[4px]"
        />
      </span>
    );
  }

  const iconSize = size === 'xs' ? 10 : size === 'sm' ? 13 : size === 'md' ? 15 : 18;

  // 2 members -> crisp frameless horizontal pair
  if (count === 2) {
    return (
      <span
        className={`grid shrink-0 grid-cols-2 items-center gap-[2px] overflow-hidden bg-slate-900/[0.035] ${boxClass} ${className}`}
      >
        {displayList.map((m, idx) => (
          <span
            key={m.id ?? `${m.agentId}-${idx}`}
            className="flex aspect-square w-full items-center justify-center bg-transparent"
          >
            <AgentBrandIcon agentId={m.agentId} size={iconSize} className="rounded-[3px]" />
          </span>
        ))}
      </span>
    );
  }

  // 3 members -> centered top icon + 2 bottom icons, frameless
  if (count === 3) {
    return (
      <span
        className={`grid shrink-0 grid-cols-2 grid-rows-2 gap-[1.5px] overflow-hidden bg-slate-900/[0.035] ${boxClass} ${className}`}
      >
        <span className="col-span-2 flex h-full w-[calc(50%-0.75px)] items-center justify-center justify-self-center bg-transparent">
          <AgentBrandIcon agentId={displayList[0].agentId} size={iconSize} className="rounded-[3px]" />
        </span>
        {displayList.slice(1).map((m, idx) => (
          <span
            key={m.id ?? `${m.agentId}-${idx + 1}`}
            className="flex h-full w-full items-center justify-center bg-transparent"
          >
            <AgentBrandIcon agentId={m.agentId} size={iconSize} className="rounded-[3px]" />
          </span>
        ))}
      </span>
    );
  }

  // 4+ members -> crisp 2x2 frameless icon mosaic
  return (
    <span
      className={`grid shrink-0 grid-cols-2 grid-rows-2 gap-[1.5px] overflow-hidden bg-slate-900/[0.035] ${boxClass} ${className}`}
    >
      {displayList.map((m, idx) => (
        <span
          key={m.id ?? `${m.agentId}-${idx}`}
          className="flex h-full w-full items-center justify-center bg-transparent"
        >
          <AgentBrandIcon agentId={m.agentId} size={iconSize} className="rounded-[3px]" />
        </span>
      ))}
    </span>
  );
}
