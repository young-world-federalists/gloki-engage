# Vendored contract sources

A node compiles a contract from the files it is given and fetches nothing, so these travel with
`SecretBallot.sol`.

| File | From | Licence | Changed |
|---|---|---|---|
| `SemaphoreVerifier.sol`, `SemaphoreVerifierKeyPts.sol`, `Constants.sol` | `@semaphore-protocol/contracts` 4.14.5, `base/` | MIT, `LICENSE-semaphore` | No |
| `PoseidonT3.sol` | `poseidon-solidity` 0.0.5 by Chance Hudson (github.com/vimwitch/poseidon-solidity) | MIT (SPDX header) | One word: `library` became `contract`, because the node's compiler does not link libraries. The root creates it with `new`. |

The verifier's keys are the output of Semaphore's trusted setup. `tools/ballot-box/fetch-artifacts.mjs`
fetches the matching circuit and proving key and checks their hashes.
