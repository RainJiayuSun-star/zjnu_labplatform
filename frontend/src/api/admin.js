import { apiRequest } from './client.js';

export const adminApi = {
  listUsers({ year, degree } = {}) {
    return apiRequest('/api/v1/admin/users', {
      params: { year, degree },
    });
  },

  createUser(payload) {
    return apiRequest('/api/v1/admin/users', {
      method: 'POST',
      body: payload,
    });
  },

  updateUser(userId, payload) {
    return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  resetUserPassword(userId) {
    return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/reset-password`, {
      method: 'POST',
    });
  },

  getTimeline(year) {
    return apiRequest('/api/v1/admin/timeline', {
      params: year ? { year } : undefined,
    });
  },

  getWeekOverview(weekKey) {
    return apiRequest(`/api/v1/admin/weeks/${encodeURIComponent(weekKey)}`);
  },

  setWeekWaived(weekKey, { waived, note = null }) {
    return apiRequest(`/api/v1/admin/weeks/${encodeURIComponent(weekKey)}/waive`, {
      method: 'PUT',
      body: { waived, note },
    });
  },

  getMonthSummary(yearMonth) {
    return apiRequest(`/api/v1/admin/months/${encodeURIComponent(yearMonth)}`);
  },

  setReportSeen(reportId, seen = true) {
    return apiRequest(`/api/v1/admin/reports/${encodeURIComponent(reportId)}/seen`, {
      method: 'PATCH',
      body: { seen },
    });
  },

  setReportResolved(reportId, resolved = true) {
    return apiRequest(`/api/v1/admin/reports/${encodeURIComponent(reportId)}/resolve`, {
      method: 'PATCH',
      body: { resolved },
    });
  },

  addReportFeedback(reportId, { body_text, also_resolve = false }) {
    return apiRequest(`/api/v1/admin/reports/${encodeURIComponent(reportId)}/feedback`, {
      method: 'POST',
      body: { body_text, also_resolve },
    });
  },

  remindWeek(weekKey, userId = null) {
    return apiRequest(`/api/v1/admin/weeks/${encodeURIComponent(weekKey)}/remind`, {
      method: 'POST',
      body: userId ? { user_id: userId } : {},
    });
  },

  getAnalytics(weeks = 8) {
    return apiRequest('/api/v1/admin/analytics', {
      params: { weeks },
    });
  },

  listReflections() {
    return apiRequest('/api/v1/admin/reflections');
  },

  createReflection(payload) {
    return apiRequest('/api/v1/admin/reflections', {
      method: 'POST',
      body: payload,
    });
  },

  getReflection(id) {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}`);
  },

  updateReflection(id, payload) {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteReflection(id) {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  publishReflection(id, recipientIds = null, autoIncludeNewMembers = null) {
    const body = {};
    if (recipientIds) body.recipient_ids = recipientIds;
    if (autoIncludeNewMembers !== null) body.auto_include_new_members = Boolean(autoIncludeNewMembers);
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}/publish`, {
      method: 'POST',
      body,
    });
  },

  updateReflectionRecipients(id, recipientIds, autoIncludeNewMembers = null) {
    const body = { recipient_ids: recipientIds };
    if (autoIncludeNewMembers !== null) body.auto_include_new_members = Boolean(autoIncludeNewMembers);
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}/recipients`, {
      method: 'PUT',
      body,
    });
  },

  closeReflection(id) {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}/close`, {
      method: 'POST',
    });
  },

  reopenReflection(id) {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
    });
  },

  setReflectionSeen(id, userId, seen = true) {
    return apiRequest(
      `/api/v1/admin/reflections/${encodeURIComponent(id)}/recipients/${encodeURIComponent(userId)}/seen`,
      { method: 'PATCH', body: { seen } },
    );
  },

  addReflectionFeedback(id, responseId, bodyText) {
    return apiRequest(
      `/api/v1/admin/reflections/${encodeURIComponent(id)}/responses/${encodeURIComponent(responseId)}/feedback`,
      { method: 'POST', body: { body_text: bodyText } },
    );
  },

  remindReflection(id, userId = null) {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}/remind`, {
      method: 'POST',
      body: userId ? { user_id: userId } : {},
    });
  },

  exportReflection(id, format = 'md') {
    return apiRequest(`/api/v1/admin/reflections/${encodeURIComponent(id)}/export`, {
      params: { format },
    });
  },
};
