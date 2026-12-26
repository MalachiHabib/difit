import { screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { HotkeysProvider } from 'react-hotkeys-hook';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';

import { mockFetch } from '../../vitest.setup';
import type { Comment, Round } from '../review/model';
import type { DiffResponse } from '../types/diff';

import { render } from './api/testing';
import App from './App';
import { useViewedFiles } from './diff/useViewedFiles';

vi.mock('./shared/useViewport', () => ({
  useViewport: vi.fn(() => ({ isMobile: false })),
}));

const mockSend = vi.fn(() => Promise.resolve());
vi.mock('./useReview', () => ({
  useReview: vi.fn(() => ({
    comments: mockComments,
    rounds: mockRounds,
    looks: [],
    hidden: [],
    send: mockSend,
  })),
}));

const mockClearViewedFiles = vi.fn();
const mockToggleFileViewed = vi.fn();
let mockViewedFiles = new Set<string>();
let mockHasLoadedInitialViewedFiles = true;
vi.mock('./diff/useViewedFiles', () => ({
  useViewedFiles: vi.fn(() => ({
    viewedFiles: mockViewedFiles,
    changedSinceViewedFiles: new Set<string>(),
    hasLoadedInitialViewedFiles: mockHasLoadedInitialViewedFiles,
    toggleFileViewed: mockToggleFileViewed,
    clearViewedFiles: mockClearViewedFiles,
  })),
}));

let codeVersion = 0;
vi.mock('./page/usePageState', () => ({
  usePageState: () => ({
    state: { reviews: [], review: { code: codeVersion, talk: 0, agent: { count: 0 } } },
    refresh: vi.fn(),
  }),
}));

const mockConfirm = vi.fn();
Object.defineProperty(window, 'confirm', {
  writable: true,
  value: mockConfirm,
});

let mockComments: Comment[] = [];
let mockRounds: Round[] = [];

function createMockThread({
  id,
  filePath,
  line,
  body,
  author = 'User',
}: {
  id: string;
  filePath: string;
  line: number;
  body: string;
  author?: string;
}): Comment {
  return {
    id,
    on: filePath === 'general' ? 'review' : { file: filePath, side: 'new', start: line, end: line },
    messages: [{ id, body, author, at: '2024-01-01T00:00:00.000Z' }],
  };
}

const renderApp = () => {
  return render(
    <HotkeysProvider initiallyActiveScopes={['navigation']}>
      <App />
    </HotkeysProvider>,
  );
};

beforeEach(() => {
  window.localStorage.clear();
  vi.unstubAllEnvs();
  mockViewedFiles = new Set<string>();
  mockHasLoadedInitialViewedFiles = true;
});

const mockDiffResponse: DiffResponse = {
  commit: 'abc123',
  baseCommitish: 'HEAD^',
  targetCommitish: 'HEAD',
  requestedBaseCommitish: 'HEAD^',
  requestedTargetCommitish: 'HEAD',
  files: [
    {
      path: 'test.ts',
      status: 'modified',
      additions: 5,
      deletions: 2,
      chunks: [],
    },
  ],
  ignoreWhitespace: false,
  isEmpty: false,
};

it('says so when a send never reached the server', async () => {
  mockComments = [
    createMockThread({ id: 'test-1', filePath: 'test.ts', line: 10, body: 'Test comment' }),
  ];
  mockFetch(mockDiffResponse);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  renderApp();
  const send = await screen.findByRole('button', { name: /^Send/ });
  mockSend.mockRejectedValueOnce(new TypeError('Failed to fetch'));

  fireEvent.click(send);

  expect(await screen.findByRole('alert')).toHaveTextContent("didn't save");
  vi.mocked(console.error).mockRestore();
});

describe('App Component - Clear Comments Functionality', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockComments = [];
    mockConfirm.mockReturnValue(false);
    mockFetch(mockDiffResponse);
  });

  it('shows what the agent says about the whole change above the files, not your own', async () => {
    mockComments = [
      createMockThread({
        id: 'g',
        filePath: 'general',
        line: 1,
        body: 'The gist',
        author: 'Agent',
      }),
      createMockThread({ id: 'mine', filePath: 'general', line: 1, body: 'My note' }),
    ];

    renderApp();

    const notes = await screen.findByRole('region', { name: 'On the whole change' });
    expect(notes).toHaveTextContent('The gist');
    expect(notes).toHaveTextContent('Write a reply...');
    expect(notes).not.toHaveTextContent('My note');
  });

  describe('Clean flag on Startup', () => {
    it('should clear viewed files when clearComments flag is true in response', async () => {
      const responseWithClearFlag: DiffResponse = {
        ...mockDiffResponse,
        clearComments: true,
      };

      mockFetch(responseWithClearFlag);

      renderApp();

      await waitFor(() => {
        expect(mockClearViewedFiles).toHaveBeenCalled();
      });
    });
  });
});

