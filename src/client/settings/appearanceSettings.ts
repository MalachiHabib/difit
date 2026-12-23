import type { ColorVisionMode, Palette } from './appearanceTheme';

export interface AppearanceSettings {
  fontSize: number;
  fontFamily: string;
  theme: 'light' | 'dark' | 'auto';
  palette: Palette;
  syntaxTheme: string;
  colorVision: ColorVisionMode;
  autoViewedPatterns: string[];
}

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  fontSize: 14,
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
  theme: 'light',
  palette: 'github',
  syntaxTheme: 'github',
  colorVision: 'normal',
  autoViewedPatterns: [],
};
