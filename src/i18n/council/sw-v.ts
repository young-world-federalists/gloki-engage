// A result that shows by itself, and how many voters are verified (27 Dec 2026), Swahili: keys `council.v.*`.
// Drafts, for native review. One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'council.v.reachWhoMembers.one': "Nani aliweza kupiga kura: mtu {v} aliyekuwa mwanachama wa {community} kura ilipoanza.",
  'council.v.reachWhoMembers.other': "Nani aliweza kupiga kura: watu {v} waliokuwa wanachama wa {community} kura ilipoanza. Mwanachama alimruhusu kila mmoja wao kuingia.",
  'council.v.reachWhoPapers': "Nani aliweza kupiga kura: {v} kati ya watu {m} waliokuwa wanachama wa {community} kura ilipoanza, wale waliokuwa na karatasi ya kura. Mwanachama alimruhusu kila mmoja wao kuingia.",
  'council.v.ballotMembers.one': "Nani anaweza kupiga kura: mtu {v} aliyekuwa mwanachama wa {community} kura hii ilipoanza.",
  'council.v.ballotMembers.other': "Nani anaweza kupiga kura: watu {v} waliokuwa wanachama wa {community} kura hii ilipoanza. Mwanachama alimruhusu kila mmoja wao kuingia.",
  'council.v.ballotPapers': "Nani anaweza kupiga kura: {r} kati ya watu {v} waliokuwa wanachama wa {community} kura hii ilipoanza, wale wenye karatasi ya kura. Mwanachama alimruhusu kila mmoja wao kuingia.",
  'council.v.membersVerifiedOrNot': "Wanachama hupiga kura wawe wamethibitishwa au la.",
  'council.v.verifiedMeans': "Kuthibitishwa maana yake ni kwamba watu wanaowajua waliwadhamini kuwa ni watu halisi.",
  'council.v.verifiedAll.one': "Waliothibitishwa: mtu pekee aliyeweza kupiga kura. Watu wanaomjua walimdhamini kuwa ni mtu halisi.",
  'council.v.verifiedAll.other': "Waliothibitishwa: watu wote {m} walioweza kupiga kura. Watu wanaowajua waliwadhamini kuwa ni watu halisi.",
  'council.v.verifiedNone.one': "Waliothibitishwa: bado hakuna. Mtu pekee aliyeweza kupiga kura aliingia kwa neno la mwanachama.",
  'council.v.verifiedNone.other': "Waliothibitishwa: hakuna kati ya watu {m} walioweza kupiga kura, bado. Kila mmoja aliingia kwa neno la mwanachama.",
  'council.v.verifiedSome.one': "Waliothibitishwa: {k} kati ya mtu {m} aliyeweza kupiga kura. Watu wanaowajua waliwadhamini kuwa ni watu halisi. Wengine waliingia kwa neno la mwanachama.",
  'council.v.verifiedSome.other': "Waliothibitishwa: {k} kati ya watu {m} walioweza kupiga kura. Watu wanaowajua waliwadhamini kuwa ni watu halisi. Wengine waliingia kwa neno la mwanachama.",
  'council.v.verifiedOfMembers.one': "Waliothibitishwa: {k} kati ya mwanachama {m} kura ilipoanza. Watu wanaowajua waliwadhamini kuwa ni watu halisi.",
  'council.v.verifiedOfMembers.other': "Waliothibitishwa: {k} kati ya wanachama {m} kura ilipoanza. Watu wanaowajua waliwadhamini kuwa ni watu halisi.",
  'council.v.binds': 'Hayamfungi mtu yeyote. Ahadi pia hazimfungi mtu.',
  'council.v.voteFixed': "Kura inafungwa {date}. Kisha matokeo yanaonekana hapa yenyewe.",
  'council.v.voteFixedPast': "Kura ilifungwa {date}. Matokeo yanaonekana hapa yenyewe.",
  'council.v.voteAfterCount': "Kura zikishahesabiwa, matokeo yanaonekana hapa yenyewe.",
  'council.v.resultByItself': "Hakuna cha kubonyeza: matokeo yanaonekana yenyewe kura zikishahesabiwa.",
  'council.v.closedHere': 'Upigaji kura umefungwa. Matokeo yanaonekana hapa.',
  'council.v.countingTitle': 'Upigaji kura umefungwa',
  'council.v.counting': "Masanduku ya kura yanafungua kura. Matokeo yataonekana hapa yenyewe, hakuna anayehitaji kuyachapisha.",
  'council.v.createByHand': "Wewe au mwandishi mwenza mnafungua suluhisho na kuanzisha kura. Kura ikifungwa, matokeo yanaonekana yenyewe.",
  'council.v.uncounted': 'Masanduku ya kura hayakufungua kura kwa wakati, kwa hivyo kura hii haina matokeo.',
  // The close and what could not be read or counted (29 Dec 2026).
  'council.v.unread': 'Kura za upigaji kura huu hazikuweza kusomwa kwa sasa. Hilo halisemi chochote kuhusu matokeo. Ukurasa unajaribu tena wenyewe.',
  'council.v.resultUnread': 'Matokeo hayakupakia. Ukurasa unajaribu tena wenyewe.',
  'council.v.unusable': 'Hii ilikuwa kura ya siri ambayo programu hii haiwezi kuifungua, kwa hivyo haiwezi kuonyesha matokeo hapa.',
  'council.v.endedKept': 'Upigaji kura ulifungwa {date}, kwa wakati uliopangwa.',
  'council.v.countedSome': 'Kura zilizohesabiwa: {counted} kati ya {cast}. Matokeo yanategemea hizo pekee.',
  'council.v.countedUnopened': 'Kura ambazo hazikufunguliwa kwa wakati: {n}.',
  'council.v.countedSpoiled': 'Kura ambazo hazikuweza kusomwa, kwa hivyo hazihesabiwi: {n}.',
  'council.v.quoteCounted': 'kura {counted} kati ya {cast} zimehesabiwa',
  'council.v.shareCounted': 'Kura zilizohesabiwa: {counted} kati ya {cast}.',
  'council.v.homeClosed': 'Upigaji kura kuhusu “{title}” umefungwa.',
  'council.v.setUpWaits': 'Kura ya siri ilichaguliwa, na mwandishi bado hajamaliza kuiandaa. Hakuna anayeweza kupiga kura kabla ya hapo.',
  'council.v.neverSetUp': 'Kura ya siri haikuandaliwa kamwe, kwa hivyo hakuna kura iliyopigwa.',
  'council.v.setUpAgain': 'Mwandishi bado anaweza kuiandaa, kwa muda mpya wa kufunga.',
  'council.v.setUpHere': 'Maliza kuandaa kura ya siri, kwenye kadi iliyo hapa chini.',
};

export default sw;
