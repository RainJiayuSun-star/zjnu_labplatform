import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/admin.js';
import { authApi } from '../../api/auth.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';

export default function AdminReflectionsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();

  const [items, setItems] = useState([]);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState('person'); // 'person' | 'question'
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [labUsers, setLabUsers] = useState([]);
  const [showRecipientsPanel, setShowRecipientsPanel] = useState(false);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState([]);
  const [autoIncludeDraft, setAutoIncludeDraft] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [visibility, setVisibility] = useState('ADMINS');
  const [createAutoInclude, setCreateAutoInclude] = useState(false);
  const [prompts, setPrompts] = useState([{ prompt_text: '', helper_text: '', is_required: true }]);

  const loadLabUsers = useCallback(async () => {
    try {
      const list = await authApi.listActiveUsers();
      setLabUsers(Array.isArray(list) ? list : []);
    } catch {
      // ignore directory fetch errors
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await adminApi.listReflections();
      setItems(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err?.message || t('reflections.unableToLoadList'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadDetail = useCallback(async (refId) => {
    setLoading(true);
    setError('');
    try {
      const d = await adminApi.getReflection(refId);
      setDetail(d);
    } catch (err) {
      setError(err?.message || t('reflections.unableToLoadOne'));
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (id) {
      loadDetail(id);
      loadLabUsers();
    } else {
      setDetail(null);
      setShowRecipientsPanel(false);
      loadList();
    }
  }, [id, loadDetail, loadList, loadLabUsers]);

  async function handleCreate(e) {
    e.preventDefault();
    const cleaned = prompts
      .map((p) => ({
        prompt_text: p.prompt_text.trim(),
        helper_text: p.helper_text.trim() || null,
        is_required: Boolean(p.is_required),
      }))
      .filter((p) => p.prompt_text);
    if (!title.trim()) return;
    if (cleaned.length === 0) {
      setError(t('reflections.promptsRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await adminApi.createReflection({
        title: title.trim(),
        description: description.trim(),
        visibility,
        due_date: dueDate || null,
        auto_include_new_members: createAutoInclude,
        questions: cleaned,
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setDueDate('');
      setVisibility('ADMINS');
      setCreateAutoInclude(false);
      setPrompts([{ prompt_text: '', helper_text: '', is_required: true }]);
      navigate(`/admin/reflections/${created.id}`);
    } catch (err) {
      setError(err?.message || t('reflections.unableToCreate'));
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(fn) {
    setBusy(true);
    setError('');
    try {
      const updated = await fn();
      if (updated) setDetail(updated);
    } catch (err) {
      setError(err?.message || t('reflections.actionFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft() {
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      await adminApi.deleteReflection(detail.id);
      setConfirmDeleteOpen(false);
      navigate('/admin/reflections');
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(err?.message || t('reflections.unableToDeleteDraft'));
    } finally {
      setBusy(false);
    }
  }

  async function handleExportMd() {
    if (!detail) return;
    setError('');
    try {
      const res = await fetch(
        `/api/v1/admin/reflections/${encodeURIComponent(detail.id)}/export?format=md`,
        { credentials: 'include' },
      );
      if (!res.ok) {
        setError(t('reflections.unableToExport'));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${detail.title.replace(/\s+/g, '_')}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.message || t('reflections.unableToExport'));
    }
  }

  async function handleSendReply(responseId) {
    const text = (replyDrafts[responseId] || '').trim();
    if (!text || !detail) return;
    await handleAction(async () => {
      const updated = await adminApi.addReflectionFeedback(detail.id, responseId, text);
      setReplyDrafts((prev) => ({ ...prev, [responseId]: '' }));
      return updated;
    });
  }

  if (id) {
    const submittedCount = (detail?.recipients || []).filter((r) => r.submitted).length;
    const totalCount = (detail?.recipients || []).length;
    return (
      <main className="p-6 sm:p-8 bg-[#f9f9fd] min-h-[calc(100vh-4rem)]">
        <div className="max-w-5xl mx-auto w-full space-y-5">
          <Link
            to="/admin/reflections"
            className="text-xs font-medium text-[#376593] hover:text-[#194d79]"
          >
            {t('reflections.backToList')}
          </Link>

          {error && (
            <div role="alert" className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]">
              {error}
            </div>
          )}

          {loading || !detail ? (
            <p className="text-sm text-[#515f74]">{t('common.loading')}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">
                    {detail.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#515f74]">
                    <span>
                      {detail.visibility === 'LAB'
                        ? t('reflections.visLab')
                        : t('reflections.visAdmins')}
                    </span>
                    {detail.due_date && (
                      <span>· {t('reflections.due', { date: detail.due_date })}</span>
                    )}
                    {detail.status !== 'DRAFT' && (
                      <span>
                        · {t('reflections.submittedRatio', { submitted: submittedCount, total: totalCount })}
                      </span>
                    )}
                    {detail.auto_include_new_members && (
                      <span className="px-2 py-0.5 rounded-full bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]">
                        {t('reflections.autoIncludeBadge')}
                      </span>
                    )}
                  </div>
                  {detail.description && (
                    <p className="text-sm text-[#515f74] pt-1">{detail.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {detail.status === 'DRAFT' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (!showRecipientsPanel) {
                            const defaultIds = labUsers
                              .filter((u) => u.role === 'STUDENT' && u.participates_in_reports)
                              .map((u) => u.id);
                            setSelectedRecipientIds(defaultIds);
                            setAutoIncludeDraft(Boolean(detail.auto_include_new_members));
                          }
                          setShowRecipientsPanel((prev) => !prev);
                        }}
                        className="px-3.5 py-2 rounded-full border border-[#d6dce6] bg-white text-[#515f74] font-medium cursor-pointer"
                      >
                        {t('reflections.manageRecipients')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleAction(async () => {
                            const ids = showRecipientsPanel ? selectedRecipientIds : null;
                            const autoInc = showRecipientsPanel ? autoIncludeDraft : detail.auto_include_new_members;
                            const updated = await adminApi.publishReflection(detail.id, ids, autoInc);
                            setShowRecipientsPanel(false);
                            return updated;
                          })
                        }
                        className="academic-blue px-4 py-2 rounded-full font-medium cursor-pointer"
                      >
                        {t('reflections.publish')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteOpen(true)}
                        className="px-3.5 py-2 rounded-full border border-[#f5c2bc] text-[#b42318] hover:bg-[#fdecea] font-medium cursor-pointer"
                      >
                        {t('reflections.deleteDraft')}
                      </button>
                    </>
                  )}
                  {detail.status === 'OPEN' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (!showRecipientsPanel) {
                            setSelectedRecipientIds((detail.recipients || []).map((r) => r.user_id));
                            setAutoIncludeDraft(Boolean(detail.auto_include_new_members));
                          }
                          setShowRecipientsPanel((prev) => !prev);
                        }}
                        className="px-3.5 py-1.5 rounded-full border border-[#d6dce6] bg-white text-[#515f74] font-medium cursor-pointer"
                      >
                        {t('reflections.manageRecipients')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(async () => {
                          await adminApi.remindReflection(detail.id);
                          return adminApi.getReflection(detail.id);
                        })}
                        title={t('admin.remindTooltip')}
                        className="px-3.5 py-1.5 rounded-full border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] font-medium cursor-pointer"
                      >
                        {t('admin.remindAll')}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportMd}
                        className="px-3.5 py-1.5 rounded-full border border-[#d6dce6] bg-white text-[#1c2430] font-medium cursor-pointer"
                      >
                        {t('reflections.exportMd')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(() => adminApi.closeReflection(detail.id))}
                        className="px-3.5 py-1.5 rounded-full border border-[#d6dce6] bg-white text-[#515f74] font-medium cursor-pointer"
                      >
                        {t('reflections.closeReflection')}
                      </button>
                    </>
                  )}
                  {detail.status === 'CLOSED' && (
                    <>
                      <button
                        type="button"
                        onClick={handleExportMd}
                        className="px-3.5 py-1.5 rounded-full border border-[#d6dce6] bg-white text-[#1c2430] font-medium cursor-pointer"
                      >
                        {t('reflections.exportMd')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(() => adminApi.reopenReflection(detail.id))}
                        className="px-3.5 py-1.5 rounded-full border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] font-medium cursor-pointer"
                      >
                        {t('reflections.reopen')}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {showRecipientsPanel && detail.status !== 'CLOSED' && (
                <section className="bg-white rounded-xl border border-[#c7d9ea] p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#1c2430]">
                      {t('reflections.recipientsTitle')} ({selectedRecipientIds.length})
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedRecipientIds(
                            labUsers
                              .filter((u) => u.role === 'STUDENT' && u.participates_in_reports)
                              .map((u) => u.id),
                          )
                        }
                        className="px-2.5 py-1 rounded-full border border-[#d6dce6] text-[#515f74] hover:text-[#194d79] cursor-pointer"
                      >
                        {t('reflections.selectAllStudents')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedRecipientIds(
                            labUsers
                              .filter((u) => u.participates_in_reports)
                              .map((u) => u.id),
                          )
                        }
                        className="px-2.5 py-1 rounded-full border border-[#d6dce6] text-[#515f74] hover:text-[#194d79] cursor-pointer"
                      >
                        {t('reflections.selectAllTracked')}
                      </button>
                    </div>
                  </div>
                  {detail.status === 'DRAFT' && (
                    <p className="text-xs text-[#515f74]">{t('reflections.publishSelectHint')}</p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {labUsers.map((u) => {
                      const checked = selectedRecipientIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer transition ${
                            checked
                              ? 'border-[#c7d9ea] bg-[#eef4f9]/60 text-[#194d79]'
                              : 'border-[#e2e6ee] bg-white text-[#515f74]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedRecipientIds((prev) =>
                                prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id],
                              )
                            }
                          />
                          <span className="font-medium text-[#1c2430] truncate">{u.name}</span>
                          {u.role === 'ADMIN' && (
                            <span className="ml-auto text-xs px-1.5 py-0.5 rounded bg-[#f1f3f7] text-[#515f74]">
                              {t('account.administrator')}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 pt-1 text-[#1c2430] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoIncludeDraft}
                      onChange={(e) => setAutoIncludeDraft(e.target.checked)}
                    />
                    <span>{t('reflections.autoIncludeNew')}</span>
                  </label>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowRecipientsPanel(false)}
                      className="px-3 py-1.5 rounded-full border border-[#d6dce6] text-[#515f74] cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                    {detail.status === 'OPEN' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleAction(async () => {
                            const updated = await adminApi.updateReflectionRecipients(
                              detail.id,
                              selectedRecipientIds,
                              autoIncludeDraft,
                            );
                            setShowRecipientsPanel(false);
                            return updated;
                          })
                        }
                        className="academic-blue px-3.5 py-1.5 rounded-full font-medium cursor-pointer disabled:opacity-60"
                      >
                        {t('reflections.saveRecipients')}
                      </button>
                    )}
                  </div>
                </section>
              )}

              {detail.status !== 'DRAFT' && (
                <div className="inline-flex items-center rounded-full border border-[#e2e6ee] bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode('person')}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer ${
                      viewMode === 'person' ? 'bg-[#eef4f9] text-[#194d79]' : 'text-[#515f74]'
                    }`}
                  >
                    {t('reflections.byPerson')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('question')}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer ${
                      viewMode === 'question' ? 'bg-[#eef4f9] text-[#194d79]' : 'text-[#515f74]'
                    }`}
                  >
                    {t('reflections.byQuestion')}
                  </button>
                </div>
              )}

              {detail.status === 'DRAFT' ? (
                <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4">
                  <h2 className="text-base font-semibold text-[#1c2430]">
                    {t('reflections.prompts')}
                  </h2>
                  <ol className="space-y-3 list-decimal list-inside text-sm text-[#1c2430]">
                    {detail.questions.map((q) => (
                      <li key={q.id}>
                        <span className="font-medium">{q.prompt_text}</span>
                        {q.helper_text && (
                          <p className="text-xs text-[#515f74] pl-5 mt-0.5">{q.helper_text}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              ) : viewMode === 'question' ? (
                <div className="space-y-4">
                  {detail.questions.map((q, idx) => (
                    <section key={q.id} className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
                      <h2 className="text-base font-semibold text-[#1c2430]">
                        {idx + 1}. {q.prompt_text}
                      </h2>
                      <div className="divide-y divide-[#eef0f5]">
                        {detail.recipients
                          .filter((r) => r.submitted && r.response)
                          .map((r) => {
                            const ans = r.response.answers.find((a) => a.question_id === q.id);
                            return (
                              <div key={r.user_id} className="py-3 space-y-1">
                                <div className="text-xs font-semibold text-[#194d79]">{r.user_name}</div>
                                <p className="text-sm text-[#1c2430] whitespace-pre-wrap">
                                  {ans?.body_text || '—'}
                                </p>
                              </div>
                            );
                          })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {detail.recipients.map((r) => (
                    <section key={r.user_id} className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-[#1c2430]">{r.user_name}</span>
                          {!r.submitted && (
                            <span className="text-xs text-[#8a96a8]">{t('status.MISSING')}</span>
                          )}
                        </div>
                        {r.submitted && r.response && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleAction(() =>
                                adminApi.setReflectionSeen(detail.id, r.user_id, !r.seen_by_admin),
                              )
                            }
                            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                              r.seen_by_admin
                                ? 'bg-[#eef4f9] text-[#194d79]'
                                : 'text-[#515f74] hover:bg-[#f1f3f7]'
                            }`}
                          >
                            {r.seen_by_admin ? t('admin.seenDone') : t('admin.seen')}
                          </button>
                        )}
                      </div>

                      {r.submitted && r.response && (
                        <>
                          <div className="space-y-3">
                            {detail.questions.map((q) => {
                              const ans = r.response.answers.find((a) => a.question_id === q.id);
                              return (
                                <div key={q.id} className="space-y-1">
                                  <div className="text-xs font-medium text-[#515f74]">{q.prompt_text}</div>
                                  <p className="text-sm text-[#1c2430] whitespace-pre-wrap">
                                    {ans?.body_text || '—'}
                                  </p>
                                </div>
                              );
                            })}
                          </div>

                          <div className="pt-3 border-t border-[#eef0f5] space-y-2">
                            {(r.response.feedback || []).map((fb) => (
                              <div key={fb.id} className="rounded-lg bg-[#f9f9fd] border border-[#dce6f2] px-3 py-2 text-xs">
                                <span className="font-semibold text-[#194d79]">{fb.author_name}: </span>
                                <span className="text-[#1c2430]">{fb.body_text}</span>
                              </div>
                            ))}
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={replyDrafts[r.response.id] || ''}
                                onChange={(e) =>
                                  setReplyDrafts((prev) => ({
                                    ...prev,
                                    [r.response.id]: e.target.value,
                                  }))
                                }
                                placeholder={t('admin.replyPlaceholder', { name: r.user_name })}
                                className="flex-1 rounded-lg border border-[#d6dce6] bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                              />
                              <button
                                type="button"
                                disabled={busy || !(replyDrafts[r.response.id] || '').trim()}
                                onClick={() => handleSendReply(r.response.id)}
                                className="px-3 py-1.5 rounded-full border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] text-xs font-medium cursor-pointer disabled:opacity-50"
                              >
                                {t('admin.sendReply')}
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
          <ConfirmDialog
            open={confirmDeleteOpen}
            title={t('reflections.deleteDraftTitle')}
            description={t('reflections.deleteDraftDesc')}
            confirmLabel={t('reflections.deleteDraft')}
            confirmVariant="danger"
            busy={busy}
            onConfirm={handleDeleteDraft}
            onCancel={() => setConfirmDeleteOpen(false)}
          />
        </div>
      </main>
    );
  }

  const openItems = items.filter((i) => i.status === 'OPEN');
  const draftItems = items.filter((i) => i.status === 'DRAFT');
  const closedItems = items.filter((i) => i.status === 'CLOSED');

  const renderGroup = (label, groupItems) =>
    groupItems.length > 0 ? (
      <section className="space-y-2.5">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">{label}</h2>
        <div className="space-y-2">
          {groupItems.map((item) => (
            <Link
              key={item.id}
              to={`/admin/reflections/${item.id}`}
              className="block bg-white rounded-xl border border-[#e2e6ee] hover:border-[#9fb0c7] px-5 py-4 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-base font-semibold text-[#194d79]">{item.title}</div>
                  <div className="text-xs text-[#515f74] flex flex-wrap gap-2">
                    <span>{item.visibility === 'LAB' ? t('reflections.visLab') : t('reflections.visAdmins')}</span>
                    {item.due_date && <span>· {t('reflections.due', { date: item.due_date })}</span>}
                    {item.status !== 'DRAFT' && (
                      <span>
                        · {t('reflections.submittedRatio', { submitted: item.submitted_count, total: item.recipient_count })}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-xs font-medium text-[#194d79]">→</span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    ) : null;

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd] min-h-[calc(100vh-4rem)]">
      <div className="max-w-5xl mx-auto w-full space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {t('reflections.title')}
          </h1>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="academic-blue px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
          >
            {t('reflections.newReflection')}
          </button>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]">
            {error}
          </div>
        )}

        {showCreate && (
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-xl border border-[#c7d9ea] p-6 space-y-4 text-xs"
          >
            <h2 className="text-base font-semibold text-[#1c2430]">{t('reflections.createTitle')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ref-title" className="font-medium text-[#515f74]">{t('reflections.fieldTitle')}</label>
                <input
                  id="ref-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-[#d6dce6] px-3 py-2 text-sm focus:outline-none focus:border-[#194d79]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ref-due" className="font-medium text-[#515f74]">{t('reflections.fieldDue')}</label>
                <input
                  id="ref-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-[#d6dce6] px-3 py-2 text-sm focus:outline-none focus:border-[#194d79]"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="ref-desc" className="font-medium text-[#515f74]">{t('reflections.fieldDesc')}</label>
              <textarea
                id="ref-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] px-3 py-2 text-sm focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <span id="ref-vis-label" className="block font-medium text-[#515f74]">{t('reflections.fieldVisibility')}</span>
              <div role="group" aria-labelledby="ref-vis-label" className="flex gap-2">
                {['ADMINS', 'LAB'].map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={visibility === v}
                    onClick={() => setVisibility(v)}
                    className={`px-3 py-1.5 rounded-full border font-medium cursor-pointer ${
                      visibility === v
                        ? 'bg-[#eef4f9] border-[#c7d9ea] text-[#194d79]'
                        : 'bg-white border-[#e2e6ee] text-[#515f74]'
                    }`}
                  >
                    {v === 'LAB' ? t('reflections.visLab') : t('reflections.visAdmins')}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="ref-prompt-0" className="font-medium text-[#515f74]">{t('reflections.prompts')}</label>
              {prompts.map((p, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <input
                    id={`ref-prompt-${idx}`}
                    type="text"
                    required
                    value={p.prompt_text}
                    onChange={(e) =>
                      setPrompts((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, prompt_text: e.target.value } : item,
                        ),
                      )
                    }
                    className="flex-1 rounded-lg border border-[#d6dce6] px-3 py-2 text-sm focus:outline-none focus:border-[#194d79]"
                  />
                  {prompts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPrompts((prev) => prev.filter((_, i) => i !== idx))}
                      className="px-2 py-2 text-[#8a96a8] hover:text-[#b42318] cursor-pointer"
                    >
                      {t('common.remove')}
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setPrompts((prev) => [...prev, { prompt_text: '', helper_text: '', is_required: true }])
                }
                className="text-[#194d79] font-medium hover:underline cursor-pointer"
              >
                {t('reflections.addPrompt')}
              </button>
            </div>
            <label className="flex items-center gap-2 text-[#1c2430] cursor-pointer">
              <input
                type="checkbox"
                checked={createAutoInclude}
                onChange={(e) => setCreateAutoInclude(e.target.checked)}
              />
              <span>{t('reflections.autoIncludeNew')}</span>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-full border border-[#d6dce6] text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="academic-blue px-4 py-2 rounded-full font-medium cursor-pointer"
              >
                {busy ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="text-sm text-[#515f74]">{t('common.loading')}</p>
        ) : items.length === 0 ? (
          <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#8a96a8]">
            {t('reflections.empty')}
          </section>
        ) : (
          <div className="space-y-6">
            {renderGroup(t('reflections.openGroup'), openItems)}
            {renderGroup(t('reflections.draftGroup'), draftItems)}
            {renderGroup(t('reflections.closedGroup'), closedItems)}
          </div>
        )}
      </div>
    </main>
  );
}
