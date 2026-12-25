// Council plan, December 2026, Swahili: keys `council.a.*` (who can vote, and how far a
// result reaches). Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  // Who can vote in a community.
  'council.a.ruleMembers': "Nani anaweza kupiga kura hapa: kila mwanachama aliyepo kura inapoanza.",
  'council.a.ruleOpen': "Nani anaweza kupiga kura hapa: wanachama waliothibitishwa. Yeyote anaweza kujiunga na jumuiya hii, kwa hiyo kura inahitaji watu ambao wengine wamewathibitisha.",
  'council.a.ruleEarlier': "Masuala yaliyoanzishwa kabla ya {date} yanabaki na kanuni ya awali: wanachama waliothibitishwa pekee.",
  'council.a.membersToday.one': "Mwanachama {n} leo.",
  'council.a.membersToday.other': "Wanachama {n} leo.",
  'council.a.verifiedToday.one': "Waliothibitishwa: {k} kati ya mwanachama {n}.",
  'council.a.verifiedToday.other': "Waliothibitishwa: {k} kati ya wanachama {n}.",
  // Starting a vote.
  'council.a.startWho.one': "Nani anaweza kupiga kura: mtu {v} aliye mwanachama wa {community} sasa. Watakaojiunga baadaye wanaweza kupiga kura katika kura ijayo.",
  'council.a.startWho.other': "Nani anaweza kupiga kura: watu {v} walio wanachama wa {community} sasa. Watakaojiunga baadaye wanaweza kupiga kura katika kura ijayo.",
  'council.a.startRecent.one': "Aliyejiunga katika siku 7 zilizopita: {k}.",
  'council.a.startRecent.other': "Waliojiunga katika siku 7 zilizopita: {k}.",
  'council.a.notChecked': "Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.startUnread': "Hatukuweza kusoma kama {community} ni ya wanachama pekee, kwa hiyo kura haiwezi kuanza bado. Jaribu tena.",
  'council.a.noPaper.one': "Mtu {p} kati ya {v} wanaoweza kupiga kura bado hana karatasi ya kura, kwa hiyo hangeweza kupiga kura katika kura ya siri. Mwombe afungue {community} mara moja kabla hujaanza.",
  'council.a.noPaper.other': "Watu {p} kati ya {v} wanaoweza kupiga kura bado hawana karatasi ya kura, kwa hiyo hawangeweza kupiga kura katika kura ya siri. Waombe wafungue {community} mara moja kabla hujaanza.",
  // On the ballot.
  'council.a.ballotMembers.one': "Nani anaweza kupiga kura: mtu {v} aliyekuwa mwanachama wa {community} kura hii ilipoanza. Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.ballotMembers.other': "Nani anaweza kupiga kura: watu {v} waliokuwa wanachama wa {community} kura hii ilipoanza. Mwanachama alimruhusu kila mmoja wao kuingia. Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.ballotPapers': "Nani anaweza kupiga kura: {r} kati ya watu {v} waliokuwa wanachama wa {community} kura hii ilipoanza, wale wenye karatasi ya kura. Mwanachama alimruhusu kila mmoja wao kuingia. Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.ballotVerified': "Nani anaweza kupiga kura: wanachama waliothibitishwa wa {community}.",
  'council.a.joinedLate': "Ulijiunga baada ya kura hii kuanza, kwa hiyo huwezi kupiga kura. Unaweza kupiga kura katika kura ijayo.",
  'council.a.votersUnread': "Kifaa hiki hakikuweza kusoma orodha ya wapiga kura, kwa hiyo hakionyeshi karatasi ya kura wala matokeo. Jaribu tena.",
  'council.a.notOnList.one': "Kura {n} ilitoka kwa mtu ambaye hakuweza kupiga kura. Haihesabiwi.",
  'council.a.notOnList.other': "Kura {n} zilitoka kwa watu ambao hawakuweza kupiga kura. Hazihesabiwi.",
  // The result.
  'council.a.resultHeading': "Matokeo",
  'council.a.boxMandateHeading': "Wapiga kura wamechagua suluhisho",
  'council.a.chosenHeading': "Wapiga kura walichochagua",
  'council.a.howHeading': "Jinsi kura ilivyokwenda",
  'council.a.readRecord': "Soma jinsi kura ilivyokwenda",
  'council.a.earlyNote': "Gloki ni programu. Global Democracy Initiative ni timu ya wanaojitolea inayoitengeneza, mradi wa Young World Federalists. Hili ni toleo la awali. Programu haijafanyiwa ukaguzi.",
  'council.a.votedMembers.one': "Waliopiga kura katika {community}: {n} kati ya mwanachama {v} aliyeweza kupiga kura.",
  'council.a.votedMembers.other': "Waliopiga kura katika {community}: {n} kati ya wanachama {v} walioweza kupiga kura.",
  'council.a.votedVerified.one': "Waliopiga kura katika {community}: {n} kati ya mwanachama {v} aliyethibitishwa aliyeweza kupiga kura.",
  'council.a.votedVerified.other': "Waliopiga kura katika {community}: {n} kati ya wanachama {v} waliothibitishwa walioweza kupiga kura.",
  'council.a.votedUnrecorded.one': "Mtu {n} alipiga kura katika {community}.",
  'council.a.votedUnrecorded.other': "Watu {n} walipiga kura katika {community}.",
  'council.a.auditMembers.one': "Kura pekee iliyohesabiwa ilitoka kwa mtu aliye kwenye orodha ya wapiga kura.",
  'council.a.auditMembers.other': "Kura zote {n} zilizohesabiwa zilitoka kwa watu walio kwenye orodha ya wapiga kura.",
  // How far the result reaches.
  'council.a.reachHeading': "Matokeo haya yanafika wapi",
  'council.a.reachWhoVerified.one': "Nani aliweza kupiga kura: mwanachama {v} aliyethibitishwa wa {community}.",
  'council.a.reachWhoVerified.other': "Nani aliweza kupiga kura: wanachama {v} waliothibitishwa wa {community}.",
  'council.a.reachWhoMembers.one': "Nani aliweza kupiga kura: mtu {v} aliyekuwa mwanachama wa {community} kura ilipoanza. Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.reachWhoMembers.other': "Nani aliweza kupiga kura: watu {v} waliokuwa wanachama wa {community} kura ilipoanza. Mwanachama alimruhusu kila mmoja wao kuingia. Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.reachWhoPapers': "Nani aliweza kupiga kura: {v} kati ya watu {m} waliokuwa wanachama wa {community} kura ilipoanza, wale waliokuwa na karatasi ya kura. Mwanachama alimruhusu kila mmoja wao kuingia. Gloki haijahakiki kwamba kila akaunti ni mtu tofauti.",
  'council.a.reachWhoUnknown': "Nani aliweza kupiga kura: haikurekodiwa.",
  'council.a.reachVoted': "Waliopiga kura: {n}.",
  'council.a.reachOpen': "Kura ya wazi: yeyote anayeweza kusoma suala hili anaweza kuona nani alipigia nini kura.",
  'council.a.reachSecret': "Kura ya siri: karatasi za kura hazina jina.",
  'council.a.reachRecent.one': "Kati ya walioweza kupiga kura, mtu {k} alijiunga katika siku 7 kabla ya kura kuanza.",
  'council.a.reachRecent.other': "Kati ya walioweza kupiga kura, watu {k} walijiunga katika siku 7 kabla ya kura kuanza.",
  'council.a.reachRecentListed.one': "Kati ya watu {m} waliokuwa wanachama kura ilipoanza, mtu {k} alikuwa amejiunga katika siku 7 zilizotangulia.",
  'council.a.reachRecentListed.other': "Kati ya watu {m} waliokuwa wanachama kura ilipoanza, watu {k} walikuwa wamejiunga katika siku 7 zilizotangulia.",
  'council.a.reachAudit': "Haijakaguliwa: hakuna mtu wa nje ya mradi aliyekagua programu hii.",
  'council.a.reachBinding': "Si ya lazima: yanazungumza kwa niaba ya watu waliopiga kura.",
  // How to quote it.
  'council.a.quoteOpen': "Kunukuu matokeo haya: {community}, {title}, {date}, kura ya wazi, waliopiga kura {n} kati ya {v}, hayajakaguliwa, si ya lazima. {link}",
  'council.a.quoteSecret': "Kunukuu matokeo haya: {community}, {title}, {date}, kura ya siri, waliopiga kura {n} kati ya {v}, hayajakaguliwa, si ya lazima. {link}",
  'council.a.quoteOpenNoTotal': "Kunukuu matokeo haya: {community}, {title}, {date}, kura ya wazi, waliopiga kura {n}, hayajakaguliwa, si ya lazima. {link}",
  'council.a.quoteSecretNoTotal': "Kunukuu matokeo haya: {community}, {title}, {date}, kura ya siri, waliopiga kura {n}, hayajakaguliwa, si ya lazima. {link}",
  'council.a.quoteOpenNoDate': "Kunukuu matokeo haya: {community}, {title}, kura ya wazi, waliopiga kura {n}, hayajakaguliwa, si ya lazima. {link}",
  'council.a.quoteSecretNoDate': "Kunukuu matokeo haya: {community}, {title}, kura ya siri, waliopiga kura {n}, hayajakaguliwa, si ya lazima. {link}",
  'council.a.joinedOlder': "Sasa unaweza kusoma na kuandika hapa. Ili kupiga kura kwenye masuala yaliyoanzishwa hapa kabla ya {date}, unahitaji pia kuthibitishwa: watu wanaokufahamu wanakudhamini.",
};

export default sw;
