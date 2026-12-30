import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProjectCard from '../../components/ProjectCard.jsx';
import { ChevronIcon } from '../../components/Timeline.jsx';
import { weekShortLabel } from '../../utils/dates.js';

function clampProgress(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export default function StudentRightRail({
  myProjects = [],
  otherProjects = [],
  directions = [],
  usersById,
  directoryLoading = false,
  isAlumni = false,
  loading = false,
  projectsError = '',
  directionsError = '',
  onRetryProjects,
  onRetryDirections,
  targetWeekKey = null,
  canLogInTargetWeek = true,
  draftProjectIds,
  savedProjectIds,
  selectedProjectId = null,
  selectedDirectionId = null,
  onLogProjectInWeek,
  className = '',
}) {
  const [showOtherProjects, setShowOtherProjects] = useState(false);
  const [showOpenDirections, setShowOpenDirections] = useState(true);
  const [showCompleted, setShowCompleted] = useState(() => Boolean(isAlumni));

  useEffect(() => {
    if (isAlumni) {
      setShowCompleted(true);
    }
  }, [isAlumni]);

  const activeProjects = myProjects.filter((p) => p.status === 'ACTIVE');
  const completedProjects = myProjects.filter((p) => p.status === 'COMPLETED');
  const weekTag = targetWeekKey ? weekShortLabel(targetWeekKey) : null;
  const hideActiveForAlumni =
    isAlumni && !loading && !projectsError && activeProjects.length === 0;

  return (
    <aside
      aria-label="Projects and directions"
      className={`bg-white border-t lg:border-t-0 lg:border-l border-[#e2e6ee] p-4 space-y-4 ${className}`.trim()}
    >
      {/* Own Active Projects (hidden when empty for Alumni) */}
      {!hideActiveForAlumni && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">
              Active Projects
            </span>
            {!isAlumni && (
              <Link
                to="/student/projects/new"
                className="text-xs font-medium text-[#194d79] hover:underline"
              >
                + New
              </Link>
            )}
          </div>

          {projectsError && (
            <div
              role="alert"
              className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-2.5 py-2 text-xs text-[#b42318] flex flex-wrap items-center justify-between gap-2"
            >
              <span className="min-w-0 flex-1">{projectsError}</span>
              {onRetryProjects && (
                <button
                  type="button"
                  onClick={onRetryProjects}
                  className="shrink-0 font-semibold text-[#194d79] hover:underline cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {loading && activeProjects.length === 0 ? (
            <p className="text-xs text-[#8a96a8]">Loading projects...</p>
          ) : activeProjects.length === 0 && !projectsError ? (
            <p className="text-xs text-[#8a96a8] leading-relaxed">
              No active projects yet. Click + New to create one.
            </p>
          ) : activeProjects.length > 0 ? (
            <div className="space-y-2.5">
              {activeProjects.map((project) => {
                const isDraft = Boolean(draftProjectIds?.has(project.id));
                const isSaved = !isDraft && Boolean(savedProjectIds?.has(project.id));
                return (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    to={`/student/projects/${project.id}`}
                    selected={selectedProjectId === project.id}
                    action={
                      !isAlumni && weekTag
                        ? canLogInTargetWeek
                          ? (
                              <button
                                type="button"
                                onClick={() => onLogProjectInWeek?.(project.id)}
                                title={`Jump to ${project.title} in ${weekTag}`}
                                className={`font-medium cursor-pointer transition ${
                                  isDraft
                                    ? 'text-[#9a5b08] hover:text-[#7a4606]'
                                    : isSaved
                                      ? 'text-[#1f6b3b] hover:text-[#17512d]'
                                      : 'text-[#376593] hover:text-[#194d79]'
                                }`}
                              >
                                {isDraft
                                  ? 'In draft'
                                  : isSaved
                                    ? `✓ Saved in ${weekTag}`
                                    : `+ Log in ${weekTag}`}
                              </button>
                            )
                          : isDraft
                            ? (
                                <span className="font-medium text-[#9a5b08]">In draft</span>
                              )
                            : isSaved
                              ? (
                                  <span className="font-medium text-[#1f6b3b]">
                                    ✓ Saved in {weekTag}
                                  </span>
                                )
                              : null
                        : null
                    }
                  />
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {/* Other Lab Projects — Read-Only Browser (hidden for Alumni) */}
      {!isAlumni && (
        <div className="pt-3 border-t border-[#eef0f5] space-y-2">
          <button
            type="button"
            onClick={() => setShowOtherProjects((prev) => !prev)}
            aria-expanded={showOtherProjects}
            className="w-full flex items-center justify-between gap-2 py-1 text-[13px] font-medium text-[#1c2430] hover:text-[#194d79] transition cursor-pointer"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="truncate">Other Lab Projects ({otherProjects.length})</span>
              <span className="shrink-0 px-1.5 py-0.5 rounded-full text-[11px] font-medium bg-[#f1f3f7] text-[#515f74] border border-[#dce2ec] leading-none">
                Read-only
              </span>
            </span>
            <ChevronIcon open={showOtherProjects} />
          </button>

          {showOtherProjects && (
            <div className="space-y-2">
              {otherProjects.length === 0 && projectsError ? (
                <p className="text-xs text-[#b42318]">Unable to load other lab projects.</p>
              ) : otherProjects.length === 0 ? (
                <p className="text-xs text-[#8a96a8]">No other active lab projects yet.</p>
              ) : (
                otherProjects.map((project) => {
                  const completed = project.status === 'COMPLETED';
                  const progress = clampProgress(project.progress_value ?? 0);
                  const stageText =
                    project.active_stage_label || (completed ? 'Completed' : 'In progress');
                  const meta = project.lead_names
                    ? `${project.lead_names} · ${stageText}`
                    : stageText;
                  const isSel = selectedProjectId === project.id;
                  return (
                    <Link
                      key={project.id}
                      to={`/student/projects/${project.id}`}
                      className={`block w-full text-left rounded-xl border p-3.5 space-y-2 transition group ${
                        isSel
                          ? 'border-[#194d79] bg-[#eef4f9]/40'
                          : 'border-[#e2e6ee] bg-[#fcfcfd] hover:border-[#b5c2d4]'
                      }`}
                    >
                      <div className="text-[13px] font-semibold text-[#194d79] leading-snug group-hover:underline">
                        {project.title}
                      </div>
                      <div
                        className="w-full h-1.5 rounded-full bg-[#e8ecf2] overflow-hidden"
                        role="progressbar"
                        aria-valuenow={progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${project.title} progress`}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            completed ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <div className="text-xs text-[#515f74]">{meta}</div>
                    </Link>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Open Directions (hidden for Alumni) */}
      {!isAlumni && (
        <div className="pt-3 border-t border-[#eef0f5] space-y-2">
          <button
            type="button"
            onClick={() => setShowOpenDirections((prev) => !prev)}
            aria-expanded={showOpenDirections}
            className="w-full flex items-center justify-between py-1 text-[13px] font-medium text-[#1c2430] hover:text-[#194d79] transition cursor-pointer"
          >
            <span>Open Directions ({directions.length})</span>
            <ChevronIcon open={showOpenDirections} />
          </button>

          {showOpenDirections && (
            <div className="space-y-2">
              {directionsError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-2.5 py-2 text-xs text-[#b42318] flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="min-w-0 flex-1">{directionsError}</span>
                  {onRetryDirections && (
                    <button
                      type="button"
                      onClick={onRetryDirections}
                      className="shrink-0 font-semibold text-[#194d79] hover:underline cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {directions.length === 0 && !directionsError ? (
                <p className="text-xs text-[#8a96a8]">No open directions right now.</p>
              ) : directions.length > 0 ? (
                directions.map((dir) => {
                  const isSel = selectedDirectionId === dir.id;
                  const resolvedProposer = usersById?.get(dir.proposed_by)?.name || '';
                  const proposerLabel =
                    resolvedProposer || (directoryLoading ? '' : 'Lab Admin');
                  return (
                    <Link
                      key={dir.id}
                      to={`/student/directions/${dir.id}`}
                      className={`block w-full text-left rounded-xl border p-3 space-y-1 transition ${
                        isSel
                          ? 'border-[#194d79] bg-[#eef4f9]/40'
                          : 'border-[#e2e6ee] bg-[#fcfcfd] hover:border-[#b5c2d4]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#194d79] leading-snug">
                        {dir.title}
                      </div>
                      {dir.methods && (
                        <div className="text-xs text-[#515f74]">{dir.methods}</div>
                      )}
                      {dir.my_interest ? (
                        <div className="text-xs text-[#1f6b3b] font-medium">
                          ✓ Interest sent
                        </div>
                      ) : proposerLabel ? (
                        <div className="text-xs text-[#8a96a8]">
                          Proposed by {proposerLabel}
                        </div>
                      ) : null}
                    </Link>
                  );
                })
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* Completed Projects Archive */}
      <div className={hideActiveForAlumni ? 'space-y-2' : 'pt-3 border-t border-[#eef0f5] space-y-2'}>
        <button
          type="button"
          onClick={() => setShowCompleted((prev) => !prev)}
          aria-expanded={showCompleted}
          className="w-full flex items-center justify-between py-1 text-[13px] font-medium text-[#1c2430] hover:text-[#194d79] transition cursor-pointer"
        >
          <span>Completed Projects ({completedProjects.length})</span>
          <ChevronIcon open={showCompleted} />
        </button>

        {showCompleted && (
          <div className="space-y-2">
            {completedProjects.length === 0 ? (
              <p className="text-xs text-[#8a96a8]">No completed projects yet.</p>
            ) : (
              completedProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  to={`/student/projects/${project.id}`}
                  selected={selectedProjectId === project.id}
                />
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
