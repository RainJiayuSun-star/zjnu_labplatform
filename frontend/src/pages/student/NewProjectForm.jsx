import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { projectsApi } from '../../api/projects.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';

export default function NewProjectForm() {
  const { t } = useI18n();
  const { isAlumni } = useAuth();
  const navigate = useNavigate();
  const { backLink, timeline, refreshProjects, cacheProjectDetail } = useOutletContext();

  const [title, setTitle] = useState('');
  const [initialStage, setInitialStage] = useState('');
  const [thesis, setThesis] = useState('');
  const [proposalNote, setProposalNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (isAlumni) {
    return (
      <div className="space-y-5">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">{t('projects.newProject')}</h2>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {t('projects.alumniCannotCreate')}
        </section>
      </div>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Project title is required.');
      return;
    }

    const stageName = initialStage.trim();
    const yearLabel = timeline?.year ? String(timeline.year) : '';

    setSubmitting(true);
    setError('');
    try {
      const payload = {
        title: trimmedTitle,
        thesis: thesis.trim(),
        proposal_note: proposalNote.trim(),
      };
      if (stageName) {
        payload.stages = [
          {
            name: stageName,
            timeframe_label: yearLabel,
            status: 'ACTIVE',
          },
        ];
      }
      const created = await projectsApi.create(payload);
      cacheProjectDetail(created);
      await refreshProjects();
      navigate(`/student/projects/${created.id}`);
    } catch (err) {
      setError(err?.message || 'Unable to create project.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
      </div>

      <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">{t('projects.newProject')}</h2>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4 text-xs"
      >
        {error && (
          <div className="rounded-lg border border-[#e7a9a2] bg-[#fdecea] px-3 py-2 text-[#b42318]">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="new-proj-title" className="block font-medium text-[#1c2430]">
            {t('projects.projectTitle')}
          </label>
          <input
            id="new-proj-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('projects.titlePlaceholder')}
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-proj-stage" className="block font-medium text-[#1c2430]">
            {t('projects.initialStage')}
          </label>
          <input
            id="new-proj-stage"
            type="text"
            value={initialStage}
            onChange={(e) => setInitialStage(e.target.value)}
            placeholder={t('projects.initialStagePlaceholder')}
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-proj-thesis" className="block font-medium text-[#1c2430]">
            {t('projects.thesisLabel')}{' '}
            <span className="font-normal text-[#8a96a8]">({t('student.optional')})</span>
          </label>
          <textarea
            id="new-proj-thesis"
            rows={3}
            value={thesis}
            onChange={(e) => setThesis(e.target.value)}
            placeholder={t('projects.thesisPlaceholder')}
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm leading-relaxed text-[#1c2430] focus:outline-none focus:border-[#194d79] resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-proj-notes" className="block font-medium text-[#1c2430]">
            {t('projects.proposalAndNotes')}{' '}
            <span className="font-normal text-[#8a96a8]">({t('student.optional')})</span>
          </label>
          <input
            id="new-proj-notes"
            type="text"
            value={proposalNote}
            onChange={(e) => setProposalNote(e.target.value)}
            placeholder={t('projects.proposalPlaceholder')}
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2">
          <Link
            to={backLink.to}
            className="px-3.5 py-2 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] font-medium hover:bg-[#f4f6fa]"
          >
            {t('common.cancel')}
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer disabled:opacity-60"
          >
            {submitting ? t('projects.creating') : t('projects.createProject')}
          </button>
        </div>
      </form>
    </div>
  );
}
