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
// The main and staging builds swap them too (below).
// Every word must be true of a pilot round (docs/PILOT.md, "Words"). The picture is dropped: og.png
// carries the beta's sentence. `siteUrl` is the pilot site's own address (VITE_SITE_URL); without it
// the preview names no address.
const PILOT_DESCRIPTION =
  'A pilot round on Gloki, the app of the Global Democracy Initiative, a project of Young World Federalists. Members write draft resolutions together and choose one with two ballots that stay sealed until voting closes.';
const PILOT_CARD =
  'Members write draft resolutions together and choose one. Ballots stay sealed until voting closes. A pilot from the Global Democracy Initiative.';

// The main site and the staging site (docs/STAGING_AND_MAIN.md) show communities, issues and votes,
// so the beta's words are not true of them either. Staging also asks search engines to leave it out.
const MAIN_DESCRIPTION =
  'Gloki is a pilot app of the Global Democracy Initiative, a project of Young World Federalists. Communities raise issues, weigh solutions, vote and pass mandates. Identities are confirmed by people who know you. Not yet audited.';
const MAIN_CARD =
  'Communities raise issues, weigh solutions, vote and pass mandates. A pilot from the Global Democracy Initiative. Not yet audited.';
const STAGING_CARD =
  'The Gloki test site, where new parts are tried before they reach the main site. Not yet audited.';

interface Preview {
  description: string;
  title: string;
  card: string;
  noindex?: boolean;
}

const PREVIEWS: Record<string, Preview> = {
  pilot: { description: PILOT_DESCRIPTION, title: 'Gloki pilot round', card: PILOT_CARD },
  main: { description: MAIN_DESCRIPTION, title: 'Gloki', card: MAIN_CARD },
  staging: { description: STAGING_CARD, title: 'Gloki test site', card: STAGING_CARD, noindex: true },
};

function sitePreview(preview: Preview, siteUrl: string | undefined): Plugin {
  const meta = (html: string, attr: string, name: string, content: string | null) => {
    const tag = new RegExp(`[ \\t]*<meta ${attr}="${name}" content="[^"]*" />\\n`);
    if (!tag.test(html)) throw new Error(`index.html has no <meta ${attr}="${name}">: this site's link preview would be the beta's.`);
    return html.replace(tag, content === null ? '' : `    <meta ${attr}="${name}" content="${content}" />\n`);
  };
  return {
    name: 'gloki-site-preview',
    transformIndexHtml(html) {
      let out = html;
      out = meta(out, 'name', 'description', preview.description);
      out = meta(out, 'property', 'og:title', preview.title);
      out = meta(out, 'property', 'og:description', preview.card);
      // Without the site's own address the preview names none (the beta's address would be wrong).
      out = meta(out, 'property', 'og:url', siteUrl ? siteUrl.replace(/\/?$/, '/') : null);
      for (const name of ['og:image', 'og:image:width', 'og:image:height', 'og:image:alt']) out = meta(out, 'property', name, null);
      out = meta(out, 'name', 'twitter:card', 'summary');
      if (preview.noindex) out = out.replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <meta name="robots" content="noindex" />');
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
    plugins: [react(), ...(env.VITE_APP_MODE && PREVIEWS[env.VITE_APP_MODE] ? [sitePreview(PREVIEWS[env.VITE_APP_MODE], env.VITE_SITE_URL)] : [])],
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