describe('App Component - Initial file collapsing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockComments = [];
    mockConfirm.mockReturnValue(false);
    mockFetch(mockDiffResponse);
    mockViewedFiles = new Set<string>();
    mockHasLoadedInitialViewedFiles = false;
  });

  it('collapses initially viewed files after viewed state finishes loading', async () => {
    const view = renderApp();

    await waitFor(() => {
      expect(screen.getByTitle('Collapse file (Alt+Click to collapse all)')).toBeInTheDocument();
    });

    expect(screen.getByTitle('Collapse file (Alt+Click to collapse all)')).toBeInTheDocument();

    act(() => {
      mockViewedFiles = new Set(['test.ts']);
      mockHasLoadedInitialViewedFiles = true;
      view.rerender(
        <HotkeysProvider initiallyActiveScopes={['navigation']}>
          <App />
        </HotkeysProvider>,
      );
    });

    await waitFor(() => {
      expect(screen.getByTitle('Expand file (Alt+Click to expand all)')).toBeInTheDocument();
    });
  });
});

describe('App Component - Diff Mode Persistence', () => {
  const openDiffLayoutSettings = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  };

  it('initializes the selected view mode from localStorage', async () => {
    mockFetch(mockDiffResponse);
    window.localStorage.setItem('reins.diffViewMode', 'unified');

    renderApp();
    await openDiffLayoutSettings();

    const unifiedButton = await screen.findByRole('button', { name: 'One column' });

    await waitFor(() => {
      expect(unifiedButton).toHaveClass('bg-github-accent');
    });
  });

  it('persists the selected view mode to localStorage', async () => {
    mockFetch(mockDiffResponse);

    renderApp();
    await openDiffLayoutSettings();

    const unifiedButton = await screen.findByRole('button', { name: 'One column' });
    fireEvent.click(unifiedButton);

    expect(window.localStorage.getItem('reins.diffViewMode')).toBe('unified');
  });

  it('loads changed code by itself and keeps the selected view mode', async () => {
    const mockGlobalFetch = vi.mocked(global.fetch);
    mockGlobalFetch.mockClear();
    mockComments = [];
    mockConfirm.mockReturnValue(false);
    mockFetch(mockDiffResponse);

    const { rerender } = renderApp();
    await openDiffLayoutSettings();

    const unifiedButton = await screen.findByRole('button', { name: 'One column' });
    fireEvent.click(unifiedButton);

    await waitFor(() => {
      expect(unifiedButton).toHaveClass('bg-github-accent');
    });

    codeVersion = 1;
    rerender(
      <HotkeysProvider initiallyActiveScopes={['navigation']}>
        <App />
      </HotkeysProvider>,
    );
    await waitFor(() => {
      const loads = mockGlobalFetch.mock.calls.filter(([url]) =>
        String(url).startsWith('/api/diff'),
      );
      expect(loads.length).toBeGreaterThanOrEqual(2);
    });

    await waitFor(() => {
      expect(unifiedButton).toHaveClass('bg-github-accent');
    });
    codeVersion = 0;
  });
});

describe('App Component - Merge-base selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockComments = [];
    mockConfirm.mockReturnValue(false);
  });

  it('uses resolved revisions for persisted diff state identity', async () => {
    const response: DiffResponse = {
      ...mockDiffResponse,
      baseCommitish: '1234567',
      targetCommitish: '98664e1',
      requestedBaseCommitish: '98664e1^',
      requestedTargetCommitish: '98664e1',
    };

    mockFetch(response);

    renderApp();

    await waitFor(() => {
      expect(vi.mocked(useViewedFiles)).toHaveBeenCalledWith(
        '1234567',
        '98664e1',
        'abc123',
        response.files,
        undefined,
        [],
        undefined,
      );
    });
  });
});

describe('App Component - Custom tab title', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockComments = [];
    mockConfirm.mockReturnValue(false);
  });

  it('sets document.title from the diff response when --title is provided', async () => {
    mockFetch({ ...mockDiffResponse, title: 'DEV-1234 review' });

    renderApp();

    await waitFor(() => {
      expect(document.title).toBe('DEV-1234 review');
    });
  });
});

