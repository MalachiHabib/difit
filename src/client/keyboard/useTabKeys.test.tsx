import { fireEvent, renderHook } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { HotkeysProvider } from 'react-hotkeys-hook';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stepTab, useTabKeys } from './useTabKeys';

const wrapper = ({ children }: { children: ReactNode }) => (
  <HotkeysProvider initiallyActiveScopes={['navigation']}>{children}</HotkeysProvider>
);

const TABS = ['files', 'middle', 'overview'] as const;

const setup = (enabled = true) => {
  const onChange = vi.fn();
  renderHook(() => useTabKeys({ tabs: TABS, current: 'files', onChange, enabled }), { wrapper });
  return { onChange, user: userEvent.setup() };
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('stepTab', () => {
  it('steps both ways and wraps', () => {
    expect(stepTab(TABS, 'files', 1)).toBe('middle');
    expect(stepTab(TABS, 'overview', 1)).toBe('files');
    expect(stepTab(TABS, 'files', -1)).toBe('overview');
  });

  it('stays on the only tab', () => {
    expect(stepTab(['files'], 'files', 1)).toBe('files');
    expect(stepTab(['files'], 'files', -1)).toBe('files');
  });
});

describe('useTabKeys', () => {
  it('steps with gt and gT', async () => {
    const { onChange, user } = setup();
    await user.keyboard('gt');
    await user.keyboard('g{Shift>}T{/Shift}');
    expect(onChange.mock.calls).toEqual([['middle'], ['overview']]);
  });

  it('needs the g right before the t', async () => {
    const { onChange, user } = setup();
    await user.keyboard('t');
    await user.keyboard('gjt');
    await user.keyboard('{Shift>}G{/Shift}t');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['Macintosh; Intel Mac OS X', { metaKey: true }],
    ['X11; Linux', { ctrlKey: true }],
  ])('steps with the brackets on %s', (userAgent, held) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    const { onChange } = setup();
    fireEvent.keyDown(document, { key: '}', code: 'BracketRight', shiftKey: true, ...held });
    fireEvent.keyDown(document, { key: '{', code: 'BracketLeft', shiftKey: true, ...held });
    expect(onChange.mock.calls).toEqual([['middle'], ['overview']]);
  });

  it.each(['input', 'textarea'])('leaves typing in a %s alone', async (tag) => {
    const { onChange, user } = setup();
    const field = document.body.appendChild(document.createElement(tag));
    field.focus();
    await user.keyboard('gt');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('leaves typing in a contenteditable alone', async () => {
    const { onChange, user } = setup();
    const field = document.body.appendChild(document.createElement('div'));
    field.contentEditable = 'true';
    field.tabIndex = 0;
    field.focus();
    await user.keyboard('gt');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does nothing when it is off', async () => {
    const { onChange, user } = setup(false);
    await user.keyboard('gt');
    expect(onChange).not.toHaveBeenCalled();
  });
});
