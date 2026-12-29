import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pageFor } from './tools/site-pages.mjs';
import { beaconChainOf } from './src/services/ballot/beacon.ts';
import { isHandinKey, trimBoxUrl } from './src/services/ballot/handin.ts';
import { assertOwnKeys, readNetworkSetting } from './src/services/ballot/setting.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Settings every build must have; defaults live in .env, overridden by
// .env.local or environment variables (src/services/applicationServer.ts).
// Checked here so a misconfigured app fails to build instead of shipping.
const REQUIRED_ENV = ['VITE_APPLICATION_SERVER_URL', 'VITE_APPLICATION_AGENT', 'VITE_APPLICATION_SETTINGS_CONTRACT'];

// The words a link to the site shows when it is pasted into a chat. index.html carries the beta's
// (a forum, no votes yet), which are not true of the pilot build, so the pilot build swaps them.
// The main and staging builds swap them too (below).
// Every word must be true of a pilot round (docs/PILOT.md, "Words"). `siteUrl` is the site's own
// address (VITE_SITE_URL); without it the preview names no address and has no picture, because a
// picture needs a full address.
const PILOT_DESCRIPTION =
  'A pilot round on Gloki, the app of the Global Democracy Initiative, a project of Young World Federalists. Members write draft resolutions together and choose one with two ballots that stay sealed until voting closes.';
const PILOT_CARD =
  'Members write draft resolutions together and choose one. Ballots stay sealed until voting closes. A pilot from the Global Democracy Initiative.';

// The main site and the staging site (docs/STAGING_AND_MAIN.md) show communities, issues and votes,
// so the beta's words are not true of them either. Staging also asks search engines to leave it out.
const MAIN_DESCRIPTION =
  'Gloki is the app of the Global Democracy Initiative, a project of Young World Federalists. Communities raise issues, weigh solutions and vote. An early version. Not audited.';
const MAIN_CARD =
  'Communities raise issues, weigh solutions and vote. An early version, not audited.';
const STAGING_CARD =
  'The Gloki test site, where new parts are tried before they reach the main site. Not yet audited.';

interface Preview {
  description: string;
  title: string;
  card: string;
  /** The picture, a file in public/ (1200 by 630), and its words. */
  image: string;
  imageAlt: string;
  noindex?: boolean;
  /** The fixed addresses that get a page of their own (below). */
  pages: SitePage[];
}

// Chat apps run no scripts and many ignore a 404, which is what GitHub Pages answers for every
// address but the front page. So the addresses people share most get a copy of the finished
// index.html with words of their own: Pages serves identity/join.html for /identity/join, and the
// query and the part after "#" stay in the address bar for the app to read.
// NEVER a page per community, person, issue or result: its title would tell strangers what a
// members-only community keeps to itself. The build does not know those names; keep it so.
interface SitePage {
  /** The address, without a slash at either end; the file is `{path}.html`. */
  path: string;
  title: string;
  description: string;
}

const MAIN_PAGES: SitePage[] = [
  {
    path: 'identity/join',
    title: 'You are invited to a community on Gloki',
    description: 'Open the link to make your account and join. Gloki is an early version, not audited.',
  },
  {
    // A verified person sends this link to someone who wants their vouch (src/utils/vouchRequest.ts).
    path: 'identity/verification/request',
    title: 'Ask a person you know to vouch for you on Gloki',
    description: 'Open the link to send your request. They see your name and decide.',
  },
];
// The short share links (src/utils/shortLink.ts): one fixed page each, whose code stands after the
// "#", so the card is the same for every link and names nothing.
MAIN_PAGES.push(
  { ...MAIN_PAGES[0], path: 'j' },
  { ...MAIN_PAGES[1], path: 'v' },
  { path: 'i', title: 'An issue on Gloki', description: 'Open the link to see it in Gloki. Gloki is an early version, not audited.' },
  { path: 'r', title: 'A result on Gloki', description: 'Open the link to see who could vote, who did, and the result. Gloki is an early version, not audited.' },
);
const PILOT_TITLE = 'Gloki pilot round';
const PILOT_PAGES: SitePage[] = [
  {
    path: 'invite',
    title: 'You are invited to a round on Gloki',
    description: 'Members write draft resolutions together and choose one. Open the link to join.',
  },
  { path: 'rounds', title: PILOT_TITLE, description: PILOT_CARD },
];

const MAIN_IMAGE = {
  image: 'og-main.png',
  imageAlt: 'Raise an issue. Decide it together. Gloki, from the Global Democracy Initiative. Early version, not audited.',
};
const PILOT_IMAGE = {
  image: 'og-pilot.png',
  imageAlt: 'Write one resolution together, then choose it. A Gloki pilot round. Ballots stay sealed until voting closes.',
};

const PREVIEWS: Record<string, Preview> = {
  pilot: { description: PILOT_DESCRIPTION, title: PILOT_TITLE, card: PILOT_CARD, ...PILOT_IMAGE, pages: PILOT_PAGES },
  main: { description: MAIN_DESCRIPTION, title: 'Gloki', card: MAIN_CARD, ...MAIN_IMAGE, pages: MAIN_PAGES },
  staging: { description: STAGING_CARD, title: 'Gloki test site', card: STAGING_CARD, ...MAIN_IMAGE, noindex: true, pages: MAIN_PAGES },
};

function sitePreview(preview: Preview, siteUrl: string | undefined): Plugin {
  const meta = (html: string, attr: string, name: string, content: string | null) => {
    const tag = new RegExp(`[ \\t]*<meta ${attr}="${name}" content="[^"]*" />\\n`);
    if (!tag.test(html)) throw new Error(`index.html has no <meta ${attr}="${name}">: this site's link preview would be the beta's.`);
    return html.replace(tag, content === null ? '' : `    <meta ${attr}="${name}" content="${content}" />\n`);
  };
  const site = siteUrl ? siteUrl.replace(/\/?$/, '/') : null;
  return {
    name: 'gloki-site-preview',
    transformIndexHtml(html) {
      let out = html;
      out = meta(out, 'name', 'description', preview.description);
      out = meta(out, 'property', 'og:title', preview.title);
      out = meta(out, 'property', 'og:description', preview.card);
      // Without the site's own address the preview names none (the beta's address would be wrong).
      out = meta(out, 'property', 'og:url', site);
      out = meta(out, 'property', 'og:image', site && `${site}${preview.image}`);
      out = meta(out, 'property', 'og:image:width', site && '1200');
      out = meta(out, 'property', 'og:image:height', site && '630');
      out = meta(out, 'property', 'og:image:alt', site && preview.imageAlt);
      out = meta(out, 'name', 'twitter:card', site ? 'summary_large_image' : 'summary');
      if (preview.noindex) out = out.replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <meta name="robots" content="noindex" />');
      return out;
    },
    // After the build: the finished index.html again under each fixed address, with its own words.
    writeBundle(options) {
      const dir = options.dir ?? path.resolve(__dirname, 'dist');
      const html = readFileSync(path.join(dir, 'index.html'), 'utf8');
      for (const page of preview.pages) {
        const file = path.join(dir, `${page.path}.html`);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, pageFor(html, { title: page.title, description: page.description, url: site && `${site}${page.path}` }));
      }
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

  // The ballot boxes, read as the app will read them: a setting it must refuse (one box named twice) stops here.
  if (env.VITE_BALLOT_NETWORK?.trim()) assertOwnKeys(readNetworkSetting(env.VITE_BALLOT_NETWORK, { beaconChainOf, isHandinKey, trimBoxUrl }));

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
