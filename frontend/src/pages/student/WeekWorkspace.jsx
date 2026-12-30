import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { meApi } from '../../api/me.js';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  formatTimestamp,
  formatWeekDateRange,
  weekLongLabel,
  weekShortLabel,
} from '../../utils/dates.js';

const STATUS_OPTIONS = [
  {
    value: 'ON_TRACK',
    label: 'On Track',
    dotClass: 'bg-[#2f855a]',
    activeClass: 'bg-[#eaf6ee] text-[#1f6b3b] border-[#a7d7b8] font-medium',
  },
  {
    value: 'SLOW',
    label: 'Slow',
    dotClass: 'bg-[#d97706]',
    activeClass: 'bg-[#fef6e7] text-[#9a5b08] border-[#f0ce8c] font-medium',
  },
  {
    value: 'NEED_PI',
    label: 'Need PI',
    dotClass: 'bg-[#c53030]',
    activeClass: 'bg-[#fdecea] text-[#b42318] border-[#e7a9a2] font-medium',
  },
];

export default function WeekWorkspace() {
  const { isAlumni } = useAuth();
  const { weekKey: paramWeekKey } = useParams();
  const navigate = useNavigate();
  const {
    timeline,
    timelineLoading,
    timelineError,
    refreshTimeline,
    myProjects,
    projectDetailsCache,
    ensureProjectDetail,
    pendingProjectBlock,
    clearPendingProjectBlock,
    setCurrentWeekProjectIds,
  } = useOutletContext();

  const resolvedWeekKey = paramWeekKey || timeline?.current_week_key || null;

  const [weekDetail, setWeekDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [status, setStatus] = useState('ON_TRACK');
  const [overallText, setOverallText] = useState('');
  const [shareWithTeammates, setShareWithTeammates] = useState(false);
  const [nextGoalText, setNextGoalText] = useState('');
  const [blockerText, setBlockerText] = useState('');
  const [projectBlocks, setProjectBlocks] = useState([]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Redirect bare /student/weeks once current_week_key is known
  useEffect(() => {
    if (!paramWeekKey && timeline?.current_week_key) {
      navigate(`/student/weeks/${timeline.current_week_key}`, { replace: true });
    }
  }, [paramWeekKey, timeline?.current_week_key, navigate]);

  const readOnly = Boolean(
    isAlumni || timeline?.is_read_only || (weekDetail && !weekDetail.can_edit),
  );

  // Fetch week detail
  useEffect(() => {
    if (!resolvedWeekKey) return undefined;
    let active = true;
    setLoading(true);
    setLoadError('');
    setSaveError('');
    setSavedNotice(false);

    meApi
      .getReport(resolvedWeekKey)
      .then((detail) => {
        if (!active) return;
        setWeekDetail(detail);
        const rep = detail?.report;
        if (rep) {
          setStatus(rep.status || 'ON_TRACK');
          setOverallText(rep.overall_text || '');
          setShareWithTeammates(Boolean(rep.share_with_teammates));
          setNextGoalText(rep.next_goal_text || '');
          setBlockerText(rep.blocker_text || '');
          const blocks = (rep.project_updates || []).map((pu) => ({
            project_id: pu.project_id,
            project_title: pu.project_title,
            stage_id: pu.stage_id || '',
            stage_label: pu.stage_label || '',
            body_text: pu.body_text || '',
            autoDefaultStage: false,
          }));
          setProjectBlocks(blocks);
          blocks.forEach((b) => ensureProjectDetail(b.project_id));
        } else {
          setStatus('ON_TRACK');
          setOverallText('');
          setShareWithTeammates(false);
          setNextGoalText('');
          setBlockerText('');
          setProjectBlocks([]);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'Unable to load weekly report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [resolvedWeekKey, ensureProjectDetail]);

  // Sync current week's project IDs to StudentRightRail
  useEffect(() => {
    setCurrentWeekProjectIds(new Set(projectBlocks.map((b) => b.project_id)));
  }, [projectBlocks, setCurrentWeekProjectIds]);

  useEffect(() => () => setCurrentWeekProjectIds(new Set()), [setCurrentWeekProjectIds]);

  // Mount project update block requested from StudentRightRail "+ Log in Wxx"
  useEffect(() => {
    if (
      !pendingProjectBlock ||
      !resolvedWeekKey ||
      loading ||
      !weekDetail ||
      weekDetail.week_key !== resolvedWeekKey
    ) {
      return;
    }
    if (pendingProjectBlock.weekKey !== resolvedWeekKey) return;

    const targetReadOnly = Boolean(
      isAlumni || timeline?.is_read_only || !weekDetail.can_edit,
    );
    if (targetReadOnly) {
      clearPendingProjectBlock();
      return;
    }

    const { projectId } = pendingProjectBlock;
    const summary = myProjects.find((p) => p.id === projectId);
    const cached = projectDetailsCache[projectId];
    const defaultStage =
      cached?.stages?.find((s) => s.status === 'ACTIVE') || cached?.stages?.[0] || null;

    setProjectBlocks((prev) => {
      if (prev.some((b) => b.project_id === projectId)) return prev;
      return [
        ...prev,
        {
          project_id: projectId,
          project_title: cached?.title || summary?.title || 'Project',
          stage_id: defaultStage?.id || '',
          stage_label: defaultStage?.name || summary?.active_stage_label || '',
          body_text: '',
          autoDefaultStage: !defaultStage,
        },
      ];
    });
    setSavedNotice(false);
    ensureProjectDetail(projectId);
    clearPendingProjectBlock();
  }, [
    pendingProjectBlock,
    resolvedWeekKey,
    loading,
    weekDetail,
    isAlumni,
    timeline?.is_read_only,
    myProjects,
    projectDetailsCache,
    ensureProjectDetail,
    clearPendingProjectBlock,
  ]);

  // Once a newly added block's project detail finishes loading, default stage_id if eligible
  useEffect(() => {
    if (readOnly) return;
    setProjectBlocks((prev) => {
      let changed = false;
      const next = prev.map((blk) => {
        if (!blk.autoDefaultStage || blk.stage_id) return blk;
        const detail = projectDetailsCache[blk.project_id];
        if (!detail) return blk;
        if (!detail.stages?.length) {
          changed = true;
          return { ...blk, autoDefaultStage: false };
        }
        const activeStage =
          detail.stages.find((s) => s.status === 'ACTIVE') || detail.stages[0];
        if (!activeStage) {
          changed = true;
          return { ...blk, autoDefaultStage: false };
        }
        changed = true;
        return {
          ...blk,
          project_title: detail.title || blk.project_title,
          stage_id: activeStage.id,
          stage_label: activeStage.name,
          autoDefaultStage: false,
        };
      });
      return changed ? next : prev;
    });
  }, [projectDetailsCache, readOnly]);

  function updateProjectBlock(projectId, patch) {
    setSavedNotice(false);
    setProjectBlocks((prev) =>
      prev.map((blk) => (blk.project_id === projectId ? { ...blk, ...patch } : blk)),
    );
  }

  function removeProjectBlock(projectId) {
    setSavedNotice(false);
    setProjectBlocks((prev) => prev.filter((blk) => blk.project_id !== projectId));
  }

  async function handleSave() {
    if (readOnly || !resolvedWeekKey) return;
    setSaveError('');
    setSavedNotice(false);

    const trimmedOverall = overallText.trim();
    if (!trimmedOverall) {
      setSaveError('Please enter your overall progress before saving.');
      return;
    }

    const trimmedBlocker = blockerText.trim();
    if (status === 'NEED_PI' && !trimmedBlocker) {
      setSaveError('Please describe the decision or help you need from the PI / lab admins.');
      return;
    }

    for (const blk of projectBlocks) {
      if (!blk.body_text.trim()) {
        setSaveError(`Please add notes for ${blk.project_title} or remove its card.`);
        return;
      }
    }

    const payload = {
      overall_text: trimmedOverall,
      share_with_teammates: Boolean(shareWithTeammates),
      next_goal_text: nextGoalText.trim() || null,
      status,
      blocker_text: status === 'NEED_PI' ? trimmedBlocker : null,
      project_updates: projectBlocks.map((blk) => ({
        project_id: blk.project_id,
        stage_id: blk.stage_id || null,
        body_text: blk.body_text.trim(),
      })),
    };

    setSaving(true);
    try {
      const savedReport = await meApi.saveReport(resolvedWeekKey, payload);
      setWeekDetail((prev) =>
        prev
          ? {
              ...prev,
              has_reminder: false,
              report: savedReport,
            }
          : prev,
      );
      setShareWithTeammates(Boolean(savedReport.share_with_teammates));
      setNextGoalText(savedReport.next_goal_text || '');
      setBlockerText(savedReport.blocker_text || '');
      setSavedNotice(true);
      refreshTimeline();
      projectBlocks.forEach((blk) => ensureProjectDetail(blk.project_id, { force: true }));
    } catch (err) {
      setSaveError(err?.message || 'Unable to save weekly report.');
    } finally {
      setSaving(false);
    }
  }

  if (timelineLoading && !resolvedWeekKey) {
    return (
      <div className="py-12 text-sm text-[#515f74]">Loading weekly workspace...</div>
    );
  }

  if (timelineError && !resolvedWeekKey) {
    return (
      <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
        {timelineError}
      </section>
    );
  }

  if (!resolvedWeekKey) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">Weekly Reports</h2>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          No weeks are available yet. Once a reporting period opens, your weekly workspace will appear here.
        </section>
      </div>
    );
  }

  const shortLabel = weekShortLabel(resolvedWeekKey);
  const longLabel = weekLongLabel(resolvedWeekKey);
  const dateRange = weekDetail
    ? formatWeekDateRange(weekDetail.week_start, weekDetail.week_end)
    : '';
  const report = weekDetail?.report || null;
  const feedbackList = report?.feedback || [];
  const showReminderBanner = Boolean(weekDetail?.has_reminder && !report && !isAlumni);

  return (
    <>
      <div className="space-y-5">
        {/* Week Header + Status Pills */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
                {longLabel}
              </h2>
              {report?.seen_by_admin && (
                <StatusPill
                  status={report.edited_after_seen ? 'EDITED' : 'SEEN'}
                  label={report.edited_after_seen ? 'Edited after seen' : 'Seen'}
                  variant="badge"
                />
              )}
              {report?.status === 'NEED_PI' && report?.request_resolved && (
                <StatusPill status="NEED_PI" resolved variant="badge" />
              )}
            </div>
            {dateRange && <p className="text-xs text-[#515f74] mt-1">{dateRange}</p>}
          </div>

          {readOnly ? (
            report?.status ? (
              <StatusPill status={report.status} resolved={report.request_resolved} variant="badge" />
            ) : null
          ) : (
            <div
              className="flex flex-wrap items-center gap-1.5 text-xs"
              role="group"
              aria-label="Weekly report status"
            >
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = status === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setStatus(opt.value);
                      setSavedNotice(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition cursor-pointer ${
                      isSelected
                        ? opt.activeClass
                        : 'bg-white text-[#515f74] border-[#e2e6ee] hover:border-[#b5c2d4]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${isSelected ? opt.dotClass : 'bg-[#aeb7c4]'}`}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Quiet Amber Reminder Notice Banner */}
        {showReminderBanner && (
          <div
            role="status"
            className="rounded-xl border border-[#f5d7a3] bg-[#fef6e7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9a5b08]"
          >
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#f5d7a3] font-semibold">
                Reminder
              </span>
              <span>
                Lab admins sent a reminder for {longLabel}. Please submit your update when ready.
              </span>
            </div>
            {weekDetail?.reminded_at && (
              <span className="text-[#9a5b08]/80 whitespace-nowrap">
                {formatTimestamp(weekDetail.reminded_at)}
              </span>
            )}
          </div>
        )}

        {loading ? (
          <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
            Loading {longLabel}...
          </section>
        ) : loadError ? (
          <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
            {loadError}
          </section>
        ) : readOnly && !report ? (
          <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
            No report was submitted for {longLabel}.
          </section>
        ) : (
          <div className="space-y-4">
            {/* Overall Progress Card */}
            <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
                  Overall Progress
                </h3>

                {readOnly ? (
                  <span className="text-xs text-[#515f74]">
                    {shareWithTeammates ? 'Shared with project teammates' : 'Admins only'}
                  </span>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={shareWithTeammates}
                    onClick={() => {
                      setShareWithTeammates((prev) => !prev);
                      setSavedNotice(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs transition cursor-pointer ${
                      shareWithTeammates
                        ? 'bg-[#eef4f9] text-[#194d79] border-[#c7d9ea] font-medium'
                        : 'bg-[#f9f9fd] text-[#515f74] border-[#e2e6ee] hover:border-[#b5c2d4]'
                    }`}
                  >
                    <span>
                      {shareWithTeammates ? 'Share with project teammates' : 'Admins only'}
                    </span>
                  </button>
                )}
              </div>

              {readOnly ? (
                <p className="text-sm leading-relaxed text-[#1c2430] whitespace-pre-wrap">
                  {overallText}
                </p>
              ) : (
                <textarea
                  rows={3}
                  value={overallText}
                  onChange={(e) => {
                    setOverallText(e.target.value);
                    setSavedNotice(false);
                  }}
                  aria-label="Overall Progress"
                  className="w-full text-sm leading-relaxed text-[#1c2430] bg-transparent focus:outline-none resize-none placeholder:text-[#8a96a8]"
                  placeholder={`What did you work on during ${shortLabel}? (1–2 sentences)`}
                />
              )}

              {status === 'NEED_PI' &&
                (readOnly ? (
                  blockerText ? (
                    <div className="rounded-lg border border-[#f5c2bc] bg-[#fffaf8] px-3 py-2 text-xs text-[#b42318]">
                      <span className="font-semibold">Needed from PI / lab admins:</span>{' '}
                      {blockerText}
                    </div>
                  ) : null
                ) : (
                  <input
                    type="text"
                    value={blockerText}
                    onChange={(e) => {
                      setBlockerText(e.target.value);
                      setSavedNotice(false);
                    }}
                    aria-label="Blocker or decision needed"
                    placeholder="What decision or help do you need from the PI / lab admins?"
                    className="w-full rounded-lg border border-[#e7a9a2] bg-[#fffaf8] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#b42318]"
                  />
                ))}
            </section>

            {/* Adaptive Project Update Blocks */}
            {projectBlocks.map((blk) => {
              const detail = projectDetailsCache[blk.project_id];
              const stageOptions = detail?.stages || [];
              return (
                <section
                  key={blk.project_id}
                  className="bg-white rounded-xl border border-[#c7d9ea] p-6 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-[15px] font-semibold text-[#194d79] tracking-tight">
                        {blk.project_title}
                      </h3>
                      {readOnly ? (
                        blk.stage_label ? (
                          <span className="px-2 py-0.5 rounded bg-[#eef4f9] text-[#376593] border border-[#dce6f2] text-xs">
                            {blk.stage_label}
                          </span>
                        ) : null
                      ) : (
                        <select
                          aria-label={`Stage for ${blk.project_title}`}
                          value={blk.stage_id || ''}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const chosen = stageOptions.find((s) => s.id === nextId);
                            updateProjectBlock(blk.project_id, {
                              stage_id: nextId,
                              stage_label: chosen ? chosen.name : blk.stage_label,
                              autoDefaultStage: false,
                            });
                          }}
                          className="px-2 py-0.5 rounded bg-[#eef4f9] text-[#376593] border border-[#dce6f2] text-xs focus:outline-none focus:border-[#194d79]"
                        >
                          {(!blk.stage_id ||
                            !stageOptions.some((s) => s.id === blk.stage_id)) && (
                            <option value={blk.stage_id || ''}>
                              {blk.stage_label || 'No stage'}
                            </option>
                          )}
                          {stageOptions.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeProjectBlock(blk.project_id)}
                        className="text-xs text-[#8a96a8] hover:text-[#1c2430] cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  {readOnly ? (
                    <p className="text-sm leading-relaxed text-[#1c2430] whitespace-pre-wrap">
                      {blk.body_text}
                    </p>
                  ) : (
                    <textarea
                      rows={2}
                      value={blk.body_text}
                      onChange={(e) =>
                        updateProjectBlock(blk.project_id, { body_text: e.target.value })
                      }
                      aria-label={`Notes for ${blk.project_title}`}
                      className="w-full text-sm leading-relaxed text-[#1c2430] bg-transparent focus:outline-none resize-none placeholder:text-[#8a96a8]"
                      placeholder={`1–2 sentences on ${blk.project_title}...`}
                    />
                  )}
                </section>
              );
            })}

            {projectBlocks.length === 0 && !readOnly && (
              <p className="text-xs text-[#8a96a8] px-1">
                Optional: click <strong>+ Log in {shortLabel}</strong> on any project card on the
                right to attach project-specific notes.
              </p>
            )}

            {/* Next Week's Goal (Visually Matched to Overall Progress) */}
            {(!readOnly || nextGoalText) && (
              <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
                    Next Week&apos;s Goal
                  </h3>
                  {!readOnly && <span className="text-xs text-[#8a96a8]">Optional</span>}
                </div>
                {readOnly ? (
                  <p className="text-sm leading-relaxed text-[#1c2430] whitespace-pre-wrap">
                    {nextGoalText}
                  </p>
                ) : (
                  <textarea
                    rows={3}
                    value={nextGoalText}
                    onChange={(e) => {
                      setNextGoalText(e.target.value);
                      setSavedNotice(false);
                    }}
                    aria-label="Next Week's Goal"
                    className="w-full text-sm leading-relaxed text-[#1c2430] bg-transparent focus:outline-none resize-none placeholder:text-[#8a96a8]"
                    placeholder="What do you plan to focus on next week? (1–2 sentences)"
                  />
                )}
              </section>
            )}

            {/* Append-only PI Feedback */}
            {feedbackList.length > 0 && (
              <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
                <div className="px-6 py-3.5 border-b border-[#eef0f5] bg-[#fcfcfd]">
                  <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
                    PI Feedback
                  </h3>
                </div>
                <div className="divide-y divide-[#eef0f5]">
                  {feedbackList.map((fb) => (
                    <div key={fb.id} className="px-6 py-4 flex items-start gap-3">
                      <UserAvatar
                        user={{ name: fb.author_name, avatar_url: fb.author_avatar_url }}
                        size="sm"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#1c2430]">{fb.author_name}</span>
                          <span className="text-[#8a96a8]">{formatTimestamp(fb.created_at)}</span>
                        </div>
                        <p className="text-sm text-[#1c2430] leading-relaxed whitespace-pre-wrap">
                          {fb.body_text}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Save Footer (always visible for active users, hidden for read-only / Alumni) */}
      {!readOnly && !loading && !loadError && (
        <div className="pt-6 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-[#b42318]">{saveError}</div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="academic-blue px-4 py-2 rounded-lg font-medium transition cursor-pointer disabled:opacity-60"
          >
            {saving
              ? 'Saving...'
              : savedNotice
                ? `✓ ${shortLabel} Saved`
                : `Save ${shortLabel} Update`}
          </button>
        </div>
      )}
    </>
  );
}
