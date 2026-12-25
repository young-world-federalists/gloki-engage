# Gloki

Gloki is the app of the Global Democracy Initiative, a project of Young World Federalists. An
early version, for communities that work through shared problems: members raise issues, discuss
them, propose solutions, vote, and publish the result as a mandate. A result here is a test
result, not a binding decision: there will be no binding vote on this network before an
independent security audit. One app on a real network of IBC nodes. Each person signs in through
a node. The project team runs the servers today, so the network is not yet decentralized in
practice, and the app has not been audited. What is deployed today is the beta trim: sign-up,
vouching and one forum, with no communities or votes yet. Any page can also be opened as a
**demo variant** on sample data by adding `?demo=true` to its URL: see
[docs/DEMO_MODE.md](./docs/DEMO_MODE.md).

## Run

```bash
npm install
npm run dev        # local dev server (Vite + HMR), full app
npm run dev:beta   # the beta trim (sign-up, verification, forum)
npm run build      # production build: runs tsc -b; must pass before deploy
```

The real network is [ibc-go](https://github.com/ouripoupko/ibc-go): every user signs in on their own
node with a passkey. Builds need `VITE_APPLICATION_SERVER_URL`, `VITE_APPLICATION_AGENT` and
`VITE_APPLICATION_SETTINGS_CONTRACT`: the central application account's node, its agent id and its
settings contract (`.env` says how to make them; override in `.env.local`, e.g.
`VITE_APPLICATION_SERVER_URL=http://localhost:2611` for a local node; use `localhost`, not `127.0.0.1`:
passkeys need it).

## Branches

`main` is the trunk: branch off it for a feature and merge back often. GitHub Pages is deployed by
hand (Actions → Run workflow): the beta at the site root.

## Start here

See **[CLAUDE.md](./CLAUDE.md)** for architecture, patterns, and conventions,
**[docs/DEMO_MODE.md](./docs/DEMO_MODE.md)** for the real/demo page structure, and
**[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)** for UI standards.
