// Gloki on the home screen and passkeys at sign-in (26 Dec 2026), Swahili: keys `council.i.*`.
// Drafts, for native review. iPhones have no Swahili, so the names of buttons there stay in English.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'council.i.title': "Kwanza, weka Gloki kwenye skrini ya mwanzo",
  'council.i.why': "Kwenye iPhone au iPad, Gloki iliyo kwenye skrini ya mwanzo inahitaji uingie humo, na ina karatasi yake ya kura, tofauti na {browser}. Anza kwenye aikoni, na kuanzia hapo fungua Gloki kutoka kwake tu.",
  'council.i.thisBrowser': "kivinjari hiki",
  'council.i.copy': "Nakili mwaliko wako.",
  'council.i.copyButton': "Nakili mwaliko",
  'council.i.copied': "Imenakiliwa.",
  'council.i.copyRefused': "Kivinjari chako hakikuturuhusu kunakili. Chagua kiungo na ukinakili mwenyewe.",
  'council.i.add.safari': "Gusa \"Share\", kisha \"Add to Home Screen\". Usipoona \"Share\", gusa ••• kwanza. \"Add to Home Screen\" huenda iko chini ya \"More\".",
  'council.i.add.chrome': "Gusa \"Share\" upande wa kulia wa upau wa anwani, kisha \"Add to Home Screen\".",
  'council.i.add.other': "Kwenye menyu ya \"Share\" ya kivinjari hiki, gusa \"Add to Home Screen\".",
  'council.i.open.invite': "Fungua Gloki kutoka kwenye aikoni mpya na ugusa Bandika mwaliko.",
  'council.i.open.signIn': "Fungua Gloki kutoka kwenye aikoni mpya na uingie humo.",
  'council.i.link.copy': "Nakili kiungo ulichofungua.",
  'council.i.link.copied': "Kimenakiliwa.",
  'council.i.link.refused': "Kivinjari chako hakikuturuhusu kukinakili. Chagua kiungo na ukinakili mwenyewe.",
  'council.i.link.open': "Fungua Gloki kutoka kwenye aikoni mpya na ugusa Bandika mwaliko. Kitufe hicho kinafungua kiungo hiki pia.",
  'council.i.stay': "Baki kwenye {browser}",
  'council.i.paste.title': "Una mwaliko?",
  'council.i.paste.body': "Nakili kiungo cha mwaliko kutoka kwenye ujumbe wako, au kutoka Safari, kisha gusa Bandika mwaliko.",
  'council.i.paste.button': "Bandika mwaliko",
  'council.i.paste.notGloki': "Hicho si kiungo cha Gloki. Nakili kiungo chote ujaribu tena.",
  'council.i.paste.empty': "Bado hakuna kilichonakiliwa. Nakili kiungo kwanza.",
  'council.i.paste.field': "Au bandika kiungo hapa",
  'council.i.paste.open': "Fungua",
  'council.i.android.title': "Weka Gloki kwenye skrini ya mwanzo",
  'council.i.android.button': "Ongeza kwenye skrini ya mwanzo",
  'council.i.android.added': "Imeongezwa. Kuanzia sasa fungua Gloki kutoka kwenye aikoni yake.",
  'council.i.android.menu': "Kwenye menyu ya kivinjari chako (⋮), gusa \"Add to Home screen\" au \"Install app\".",
  'council.i.noPasskey.title': "Kifaa hiki bado hakiwezi kutengeneza ufunguo wa kuingia (passkey)",
  'council.i.noPasskey.body': "Washa kufuli ya skrini (PIN, alama ya kidole au uso) kwenye mipangilio yake, kisha urudi. Au tumia simu nyingine.",
  'council.i.steps.phone1': "Ukurasa wa nodi yako unafunguka juu ya Gloki. Nodi yako ni seva ndogo inayohifadhi akaunti yako.",
  'council.i.waiting.phone': "Idhinisha kwenye ukurasa wa nodi yako kwa ufunguo wako wa kuingia. Ukurasa unajifunga wenyewe na kukurudisha hapa. Inaweza kuchukua hadi nusu dakika kabla ya kuweza kuidhinisha.",
  'council.i.keeper.apple': "Ufunguo wako wa kuingia (passkey) unahifadhiwa kwenye Passwords ya Apple. iCloud Keychain ikiwa imewashwa, uko pia kwenye vifaa vyako vingine vya Apple na unarudi kwenye iPhone mpya.",
  'council.i.keeper.google': "Ufunguo wako wa kuingia (passkey) unahifadhiwa kwenye Google Password Manager. Simu mpya ya Android iliyoingia kwenye akaunti ileile ya Google inaupata tena.",
};

export default sw;
