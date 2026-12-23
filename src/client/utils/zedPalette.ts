import type { PrismTheme } from 'prism-react-renderer';

// Colours from Zed's Gruvbox Dark and Gruvbox Light (assets/themes/gruvbox/gruvbox.json).
// Diff backgrounds are Zed's added and deleted colours at 16% over the editor background.

export const ZED_DARK_VALUES: Record<string, string> = {
  '--color-github-bg-primary': '#282828',
  '--color-github-bg-secondary': '#3a3735',
  '--color-github-bg-tertiary': '#4c4642',
  '--color-github-border': '#5b534d',
  '--color-github-text-primary': '#fbf1c7',
  '--color-github-text-secondary': '#c5b597',
  '--color-github-text-muted': '#998b78',
  '--color-github-accent': '#83a598',
  '--color-github-danger': '#fb4a35',
  '--color-github-warning': '#f9bd2f',
  '--color-diff-addition-text': '#b7bb26',
  '--color-diff-addition-bg': '#3f4028',
  '--color-diff-addition-border': '#b7bb26',
  '--color-diff-deletion-bg': '#4a2d2a',
  '--color-diff-deletion-border': '#fb4a35',
  '--color-diff-neutral-bg': '#3a3735',
  '--color-comment-bg': '#3a3735',
  '--color-comment-border': '#5b534d',
  '--color-comment-text': '#fbf1c7',
  '--color-yellow-btn-bg': '#572e10',
  '--color-yellow-btn-border': '#754916',
  '--color-yellow-btn-text': '#f9bd2f',
  '--color-yellow-btn-hover-bg': '#754916',
  '--color-yellow-btn-hover-border': '#f9bd2f',
  '--color-yellow-path-bg': '#572e10',
  '--color-yellow-path-text': '#f9bd2f',
};

export const ZED_LIGHT_VALUES: Record<string, string> = {
  '--color-github-bg-primary': '#fbf1c7',
  '--color-github-bg-secondary': '#ecddb4',
  '--color-github-bg-tertiary': '#d9c8a4',
  '--color-github-border': '#c8b899',
  '--color-github-text-primary': '#282828',
  '--color-github-text-secondary': '#5f5650',
  '--color-github-text-muted': '#897b6e',
  '--color-github-accent': '#0b6678',
  '--color-github-danger': '#9d0308',
  '--color-github-warning': '#b57615',
  '--color-diff-addition-text': '#797410',
  '--color-diff-addition-bg': '#e6ddaa',
  '--color-diff-addition-border': '#797410',
  '--color-diff-deletion-bg': '#eccba8',
  '--color-diff-deletion-border': '#9d0308',
  '--color-diff-neutral-bg': '#ecddb4',
  '--color-comment-bg': '#ecddb4',
  '--color-comment-border': '#c8b899',
  '--color-comment-text': '#282828',
  '--color-yellow-btn-bg': '#f5e2d0',
  '--color-yellow-btn-border': '#b57615',
  '--color-yellow-btn-text': '#7a4d08',
  '--color-yellow-btn-hover-bg': '#ebccab',
  '--color-yellow-btn-hover-border': '#b57615',
  '--color-yellow-path-bg': '#ebccab',
  '--color-yellow-path-text': '#7a4d08',
};

interface ZedSyntaxColors {
  text: string;
  comment: string;
  punctuation: string;
  keyword: string;
  function: string;
  type: string;
  operator: string;
  string: string;
  number: string;
  regex: string;
  constant: string;
  selector: string;
  attribute: string;
  tag: string;
  deleted: string;
}

function buildSyntaxTheme(colors: ZedSyntaxColors): PrismTheme {
  return {
    plain: { color: colors.text },
    styles: [
      { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: colors.comment } },
      { types: ['punctuation'], style: { color: colors.punctuation } },
      { types: ['keyword', 'atrule', 'important'], style: { color: colors.keyword } },
      { types: ['function', 'function-variable'], style: { color: colors.function } },
      { types: ['class-name', 'maybe-class-name', 'builtin'], style: { color: colors.type } },
      { types: ['operator', 'entity', 'url'], style: { color: colors.operator } },
      {
        types: ['string', 'char', 'attr-value', 'inserted', 'title'],
        style: { color: colors.string },
      },
      { types: ['number', 'boolean'], style: { color: colors.number } },
      { types: ['regex'], style: { color: colors.regex } },
      { types: ['constant', 'symbol'], style: { color: colors.constant } },
      { types: ['selector'], style: { color: colors.selector } },
      { types: ['attr-name', 'decorator'], style: { color: colors.attribute } },
      { types: ['tag'], style: { color: colors.tag } },
      { types: ['deleted'], style: { color: colors.deleted } },
      { types: ['bold'], style: { fontWeight: 'bold' } },
      { types: ['italic'], style: { fontStyle: 'italic' } },
    ],
  };
}

export const zedGruvboxDark = buildSyntaxTheme({
  text: '#ebdbb2',
  comment: '#a89984',
  punctuation: '#d5c4a1',
  keyword: '#fb4833',
  function: '#b8bb25',
  type: '#fabd2e',
  operator: '#8ec07c',
  string: '#b8bb25',
  number: '#d3869b',
  regex: '#fe7f18',
  constant: '#fabd2e',
  selector: '#fabd2e',
  attribute: '#83a598',
  tag: '#8ec07c',
  deleted: '#fb4934',
});

export const zedGruvboxLight = buildSyntaxTheme({
  text: '#282828',
  comment: '#7c6f64',
  punctuation: '#3c3836',
  keyword: '#9d0006',
  function: '#79740e',
  type: '#b57613',
  operator: '#427b58',
  string: '#79740e',
  number: '#8f3e71',
  regex: '#af3a02',
  constant: '#b57613',
  selector: '#b57613',
  attribute: '#0b6678',
  tag: '#427b58',
  deleted: '#9d0006',
});
