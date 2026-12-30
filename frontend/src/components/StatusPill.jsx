const STATUS_META = {
  ON_TRACK: {
    label: 'On Track',
    dotClass: 'bg-[#2f855a]',
    textClass: 'text-[#1f6b3b]',
    badgeClass: 'bg-[#eaf6ee] text-[#1f6b3b] border border-[#cfe3d5]',
  },
  SLOW: {
    label: 'Slow',
    dotClass: 'bg-[#d97706]',
    textClass: 'text-[#9a5b08] font-medium',
    badgeClass: 'bg-[#fef6e7] text-[#9a5b08] border border-[#f5d7a3]',
  },
  NEED_PI: {
    label: 'Need PI',
    dotClass: 'bg-[#c53030]',
    textClass: 'text-[#b42318] font-medium',
    badgeClass: 'bg-[#fdecea] text-[#b42318] border border-[#f5c2bc]',
  },
  RESOLVED: {
    label: 'Resolved',
    dotClass: 'bg-[#376593]',
    textClass: 'text-[#376593]',
    badgeClass: 'bg-[#eef4f9] text-[#376593] border border-[#c7d9ea]',
  },
  MISSING: {
    label: 'Missing',
    dotClass: 'border border-[#aeb7c4] bg-transparent',
    textClass: 'text-[#8a96a8]',
    badgeClass: 'bg-[#f4f6fa] text-[#8a96a8] border border-[#dce2ec]',
  },
  SEEN: {
    label: 'Seen',
    dotClass: 'bg-[#194d79]',
    textClass: 'text-[#194d79] font-medium',
    badgeClass: 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]',
  },
  EDITED: {
    label: 'Edited',
    dotClass: 'bg-[#376593]',
    textClass: 'text-[#376593] font-medium',
    badgeClass: 'bg-[#eef4f9] text-[#376593] border border-[#c7d9ea]',
  },
  DUE_FRI: {
    label: 'Due Fri',
    dotClass: 'bg-[#d97706]',
    textClass: 'text-[#b45309] font-medium',
    badgeClass: 'bg-[#fef6e7] text-[#b45309] border border-[#f5d7a3]',
  },
  DRAFT: {
    label: 'Draft',
    dotClass: 'border border-[#aeb7c4] bg-transparent',
    textClass: 'text-[#8a96a8]',
    badgeClass: 'bg-[#f4f6fa] text-[#8a96a8] border border-[#dce2ec]',
  },
  ALUMNI: {
    label: 'Alumni · Read-Only',
    dotClass: 'bg-[#515f74]',
    textClass: 'text-[#515f74] font-medium',
    badgeClass: 'bg-[#f1f3f7] text-[#515f74] border border-[#d6dce6]',
  },
  DONE: {
    label: 'Done',
    dotClass: 'bg-[#2f855a]',
    textClass: 'text-[#1f6b3b]',
    badgeClass: 'bg-[#eaf6ee] text-[#1f6b3b] border border-[#cfe3d5]',
  },
  ACTIVE: {
    label: 'Active',
    dotClass: 'bg-[#376593]',
    textClass: 'text-[#194d79] font-medium',
    badgeClass: 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]',
  },
  PLANNED: {
    label: 'Planned',
    dotClass: 'border border-[#aeb7c4] bg-transparent',
    textClass: 'text-[#515f74]',
    badgeClass: 'bg-[#f4f6fa] text-[#515f74] border border-[#dce2ec]',
  },
  COMPLETED: {
    label: 'Completed',
    dotClass: 'bg-[#2f855a]',
    textClass: 'text-[#1f6b3b]',
    badgeClass: 'bg-[#eaf6ee] text-[#1f6b3b] border border-[#cfe3d5]',
  },
  DEMOTED: {
    label: 'Demoted',
    dotClass: 'bg-[#8a96a8]',
    textClass: 'text-[#515f74]',
    badgeClass: 'bg-[#f1f3f7] text-[#515f74] border border-[#d6dce6]',
  },
  ARCHIVED: {
    label: 'Archived',
    dotClass: 'border border-[#8a96a8] bg-transparent',
    textClass: 'text-[#515f74]',
    badgeClass: 'bg-[#f1f3f7] text-[#515f74] border border-[#d6dce6]',
  },
  OPEN: {
    label: 'Open',
    dotClass: 'bg-[#376593]',
    textClass: 'text-[#194d79] font-medium',
    badgeClass: 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]',
  },
  PROMOTED: {
    label: 'Promoted',
    dotClass: 'bg-[#194d79]',
    textClass: 'text-[#194d79] font-medium',
    badgeClass: 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]',
  },
};

function resolveStatusKey(status, resolved) {
  if (!status) return 'MISSING';
  const normalized = String(status).trim().toUpperCase();
  if (normalized === 'NEED_PI' && resolved) return 'RESOLVED';
  return STATUS_META[normalized] ? normalized : 'MISSING';
}

export function statusDotClass(item) {
  if (!item?.submitted) return 'border border-[#cbd2dd] bg-transparent';
  if (item.status === 'NEED_PI') {
    return item.request_resolved ? 'bg-[#376593]' : 'bg-[#c53030]';
  }
  if (item.status === 'SLOW') return 'bg-[#d97706]';
  return 'bg-[#2f855a]';
}

export function statusDotLabel(item, { checkExpected = false } = {}) {
  if (checkExpected && !item?.expected) return 'Not expected';
  if (!item?.submitted) return 'Missing';
  if (item.status === 'NEED_PI') return item.request_resolved ? 'Resolved' : 'Need PI';
  if (item.status === 'SLOW') return 'Slow';
  return 'On Track';
}

export function StatusCountsGrid({ counts }) {
  const c = counts || {};
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">On Track</div>
        <div className="text-base font-semibold text-[#1f6b3b] tabular-nums mt-0.5">
          {c.on_track ?? 0}
        </div>
      </div>
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">Slow</div>
        <div className="text-base font-semibold text-[#9a5b08] tabular-nums mt-0.5">
          {c.slow ?? 0}
        </div>
      </div>
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">Need PI</div>
        <div className="flex items-baseline gap-1.5 mt-0.5">
          <span className="text-base font-semibold text-[#b42318] tabular-nums">
            {c.need_pi ?? 0}
          </span>
          {c.need_pi > 0 && c.open_need_pi !== undefined && (
            <span className="text-xs text-[#515f74] tabular-nums">
              {c.open_need_pi} open
            </span>
          )}
        </div>
      </div>
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">Missing</div>
        <div className="text-base font-semibold text-[#515f74] tabular-nums mt-0.5">
          {c.missing ?? 0}
        </div>
      </div>
    </div>
  );
}

export default function StatusPill({
  status,
  resolved = false,
  label,
  variant = 'dot',
  className = '',
}) {
  const key = resolveStatusKey(status, resolved);
  const meta = STATUS_META[key];
  const displayLabel = label ?? meta.label;

  if (variant === 'badge') {
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${meta.badgeClass} ${className}`.trim()}
      >
        {displayLabel}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${meta.textClass} ${className}`.trim()}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span>{displayLabel}</span>
    </span>
  );
}