describe('App Component - Piped review', () => {
  it('shows the diff and reads no whole file, even when File is the saved view', async () => {
    window.localStorage.setItem('reins.codeView', 'file');
    mockFetch({ ...mockDiffResponse, baseCommitish: 'stdin', targetCommitish: 'stdin' });

    renderApp();

    const tabs = await screen.findByRole('group', { name: 'Show files as' });
    expect(within(tabs).getByRole('button', { name: 'File' })).toBeDisabled();
    expect(within(tabs).getByRole('button', { name: 'Diff' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(/Showing the diff/)).not.toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining('/api/blob'),
    );
  });
});

describe('App Component - Main tab keys', () => {
  const press = (key: string, code: string, held: KeyboardEventInit = {}) =>
    fireEvent.keyDown(document.activeElement ?? document, { key, code, ...held });
  const pressGo = () => {
    press('g', 'KeyG');
    press('t', 'KeyT');
  };
  const diagrams = () => screen.findByRole('tab', { name: /Diagrams/ });

  beforeEach(() => {
    mockComments = [];
    mockFetch({
      ...mockDiffResponse,
      widgets: [
        { type: 'nope', source: 'A -> B' },
        { type: 'html', title: 'The plan', source: '<p>plan</p>' },
      ],
    });
  });

  it('goes to the diagrams, focused for scrolling, and back', async () => {
    renderApp();
    const tab = await diagrams();

    pressGo();
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toHaveAttribute('data-scroll-pane');

    pressGo();
    expect(tab).toHaveAttribute('aria-selected', 'false');

    press('}', 'BracketRight', { ctrlKey: true, shiftKey: true });
    expect(tab).toHaveAttribute('aria-selected', 'true');
  });

  it.each(['Settings', 'View plan'])('leaves the tabs alone while %s is open', async (button) => {
    renderApp();
    const tab = await diagrams();
    fireEvent.click(screen.getByRole('button', { name: button }));
    pressGo();
    expect(tab).toHaveAttribute('aria-selected', 'false');
  });

  it('opens and closes the help with ?', async () => {
    renderApp();
    const tab = await diagrams();
    press('?', 'Slash', { shiftKey: true });
    expect(screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeInTheDocument();
    pressGo();
    expect(tab).toHaveAttribute('aria-selected', 'false');
    press('?', 'Slash', { shiftKey: true });
    expect(screen.queryByRole('dialog', { name: 'Keyboard Shortcuts' })).not.toBeInTheDocument();
    pressGo();
    expect(tab).toHaveAttribute('aria-selected', 'true');
  });
});

describe('App Component - Round keys', () => {
  const press = (key: string, code: string, held: KeyboardEventInit = {}) =>
    fireEvent.keyDown(document.activeElement ?? document, { key, code, ...held });
  const ask = (id: string): Comment => {
    const thread = createMockThread({ id, filePath: 'general', line: 1, body: `Ask ${id}` });
    return { ...thread, messages: thread.messages.map((m) => ({ ...m, round: 1 })) };
  };
  const currentAsk = () =>
    screen
      .getByRole('complementary', { name: 'Round 1 asks' })
      .querySelector('button[aria-current="true"]')?.textContent;

  beforeEach(() => {
    mockComments = [ask('one'), ask('two')];
    mockRounds = [{ n: 1, send: 1, sentAt: '2024-01-01T00:00:00.000Z' }];
    mockFetch({ ...mockDiffResponse, widgets: [{ type: 'nope', source: 'A -> B' }] });
  });
  afterEach(() => {
    mockComments = [];
    mockRounds = [];
  });

  const openRound = async () => {
    renderApp();
    await screen.findByRole('tab', { name: /Diagrams/ });
    press(']', 'BracketRight');
    await screen.findByRole('complementary', { name: 'Round 1 asks' });
  };

  it('moves between asks with the arrows as with j and k', async () => {
    await openRound();
    expect(currentAsk()).toContain('Ask one');
    press('ArrowDown', 'ArrowDown');
    expect(currentAsk()).toContain('Ask two');
    press('ArrowUp', 'ArrowUp');
    expect(currentAsk()).toContain('Ask one');
    press('ArrowDown', 'ArrowDown', { shiftKey: true });
    expect(currentAsk()).toContain('Ask one');
  });

  it('scrolls the ask with the page keys, without moving off it', async () => {
    await openRound();
    const pane = document.querySelector<HTMLElement>('[data-scroll-pane]')!;
    Object.defineProperties(pane, { clientHeight: { value: 400 }, scrollHeight: { value: 3000 } });
    press('d', 'KeyD', { ctrlKey: true });
    expect(pane.scrollTop).toBe(200);
    press('u', 'KeyU', { ctrlKey: true });
    expect(pane.scrollTop).toBe(0);
    press('G', 'KeyG', { shiftKey: true });
    expect(pane.scrollTop).toBe(3000);
    press('g', 'KeyG');
    press('g', 'KeyG');
    expect(pane.scrollTop).toBe(0);
    expect(currentAsk()).toContain('Ask one');
  });

  it('opens help, pauses the round keys behind it, and leaves the hidden tabs alone', async () => {
    await openRound();
    press('?', 'Slash', { shiftKey: true });
    expect(screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeInTheDocument();
    press('ArrowDown', 'ArrowDown');
    expect(currentAsk()).toContain('Ask one');
    press('Escape', 'Escape');

    press('g', 'KeyG');
    press('t', 'KeyT');
    press('[', 'BracketLeft');
    expect(screen.getByRole('tab', { name: /Files changed/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
