import { describe, expect, it } from 'vitest';

import { hubPort, hubReviewUrl } from './hub';

describe('hubPort', () => {
  it('reads REINS_HUB_PORT, else uses 4960', () => {
    expect(hubPort({ REINS_HUB_PORT: '5000' })).toBe(5000);
    expect(hubPort({})).toBe(4960);
    expect(hubPort({ REINS_HUB_PORT: 'nope' })).toBe(4960);
  });
});

describe('hubReviewUrl', () => {
  it('links the hub to the review', () => {
    expect(hubReviewUrl('http://localhost:4967', 4960)).toBe(
      'http://127.0.0.1:4960/#http%3A%2F%2Flocalhost%3A4967',
    );
  });
});
