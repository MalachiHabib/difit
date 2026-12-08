import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownWidget } from './MarkdownWidget';

describe('MarkdownWidget', () => {
  it('renders headings, text and code blocks', () => {
    render(
      <MarkdownWidget
        source={
          '# Design\n\nProfile saves, then publishes.\n\n```java\nport.publish(changed);\n```'
        }
        files={[]}
        onOpenFile={() => {}}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Design' })).toBeInTheDocument();
    expect(screen.getByText('Profile saves, then publishes.')).toBeInTheDocument();
    expect(screen.getByText(/port/).closest('pre')).toBeInTheDocument();
  });
});
