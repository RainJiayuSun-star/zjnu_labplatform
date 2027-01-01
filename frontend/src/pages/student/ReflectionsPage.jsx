import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { meApi } from '../../api/me.js';
import { useI18n } from '../../i18n/I18nContext.jsx';

export default function StudentReflectionsPage() {
  const { id } = useParams();
  const { t } = useI18n();

  const [list, setList] = useState([]);
  const [detail, setDetail] = useState(null);
  const [answers, setAnswers] = useState({});
  const [visibility, setVisibility] = useState('ADMINS');
  const [savedSnapshot, setSavedSnapshot] = useState({ answers: {}, visibility: 'ADMINS' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await meApi.listReflections();
      setList(res?.items || []);
    } catch (err) {
      setError(err?.message || t('reflections.unableToLoadList'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadDetail = useCallback(async (refId) => {
    setLoading(true);
    setError('');
    setSavedMsg('');
    try {
      const d = await meApi.getReflection(refId);
      setDetail(d);
      const map = {};
      for (const a of d?.my_response?.answers || []) {
        map[a.question_id] = a.body_text;
      }
      const nextVis = d?.my_response?.visibility || (d?.visibility === 'LAB' ? 'LAB' : 'ADMINS');
      setAnswers(map);
      setVisibility(nextVis);
      setSavedSnapshot({ answers: map, visibility: nextVis });
    } catch (err) {
      setError(err?.message || t('reflections.unableToLoadOne'));
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (id) loadDetail(id);
    else {
      setDetail(null);
      loadList();
    }
  }, [id, loadDetail, loadList]);

  const isDirty = Boolean(
    detail?.can_edit &&
      (visibility !== savedSnapshot.visibility ||
        (detail.questions || []).some(
          (q) => (answers[q.id] || '') !== (savedSnapshot.answers[q.id] || ''),
        )),
  );

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  async function handleSave(nextVisibility) {
    if (!detail) return;
    if (nextVisibility !== 'PRIVATE') {
      const missingRequired = (detail.questions || []).some(
        (q) => q.is_required && !(answers[q.id] || '').trim(),
      );
      if (missingRequired) {
        setError(t('reflections.requiredAnswersMissing'));
        return;
      }
    }
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const updated = await meApi.saveReflectionResponse(detail.id, {
        visibility: nextVisibility,
        answers: detail.questions.map((q) => ({
          question_id: q.id,
          body_text: answers[q.id] || '',
        })),
      });
      setDetail(updated);
      setVisibility(nextVisibility);
      setSavedSnapshot({ answers: { ...answers }, visibility: nextVisibility });
      setSavedMsg(
        nextVisibility === 'PRIVATE' ? t('audience.privateOnly') : t('common.saved'),
      );
    } catch (err) {
      setError(err?.message || t('reflections.unableToSaveResponse'));
    } finally {
      setSaving(false);
    }
  }

  if (id) {
    const allowedVis =
      detail?.visibility === 'LAB' ? ['PRIVATE', 'ADMINS', 'LAB'] : ['PRIVATE', 'ADMINS'];
    return (
      <main className="p-6 sm:p-8 bg-[#f9f9fd] min-h-[calc(100vh-4rem)]">
        <div className="max-w-3xl mx-auto w-full space-y-5">
          <Link
            to="/student/reflections"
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
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">
                  {detail.title}
                </h1>
                {detail.due_date && (
                  <p className="text-xs text-[#515f74]">
                    {t('reflections.due', { date: detail.due_date })}
                  </p>
                )}
                {detail.description && (
                  <p className="text-sm text-[#515f74] pt-1">{detail.description}</p>
                )}
              </div>

              <div className="space-y-4">
                {detail.questions.map((q, idx) => (
                  <section key={q.id} className="bg-white rounded-xl border border-[#e2e6ee] p-5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-semibold text-[#1c2430]">
                        {idx + 1}. {q.prompt_text}
                      </h2>
                      {q.is_required && (
                        <span className="text-xs text-[#8a96a8]">{t('reflections.required')}</span>
                      )}
                    </div>
                    {q.helper_text && (
                      <p className="text-xs text-[#515f74]">{q.helper_text}</p>
                    )}
                    {detail.can_edit ? (
                      <textarea
                        rows={4}
                        value={answers[q.id] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder={t('reflections.answerPlaceholder')}
                        className="w-full rounded-lg border border-[#e2e6ee] bg-white px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79] resize-y"
                      />
                    ) : (
                      <p className="text-sm text-[#1c2430] whitespace-pre-wrap">
                        {answers[q.id] || '—'}
                      </p>
                    )}
                  </section>
                ))}
              </div>

              {detail.can_edit && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {allowedVis.map((v) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={visibility === v}
                        onClick={() => setVisibility(v)}
                        className={`px-3 py-1 rounded-full font-medium cursor-pointer ${
                          visibility === v
                            ? 'bg-[#e6f0f9] text-[#194d79]'
                            : 'bg-[#f3f5f8] text-[#515f74]'
                        }`}
                      >
                        {v === 'PRIVATE'
                          ? t('audience.privateOnly')
                          : v === 'LAB'
                            ? t('reflections.visLab')
                            : t('reflections.visAdmins')}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {savedMsg && <span className="text-[#1f6b3b]">{savedMsg}</span>}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave(visibility)}
                      className="academic-blue px-4 py-2 rounded-full font-medium cursor-pointer disabled:opacity-60"
                    >
                      {saving
                        ? t('common.saving')
                        : visibility === 'PRIVATE'
                          ? t('reflections.savePrivate')
                          : t('reflections.submitResponse')}
                    </button>
                  </div>
                </div>
              )}

              {(detail.my_response?.feedback || []).length > 0 && (
                <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 space-y-2.5">
                  <h2 className="text-base font-semibold text-[#1c2430]">{t('student.feedback')}</h2>
                  {detail.my_response.feedback.map((fb) => (
                    <div key={fb.id} className="rounded-lg bg-[#f9f9fd] border border-[#dce6f2] px-3 py-2 text-xs">
                      <span className="font-semibold text-[#194d79]">{fb.author_name}: </span>
                      <span className="text-[#1c2430]">{fb.body_text}</span>
                    </div>
                  ))}
                </section>
              )}

              {detail.visibility === 'LAB' && (
                <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 space-y-3">
                  <h2 className="text-base font-semibold text-[#1c2430]">
                    {t('reflections.peerResponses')}
                  </h2>
                  {!detail.peer_responses_unlocked ? (
                    <p className="text-xs text-[#8a96a8]">{t('reflections.peerLocked')}</p>
                  ) : detail.peer_responses.length === 0 ? (
                    <p className="text-xs text-[#8a96a8]">{t('common.none')}</p>
                  ) : (
                    <div className="divide-y divide-[#eef0f5]">
                      {detail.peer_responses.map((peer) => (
                        <div key={peer.id} className="py-3 space-y-2">
                          <div className="text-xs font-semibold text-[#194d79]">{peer.user_name}</div>
                          {detail.questions.map((q) => {
                            const ans = peer.answers.find((a) => a.question_id === q.id);
                            return (
                              <div key={q.id} className="space-y-0.5">
                                <div className="text-xs text-[#515f74]">{q.prompt_text}</div>
                                <p className="text-sm text-[#1c2430] whitespace-pre-wrap">
                                  {ans?.body_text || '—'}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd] min-h-[calc(100vh-4rem)]">
      <div className="max-w-3xl mx-auto w-full space-y-5">
        <Link
          to="/student/weeks"
          className="text-xs font-medium text-[#376593] hover:text-[#194d79]"
        >
          ← {t('nav.backToWorkspace')}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {t('reflections.title')}
        </h1>
        {error && (
          <div role="alert" className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]">
            {error}
          </div>
        )}
        {loading ? (
          <p className="text-sm text-[#515f74]">{t('common.loading')}</p>
        ) : list.length === 0 ? (
          <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#8a96a8]">
            {t('reflections.empty')}
          </section>
        ) : (
          <div className="space-y-2.5">
            {list.map((item) => (
              <Link
                key={item.id}
                to={`/student/reflections/${item.id}`}
                className="block bg-white rounded-xl border border-[#e2e6ee] hover:border-[#9fb0c7] px-5 py-4 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-base font-semibold text-[#194d79]">{item.title}</div>
                    <div className="text-xs text-[#515f74]">
                      {item.is_private
                        ? t('audience.privateOnly')
                        : item.submitted
                          ? t('common.saved')
                          : t('status.MISSING')}
                      {item.due_date ? ` · ${t('reflections.due', { date: item.due_date })}` : ''}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#194d79]">→</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
