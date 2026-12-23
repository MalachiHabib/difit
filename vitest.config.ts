import fs from 'node:fs';
import path from 'node:path';

import { defineConfig } from 'vitest/config';

const resolveFromRoot = (relativePath: string) => path.resolve(process.cwd(), relativePath);
const virtualViteEnvModuleId = '\0virtual:@vite/env';
const viteEnvStubPath = resolveFromRoot('vitest.env.stub.ts');
const viteEnvClientPathPattern = /\/vite\/dist\/client\/env\.mjs$/;

// Building a DOM and loading modules again for each file costs more than the tests do, so files
// share a worker. A file that mocks a module gets its own, as the mock would reach the others.
const testFiles = fs.globSync('{src,dev}/**/*.test.{ts,tsx}');
const mocksModules = (file: string) => fs.readFileSync(file, 'utf8').includes('vi.mock(');
const isPageTest = (file: string) => file.startsWith(path.join('src', 'client'));

const project = (name: string, include: string[], isPage: boolean, isolate: boolean) => ({
  extends: true as const,
  test: {
    name,
    include,
    isolate,
    environment: isPage ? 'happy-dom' : 'node',
    setupFiles: ['./vitest.setup.shared.ts', ...(isPage ? ['./vitest.setup.ts'] : [])],
  },
});
const projects = (name: string, isPage: boolean) => {
  const files = testFiles.filter((file) => isPageTest(file) === isPage);
  return [
    project(
      name,
      files.filter((file) => !mocksModules(file)),
      isPage,
      false,
    ),
    project(`${name}-mocks`, files.filter(mocksModules), isPage, true),
  ];
};

export default defineConfig({
  test: {
    globals: true,
    projects: [...projects('page', true), ...projects('node', false)],
    pool: 'forks',
    // Node 26 has its own localStorage, which hides the one from happy-dom.
    execArgv: ['--no-experimental-webstorage'],
  },
  resolve: {
    alias: [
      { find: '@', replacement: resolveFromRoot('src') },
      { find: '@/types', replacement: resolveFromRoot('src/types') },
    ],
  },
  server: {
    fs: {
      strict: false,
      allow: [resolveFromRoot('.'), resolveFromRoot('node_modules')],
    },
  },
  plugins: [
    {
      name: 'vitest-virtual-vite-env',
      enforce: 'pre',
      resolveId(id) {
        if (id === '/@vite/env' || id === '@vite/env') {
          return virtualViteEnvModuleId;
        }
        return null;
      },
      load(id) {
        if (id === virtualViteEnvModuleId || viteEnvClientPathPattern.test(id)) {
          return fs.readFileSync(viteEnvStubPath, 'utf8');
        }
        return null;
      },
    },
  ],
});
