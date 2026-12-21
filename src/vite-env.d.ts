/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** S42 — `beta` selects the beta trim, `pilot` the pilot round's trim (src/appMode.ts). Unset = demo. */
  readonly VITE_APP_MODE?: string;
  /** The application account's node, also the node the login suggests (src/services/applicationServer.ts). */
  readonly VITE_APPLICATION_SERVER_URL?: string;
  /** The application account's agent id on that node. */
  readonly VITE_APPLICATION_AGENT?: string;
  /** The application settings contract on that account. */
  readonly VITE_APPLICATION_SETTINGS_CONTRACT?: string;
  /**
   * The ballot boxes this build trusts for secret votes, as JSON: their drand
   * chain and their addresses (src/services/contracts/secretBallot.ts). Unset:
   * the app offers no secret vote.
   */
  readonly VITE_BALLOT_NETWORK?: string;
  /**
   * Pilot: who checked the ballot software and when, in plain words, shown on
   * result pages (docs/PILOT.md, decision 9). Unset or empty: the page says it
   * has not yet been checked by an outside party.
   */
  readonly VITE_BALLOT_CHECK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
