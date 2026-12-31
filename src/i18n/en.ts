import type { Dictionary } from './types';

// English seed dictionary — the source of truth.
//
// This holds foundation/shared strings (the kit, the shell, navigation). Feature
// copy does NOT all need to live here: a lane may call
//   t('onboarding.welcome', 'Welcome to Gloki')
// passing the English default inline, so lanes never edit this file. Lane F owns
// `src/i18n/**` and backfills the fr/sw overlays (and may promote common inline
// defaults into this dictionary over time).
const en: Dictionary = {
  // Common actions / status
  'common.close': 'Close',
  // The app's words for a step on the node's page (services/ibc.ts, sayFor)
  'approval.say.set_stage': 'Move this issue to its next step',
  'approval.say.allocate': 'Cast my vote on this issue',
  'approval.say.stake': 'Back this result',
  'approval.say.update_stake': 'Change my backing of this result',
  'approval.say.withdraw_stake': 'Withdraw my backing of this result',
  'approval.say.add_co_author': 'Name a co-author of this issue',
  'approval.say.mark_merged_into': 'Merge this issue into another',
  'approval.say.vouch': 'Vouch for this person',
  'approval.say.register': 'Get verified with the vouches I received',
  'approval.say.reset_candidate': 'Start my verification request again',
  'approval.say.let_in': 'Let the people I chose into the community',
  'approval.say.invite': 'Make an invitation to the community',
  'approval.say.replace_ballot_paper': 'Take a new ballot paper',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.confirm': 'Confirm',
  'common.ok': 'OK',
  'common.errorTitle': 'Something went wrong',
  'common.continue': 'Continue',
  'common.back': 'Back',
  'common.retry': 'Try again',
  'common.loading': 'Loading…',
  'common.dismiss': 'Dismiss',
  'common.share': 'Share',
  'common.submit': 'Submit',
  'common.submitting': 'Submitting…',

  // App shell — session loader, error boundary, 404 (rendered by App.tsx /
  // ErrorBoundary). Title + retry reuse common.errorTitle / common.retry.
  'app.validatingSession': 'Signing you in…',
  'app.slowList.arriving': 'Your connection is slow. Still loading…',
  'app.slowList.waiting': 'This is taking longer than usual. Still waiting for your node…',
  'errorBoundary.message': 'This part of the page did not load. What you sent before is not affected.',
  'errorBoundary.appMessage': 'Gloki stopped working on this page. Reload the page to carry on. What you sent before is not affected.',
  'notFound.title': 'Page not found',
  'notFound.body': 'We couldn’t find that page. It may have moved, or the link may be wrong.',
  'notFound.home': 'Back to home',

  // Global stage navigation (StageFooter) — SHORT stage forms
  'nav.problem': 'Problem',
  'nav.discussion': 'Causes',
  'nav.proposals': 'Solutions',
  'nav.vote': 'Vote',
  'nav.mandate': 'Results',
  'nav.skipToContent': 'Skip to content',
  // Reframes the global StageFooter as cross-community discovery (P1) — distinct
  // from the issue page's own steps.
  'nav.browseByStage': 'Browse by stage',
  // The main bar (StageFooter): its three sections, and its name for screen readers.
  'nav.tab.home': 'Home',
  'nav.tab.issues': 'Issues',
  'nav.tab.communities': 'Communities',
  'nav.main': 'Main sections',

  // The AppHeader caption on the collaboration and issue views
  'header.section.collaboration': 'Issue',

  // Canonical FULL stage labels. Two families only: nav.* = short,
  // stage.* = full. The old dashboard.stage.{id}.label aliases are collapsed
  // into this family.
  'stage.problem': 'Problem',
  'stage.discussion': 'Causes',
  'stage.proposals': 'Solutions',
  'stage.vote': 'Vote',
  'stage.mandate': 'Mandate',

  // Language switcher (language names stay as endonyms across all locales)
  'lang.switch': 'Language',
  'lang.en': 'English',
  'lang.fr': 'Français',
  'lang.sw': 'Kiswahili',

  // Translation affordances (Lane F · AITools)
  'translate.showInMyLanguage': 'Show in {language}',
  'translate.showOriginal': 'Show original',
  'translate.translatedAuto': 'Translated',

  // Profile
  'profile.prefs': 'Preferences',

  // Connectivity — low-bandwidth & offline (Lane F)
  'connectivity.dataSaver': 'Data saver',
  'connectivity.dataSaverHint': 'Hides large images to use less data',
  'connectivity.synced': 'Synced',
  'connectivity.pending': 'Saved · syncs later',
  'connectivity.offline': 'Offline',
  'connectivity.viaApp': 'In app',
  'connectivity.viaWhatsapp': 'via WhatsApp',
  'connectivity.viaSms': 'via SMS',
  'connectivity.viaUssd': 'via USSD',
  'connectivity.offlineBanner.title': "You're offline",
  'connectivity.offlineBanner.body': 'Some content may not load until you reconnect.',

  // Transnational presence motifs (Lane F)
  'presence.participantsFrom': '{people} participants from {countries} countries',
  'presence.whereWeAreFrom': 'Where we’re from',
  'presence.mapAria': '{total} participants across {countries} countries',
  'presence.spokenHere': 'Spoken here',
  'presence.minutesAgo': '{n}m ago',
  'presence.hoursAgo': '{n}h ago',
  'presence.showcaseTitle': 'Presence & connectivity',
  'presence.showcaseSubtitle': 'Across borders, across languages, on any connection.',
  'presence.sectionLanguage': 'Language',
  'presence.sectionPresence': 'Who’s here',
  'presence.sectionPosts': 'Live translation & bridges',
  'presence.sectionConnectivity': 'Low-bandwidth & offline',
  'presence.dataSaverNote': 'Turn it on to see light placeholders instead of photos.',
};

export default en;
