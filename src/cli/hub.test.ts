import { describe, expect, it } from 'vitest';

import { hubPort } from './hub';

describe('hubPort', () => {
  it('reads REINS_HUB_PORT, else uses 4960', () => {
    expect(hubPort({ REINS_HUB_PORT: '5000' })).toBe(5000);
    expect(hubPort({})).toBe(4960);
    expect(hubPort({ REINS_HUB_PORT: 'nope' })).toBe(4960);
  });
});
