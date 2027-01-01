import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext.jsx';
import SegmentedProgressBar from './SegmentedProgressBar.jsx';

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
  const { t } = useI18n();
  const completed = project?.status === 'COMPLETED';
  const isInteractive = Boolean(to || onClick);
  const subtitle =
    meta ??
    project?.active_stage_label ??
    (completed ? t('status.COMPLETED') : t('student.inProgress'));

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div
          className={`text-[14px] font-semibold text-[#194d79] leading-snug ${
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

      <SegmentedProgressBar
        stages={project?.stages}
        stageStatuses={project?.stage_statuses}
        progressValue={project?.progress_value ?? 0}
        completed={completed}
        ariaLabel={`${project?.title || 'Project'} progress`}
        size="sm"
      />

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
