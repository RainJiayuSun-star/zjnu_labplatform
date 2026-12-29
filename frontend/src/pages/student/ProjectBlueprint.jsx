import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { projectsApi } from '../../api/projects.js';
import {
  ProjectCollaborationSection,
  ProjectMetaCard,
  ProjectProgressCard,
  ProjectReferencesSection,
  ProjectStagesSection,
  computeLeadNames,
} from '../../components/ProjectSections.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function ProjectBlueprint() {
  const { id } = useParams();
  const { isAdmin, isAlumni } = useAuth();
  const {
    backLink,
    directoryUsers,
    refreshProjects,
    cacheProjectDetail,
  } = useOutletContext();

  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [progressDraft, setProgressDraft] = useState(0);
  const [savingProgress, setSavingProgress] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState('');

  const [savingStages, setSavingStages] = useState(false);
  const [savingRefs, setSavingRefs] = useState(false);
  const projectRef = useRef(null);

  useEffect(() => {
    projectRef.current = project;
    if (project) {
      cacheProjectDetail(project);
    }
  }, [project, cacheProjectDetail]);

  function commitProjectUpdate(updater) {
    setProject((prev) => {
      const base = prev || projectRef.current;
      if (!base) return prev;
      const next = updater(base);
      projectRef.current = next;
      return next;
    });
  }

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    setMetaError('');

    projectsApi
      .get(id)
      .then((detail) => {
        if (!active) return;
        setProject(detail);
        setProgressDraft(detail.progress_value ?? 0);
        cacheProjectDetail(detail);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load project.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, cacheProjectDetail]);

  if (loading) {
    return <div className="py-12 text-sm text-[#515f74]">Loading project blueprint...</div>;
  }

  if (error || !project) {
    return (
      <div className="space-y-4">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          ← Back to {backLink.label}
        </Link>
        <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
          {error || 'Project not found.'}
        </section>
      </div>
    );
  }

  const canEdit = Boolean(project.can_edit && !isAlumni);
  const creatorFallback =
    directoryUsers.find((u) => u.id === project.created_by)?.name || '';

  async function applyUpdatedDetail(updated) {
    setProject(updated);
    setProgressDraft(updated.progress_value ?? 0);
    cacheProjectDetail(updated);
    await refreshProjects();
  }

  async function handleSaveProgress() {
    setSavingProgress(true);
    setMetaError('');
    try {
      const updated = await projectsApi.update(project.id, {
        progress_value: Number(progressDraft),
      });
      await applyUpdatedDetail(updated);
    } catch (err) {
      setMetaError(err?.message || 'Unable to update progress.');
    } finally {
      setSavingProgress(false);
    }
  }

  async function handleSaveMeta(payload) {
    setSavingMeta(true);
    try {
      const updated = await projectsApi.update(project.id, payload);
      await applyUpdatedDetail(updated);
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleSaveStages(nextStages) {
    const projectId = projectRef.current?.id || project.id;
    setSavingStages(true);
    try {
      const savedStages = await projectsApi.replaceStages(projectId, nextStages);
      const activeStageLabel = savedStages.find((s) => s.status === 'ACTIVE')?.name ?? null;
      commitProjectUpdate((prev) => ({
        ...prev,
        stages: savedStages,
        active_stage_label: activeStageLabel,
      }));
      await refreshProjects();
    } finally {
      setSavingStages(false);
    }
  }

  async function handleAddReference(payload) {
    const projectId = projectRef.current?.id || project.id;
    setSavingRefs(true);
    try {
      const created = await projectsApi.addReference(projectId, payload);
      commitProjectUpdate((prev) => ({
        ...prev,
        references: [...(prev.references || []), created],
      }));
    } finally {
      setSavingRefs(false);
    }
  }

  async function handleDeleteReference(refId) {
    const projectId = projectRef.current?.id || project.id;
    setSavingRefs(true);
    try {
      await projectsApi.deleteReference(projectId, refId);
      commitProjectUpdate((prev) => ({
        ...prev,
        references: (prev.references || []).filter((r) => r.id !== refId),
      }));
    } finally {
      setSavingRefs(false);
    }
  }

  async function handleInviteMember(payload) {
    const projectId = projectRef.current?.id || project.id;
    const added = await projectsApi.addMember(projectId, payload);
    commitProjectUpdate((prev) => {
      const members = [...(prev.members || []), added];
      return {
        ...prev,
        member_count: members.length,
        members,
        lead_names: computeLeadNames(members, creatorFallback),
      };
    });
    await refreshProjects();
  }

  async function handleRemoveMember(userId) {
    const projectId = projectRef.current?.id || project.id;
    await projectsApi.removeMember(projectId, userId);
    commitProjectUpdate((prev) => {
      const remaining = (prev.members || []).filter((m) => m.user_id !== userId);
      return {
        ...prev,
        member_count: remaining.length,
        members: remaining,
        lead_names: computeLeadNames(remaining, creatorFallback),
      };
    });
    await refreshProjects();
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          ← Back to {backLink.label}
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {project.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusPill status={project.status} variant="badge" />
            {!canEdit && !isAlumni && (
              <span className="px-2 py-0.5 rounded-full bg-[#f1f3f7] text-[#515f74] border border-[#dce2ec]">
                Read-only
              </span>
            )}
            {project.lead_names && (
              <span className="text-[#515f74]">Lead: {project.lead_names}</span>
            )}
          </div>
        </div>
      </div>

      <ProjectProgressCard
        title={project.title}
        status={project.status}
        progressValue={project.progress_value}
        progressDraft={progressDraft}
        canEdit={canEdit}
        saving={savingProgress}
        error={metaError}
        onChangeDraft={setProgressDraft}
        onSave={handleSaveProgress}
      />

      <ProjectMetaCard
        key={`meta-${project.id}`}
        heading="Current Thesis / Research Question"
        thesisLabel="Research Question / Thesis"
        idPrefix="bp"
        project={project}
        canEdit={canEdit}
        saving={savingMeta}
        onSave={handleSaveMeta}
      />

      <ProjectStagesSection
        key={`stages-${project.id}`}
        stages={project.stages || []}
        canEdit={canEdit}
        saving={savingStages}
        onSaveStages={handleSaveStages}
      />

      <ProjectReferencesSection
        key={`refs-${project.id}`}
        references={project.references || []}
        canEdit={canEdit}
        saving={savingRefs}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
      />

      <ProjectCollaborationSection
        key={`collab-${project.id}`}
        members={project.members || []}
        teamNotes={project.team_notes || []}
        canEdit={canEdit}
        canManageMembers={Boolean(isAdmin && !isAlumni)}
        isAdmin={isAdmin}
        directoryUsers={directoryUsers}
        onInviteMember={handleInviteMember}
        onRemoveMember={handleRemoveMember}
      />
    </div>
  );
}
