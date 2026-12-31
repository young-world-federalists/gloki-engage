# Message checks

Plays several people through the real message service (`src/services/messages/engine.ts`) against local ibc-go
nodes, one copy of the service per browser. The node client signs with test keys instead of passkeys, and what a
browser would keep in IndexedDB is kept in memory; everything else is the app's own code.

Start three local nodes on ports 2611, 2612 and 2613 (`tools/ibc-check/README.md`), then:

- `node tools/messages-check/run.mjs`: turning on, requests, both writing first, lost answers, blocks, another browser.
- `node tools/messages-check/fixes.mjs`: the faults the first review and the first browser walk found.
- `node tools/messages-check/restart.mjs`: starting again after losing the code.
- `node tools/messages-check/devices.mjs`: a new phone, a stolen code, the copy, and faults between storing and sending.

Run them one after the other: they share the nodes.

`memory.mjs` needs no node: the same service over the four contracts written again in memory, with nodes that can be
away. `src/services/messages/engine.test.ts` uses it (`npm run test:messages`). Keep it in step with `sol/`.
