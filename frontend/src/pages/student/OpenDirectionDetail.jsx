import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { directionsApi } from '../../api/directions.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';

export default function OpenDirectionDetail() {
  const { t } = useI18n();
  const { id } = useParams();
  const { isAlumni } = useAuth();
  const { backLink, directions, usersById, directoryLoading, refreshDirections } =
    useOutletContext();

  const [direction, setDirection] = useState(() => directions.find((d) => d.id === id) || null);
  const [loading, setLoading] = useState(() => !directions.some((d) => d.id === id));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const fromContext = directions.find((d) => d.id === id);
    if (fromContext) {
      setDirection(fromContext);
      setNote(fromContext.my_interest_note || '');
      setLoading(false);
    }
  }, [id, directions]);

  useEffect(() => {
    if (isAlumni || !id) return undefined;
    if (directions.some((d) => d.id === id)) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    directionsApi
      .list()
      .then((items) => {
        if (!active) return;
        const found = (Array.isArray(items) ? items : []).find(
          (d) => d.id === id && d.status === 'OPEN' && d.visibility === 'LAB',
        );
        if (found) {
          setDirection(found);
          setNote(found.my_interest_note || '');
        } else {
          setDirection(null);
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load direction.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isAlumni, directions]);

  if (isAlumni) {
    return (
      <div className="space-y-5">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {t('projects.openResearchDirection')}
        </h2>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {t('projects.directionsActiveOnly')}
        </section>
      </div>
    );
  }

  if (loading) {
    return <div className="py-12 text-sm text-[#515f74]">{t('projects.loadingDirection')}</div>;
  }

  if (!direction) {
    return (
      <div className="space-y-4">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {error || t('projects.directionClosed')}
        </section>
      </div>
    );
  }

  const resolvedProposer = usersById?.get(direction.proposed_by)?.name || '';
  const proposerLabel = resolvedProposer || (directoryLoading ? '' : t('projects.labAdmin'));
  const statusMessage = direction.my_interest
    ? notice === 'updated'
      ? proposerLabel
        ? t('projects.interestUpdatedShared', { name: proposerLabel })
        : t('projects.interestUpdated')
      : proposerLabel
        ? t('projects.interestSharedWith', { name: proposerLabel })
        : t('projects.interestShared')
    : notice === 'withdrawn'
      ? t('projects.interestWithdrawn')
      : '';

  async function handleExpressOrUpdate(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const cleaned = note.trim() || null;
      const wasInterested = Boolean(direction.my_interest);
      await directionsApi.expressInterest(direction.id, cleaned);
      setDirection((prev) => ({
        ...prev,
        my_interest: true,
        my_interest_note: cleaned,
      }));
      setNotice(wasInterested ? 'updated' : '');
      await refreshDirections();
    } catch (err) {
      setError(err?.message || 'Unable to save interest.');
    } finally {
      setSaving(false);
    }
  }

  async function handleWithdraw() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await directionsApi.withdrawInterest(direction.id);
      setDirection((prev) => ({
        ...prev,
        my_interest: false,
        my_interest_note: null,
      }));
      setNote('');
      setNotice('withdrawn');
      await refreshDirections();
    } catch (err) {
      setError(err?.message || 'Unable to withdraw interest.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 w-full">
      <div>
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
      </div>

      <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
        {direction.title}
      </h2>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('projects.researchDirection')}
        </h3>
        <p className="text-sm text-[#1c2430] leading-relaxed">
          {direction.description || t('projects.noDescriptionYet')}
        </p>
        <div className="pt-3 border-t border-[#eef0f5] flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#515f74]">
          {proposerLabel && (
            <div>
              <span className="font-medium text-[#1c2430]">{t('projects.proposedByLabel')}</span>{' '}
              <span>{proposerLabel}</span>
            </div>
          )}
          {direction.methods && (
            <div>
              <span className="font-medium text-[#1c2430]">{t('projects.methodsLabel')}</span>{' '}
              <span>{direction.methods}</span>
            </div>
          )}
        </div>
      </section>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('projects.interestedHeading')}
        </h3>

        {error && <p className="text-[#b42318]">{error}</p>}
        {statusMessage && <p className="text-sm text-[#1f6b3b] font-medium">{statusMessage}</p>}

        <form onSubmit={handleExpressOrUpdate} className="space-y-3">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setNotice('');
              setError('');
            }}
            aria-label="Interest note"
            placeholder={
              proposerLabel
                ? t('projects.interestNotePlaceholderWith', { name: proposerLabel })
                : t('projects.interestNotePlaceholder')
            }
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] resize-none"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {direction.my_interest && (
              <button
                type="button"
                disabled={saving}
                onClick={handleWithdraw}
                className="px-3.5 py-2 rounded-lg border border-[#e7a9a2] bg-[#fffaf8] text-[#b42318] font-medium hover:bg-[#fdecea] transition cursor-pointer disabled:opacity-60"
              >
                {t('projects.withdrawInterest')}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              {direction.my_interest ? t('projects.updateNote') : t('projects.expressInterest')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
