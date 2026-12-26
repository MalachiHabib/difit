import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CodeViewTabs } from './CodeViewTabs';

describe('CodeViewTabs', () => {
  it('stays on Diff for a piped review, and says why File is off', () => {
    const onChange = vi.fn();
    render(<CodeViewTabs view="file" isPiped onChange={onChange} />);

    expect(screen.getByRole('button', { name: 'Diff' })).toHaveAttribute('aria-pressed', 'true');
    const file = screen.getByRole('button', { name: 'File' });
    expect(file).toBeDisabled();
    expect(file).toHaveAttribute('title', expect.stringContaining('piped diff'));
    fireEvent.click(file);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('offers File for any other review', () => {
    const onChange = vi.fn();
    render(<CodeViewTabs view="diff" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    expect(onChange).toHaveBeenCalledWith('file');
  });
});
