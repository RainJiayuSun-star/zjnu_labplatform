import { apiRequest } from './client.js';

export const directionsApi = {
  list({ status, visibility } = {}) {
    return apiRequest('/api/v1/directions', {
      params: { status, visibility },
    });
  },

  create(payload) {
    return apiRequest('/api/v1/admin/directions', {
      method: 'POST',
      body: payload,
    });
  },

  update(directionId, payload) {
    return apiRequest(`/api/v1/admin/directions/${encodeURIComponent(directionId)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  expressInterest(directionId, note = null) {
    return apiRequest(`/api/v1/directions/${encodeURIComponent(directionId)}/interest`, {
      method: 'POST',
      body: { note },
    });
  },

  withdrawInterest(directionId) {
    return apiRequest(`/api/v1/directions/${encodeURIComponent(directionId)}/interest`, {
      method: 'DELETE',
    });
  },

  promote(directionId, payload = {}) {
    return apiRequest(`/api/v1/admin/directions/${encodeURIComponent(directionId)}/promote`, {
      method: 'POST',
      body: payload,
    });
  },
};
