import { apiDownload, apiRequest } from './client.js';

export const meApi = {
  getTimeline(year) {
    return apiRequest('/api/v1/me/timeline', {
      params: year ? { year } : undefined,
    });
  },

  getReport(weekKey) {
    return apiRequest(`/api/v1/me/reports/${encodeURIComponent(weekKey)}`);
  },

  saveReport(weekKey, payload) {
    return apiRequest(`/api/v1/me/reports/${encodeURIComponent(weekKey)}`, {
      method: 'PUT',
      body: payload,
    });
  },

  getMonthSummary(yearMonth) {
    return apiRequest(`/api/v1/me/months/${encodeURIComponent(yearMonth)}`);
  },

  exportHistory(format = 'json') {
    return apiDownload('/api/v1/me/export', {
      params: { format },
    });
  },

  listReflections() {
    return apiRequest('/api/v1/me/reflections');
  },

  getReflection(id) {
    return apiRequest(`/api/v1/me/reflections/${encodeURIComponent(id)}`);
  },

  saveReflectionResponse(id, payload) {
    return apiRequest(`/api/v1/me/reflections/${encodeURIComponent(id)}/response`, {
      method: 'PUT',
      body: payload,
    });
  },
};
