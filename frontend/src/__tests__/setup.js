import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

beforeEach(() => {
  window.localStorage.setItem('labplatform_locale', 'en');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
