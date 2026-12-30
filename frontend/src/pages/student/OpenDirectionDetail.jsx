import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { directionsApi } from '../../api/directions.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function OpenDirectionDetail() {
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
          ← Back to {backLink.label}
        </Link>
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          Open Research Direction
        </h2>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          Open directions are only available to active lab members.
        </section>
      </div>
    );
  }

  if (loading) {
    return <div className="py-12 text-sm text-[#515f74]">Loading research direction...</div>;
  }

  if (!direction) {
    return (
      <div className="space-y-4">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          ← Back to {backLink.label}
        </Link>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {error || 'This research direction is no longer open.'}
        </section>
      </div>
    );
  }

  const resolvedProposer = usersById?.get(direction.proposed_by)?.name || '';
  const proposerLabel = resolvedProposer || (directoryLoading ? '' : 'Lab Admin');
  const statusMessage = direction.my_interest
    ? notice === 'updated'
      ? proposerLabel
        ? `✓ Interest note updated and shared with ${proposerLabel}.`
        : '✓ Interest note updated.'
      : proposerLabel
        ? `✓ Your interest has been shared with ${proposerLabel}.`
        : '✓ Your interest has been shared.'
    : notice === 'withdrawn'
      ? 'Interest withdrawn.'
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
    <div className="space-y-5 max-w-3xl w-full">
      <div>
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          ← Back to {backLink.label}
        </Link>
      </div>

      <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
        {direction.title}
      </h2>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          Research Direction
        </h3>
        <p className="text-sm text-[#1c2430] leading-relaxed">
          {direction.description || 'No description provided yet.'}
        </p>
        <div className="pt-3 border-t border-[#eef0f5] flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#515f74]">
          {proposerLabel && (
            <div>
              <span className="font-medium text-[#1c2430]">Proposed by:</span>{' '}
              <span>{proposerLabel}</span>
            </div>
          )}
          {direction.methods && (
            <div>
              <span className="font-medium text-[#1c2430]">Methods:</span>{' '}
              <span>{direction.methods}</span>
            </div>
          )}
        </div>
      </section>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          Interested in This Direction?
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
                ? `Optional note to ${proposerLabel} (e.g., how you'd like to contribute)...`
                : "Optional note (e.g., how you'd like to contribute)..."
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
                Withdraw Interest
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              {direction.my_interest ? 'Update Note' : 'Express Interest'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
