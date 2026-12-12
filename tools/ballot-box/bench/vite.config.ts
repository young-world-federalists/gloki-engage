// A page that times making one ballot in a real browser, for trying on a phone:
//
//   node tools/ballot-box/fetch-artifacts.mjs
//   npx vite --config tools/ballot-box/bench/vite.config.ts --host
//
// then open the address it prints on the phone (same Wi-Fi). Nothing leaves the
// device; the page makes its own roll, beacon and ballot.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('.'),
  publicDir: here('../artifacts'),
  server: { port: 2710, fs: { allow: [here('../../..')] } },
  build: { target: 'es2022', outDir: here('../../../node_modules/.cache/ballot-bench'), emptyOutDir: true },
});
