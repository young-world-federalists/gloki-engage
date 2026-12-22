// Test support: loads a module of the app under Node with some of its imports
// replaced, so that what it sends, reads and refuses can be tested without a
// node, a ballot box or a browser. The build's bundler does three things Node
// does not, and `loadStubbed` does them here: imports without an extension,
// `import.meta.env`, and files that are not code.
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

type Exports = Record<string, unknown>;
const shared = globalThis as unknown as { stubbedModules?: Map<string, Exports>; stubbedEnv?: Record<string, unknown> };

/**
 * Imports `file` (relative to `from`, an `import.meta.url`). `stubs` holds the
 * replacements: the end of an import's address, without `.ts`, and what it
 * exports. Everything else is the app's own code. Each test file is a process
 * of its own, so one call per file.
 */
export async function loadStubbed<T>(file: string, from: string, stubs: Record<string, Exports>, env: Record<string, unknown> = {}): Promise<T> {
  shared.stubbedModules = new Map(Object.entries(stubs));
  shared.stubbedEnv = { DEV: false, BASE_URL: '/', ...env };
  const target = new URL(file, from).href;
  registerHooks({
    resolve(specifier, context, next) {
      const name = Object.keys(stubs).find((end) => specifier.replace(/\.ts$/, '').endsWith(end));
      if (name && specifier.startsWith('.')) return { url: `stub:${name}`, shortCircuit: true };
      if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
        const url = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.startsWith('stub:')) {
        const name = url.slice('stub:'.length);
        const lines = Object.keys(stubs[name]).map((key) => `export const ${key} = from[${JSON.stringify(key)}];`);
        return { format: 'module', shortCircuit: true, source: [`const from = globalThis.stubbedModules.get(${JSON.stringify(name)});`, ...lines].join('\n') };
      }
      if (url.startsWith('file:') && url.endsWith('.ts') && !url.includes('/node_modules/')) {
        const source = readFileSync(fileURLToPath(url), 'utf8');
        if (source.includes('import.meta.env')) {
          return { format: 'module-typescript', shortCircuit: true, source: source.replaceAll('import.meta.env', 'globalThis.stubbedEnv') };
        }
      }
      return next(url, context);
    },
  });
  return (await import(target)) as T;
}

/** A browser's storage, in memory. */
export function memoryStorage(): Storage {
  const held = new Map<string, string>();
  return {
    get length() { return held.size; },
    key: (i) => [...held.keys()][i] ?? null,
    getItem: (name) => held.get(name) ?? null,
    setItem: (name, value) => void held.set(name, String(value)),
    removeItem: (name) => void held.delete(name),
    clear: () => held.clear(),
  };
}
