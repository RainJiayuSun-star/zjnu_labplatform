import { apiRequest } from './client.js';

export const authApi = {
  login({ email, password }) {
    return apiRequest('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  logout() {
    return apiRequest('/api/v1/auth/logout', {
      method: 'POST',
    });
  },

  me() {
    return apiRequest('/api/v1/auth/me');
  },

  updateProfile(payload) {
    return apiRequest('/api/v1/account/profile', {
      method: 'PATCH',
      body: payload,
    });
  },

  uploadAvatar(file) {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest('/api/v1/account/avatar', {
      method: 'POST',
      body: formData,
    });
  },

  changePassword({ current_password, new_password }) {
    return apiRequest('/api/v1/account/password', {
      method: 'POST',
      body: { current_password, new_password },
    });
  },

  listActiveUsers() {
    return apiRequest('/api/v1/users');
  },
};
