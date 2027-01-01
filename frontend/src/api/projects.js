import { apiRequest } from './client.js';

export const projectsApi = {
  list({ scope = 'mine', status } = {}) {
    return apiRequest('/api/v1/projects', {
      params: { scope, status },
    });
  },

  create(payload) {
    return apiRequest('/api/v1/projects', {
      method: 'POST',
      body: payload,
    });
  },

  get(projectId, { notes_limit } = {}) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
      params: notes_limit ? { notes_limit } : undefined,
    });
  },

  update(projectId, payload) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteProject(projectId) {
    return apiRequest(`/api/v1/admin/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    });
  },

  replaceStages(projectId, stages) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/stages`, {
      method: 'PUT',
      body: { stages },
    });
  },

  addReference(projectId, payload) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/references`, {
      method: 'POST',
      body: payload,
    });
  },

  deleteReference(projectId, refId) {
    return apiRequest(
      `/api/v1/projects/${encodeURIComponent(projectId)}/references/${encodeURIComponent(refId)}`,
      { method: 'DELETE' },
    );
  },

  addMember(projectId, payload) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/members`, {
      method: 'POST',
      body: payload,
    });
  },

  removeMember(projectId, userId) {
    return apiRequest(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  },

  updateMemberRole(projectId, userId, memberRole) {
    return apiRequest(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: { member_role: memberRole },
      },
    );
  },

  demote(projectId, payload = {}) {
    return apiRequest(`/api/v1/admin/projects/${encodeURIComponent(projectId)}/demote`, {
      method: 'POST',
      body: payload,
    });
  },

  listMyInvitations() {
    return apiRequest('/api/v1/me/invitations');
  },

  acceptInvitation(projectId) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/invitation/accept`, {
      method: 'POST',
    });
  },

  declineInvitation(projectId) {
    return apiRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/invitation/decline`, {
      method: 'POST',
    });
  },
};
