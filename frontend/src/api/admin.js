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
};
