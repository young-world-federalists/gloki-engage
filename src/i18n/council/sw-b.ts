// Council plan, December 2026, Swahili: keys `council.b.*`. Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'council.b.busy.title': "Mtu mwingine anathibitishwa sasa",
  'council.b.busy.body': "Wakati watu waliothibitishwa ni chini ya wanne, mtu mmoja tu anaweza kuthibitishwa kwa wakati mmoja. Unaweza kufanya mengine yote kwa sasa. Kura za wanachama waliothibitishwa pekee ndizo zinazosubiri.",
  'council.b.steward.since': "{name} ameshikilia nafasi hii tangu {date}.",
  'council.b.steward.reset': "Kufuta kunaachia nafasi na kuondoa maombi ya mtu huyu. Anaweza kuomba tena.",
  'council.b.steward.openMenu': "Fungua menyu. Mtu mmoja ameshikilia nafasi ya uthibitisho kwa zaidi ya siku moja.",
  'council.b.vouch.meaning': "Mdhamini tu mtu unayemjua: umekutana naye, au umefanya kazi naye kwa muda. Simu moja ya video na mtu usiyemjua haitoshi. Huwezi kuondoa udhamini ukishautoa.",
  'council.b.membersOnlyNote': "Wanachama pekee ndio wanaoweza kusoma jumuiya hii: matatizo, suluhisho na maoni yake, na orodha hii. Watu wanaoendesha seva za wanachama wanaweza kuisoma pia.",
  'council.b.members.count.one': "Mwanachama {n}.",
  'council.b.members.count.other': "Wanachama {n}.",
  'council.b.menu.more.one': "Mtu {n} zaidi anasubiri",
  'council.b.menu.more.other': "Watu {n} zaidi wanasubiri",
  'council.b.group.title': "Kiungo cha kikundi chako",
  'council.b.group.body': "Yeyote mwenye kiungo hiki anaweza kuomba kujiunga. Wewe unaamua nani anaingia. Usikiweke hadharani: mlango hupokea maombi 500 kwa jumla.",
  'council.b.group.make': "Tengeneza kiungo cha kikundi changu",
  'council.b.group.copy': "Nakili ujumbe",
  'council.b.group.message': "{by} anakualika kwenye {community} katika Gloki. Fungua kiungo na ubonyeze Jiunge. Baada ya hapo nitakuruhusu kuingia.",
  'council.b.group.messageUnnamed': "Umealikwa kwenye {community} katika Gloki. Fungua kiungo na ubonyeze Jiunge. Baada ya hapo nitakuruhusu kuingia.",
  'council.b.group.failed': "Kiungo cha kikundi chako hakikutengenezwa. {error}",
  'council.b.group.copyFailed': "Ujumbe haukunakiliwa. Jaribu tena.",
  'council.b.group.shareFailed': "Ujumbe haukushirikiwa. Unakili badala yake.",
  'council.b.waiting.title': "Wanaosubiri kujiunga ({w})",
  'council.b.waiting.body': "Watu hawa walibonyeza Jiunge kwenye kiungo chako. Waruhusu tu watu unaowajua.",
  'council.b.waiting.noName': "Hakuna jina lililotolewa",
  'council.b.waiting.max': "Wasiozidi {max} kwa wakati mmoja.",
  'council.b.waiting.warning': "Kila mtu anaweza kusoma kila kitu hapa na anaweza kupiga kura katika kura zinazoanza baada ya yeye kujiunga. Hakuna anayeweza kuondolewa. Majina ni yale ambayo watu waliandika.",
  'council.b.waiting.cta.one': "Waruhusu niliowachagua ({n})",
  'council.b.waiting.cta.other': "Waruhusu niliowachagua ({n})",
  'council.b.waiting.done.one': "Mtu {n} ameruhusiwa kuingia. Ikiwa ukurasa wake uko wazi, utamuunganisha wenyewe. La sivyo, atafungua kiungo chako tena.",
  'council.b.waiting.done.other': "Watu {n} wameruhusiwa kuingia. Ikiwa kurasa zao ziko wazi, zitawaunganisha zenyewe. La sivyo, watafungua kiungo chako tena.",
  'council.b.waiting.failed': "Hakuna aliyeruhusiwa kuingia. {error}",
  'council.b.waiting.unknown': "Hatujui kama wameruhusiwa kuingia. {error}",
};

export default sw;
