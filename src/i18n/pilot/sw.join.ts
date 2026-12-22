// Pilot round, Swahili: keys `pilot.join.*`. Owner: W4.
// English is the inline default at each `t('pilot.join.…', '…')` call. One entry
// per line, as in src/i18n/sw.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pilot.join.step.write': "Andika rasimu ya azimio, au utie saini moja",
  'pilot.join.step.writeBy': "Jiunge na uandike kabla ya {when}",
  'pilot.join.step.vote': "Pigia kura rasimu",
  'pilot.join.step.voteBy': "Upigaji kura unafungwa {when}",
  'pilot.join.step.result': "Tazameni matokeo pamoja",
  'pilot.join.step.resultAt': "Yatatangazwa upigaji kura ukifungwa",
  'pilot.join.inApp.title': "Fungua ukurasa huu katika Chrome au Safari",
  'pilot.join.inApp.body': "Uko ndani ya kivinjari cha programu ya gumzo, ambako kuingia kwa ufunguo wa kuingia (passkey) mara nyingi hushindikana. Nakili kiungo, kisha ukibandike katika Chrome au Safari.",
  'pilot.join.inApp.link': "Kiungo chako cha mwaliko",
  'pilot.join.title': "{name} anakualika",
  'pilot.join.titleUnnamed': "Umealikwa",
  'pilot.join.lead': "kuamua hili pamoja na {community}:",
  'pilot.join.leadUnnamed': "kuamua hili pamoja:",
  'pilot.join.leadNoQuestion': "kuandika na kuchagua azimio pamoja.",
  'pilot.join.ended.title': "Upigaji kura wa raundi hii umefungwa",
  'pilot.join.ended.body': "Mwombe aliyekualika kiungo cha matokeo.",
  'pilot.join.late.title': "Muda wa kujiunga umepita",
  'pilot.join.late.body': "Wanaojiunga sasa hawawezi kupiga kura katika raundi hii. Muulize aliyekualika kabla ya kuendelea.",
  'pilot.join.device': "Utapiga kura kwa kifaa hiki na kivinjari hiki, kwa hiyo jiunge kwa kifaa na kivinjari utakavyotumia kupiga kura.",
  'pilot.join.goAnyway': "Jiunge hapa hata hivyo",
  'pilot.join.go': "Jiunge na raundi",
  'pilot.join.failed.title': "Bado hujaingia",
  'pilot.join.leave': "Achana na mwaliko huu",
  'pilot.join.joining.title': "Tunakuingiza",
  'pilot.join.joining.slow': "Bado inaendelea. Inaweza kuchukua dakika moja, tafadhali acha ukurasa huu wazi.",
  'pilot.join.joining.body': "Unajiunga, na karatasi yako ya kura inaandaliwa…",
  'pilot.join.waiting.title': "Hatua moja imebaki: mwanachama akuruhusu kuingia",
  'pilot.join.waiting.send': "Tuma kiungo hiki kwa {name}, au kwenye kikundi chenu cha gumzo. Mwanachama yeyote anaweza kukifungua na kukuruhusu uingie.",
  'pilot.join.waiting.sendUnnamed': "Tuma kiungo hiki kwa aliyekualika, au kwenye kikundi chenu cha gumzo. Mwanachama yeyote anaweza kukifungua na kukuruhusu uingie.",
  'pilot.join.waiting.link': "Kiungo chako cha ombi",
  'pilot.join.waiting.missed': "Ukaguzi wa mwisho haukupata jibu. Ukurasa huu utajaribu tena wenyewe.",
  'pilot.join.waiting.checking': "Ukurasa huu unaendelea kuangalia. Unaweza kuuacha wazi na kurudi baadaye.",
  'pilot.join.waiting.now': "Nimeruhusiwa, angalia sasa",
  'pilot.join.arrived.title': "Umeingia",
  'pilot.join.arrived.body': "Hawa ndio utakaoamua nao.",
  'pilot.join.arrived.go': "Nenda kwenye raundi",
  'pilot.join.broken.body': "Sehemu yake haipo, jambo linalotokea kiungo kinaponakiliwa au kutumwa tena. Mwombe aliyekualika kiungo kipya, kisha ukiguse.",
  'pilot.join.profile': "Inatafuta wasifu wako…",
};

export default sw;
