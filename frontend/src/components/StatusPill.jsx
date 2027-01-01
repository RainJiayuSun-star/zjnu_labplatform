import { useI18n } from '../i18n/I18nContext.jsx';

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
  if (checkExpected && !item?.expected && !item?.submitted) return 'Not expected';
  if (!item?.submitted) return 'Missing';
  if (item.status === 'NEED_PI') return item.request_resolved ? 'Resolved' : 'Need PI';
  if (item.status === 'SLOW') return 'Slow';
  return 'On Track';
}

export function StatusMarker({
  item,
  status,
  resolved = false,
  size = 'md',
  className = '',
}) {
  let key;
  if (item) {
    if (!item.submitted) key = 'MISSING';
    else if (item.status === 'NEED_PI') key = item.request_resolved ? 'RESOLVED' : 'NEED_PI';
    else if (item.status === 'SLOW') key = 'SLOW';
    else key = 'ON_TRACK';
  } else {
    key = resolveStatusKey(status, resolved);
  }

  const sizeClass = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  return (
    <svg
      viewBox="0 0 12 12"
      className={`inline-block shrink-0 ${sizeClass} ${className}`.trim()}
      aria-hidden="true"
    >
      {key === 'ON_TRACK' && <circle cx="6" cy="6" r="4.5" fill="#2f855a" />}
      {key === 'SLOW' && <path d="M6 1.5L10.8 10H1.2L6 1.5Z" fill="#d97706" />}
      {key === 'NEED_PI' && <path d="M6 1L11 6L6 11L1 6L6 1Z" fill="#c53030" />}
      {key === 'RESOLVED' && (
        <>
          <circle cx="6" cy="6" r="4.5" fill="#eef4f9" stroke="#376593" strokeWidth="1.5" />
          <path
            d="M3.9 6.1L5.3 7.5L8.2 4.5"
            fill="none"
            stroke="#376593"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {key === 'EDITED' && (
        <>
          <circle cx="6" cy="6" r="4.5" fill="#eef4f9" stroke="#376593" strokeWidth="1.5" />
          <circle cx="6" cy="6" r="1.8" fill="#376593" />
        </>
      )}
      {key === 'MISSING' && (
        <circle cx="6" cy="6" r="4.25" fill="none" stroke="#9aa5b5" strokeWidth="1.4" />
      )}
    </svg>
  );
}

export function StatusCountsGrid({ counts }) {
  const { t } = useI18n();
  const c = counts || {};
  const needPiTotal = Number(c.need_pi ?? 0);
  const hasOpenField = c.open_need_pi !== undefined && c.open_need_pi !== null;
  const openNeedPi = hasOpenField ? Number(c.open_need_pi) : needPiTotal;
  const needPiValueClass = openNeedPi === 0 ? 'text-[#515f74]' : 'text-[#b42318]';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">{t('status.ON_TRACK')}</div>
        <div className="text-base font-semibold text-[#1f6b3b] tabular-nums mt-0.5">
          {c.on_track ?? 0}
        </div>
      </div>
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">{t('status.SLOW')}</div>
        <div className="text-base font-semibold text-[#9a5b08] tabular-nums mt-0.5">
          {c.slow ?? 0}
        </div>
      </div>
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">{t('status.NEED_PI')}</div>
        <div className="flex items-baseline gap-1.5 mt-0.5">
          <span className={`text-base font-semibold tabular-nums ${needPiValueClass}`}>
            {c.need_pi ?? 0}
          </span>
          {c.need_pi > 0 && hasOpenField && (
            <span className="text-xs text-[#515f74] tabular-nums">
              {c.open_need_pi} {t('common.open')}
            </span>
          )}
        </div>
      </div>
      <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
        <div className="text-[#515f74]">{t('status.MISSING')}</div>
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
  const { t } = useI18n();
  const key = resolveStatusKey(status, resolved);
  const meta = STATUS_META[key];
  const translated = t(`status.${key}`);
  const displayLabel = label ?? (translated !== `status.${key}` ? translated : meta.label);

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
