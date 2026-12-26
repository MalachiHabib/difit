import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ExpandButton } from './ExpandButton';

describe('ExpandButton', () => {
  it.each([3, 50])('says %i lines are hidden without a button when they cannot be read', (n) => {
    render(
      <ExpandButton direction="both" hiddenLines={n} onExpandAll={vi.fn()} canExpand={false} />,
    );
    expect(screen.getByText(`${n} lines`)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('has a button when they can', () => {
    render(<ExpandButton direction="both" hiddenLines={3} onExpandAll={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Expand all 3 hidden lines' })).toBeInTheDocument();
  });
});
