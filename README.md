# Gloki

Gloki is the app of the Global Democracy Initiative, a project of Young World Federalists. An
early version, for communities that work through shared problems: members raise issues, discuss
them, propose solutions, vote, and publish the result as a mandate. A result here is a test
result, not a binding decision: there will be no binding vote on this network before an
independent security audit. One app on a real network of IBC nodes. Each person signs in through
a node. The project team runs the servers today, so the network is not yet decentralized in
practice, and the app has not been audited. Two sites are published from
this code: a main site with communities, issues and votes, and a staging site with every part
([docs/STAGING_AND_MAIN.md](./docs/STAGING_AND_MAIN.md)). On staging any page can also be opened as a
**demo variant** on sample data by adding `?demo=true` to its URL: see
[docs/DEMO_MODE.md](./docs/DEMO_MODE.md).

## Run

```bash
npm install
npm run dev        # local dev server (Vite + HMR), full app
npm run dev:main   # what the main site shows (dev:staging, dev:pilot: the other sites)
npm run build      # production build: runs tsc -b; must pass before deploy
```

The real network is [ibc-go](https://github.com/ouripoupko/ibc-go): every user signs in on their own
node with a passkey. Builds need `VITE_APPLICATION_SERVER_URL`, `VITE_APPLICATION_AGENT` and
`VITE_APPLICATION_SETTINGS_CONTRACT`: the central application account's node, its agent id and its
settings contract (`.env` says how to make them; override in `.env.local`, e.g.
`VITE_APPLICATION_SERVER_URL=http://localhost:2611` for a local node; use `localhost`, not `127.0.0.1`:
passkeys need it).

## Branches

`main` is the trunk: branch off it for a feature and merge back often. Sites are published
by hand (Actions → Run workflow): this repository's Pages is staging.

## Start here

See **[CLAUDE.md](./CLAUDE.md)** for architecture, patterns, and conventions,
**[docs/DEMO_MODE.md](./docs/DEMO_MODE.md)** for the real/demo page structure, and
**[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)** for UI standards.
