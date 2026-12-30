import { Link } from 'react-router-dom';

function clampProgress(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export default function ProjectCard({
  project,
  selected = false,
  onClick,
  to,
  meta,
  freshness = null,
  action = null,
  className = '',
}) {
  const completed = project?.status === 'COMPLETED';
  const progress = clampProgress(project?.progress_value ?? 0);
  const isInteractive = Boolean(to || onClick);
  const subtitle =
    meta ??
    project?.active_stage_label ??
    (completed ? 'Completed' : 'In progress');

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div
          className={`text-[13px] font-semibold text-[#194d79] leading-snug ${
            isInteractive ? 'group-hover:underline' : ''
          }`.trim()}
        >
          {project?.title}
        </div>
        {freshness?.label && (
          <span
            className={`text-xs whitespace-nowrap shrink-0 ${
              freshness.warn ? 'text-[#9a5b08] font-medium' : 'text-[#8a96a8]'
            }`}
          >
            {freshness.label}
          </span>
        )}
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-[#e8ecf2] overflow-hidden"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${project?.title || 'Project'} progress`}
      >
        <div
          className={`h-full rounded-full transition-all duration-200 ${
            completed ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="text-xs text-[#515f74]">{subtitle}</div>
    </>
  );

  const containerClass = `rounded-xl border transition overflow-hidden ${
    selected
      ? 'border-[#194d79] bg-[#eef4f9]/40'
      : isInteractive
        ? 'border-[#e2e6ee] bg-white hover:border-[#b5c2d4]'
        : 'border-[#e2e6ee] bg-white'
  } ${className}`.trim();

  return (
    <div className={containerClass}>
      {to ? (
        <Link to={to} className="block w-full text-left p-3.5 space-y-2 group">
          {body}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-pressed={selected}
          className="w-full text-left p-3.5 space-y-2 cursor-pointer group"
        >
          {body}
        </button>
      ) : (
        <div className="block w-full text-left p-3.5 space-y-2">{body}</div>
      )}

      {action && (
        <div className="px-3.5 pb-2.5 pt-0.5 flex items-center justify-between text-xs">
          {action}
        </div>
      )}
    </div>
  );
}
