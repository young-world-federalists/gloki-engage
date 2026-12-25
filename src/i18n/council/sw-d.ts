// Council plan, December 2026, Swahili: keys `council.d.*`. Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'council.d.invite.open': "Jiunge na {name} kwenye Gloki. Fungua kiungo hiki na ubonyeze Jiunge:",
  'council.d.invite.openUnnamed': "Jiunge na jumuiya yangu kwenye Gloki. Fungua kiungo hiki na ubonyeze Jiunge:",
  'council.d.invite.aCommunity': "jumuiya",
  'council.d.invite.key': "{by} anakualika ujiunge na {name} kwenye Gloki. Fungua kiungo na ubonyeze Jiunge. Kiungo hiki ni chako peke yako na kinafanya kazi kwa siku {n}.",
  'council.d.invite.keyNoName': "Umealikwa ujiunge na {name} kwenye Gloki. Fungua kiungo na ubonyeze Jiunge. Kiungo hiki ni chako peke yako na kinafanya kazi kwa siku {n}.",
  'council.d.vouch.message': "Nimethibitishwa kwenye Gloki. Kama tunajuana na unataka nithibitishe kuwa wewe ni mtu halisi, fungua kiungo hiki uniombe:",
  'council.d.issue.share': "“{title}” ni suala katika {community} kwenye Gloki. Lisome hapa:",
  'council.d.issue.shareMo': "Kuna suala katika {community} kwenye Gloki. Wanachama wanaweza kulisoma hapa:",
  'council.d.issue.copied': "Ujumbe wenye kiungo umenakiliwa.",
  'council.d.result.copied': "Ujumbe wenye kiungo umenakiliwa.",
  'council.d.result.aCommunity': "Jumuiya moja",
  'council.d.result.votedOn': "{community} ilipiga kura kuhusu “{title}”.",
  'council.d.result.winner': "Mioyo mingi zaidi: “{winner}”.",
  'council.d.result.noWinner': "Hakuna suluhisho lililoshinda.",
  'council.d.result.turnout.one': "Mtu {n} kati ya {v} walioweza kupiga kura alipiga kura.",
  'council.d.result.turnout.other': "Watu {n} kati ya {v} walioweza kupiga kura walipiga kura.",
  'council.d.result.people.one': "Mtu {n} alipiga kura.",
  'council.d.result.people.other': "Watu {n} walipiga kura.",
  'council.d.result.noteOpen': "Kura ya wazi, haijakaguliwa, haifungi mtu.",
  'council.d.result.noteSecret': "Kura ya siri, haijakaguliwa, haifungi mtu.",
  'council.d.result.note': "Haijakaguliwa, haifungi mtu.",
  'council.d.result.finished': "{community} imemaliza kupiga kura kwenye Gloki.",
  'council.d.result.membersRead': "Wanachama wanaweza kusoma matokeo hapa:",
};

export default sw;
