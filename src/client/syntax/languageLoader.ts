const loaded: Record<string, Promise<void>> = {};

export function loadPrismLanguage(lang: string): Promise<void> {
  if (!loaded[lang]) {
    const languageImports: Record<string, () => Promise<unknown>> = {
      bash: () => import('prismjs/components/prism-bash.js'),
      sh: () => import('prismjs/components/prism-bash.js'),
      shell: () => import('prismjs/components/prism-bash.js'),
      php: async () => {
        await import('prismjs/components/prism-markup-templating.js');
        return import('prismjs/components/prism-php.js');
      },
      sql: () => import('prismjs/components/prism-sql.js'),
      ruby: () => import('prismjs/components/prism-ruby.js'),
      java: () => import('prismjs/components/prism-java.js'),
      scala: async () => {
        await loadPrismLanguage('java');
        return import('prismjs/components/prism-scala.js');
      },
      solidity: () => import('prismjs/components/prism-solidity.js'),
      vim: () => import('prismjs/components/prism-vim.js'),
      dart: () => import('prismjs/components/prism-dart.js'),
      csharp: () => import('prismjs/components/prism-csharp.js'),
      protobuf: () => import('prismjs/components/prism-protobuf.js'),
      hcl: () => import('prismjs/components/prism-hcl.js'),
      perl: () => import('prismjs/components/prism-perl.js'),
      elixir: () => import('prismjs/components/prism-elixir.js'),
      nix: () => import('prismjs/components/prism-nix.js'),
      haskell: () => import('prismjs/components/prism-haskell.js'),
      clojure: () => import('prismjs/components/prism-clojure.js'),
      gdscript: () => import('prismjs/components/prism-gdscript.js'),
      groovy: () => import('prismjs/components/prism-groovy.js'),
      svelte: () => import('prism-svelte'),
    };

    const importFn = languageImports[lang];
    if (!importFn) {
      console.warn(`No loader available for language: ${lang}`);
      return Promise.reject(new Error(`Unsupported language: ${lang}`));
    }

    loaded[lang] = importFn()
      .then(() => void 0)
      .catch((err) => {
        delete loaded[lang];
        console.warn(`Failed to load language: ${lang}`, err);
        throw err;
      });
  }
  return loaded[lang];
}
