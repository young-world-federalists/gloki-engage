import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Settings every build must have; defaults live in .env, overridden by
// .env.local or environment variables (src/services/applicationServer.ts).
// Checked here so a misconfigured app fails to build instead of shipping.
const REQUIRED_ENV = ['VITE_APPLICATION_SERVER_URL', 'VITE_APPLICATION_AGENT', 'VITE_APPLICATION_SETTINGS_CONTRACT'];

// The words a link to the site shows when it is pasted into a chat. index.html carries the beta's
// (a forum, no votes yet), which are not true of the pilot build, so the pilot build swaps them.
// Every word must be true of a pilot round (docs/PILOT.md, "Words"). The picture is dropped: og.png
// carries the beta's sentence. `siteUrl` is the pilot site's own address (VITE_SITE_URL); without it
// the preview names no address.
const PILOT_DESCRIPTION =
  'A pilot round on Gloki, the app of the Global Democracy Initiative, a project of Young World Federalists. Members write draft resolutions together and choose one with two ballots that stay sealed until voting closes. The ballot software has not yet been checked by an outside party.';
const PILOT_CARD =
  'Members write draft resolutions together and choose one. Ballots stay sealed until voting closes. A pilot from the Global Democracy Initiative. Not yet audited.';

function pilotPreview(siteUrl: string | undefined): Plugin {
  const meta = (html: string, attr: string, name: string, content: string | null) => {
    const tag = new RegExp(`[ \\t]*<meta ${attr}="${name}" content="[^"]*" />\\n`);
    if (!tag.test(html)) throw new Error(`index.html has no <meta ${attr}="${name}">: the pilot's link preview would be the beta's.`);
    return html.replace(tag, content === null ? '' : `    <meta ${attr}="${name}" content="${content}" />\n`);
  };
  return {
    name: 'gloki-pilot-preview',
    transformIndexHtml(html) {
      let out = html;
      out = meta(out, 'name', 'description', PILOT_DESCRIPTION);
      out = meta(out, 'property', 'og:title', 'Gloki pilot round');
      out = meta(out, 'property', 'og:description', PILOT_CARD);
      out = meta(out, 'property', 'og:url', siteUrl ? siteUrl.replace(/\/?$/, '/') : null);
      for (const name of ['og:image', 'og:image:width', 'og:image:height', 'og:image:alt']) out = meta(out, 'property', name, null);
      out = meta(out, 'name', 'twitter:card', 'summary');
      return out;
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const missing = REQUIRED_ENV.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing ${missing.join(', ')}: set ${missing.length > 1 ? 'them' : 'it'} in .env (or .env.local / the environment).`);
  }

  // The path the site is served under. This repository's own GitHub Pages site lives under
  // /gloki-engage/. A site on a domain of its own (the pilot, docs/PILOT_HOSTING.md) sets VITE_BASE_PATH=/.
  const basePath = env.VITE_BASE_PATH || (mode === 'production' ? '/gloki-engage/' : '/');
  if (!basePath.startsWith('/') || !basePath.endsWith('/')) {
    throw new Error(`VITE_BASE_PATH must start and end with "/": got "${basePath}".`);
  }

  return {
    plugins: [react(), ...(env.VITE_APP_MODE === 'pilot' ? [pilotPreview(env.VITE_SITE_URL)] : [])],
    base: basePath,
    server: {
      port: 7173,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
  };
})
