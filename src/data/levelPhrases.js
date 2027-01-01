/** Phrases de /niveau, selon l'avancée vers le prochain niveau. {A} : le membre, {a:masculin|féminin}, {N} : prochain niveau. */
const ANGLES = ['une ascension en montagne', 'une entrée remarquée en soirée', 'un trésor presque trouvé', 'un feu qui prend doucement', 'une danse qui s\'accélère', 'un tapis rouge', 'une réputation qui grandit', 'un bon vin qui se bonifie', 'une partie de cartes bien menée', 'un voyage de nuit', 'un secret que tout le monde devine', 'un grand spectacle'];
module.exports = {
  ANGLES,
  start: [
    '{A} vient d\'entamer un nouveau chapitre. Le niveau {N} n\'a qu\'à bien se tenir.',
    'Nouveau palier, compteur presque à zéro : {A} repart à l\'aventure.',
    '{A} s\'échauffe tranquillement avant de viser le niveau {N}.',
    'Le voyage vers le niveau {N} commence à peine, et {A} a déjà pris la meilleure place.',
    '{A} pose la première pierre du niveau {N}. Le reste suivra, un message après l\'autre.',
    'Tout frais, {a:tout motivé|toute motivée} : {A} démarre la montée vers le niveau {N}.'
  ],
  middle: [
    '{A} avance à bon rythme, et le niveau {N} commence à se voir au loin.',
    'Ni au début, ni à la fin : {A} est pile là où tout devient intéressant.',
    '{A} a trouvé son allure de croisière. Prochain arrêt : niveau {N}.',
    'Encore quelques bavardages et {A} fera parler {a:de lui|d\'elle}.',
    '{A} grimpe sans se presser, avec le sourire et beaucoup de messages.',
    'À mi-chemin, {A} refuse la pause et réclame plus de conversations.'
  ],
  near: [
    '{A} touche presque le niveau {N} du bout des doigts.',
    'Le niveau {N} entend déjà {A} arriver dans le couloir.',
    'Plus que quelques messages, et {A} pourra frimer.',
    'Attention, {A} est sur le point de passer au niveau {N} !',
    '{A} est si près du but que le niveau {N} a déjà mis la table.',
    'Dernière ligne droite pour {A}. Quelqu\'un a prévu les confettis ?'
  ]
};
