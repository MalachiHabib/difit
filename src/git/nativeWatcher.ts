import { createWrapper } from '@parcel/watcher/wrapper.js';

// `bun build --compile` only embeds the native file when its name is spelled out in the import.
const { default: binding } = (await import(
  `@parcel/watcher-${process.platform}-${process.arch}${process.platform === 'linux' ? '-glibc' : ''}`
)) as { default: unknown };

export const { subscribe } = createWrapper(binding);
