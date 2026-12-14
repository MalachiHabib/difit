import { describe, expect, it } from 'vitest';

import { applyReviewAsk, getReviewAskTag, REVIEW_ASKS } from './reviewAsks';

const [whatIf, diagram] = REVIEW_ASKS;

describe('getReviewAskTag', () => {
  it('tags a comment by the ask it starts with', () => {
    expect(getReviewAskTag('What if this used a map?')).toBe('what-if');
    expect(getReviewAskTag('  diagram: the new flow')).toBe('diagram');
    expect(getReviewAskTag('Articles: on outbox')).toBe('articles');
  });

  it('leaves other comments untagged', () => {
    expect(getReviewAskTag('Looks good')).toBeUndefined();
  });
});

describe('applyReviewAsk', () => {
  it('starts the comment with the ask', () => {
    expect(applyReviewAsk('', whatIf!)).toBe('What if ');
    expect(applyReviewAsk('use a map', diagram!)).toBe('Diagram: use a map');
  });

  it('swaps the ask the comment already starts with', () => {
    expect(applyReviewAsk('What if we cached it', diagram!)).toBe('Diagram: we cached it');
  });
});
