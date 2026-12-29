// Issue pathway, French: keys `pathway.share.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.share.moved': "Le sujet « {title} » dans {community} est passé à l'étape {stage}.",
  'pathway.share.movedMo': "Un sujet dans {community} est passé à l'étape {stage}.",
  'pathway.share.what.discussion': "Ajoutez les causes que vous voyez.",
  'pathway.share.what.proposals': "Ajoutez des solutions et soutenez celles que vous voulez.",
  'pathway.share.what.vote': "Donnez des cœurs aux solutions que vous voulez.",
  'pathway.share.what.mandate': "Voyez le résultat.",
  'pathway.share.closes': "Le vote se termine le {date}.",
  'pathway.share.plannedClose': "Fin prévue le {date}.",
  'pathway.share.remindMover': "Bonjour {first}, le sujet « {title} » sur Gloki semble prêt à passer à l'étape {next} : {status}.",
  'pathway.share.remindMoverMo': "Bonjour {first}, un sujet sur Gloki semble prêt à passer à l'étape {next} : {status}.",
  'pathway.share.onlyYou': "Vous êtes la seule personne qui peut le faire passer à l'étape suivante : {link}",
  'pathway.share.youToo': "Vous faites partie des personnes qui peuvent le faire passer à l'étape suivante : {link}",
  'pathway.share.ready.seconded.one': "soutenu par {up} membre sur {n}",
  'pathway.share.ready.seconded.other': "soutenu par {up} des {n} membres",
  'pathway.share.ready.planPassed': "le {date} était la date prévue",
  'pathway.share.ready.votingClosed': "le vote s'est terminé le {date}",
  'pathway.share.ready.allVoted': "toutes les personnes qui peuvent voter ont voté",
  'pathway.share.remind.discussion': "Ajoutez une cause au sujet « {title} » dans {community}.",
  'pathway.share.remindMo.discussion': "Ajoutez une cause à un sujet dans {community}.",
  'pathway.share.remind.proposals': "Ajoutez ou soutenez une solution pour le sujet « {title} » dans {community}.",
  'pathway.share.remindMo.proposals': "Ajoutez ou soutenez une solution pour un sujet dans {community}.",
  'pathway.share.remind.vote': "Votez sur « {title} » dans {community}.",
  'pathway.share.remindMo.vote': "Votez sur un sujet dans {community}.",
  'pathway.share.voted.one': "{n} sur {v} a voté pour l'instant.",
  'pathway.share.voted.other': "{n} sur {v} ont voté pour l'instant.",
  'pathway.share.askBackers': "J'ai ajouté une solution au sujet « {title} » dans {community}. Pour être sur le bulletin de vote, elle doit être soutenue par une autre personne que moi.",
  'pathway.share.askBackersMo': "J'ai ajouté une solution à un sujet dans {community}. Pour être sur le bulletin de vote, elle doit être soutenue par une autre personne que moi.",
  'pathway.share.askSeconders.one': "Le sujet « {title} » dans {community} doit encore être soutenu par {n} membre pour passer à l'étape suivante. Partagez-vous ce problème ?",
  'pathway.share.askSeconders.other': "Le sujet « {title} » dans {community} doit encore être soutenu par {n} membres pour passer à l'étape suivante. Partagez-vous ce problème ?",
  'pathway.share.askSecondersMo.one': "Un sujet dans {community} doit encore être soutenu par {n} membre pour passer à l'étape suivante. Partagez-vous ce problème ?",
  'pathway.share.askSecondersMo.other': "Un sujet dans {community} doit encore être soutenu par {n} membres pour passer à l'étape suivante. Partagez-vous ce problème ?",
  'pathway.share.outside': "Ce message part sur WhatsApp, en dehors de Gloki.",
  'pathway.share.noSending': "Gloki n'envoie aucun message lui-même.",
};

export default fr;
