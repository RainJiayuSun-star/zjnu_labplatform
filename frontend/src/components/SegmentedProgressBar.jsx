const STAGE_STATUS_LABEL = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  DONE: 'Done',
};

function normalizeProgress(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export default function SegmentedProgressBar({
  stages = null,
  stageStatuses = null,
  progressValue = 0,
  completed = false,
  ariaLabel = 'Project progress',
  size = 'md',
}) {
  const heightClass = size === 'sm' ? 'h-1.5' : 'h-2';
  const gapClass = size === 'sm' ? 'gap-1' : 'gap-1.5';
  const clamped = normalizeProgress(progressValue);

  const items = Array.isArray(stages) && stages.length > 0
    ? stages.map((s, idx) => ({
        key: s.id || idx,
        name: s.name || null,
        status: STAGE_STATUS_LABEL[s.status] ? s.status : 'PLANNED',
      }))
    : Array.isArray(stageStatuses) && stageStatuses.length > 0
      ? stageStatuses.map((raw, idx) => ({
          key: idx,
          name: null,
          status: STAGE_STATUS_LABEL[raw] ? raw : 'PLANNED',
        }))
      : null;

  return (
    <div
      className={`flex items-center ${gapClass} w-full`}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
    >
      {items ? (
        items.map((item) => {
          const isDone = completed || item.status === 'DONE';
          const isActive = !completed && item.status === 'ACTIVE';
          const statusKey = completed ? 'DONE' : item.status;
          const label = STAGE_STATUS_LABEL[statusKey];
          const title = item.name ? `${item.name} · ${label}` : undefined;

          return (
            <div
              key={item.key}
              data-stage-segment
              data-stage-status={statusKey}
              title={title}
              className={`relative ${heightClass} flex-1 rounded-full bg-[#e8ecf2] overflow-hidden`}
            >
              {isDone && (
                <div
                  className={`h-full w-full rounded-full transition-colors duration-200 ${
                    completed ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
                  }`}
                />
              )}
              {isActive && (
                <div className="h-full w-1/2 rounded-full bg-[#376593]/60 transition-all duration-200" />
              )}
            </div>
          );
        })
      ) : (
        <div className={`relative ${heightClass} flex-1 rounded-full bg-[#e8ecf2] overflow-hidden`}>
          {(completed || clamped > 0) && (
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                completed ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
              }`}
              style={{ width: `${completed ? 100 : clamped}%` }}
            />
          )}
        </div>
      )}
    </div>
  );
}
