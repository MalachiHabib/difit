import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CommentForm } from './CommentForm';

describe('CommentForm', () => {
  it('marks the cancel action independently from other form buttons', () => {
    const onCancel = vi.fn();
    const { container } = render(
      <CommentForm onSubmit={vi.fn()} onCancel={onCancel} selectedCode="const value = 1;" />,
    );

    const cancelButton = container.querySelector<HTMLButtonElement>('[data-comment-cancel="true"]');
    expect(cancelButton).toBe(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(cancelButton!);
    expect(onCancel).toHaveBeenCalledOnce();
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  describe('on Escape', () => {
    const open = (initialValue?: string) => {
      const onCancel = vi.fn();
      const onKeyAbove = vi.fn();
      render(
        <div onKeyDown={onKeyAbove}>
          <CommentForm onSubmit={vi.fn()} onCancel={onCancel} initialValue={initialValue} />
        </div>,
      );
      return { onCancel, onKeyAbove, box: screen.getByRole('textbox') };
    };

    it('keeps typed text from the form and from what holds it, until Cancel', () => {
      const { onCancel, onKeyAbove, box } = open();
      fireEvent.change(box, { target: { value: 'rename this' } });
      fireEvent.keyDown(box, { key: 'Escape' });
      expect(onCancel).not.toHaveBeenCalled();
      expect(onKeyAbove).not.toHaveBeenCalled();
      expect(box).toHaveValue('rename this');
      expect(screen.getByRole('status')).toHaveTextContent('Press Cancel to discard it');

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('closes an empty form', () => {
      const { onCancel, box } = open();
      fireEvent.keyDown(box, { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('closes an edit that changed nothing', () => {
      const { onCancel, box } = open('as it was');
      fireEvent.keyDown(box, { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledOnce();
    });
  });
});
