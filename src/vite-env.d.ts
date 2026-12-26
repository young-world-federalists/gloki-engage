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
  /**
   * Pilot: who may publish a result under this site's name, as comma-separated
   * `<server origin>|<agent id>` pairs. Unset: the result page vouches for
   * nobody and offers no document (src/components/pilot/result/site.ts, as the next three).
   */
  readonly VITE_PILOT_PUBLISHERS?: string;
  /** Pilot: one sentence on who ran the round, in the words they agreed. Shown for a listed publisher only. */
  readonly VITE_PILOT_CREDIT_LINE?: string;
  /** The two people who keep the ballot boxes, `A Person|B Person` (services/pilot/boxKeepers.ts). Unset: the pages name nobody and the organizer sees a warning. */
  readonly VITE_PILOT_BOX_KEEPERS?: string;
  /** Pilot: an email address or https link for questions about a result. */
  readonly VITE_PILOT_CONTACT?: string;
  /** Pilot: the https address of this site's source code. */
  readonly VITE_PILOT_SOURCE_URL?: string;
  /** Push notifications: the relay's address (tools/push-relay). Without it and the key, the app has none. */
  readonly VITE_PUSH_RELAY?: string;
  /** Push notifications: the relay's public VAPID key. */
  readonly VITE_PUSH_RELAY_KEY?: string;
  /** Read by vite.config.ts only: the path the site is served under ("/" on a domain of its own). */
  readonly VITE_BASE_PATH?: string;
  /** Read by vite.config.ts only: the site's own address (pilot, main or staging), for its link preview. */
  readonly VITE_SITE_URL?: string;
  /** Staging build: the main site's address, which the staging line links to. Without it the line names none. */
  readonly VITE_MAIN_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
