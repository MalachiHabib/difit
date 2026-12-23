import { createWrapper } from '@parcel/watcher/wrapper.js';

// `bun build --compile` only embeds the native file when its name is spelled out in the require.
export const { subscribe } = createWrapper(
  require(
    `@parcel/watcher-${process.platform}-${process.arch}${process.platform === 'linux' ? '-glibc' : ''}`,
  ),
);
