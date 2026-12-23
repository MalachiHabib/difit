import type { Palette } from '../settings/appearanceTheme';

// Theme configuration
const LIGHT_THEMES = [
  { id: 'github', label: 'GitHub Light' },
  { id: 'vsLight', label: 'VS Light' },
  { id: 'oneLight', label: 'One Light' },
  { id: 'gruvboxMaterialLight', label: 'Gruvbox Material Light' },
  { id: 'nightOwlLight', label: 'Night Owl Light' },
  { id: 'zedGruvboxLight', label: 'Zed Gruvbox Light' },
];

const DARK_THEMES = [
  { id: 'vsDark', label: 'VS Dark' },
  { id: 'oneDark', label: 'One Dark' },
  { id: 'gruvboxMaterialDark', label: 'Gruvbox Material Dark' },
  { id: 'nightOwl', label: 'Night Owl' },
  { id: 'dracula', label: 'Dracula' },
  { id: 'okaidia', label: 'Okaidia' },
  { id: 'zedGruvboxDark', label: 'Zed Gruvbox Dark' },
];

export const getThemesForResolvedTheme = (theme: 'light' | 'dark') =>
  theme === 'light' ? LIGHT_THEMES : DARK_THEMES;

export const isSyntaxThemeForResolvedTheme = (syntaxTheme: string, theme: 'light' | 'dark') =>
  getThemesForResolvedTheme(theme).some((themeOption) => themeOption.id === syntaxTheme);

const PALETTE_SYNTAX_THEMES: Record<Palette, Record<'light' | 'dark', string>> = {
  github: { light: 'github', dark: 'vsDark' },
  zed: { light: 'zedGruvboxLight', dark: 'zedGruvboxDark' },
};

/** Returns the syntax theme that goes with a palette. */
export const getDefaultSyntaxTheme = (theme: 'light' | 'dark', palette: Palette = 'github') =>
  PALETTE_SYNTAX_THEMES[palette][theme];
