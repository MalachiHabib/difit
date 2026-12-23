import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  APPEARANCE_STORAGE_KEY,
  bootstrapAppearanceTheme,
  getResolvedTheme,
  resolveThemePreference,
} from './appearanceTheme';

const setMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
};

describe('appearanceTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-color-vision');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-palette');
    document.documentElement.removeAttribute('style');
    document.body.removeAttribute('style');
    setMatchMedia(true);
  });

  it('resolves an explicit theme preference', () => {
    expect(resolveThemePreference('light', 'dark')).toBe('light');
    expect(resolveThemePreference('dark', 'light')).toBe('dark');
  });

  it('bootstraps the saved light theme before app mount', () => {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        theme: 'light',
      }),
    );

    expect(bootstrapAppearanceTheme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--color-github-bg-primary')).toBe(
      '#ffffff',
    );
  });

  it('bootstraps the saved color vision mode before app mount', () => {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        colorVision: 'deuteranopia',
        theme: 'dark',
      }),
    );

    expect(bootstrapAppearanceTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-color-vision')).toBe('deuteranopia');
    expect(document.documentElement.style.getPropertyValue('--color-diff-addition-bg')).toBe(
      '#0c2d6b',
    );
  });

  it.each([
    ['dark', '#282828'],
    ['light', '#fbf1c7'],
  ])('bootstraps the saved zed palette in %s', (theme, background) => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ palette: 'zed', theme }));

    bootstrapAppearanceTheme();

    expect(document.documentElement.getAttribute('data-palette')).toBe('zed');
    expect(document.documentElement.style.getPropertyValue('--color-github-bg-primary')).toBe(
      background,
    );
  });

  it('falls back to the github palette if the saved one is unknown', () => {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ palette: 'nope', theme: 'dark' }),
    );

    bootstrapAppearanceTheme();

    expect(document.documentElement.getAttribute('data-palette')).toBe('github');
  });

  it('resolves auto theme from system preference when no attribute is present', () => {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        theme: 'auto',
      }),
    );
    setMatchMedia(false);

    expect(getResolvedTheme()).toBe('light');
    expect(bootstrapAppearanceTheme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
