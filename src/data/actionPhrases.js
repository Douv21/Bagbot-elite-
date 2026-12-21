/**
 * Banque de phrases des actions.
 *
 * Une phrase = [ambiance] + [geste propre à l'action] + [réaction].
 * Balises : {A} = auteur, {T} = cible, {a:masculin|féminin} et {t:masculin|féminin} = accords.
 *
 * Pour chaque action :
 *   theme : résumé donné à l'IA
 *   ton   : jeu d'ambiances et de réactions utilisé
 *   base  : gestes de l'action
 *   hot   : gestes ajoutés quand une action « tout public » est lancée dans un salon NSFW
 */

const AMBIANCES = {
  cru: [
    '',
    'Sans aucune pudeur,',
    'Le souffle déjà court,',
    'Complètement nu{a:|e},',
    'Sans perdre une seconde,',
    'Affamé{a:|e},',
    'Dans les draps froissés,',
    'Contre le mur du couloir,',
    'Sans {t:le|la} quitter des yeux,',
    'La porte à peine refermée,',
    'Excité{a:|e} comme jamais,',
    'Les vêtements déjà par terre,',
    'Avec un sourire vicieux,',
    'Incapable d\'attendre plus longtemps,'
  ],
  doux: [
    '', 'Sans un mot,', 'Avec un sourire tendre,', 'Au milieu du salon,', 'Comme si le temps s\'arrêtait,',
    'Sur un coup de cœur,', 'Profitant d\'un moment de calme,', 'Mine de rien,', 'Avec toute la douceur du monde,',
    'Devant tout le monde et sans rougir,', 'Parce que la journée a été longue,', 'Sur la pointe des pieds,'
  ],
  jeu: [
    '', 'Sans prévenir,', 'Avec un sourire en coin,', 'Pris{a:|e} d\'une idée soudaine,', 'Au pire moment possible,',
    'Sous les regards amusés du salon,', 'Après trois secondes de réflexion,', 'Avec un aplomb remarquable,',
    'Convaincu{a:|e} que c\'est une excellente idée,', 'Roulement de tambour :', 'L\'air parfaitement innocent,',
    'Sans la moindre once de remords,'
  ],
  torride: [
    '', 'Lumière tamisée, porte verrouillée :', 'Le souffle déjà court,', 'Sans quitter ses yeux un seul instant,',
    'Au creux de la nuit,', 'Entre deux baisers volés,', 'Dans la chaleur des draps froissés,', 'Les joues en feu,',
    'Après avoir fait durer l\'attente,', 'Contre le mur du couloir,', 'Quand la musique devient plus lente,',
    'À la lueur d\'une seule bougie,', 'Incapable de résister plus longtemps,', 'Une main déjà perdue dans ses cheveux,',
    'Dans un silence chargé d\'électricité,', 'D\'un sourire qui ne promet rien de sage,'
  ],
  domination: [
    '', 'D\'une voix basse et posée,', 'Sans élever le ton,', 'Un sourcil levé,', 'Prenant tout son temps,',
    'Dans un silence où chaque seconde compte,', 'Le regard planté dans le sien,', 'Avec un calme redoutable,',
    'Un sourire dangereux aux lèvres,', 'Installé{a:|e} comme sur un trône,', 'Une fois la porte refermée,',
    'D\'un claquement de doigts,', 'Après l\'avoir longuement détaillé{t:|e} du regard,', 'Les règles étant posées et acceptées,'
  ]
};

const REACTIONS = {
  cru: [
    '{T} gémit sans aucune retenue.',
    '{T} en redemande, {t:la queue raide|la chatte trempée}.',
    '{T} jouit en criant le prénom de {A}.',
    'Les draps sont bons pour la machine.',
    '« Plus fort », supplie {T}.',
    '{T} tremble de partout, au bord de jouir.',
    '{T} ne retient plus ses gémissements.',
    '{T} se cambre et en réclame encore.',
    'Les voisins ont tout entendu, et {T} s\'en fiche.',
    '{T} en a les jambes qui tremblent.',
    '{t:Sa queue palpite|Sa chatte se contracte} : {T} est à deux doigts de jouir.',
    '« Continue, je vais jouir », halète {T}.',
    '{T} est {t:au bord de l\'explosion|trempée jusqu\'aux cuisses}.',
    '{T} perd complètement la tête.'
  ],
  doux: [
    '{T} en a le cœur qui fond.', 'Le sourire de {T} en dit long.', 'Difficile de faire plus tendre.',
    '{T} n\'a aucune envie que ça s\'arrête.', 'Tout le salon trouve ça adorable.', '{T} ferme les yeux et savoure.',
    'Et la journée devient tout de suite meilleure.', '{T} en oublie ses soucis.', 'Voilà qui valait bien un détour par ici.',
    '{T} rougit, juste un peu.', 'Aucun mot n\'est nécessaire.', '{T} garde ça précieusement en mémoire.'
  ],
  jeu: [
    '{T} prépare déjà sa vengeance.', '{T} hésite entre rire et porter plainte.', 'Le salon retient son souffle.',
    'La revanche s\'annonce mémorable.', '{T} ne l\'avait clairement pas vu venir.', 'Le jury accorde un 9 sur 10.',
    '{T} fait semblant d\'être {t:outré|outrée}, sans convaincre personne.', 'Des témoins ont tout vu.',
    '{T} éclate de rire.', 'Match nul, balle au centre.', '{T} réclame un nouveau round.', 'La dignité de chacun s\'en remettra. Peut-être.'
  ],
  torride: [
    '{T} en perd le fil de ses pensées.', 'Un frisson remonte tout le long du dos de {T}.', '{T} se mord la lèvre et en redemande.',
    'Le souffle de {T} s\'emballe aussitôt.', '{T} s\'agrippe aux draps, {t:vaincu|vaincue} et {t:ravi|ravie}.',
    'Les voisins ont probablement tout entendu.', '« Encore », souffle {T} à son oreille.', '{T} ne répond plus que par des soupirs.',
    'La température vient de prendre dix degrés.', '{T} l\'attire plus près, sans la moindre hésitation.',
    'Le reste de la nuit s\'annonce très court en sommeil.', '{T} chuchote son prénom comme une supplique.',
    'Les jambes de {T} ne répondent plus de rien.', '{T} se cambre et s\'abandonne complètement.',
    'Plus personne ne pense à regarder l\'heure.', 'Et le regard de {T} réclame déjà la suite.'
  ],
  domination: [
    '{T} obéit, le cœur battant.', '{T} baisse les yeux, un sourire au coin des lèvres.', '« Bien », murmure {A}, et {T} frissonne.',
    '{T} n\'aurait échangé sa place pour rien au monde.', 'Le souffle de {T} se suspend, dans l\'attente de la suite.',
    '{T} en rougit jusqu\'aux oreilles, et adore ça.', 'La nuit de {T} vient de changer de propriétaire.',
    '{T} teste les limites, juste pour voir.', 'Un seul regard suffit : {T} a parfaitement compris.',
    '{T} se tient bien sage. Pour l\'instant.', '{T} en tremble d\'impatience.', 'Et {T} murmure un « oui » à peine audible.',
    '{T} se laisse faire, délicieusement docile.', 'La récompense attendra, et {T} le sait.'
  ]
};

const ACTIONS = {
  // ─── Actions réservées aux salons NSFW ─────────────────────────────────────
  '69': { ton: 'cru', theme: '69 : sexe oral réciproque, tête-bêche', base: [
    '{A} et {T} se mettent tête-bêche, chacun la bouche sur le sexe de l\'autre.',
    '{A} {t:suce la queue|lèche la chatte} de {T} pendant que {T} {a:lui suce la queue|lui lèche la chatte} en retour.',
    '{A} grimpe sur {T} en 69 : bouches pleines, gémissements étouffés.',
    '{A} et {T} se dévorent tête-bêche, à qui fera jouir l\'autre en premier.',
    '{A} {t:avale la bite|dévore la chatte} de {T}, qui {a:pompe sa queue|lèche sa chatte} avec la même faim.' ] },
  attrape: { ton: 'torride', theme: 'saisir la personne et la plaquer contre soi', base: [
    '{A} attrape {T} par la taille et supprime la distance qui les séparait.',
    '{A} saisit {T} par le poignet et l\'attire tout contre son corps.',
    '{A} rattrape {T} au vol et referme ses bras comme un piège très agréable.',
    '{A} agrippe {T} par le col et l\'amène à un souffle de ses lèvres.',
    '{A} coince {T} entre ses bras et le mur, sans laisser la moindre issue.',
    '{A} empoigne les hanches de {T} et les ramène fermement contre les siennes.' ] },
  batailleoreiller: { ton: 'torride', theme: 'bataille d\'oreillers qui dérape en corps à corps sur le lit', base: [
    '{A} désarme {T} d\'un coup d\'oreiller et finit à califourchon sur {t:lui|elle}.',
    '{A} déclenche une bataille d\'oreillers où {T} perd d\'abord son équilibre, puis son t-shirt.',
    '{A} fait voler les plumes, puis cloue {T} au matelas pour réclamer sa victoire.',
    '{A} abandonne son oreiller en plein combat : le corps à corps avec {T} est bien plus intéressant.',
    '{A} vise, tire, et tombe avec {T} dans un enchevêtrement de draps et de rires essoufflés.' ] },
  biffle: { ton: 'cru', theme: 'biffle : donner un coup de bite sur le visage de l\'autre', base: [
    '{A} sort {a:sa queue|son gode-ceinture} et en colle une claque sur la joue de {T}.',
    '{A} tapote le visage de {T} avec {a:sa bite dure|son gode-ceinture}, un sourire vicieux aux lèvres.',
    '{A} gifle {T} avec {a:sa queue|son gode-ceinture} avant de {a:la|le} lui glisser entre les lèvres.',
    '{A} frotte {a:sa bite|son gode-ceinture} contre les lèvres de {T}, puis lui en met une petite claque.' ] },
  branler: { ton: 'cru', theme: 'branler la bite ou masturber la chatte de l\'autre avec la main', base: [
    '{A} empoigne {t:la queue|la chatte} de {T} et {t:la branle|la masse} sans ralentir.',
    '{A} glisse la main dans le {t:boxer|string} de {T} et {t:lui branle la bite|lui caresse la chatte} jusqu\'à {t:le|la} faire gémir.',
    '{A} {t:fait coulisser sa main sur la bite dure|fait tourner ses doigts sur le clito} de {T}, de plus en plus vite.',
    '{A} {t:branle|masturbe} {T} sans {t:le|la} quitter des yeux, {t:sa queue palpitant dans sa main|sa chatte trempée sous ses doigts}.',
    '{A} crache dans sa main et {t:branle la queue|caresse la chatte} de {T} avec une lenteur cruelle.',
    '{A} {t:branle la bite|frotte la chatte} de {T} et ralentit chaque fois qu\'{t:il|elle} est sur le point de jouir.' ] },
  collier: { ton: 'domination', theme: 'passer un collier au cou, symbole d\'appartenance consentie', base: [
    '{A} referme un collier de cuir autour du cou de {T} et vérifie qu\'un doigt passe encore dessous.',
    '{A} fait cliqueter la boucle du collier sur la nuque de {T}.',
    '{A} attache un collier à {T}, puis tire doucement sur l\'anneau pour l\'amener à ses lèvres.',
    '{A} présente le collier, et {T} relève ses cheveux pour offrir sa nuque.',
    '{A} choisit pour {T} un collier assorti à son regard, et à ses intentions.' ] },
  deshabiller: { ton: 'torride', theme: 'retirer les vêtements lentement, pièce par pièce', base: [
    '{A} défait un à un les boutons de {T}, en embrassant chaque centimètre découvert.',
    '{A} fait glisser les vêtements de {T} au sol, sans se presser le moins du monde.',
    '{A} descend une fermeture éclair avec une lenteur qui rend {T} complètement {t:fou|folle}.',
    '{A} retire le dernier rempart de tissu de {T} du bout des dents.',
    '{A} sème les vêtements de {T} de la porte d\'entrée jusqu\'au lit.',
    '{A} déballe {T} comme un cadeau attendu depuis des mois.' ] },
  doigter: { ton: 'cru', theme: 'doigter la chatte ou le cul de l\'autre', base: [
    '{A} enfonce deux doigts dans {t:le cul|la chatte trempée} de {T} et cherche l\'endroit qui {t:le|la} fait craquer.',
    '{A} écarte les cuisses de {T} et {t:lui doigte le cul|lui doigte la chatte} lentement, puis plus fort.',
    '{A} va et vient avec ses doigts en {T}, le pouce sur {t:sa bite|son clito}.',
    '{A} {t:masse la prostate|fouille la chatte} de {T} du bout des doigts jusqu\'à {t:le|la} faire gémir.',
    '{A} glisse un doigt, puis deux, dans {t:le cul|la chatte} de {T}, sans {t:le|la} quitter des yeux.' ] },
  fuck: { ton: 'cru', theme: 'baiser l\'autre, rapport sexuel avec pénétration', base: [
    '{A} baise {T} sans retenue, jusqu\'à faire trembler la tête de lit.',
    '{A} plaque {T} contre le mur et {t:le|la} baise sans attendre.',
    '{A} {a:pilonne|chevauche} {T} à un rythme qui {t:le|la} laisse à bout de souffle.',
    '{A} met {T} à quatre pattes et {t:le|la} prend en levrette, une main sur ses hanches.',
    '{A} renverse {T} sur la table et {t:le|la} baise sans se soucier du bruit.',
    '{A} {a:enfonce sa queue en|frotte sa chatte contre} {T}, de plus en plus fort.',
    '{A} écarte les jambes de {T} et {t:le|la} baise à fond, peau contre peau.' ] },
  lecher: { ton: 'cru', theme: 'lécher la bite, la chatte ou le cul de l\'autre', base: [
    '{A} descend entre les cuisses de {T} et {t:lui lèche les couilles et la bite|lui lèche la chatte} à grands coups de langue.',
    '{A} fait tourner sa langue sur {t:le gland|le clito} de {T}, sans s\'arrêter.',
    '{A} lèche {T} du cou jusqu\'{t:à la bite|à la chatte}, sans rien oublier.',
    '{A} écarte les fesses de {T} et lui lèche le cul, lentement.',
    '{A} passe la langue sur {t:la queue|la chatte} de {T}, de bas en haut, encore et encore.' ] },
  mordre: { ton: 'torride', theme: 'morsure sensuelle, dans le cou ou sur la lèvre', base: [
    '{A} plante doucement ses dents dans le cou de {T} et y laisse une signature.',
    '{A} mordille le lobe de l\'oreille de {T} en y glissant une promesse indécente.',
    '{A} attrape la lèvre inférieure de {T} entre ses dents et tire, juste assez.',
    '{A} mord l\'épaule de {T} pour étouffer un gémissement.',
    '{A} marque la hanche de {T} d\'une morsure qui se verra encore demain.',
    '{A} croque la nuque de {T} avec l\'appétit de quelqu\'un qui a trop attendu.' ] },
  mouiller: { ton: 'cru', theme: 'exciter l\'autre jusqu\'à le faire bander ou mouiller', base: [
    '{A} chauffe {T} jusqu\'à ce que {t:sa queue soit raide comme jamais|sa chatte soit trempée}.',
    '{A} frotte l\'entrejambe de {T} à travers le tissu jusqu\'à {t:le sentir bander|la sentir mouiller}.',
    '{A} murmure trois mots crus à l\'oreille de {T}, et {t:sa bite se dresse aussitôt|sa culotte est déjà trempée}.',
    '{A} excite {T} jusqu\'à ce que {t:son boxer soit tendu à craquer|son string soit trempé}.' ] },
  ordonner: { ton: 'domination', theme: 'donner un ordre sensuel dans un jeu de pouvoir consenti', base: [
    '{A} ordonne à {T} de s\'approcher, lentement, et de ne parler que si on l\'y invite.',
    '{A} désigne le sol du doigt, et {T} comprend sans explication.',
    '{A} exige de {T} un baiser, et précise exactement où.',
    '{A} dicte à {T} ce qu\'il faut retirer, et dans quel ordre.',
    '{A} commande à {T} de garder les mains dans le dos, quoi qu\'il arrive.',
    '{A} interdit à {T} de détourner les yeux, puis rend la consigne très difficile à respecter.' ] },
  orgasme: { ton: 'cru', theme: 'faire jouir l\'autre', base: [
    '{A} fait jouir {T} si fort qu\'{t:il|elle} en crie.',
    '{A} accélère et {T} jouit, {t:la queue secouée de spasmes|la chatte contractée de plaisir}.',
    '{A} amène {T} au bord de l\'orgasme trois fois avant de {t:le|la} laisser enfin jouir.',
    '{A} ne s\'arrête que lorsque {T} jouit en tremblant de partout.',
    '{A} {t:branle|lèche} {T} jusqu\'à {t:le faire gicler|la faire jouir} en hurlant.' ] },
  orgie: { ton: 'torride', theme: 'soirée libertine à plusieurs entre adultes', base: [
    '{A} ouvre les portes d\'une soirée très privée et tend à {T} un masque de velours.',
    '{A} entraîne {T} dans une pièce où plus personne ne sait à qui appartient quelle main.',
    '{A} glisse à {T} une invitation : tenue facultative, imagination exigée.',
    '{A} prend {T} par la main et plonge dans une mêlée de soupirs et de peaux brûlantes.',
    '{A} propose à {T} un jeu à plusieurs dont les règles s\'inventent en route.' ] },
  punir: { ton: 'domination', theme: 'punition coquine dans un jeu de pouvoir consenti', base: [
    '{A} allonge {T} en travers de ses genoux et commence à compter à voix haute.',
    '{A} énumère les fautes de {T}, et attribue à chacune une sanction délicieuse.',
    '{A} attache les poignets de {T} avec sa propre cravate, en guise d\'avertissement.',
    '{A} condamne {T} à rester immobile pendant que ses mains, elles, ne le sont pas.',
    '{A} prive {T} de ce qu\'{t:il|elle} désire le plus, et savoure chaque protestation.',
    '{A} rappelle à {T} que l\'insolence se paie, et toujours avec intérêts.' ] },
  sodo: { ton: 'cru', theme: 'sodomie, prendre l\'autre par le cul', base: [
    '{A} écarte les fesses de {T} et {a:lui enfonce sa queue dans le cul|lui glisse un gode dans le cul}, lentement.',
    '{A} cambre {T} sur le lit et {t:le|la} sodomise, d\'abord doucement, puis à fond.',
    '{A} murmure « détends-toi » à l\'oreille de {T} avant de lui prendre le cul.',
    '{A} {a:encule|prend par derrière} {T}, une main fermement agrippée à ses cheveux.',
    '{A} lubrifie le cul de {T} et l\'encule sans {t:le|la} lâcher des yeux dans le miroir.' ] },
  spank: { ton: 'domination', theme: 'fessée coquine et claquante', base: [
    '{A} fait claquer sa paume sur les fesses de {T}, et l\'écho fait le tour de la pièce.',
    '{A} laisse sur {T} l\'empreinte bien nette de ses cinq doigts.',
    '{A} administre à {T} une fessée, puis caresse aussitôt l\'endroit qui chauffe.',
    '{A} retrousse le tissu et fait rosir {T} d\'une main très sûre d\'elle.',
    '{A} donne une claque, puis marque une pause : {T} ne sait jamais quand tombera la suivante.',
    '{A} demande à {T} de compter, et fait exprès de {t:le|la} faire recommencer à zéro.' ] },
  sucer: { ton: 'cru', theme: 'sucer la bite (fellation) ou lécher la chatte (cunnilingus) de l\'autre', base: [
    '{A} s\'agenouille devant {T} et {t:lui prend la bite au fond de la gorge|lui dévore la chatte à pleine bouche}.',
    '{A} {t:suce la queue|lèche la chatte} de {T} avec gourmandise, en levant les yeux vers {t:lui|elle}.',
    '{A} fait glisser ses lèvres {t:le long de la bite|sur la chatte} de {T}, sans se presser.',
    '{A} {t:avale la queue|aspire le clito} de {T} jusqu\'à {t:le|la} faire trembler.',
    '{A} {t:pompe la bite|lèche la chatte} de {T} jusqu\'à ce qu\'{t:il|elle} ne puisse plus parler.',
    '{A} écarte les cuisses de {T} et {t:lui suce le gland|lui lèche le clito} à petits coups de langue.' ] },
  tirercheveux: { ton: 'domination', theme: 'empoigner les cheveux pour guider et dominer', base: [
    '{A} enroule les cheveux de {T} autour de son poing et lui renverse la tête en arrière.',
    '{A} tire les cheveux de {T} juste assez pour dégager son cou, et s\'y perdre.',
    '{A} empoigne la crinière de {T} et dirige la suite des opérations.',
    '{A} glisse ses doigts dans les cheveux de {T}, puis referme la main d\'un coup sec.',
    '{A} attire {T} à ses lèvres par les cheveux, sans demander l\'heure.' ] },
  touche: { ton: 'cru', theme: 'peloter l\'autre, toucher sa bite, sa chatte, ses fesses', base: [
    '{A} glisse une main dans le pantalon de {T} et empoigne {t:sa queue|sa chatte}.',
    '{A} pelote les fesses de {T}, puis passe la main devant, sur {t:sa bite|sa chatte}.',
    '{A} frôle l\'entrejambe de {T} et sent {t:sa queue durcir|sa chatte mouiller} sous ses doigts.',
    '{A} caresse {t:les couilles|les seins} de {T}, puis descend beaucoup plus bas.' ] },
  tromper: { ton: 'torride', theme: 'liaison secrète et interdite', base: [
    '{A} retrouve {T} dans une chambre d\'hôtel réservée sous un faux nom.',
    '{A} efface ses messages, enfile son manteau et file rejoindre {T}.',
    '{A} cède à {T} dans une cage d\'escalier, à deux étages du scandale.',
    '{A} jure que c\'est la dernière fois avec {T}. Comme la semaine dernière.',
    '{A} vole à {T} un baiser interdit, puis tout ce qui vient après.',
    '{A} échange avec {T} un regard de trop, et le secret prend une tournure très physique.' ] },
  vin: { ton: 'torride', theme: 'verre de vin partagé qui fait tomber les inhibitions', base: [
    '{A} sert à {T} un rouge corsé, et boit la première gorgée directement à ses lèvres.',
    '{A} renverse une goutte de vin sur la clavicule de {T}, puis s\'excuse avec la langue.',
    '{A} trinque avec {T}, et la bouteille se vide aussi vite que les boutons s\'ouvrent.',
    '{A} fait deviner le cépage à {T}, les yeux bandés, avec un gage à chaque erreur.',
    '{A} partage un grand cru avec {T}, sur un canapé soudain beaucoup trop petit.' ] },

  // ─── Actions tout public (version « hot » en salon NSFW) ───────────────────
  agenouiller: { ton: 'doux', theme: 's\'agenouiller devant quelqu\'un avec dévotion', base: [
    '{A} pose un genou à terre devant {T}, comme dans les plus beaux romans.',
    '{A} s\'agenouille et tend la main à {T} avec une révérence impeccable.',
    '{A} se met à genoux devant {T} et déclare son admiration éternelle.',
    '{A} s\'incline aux pieds de {T}, façon chevalerie d\'un autre siècle.' ], hotTon: 'torride', hot: [
    '{A} glisse à genoux entre les jambes de {T} et relève lentement les yeux.',
    '{A} s\'agenouille devant {T}, les mains sagement posées sur ses cuisses, puis beaucoup moins sagement.',
    '{A} tombe à genoux, embrasse la hanche de {T} et attend ses instructions.' ] },
  calin: { ton: 'doux', theme: 'gros câlin chaleureux', base: [
    '{A} enveloppe {T} dans un câlin format couverture polaire.',
    '{A} serre {T} assez fort pour recoller tous les morceaux.',
    '{A} ouvre grand les bras, et {T} s\'y installe comme à la maison.',
    '{A} offre à {T} un câlin sans limite de durée.',
    '{A} pose son menton sur l\'épaule de {T} et refuse de lâcher prise.' ], hotTon: 'torride', hot: [
    '{A} enlace {T} par derrière et laisse ses lèvres trouver sa nuque.',
    '{A} serre {T} peau contre peau, et le câlin oublie vite d\'être sage.',
    '{A} se blottit contre {T}, et ses mains prennent des libertés sous le tissu.' ] },
  caresser: { ton: 'doux', theme: 'caresses lentes et légères', base: [
    '{A} caresse la joue de {T} du revers de la main.',
    '{A} passe une main légère dans les cheveux de {T}.',
    '{A} dessine de petits cercles sur le dos de la main de {T}.',
    '{A} effleure l\'épaule de {T} avec une infinie délicatesse.' ], hotTon: 'torride', hot: [
    '{A} suit la courbe des reins de {T} du plat de la main, puis continue sa route.',
    '{A} fait courir ses ongles le long du dos nu de {T}.',
    '{A} caresse {T} partout où la peau frissonne, et surtout là où elle frissonne le plus.',
    '{A} laisse ses paumes chaudes remonter les cuisses de {T}, sans la moindre hâte.' ] },
  chatouiller: { ton: 'jeu', theme: 'séance de chatouilles', base: [
    '{A} repère le point faible de {T} et lance l\'offensive chatouilles.',
    '{A} chatouille {T} jusqu\'à obtenir une reddition sans condition.',
    '{A} attaque les côtes de {T} avec dix doigts et zéro pitié.',
    '{A} transforme {T} en fou rire ambulant.' ], hotTon: 'torride', hot: [
    '{A} chatouille {T} avec une plume, en descendant toujours un peu plus bas.',
    '{A} immobilise {T} sur le lit, et les chatouilles se changent en caresses très précises.',
    '{A} cherche du bout de la langue l\'endroit où {T} est le plus chatouilleu{t:x|se}.' ] },
  cuisiner: { ton: 'doux', theme: 'préparer un bon repas pour quelqu\'un', base: [
    '{A} noue son tablier et prépare à {T} un festin digne d\'une étoile.',
    '{A} mijote le plat préféré de {T}, avec double ration de dessert.',
    '{A} fait sauter des crêpes pour {T}, et n\'en rate presque aucune.',
    '{A} dresse une assiette si jolie que {T} n\'ose plus y toucher.' ], hotTon: 'torride', hot: [
    '{A} cuisine pour {T} en tablier, et uniquement en tablier.',
    '{A} fait goûter la chantilly à {T}, directement sur sa peau.',
    '{A} assoit {T} sur le plan de travail : le plat principal peut brûler.' ] },
  danser: { ton: 'doux', theme: 'danse à deux', base: [
    '{A} invite {T} à danser et {t:le|la} fait tournoyer sur la piste.',
    '{A} glisse une main dans celle de {T} et improvise un slow.',
    '{A} entraîne {T} dans une chorégraphie que personne n\'avait répétée.',
    '{A} fait valser {T} entre les meubles du salon.' ], hotTon: 'torride', hot: [
    '{A} danse collé-serré avec {T}, une cuisse glissée entre les siennes.',
    '{A} ondule contre {T} au rythme des basses, et la piste entière disparaît.',
    '{A} offre à {T} une danse privée où toucher est vivement encouragé.' ] },
  dormir: { ton: 'doux', theme: 's\'endormir ensemble', base: [
    '{A} se glisse sous la couette et garde une place bien chaude pour {T}.',
    '{A} s\'endort sur l\'épaule de {T} avant la fin du film.',
    '{A} vole la moitié de la couverture à {T}, puis s\'excuse en se blottissant.',
    '{A} souhaite bonne nuit à {T} et s\'endort en lui tenant la main.' ], hotTon: 'torride', hot: [
    '{A} rejoint {T} au lit sans pyjama, et le sommeil attendra.',
    '{A} se cale en cuillère contre {T}, puis bouge les hanches, très innocemment.',
    '{A} promet à {T} de dormir. Une promesse que ses mains n\'ont pas signée.' ] },
  douche: { ton: 'jeu', theme: 'histoire de douche partagée', base: [
    '{A} vole toute l\'eau chaude de {T} et chante faux sous la douche.',
    '{A} asperge {T} avec le pommeau de douche.',
    '{A} coiffe {T} d\'une magnifique couronne de mousse.',
    '{A} glisse un canard en plastique dans la salle de bain de {T}.' ], hotTon: 'torride', hot: [
    '{A} rejoint {T} sous l\'eau brûlante et propose de lui savonner le dos, pour commencer.',
    '{A} plaque {T} contre le carrelage humide tandis que la vapeur efface le reste du monde.',
    '{A} suit des lèvres une goutte d\'eau qui descend le long de {T}.',
    '{A} fait mousser le savon sur {T}, en insistant longuement sur certaines zones.' ] },
  embrasser: { ton: 'doux', theme: 'baiser', base: [
    '{A} dépose un baiser léger sur les lèvres de {T}.',
    '{A} embrasse {T} sur le front, longuement.',
    '{A} vole un baiser à {T} et s\'enfuit en riant.',
    '{A} prend le visage de {T} entre ses mains et l\'embrasse comme au cinéma.' ], hotTon: 'torride', hot: [
    '{A} embrasse {T} à en perdre le souffle, une main refermée sur sa nuque.',
    '{A} commence par les lèvres de {T}, puis son cou, puis bien plus bas.',
    '{A} donne à {T} un baiser si profond que les vêtements deviennent superflus.' ] },
  flirter: { ton: 'jeu', theme: 'drague et sous-entendus', base: [
    '{A} sort à {T} sa meilleure phrase d\'accroche, préparée depuis trois jours.',
    '{A} lance à {T} un clin d\'œil digne d\'un film des années cinquante.',
    '{A} complimente {T} avec une assurance franchement suspecte.',
    '{A} demande son numéro à {T}, « pour une enquête très sérieuse ».' ], hotTon: 'torride', hot: [
    '{A} décrit à l\'oreille de {T}, dans le détail, le programme de la nuit.',
    '{A} déshabille {T} du regard, sans même faire semblant de le cacher.',
    '{A} fait du pied à {T} sous la table, et monte bien au-delà du genou.' ] },
  gifle: { ton: 'jeu', theme: 'gifle théâtrale et comique', base: [
    '{A} administre à {T} une gifle de feuilleton télévisé, ralenti compris.',
    '{A} retire son gant et soufflette {T} pour laver son honneur.',
    '{A} gifle {T} avec un poisson fraîchement pêché.',
    '{A} remet les idées de {T} en place d\'un revers très théâtral.',
    '{A} donne à {T} une gifle si dramatique qu\'un violon se met à jouer.' ] },
  laisse: { ton: 'jeu', theme: 'mettre une laisse, jeu de complicité', base: [
    '{A} passe une laisse à {T} pour être sûr{a:|e} de ne pas {t:le|la} perdre au supermarché.',
    '{A} sort promener {T} et salue poliment les voisins.',
    '{A} attache une laisse à {T}, qui file aussitôt dans l\'autre sens.',
    '{A} choisit pour {T} une laisse à paillettes.' ], hotTon: 'domination', hot: [
    '{A} enroule la laisse autour de sa main et ramène {T} à ses pieds.',
    '{A} attache la laisse au collier de {T} et {t:le|la} guide jusqu\'à la chambre.',
    '{A} tire sur la laisse d\'un coup sec, et {T} se retrouve à portée de lèvres.' ] },
  lit: { ton: 'doux', theme: 'aller au lit avec quelqu\'un', base: [
    '{A} borde {T} et lui raconte une histoire.',
    '{A} saute sur le lit avec {T} comme deux enfants un dimanche matin.',
    '{A} construit avec {T} une forteresse de couvertures.',
    '{A} réserve à {T} le meilleur côté du lit.' ], hotTon: 'torride', hot: [
    '{A} fait basculer {T} sur le matelas et {t:le|la} rejoint d\'un mouvement félin.',
    '{A} teste avec {T} la solidité du sommier, latte après latte.',
    '{A} attire {T} sous les draps, et la couette raconte la suite en ombres chinoises.' ] },
  masser: { ton: 'doux', theme: 'massage relaxant', base: [
    '{A} dénoue une par une les tensions dans les épaules de {T}.',
    '{A} masse la nuque de {T} jusqu\'à ce que le stress rende les armes.',
    '{A} offre à {T} un massage qui mériterait un pourboire.',
    '{A} chasse la fatigue du dos de {T}, un muscle à la fois.' ], hotTon: 'torride', hot: [
    '{A} fait couler l\'huile tiède au creux des reins de {T}, et ses mains suivent la pente.',
    '{A} masse {T} de la nuque aux cuisses, en oubliant volontairement de s\'arrêter là.',
    '{A} propose à {T} un massage complet, et prend le mot « complet » très au sérieux.' ] },
  oups: { ton: 'jeu', theme: 'maladresse, volontaire ou non', base: [
    '{A} renverse son verre sur {T} et accuse le chat.',
    '{A} trébuche et se rattrape à {T}, qui n\'avait rien demandé.',
    '{A} envoie à {T} un message destiné à quelqu\'un d\'autre.',
    '{A} appuie sur le mauvais bouton, et c\'est {T} qui en paie le prix.' ], hotTon: 'torride', hot: [
    '{A} « trébuche » et atterrit, quel hasard, à califourchon sur {T}.',
    '{A} laisse tomber sa serviette devant {T}. Oups.',
    '{A} se trompe de chambre, de lit, et finalement pas de personne : c\'est {T}.' ] },
  patpat: { ton: 'doux', theme: 'petites tapes mignonnes sur la tête', base: [
    '{A} tapote la tête de {T} avec une tendresse homologuée.',
    '{A} distribue à {T} trois pat-pats réglementaires et un bonus.',
    '{A} ébouriffe doucement les cheveux de {T}.',
    '{A} félicite {T} d\'un pat-pat très officiel.',
    '{A} pose une main sur la tête de {T} et tapote : niveau de mignonnerie critique.' ] },
  reanimer: { ton: 'jeu', theme: 'réanimation théâtrale', base: [
    '{A} réanime {T} à grands coups de café serré.',
    '{A} crie « on ne me quitte pas ! » et secoue {T} comme dans une série médicale.',
    '{A} ramène {T} à la vie avec une part de pizza sous le nez.',
    '{A} charge le défibrillateur imaginaire et sauve {T} in extremis.' ], hotTon: 'torride', hot: [
    '{A} pratique sur {T} un bouche-à-bouche qui n\'a plus rien de médical.',
    '{A} vérifie le pouls de {T} avec ses lèvres, à plusieurs endroits.',
    '{A} ranime {T} d\'un baiser brûlant, et son cœur repart beaucoup trop vite.' ] },
  reconforter: { ton: 'doux', theme: 'consoler quelqu\'un', base: [
    '{A} s\'assoit près de {T} et l\'écoute sans l\'interrompre.',
    '{A} apporte à {T} un plaid, un chocolat chaud et beaucoup d\'attention.',
    '{A} rappelle à {T} toutes les raisons d\'être fi{t:er|ère}.',
    '{A} prête son épaule à {T} pour aussi longtemps qu\'il le faudra.' ], hotTon: 'torride', hot: [
    '{A} console {T} de baisers lents, du front jusqu\'aux épaules nues.',
    '{A} garde {T} contre sa peau et lui fait oublier sa journée, caresse après caresse.',
    '{A} propose à {T} un réconfort sans paroles, et sans vêtements.' ] },
  reveiller: { ton: 'jeu', theme: 'réveiller quelqu\'un', base: [
    '{A} ouvre les rideaux d\'un coup sec et réveille {T} en fanfare.',
    '{A} réveille {T} avec l\'odeur du café et des croissants chauds.',
    '{A} saute sur le lit de {T} en annonçant qu\'il est déjà midi.',
    '{A} remplace le réveil de {T} par sa propre voix. Sans filtre.' ], hotTon: 'torride', hot: [
    '{A} réveille {T} de baisers qui descendent sous la couette.',
    '{A} glisse une main chaude sur le ventre de {T}, bien avant la sonnerie du réveil.',
    '{A} chuchote à {T} un bonjour que ses hanches traduisent aussitôt.' ] },
  rose: { ton: 'doux', theme: 'offrir une rose', base: [
    '{A} tend à {T} une rose encore perlée de rosée. 🌹',
    '{A} cache une rose dans son dos, puis l\'offre à {T} en rougissant. 🌹',
    '{A} glisse une rose à l\'oreille de {T}. 🌹',
    '{A} dépose une rose et un mot doux devant la porte de {T}. 🌹' ], hotTon: 'torride', hot: [
    '{A} promène une rose sur la peau nue de {T}, pétale après pétale. 🌹',
    '{A} tient la rose entre ses dents et invite {T} à venir la chercher. 🌹',
    '{A} couvre le lit de pétales, puis y allonge {T}. 🌹' ] },
  seduire: { ton: 'jeu', theme: 'opération séduction', base: [
    '{A} déploie tout son charme et vise {T} en plein cœur.',
    '{A} récite un poème à {T}, avec un genou à terre et une rime bancale.',
    '{A} active son regard de velours en direction de {T}.',
    '{A} offre à {T} son plus beau sourire, celui des grandes occasions.' ], hotTon: 'torride', hot: [
    '{A} défait un bouton de trop en fixant {T}, et attend.',
    '{A} s\'approche de {T}, assez près pour que leurs souffles se mélangent.',
    '{A} laisse à {T} la clé de sa chambre, et une heure précise.' ] }
};

// Formules qui supposent un public : jamais utilisées en message privé
const PUBLIC_ONLY = /salon|témoin|tout le monde|jury|scandale|par ici/i;

// Actions lancées sans cible : une phrase au hasard, accordée à la personne
const SOLO = {
  '69': ['{A} tente un 69 en solo. L\'anatomie dit non.', '{A} cherche partenaire pour un chiffre qui se joue à deux.'],
  agenouiller: ['{A} s\'agenouille devant son miroir, et se trouve très convaincant{a:|e}.', '{A} pose un genou à terre, au cas où quelqu\'un passerait.'],
  attrape: ['{A} referme les bras sur du vide, avec beaucoup de conviction.', '{A} s\'attrape par les épaules et ne se lâche plus.'],
  batailleoreiller: ['{A} déclare la guerre à son oreiller, et perd.', '{A} se retrouve seul{a:|e} au milieu des plumes, essoufflé{a:|e} et {a:victorieux|victorieuse}.'],
  biffle: ['{A} répète son geste dans le vide, avec un sérieux inquiétant.', '{A} dégaine, regarde à gauche, à droite... personne. Dommage.'],
  branler: ['{A} ferme la porte et se masturbe en pensant à quelqu\'un.', '{A} se caresse le sexe, lentement, les yeux fermés.'],
  calin: ['{A} se serre dans ses propres bras, et ça fait du bien.', '{A} enlace son coussin préféré, qui ne se plaint pas.'],
  caresser: ['{A} laisse ses doigts courir sur sa propre peau, les yeux fermés.', '{A} se caresse la nuque en pensant à quelqu\'un.'],
  chatouiller: ['{A} tente de se chatouiller. La science avait prévenu.', '{A} se fait rire {a:tout seul|toute seule}, sans même se toucher.'],
  collier: ['{A} attache un collier à son propre cou et admire le résultat.', '{A} fait cliqueter la boucle de son collier, en attendant qu\'on tire dessus.'],
  cuisiner: ['{A} se mijote un festin pour une personne, et en reprend deux fois.', '{A} cuisine en chantant, {a:seul|seule} aux commandes.'],
  danser: ['{A} danse {a:seul|seule} au milieu de la pièce, sans la moindre retenue.', '{A} ondule des hanches devant son miroir.'],
  deshabiller: ['{A} fait tomber ses vêtements un à un, pour le seul plaisir du miroir.', '{A} se déshabille lentement, comme si on {a:le|la} regardait.'],
  doigter: ['{A} glisse une main entre ses cuisses et laisse son imagination faire le reste.', '{A} explore son propre plaisir du bout des doigts.'],
  dormir: ['{A} s\'endort en étoile de mer, {a:seul maître|seule maîtresse} du lit.', '{A} se glisse sous la couette avec ses rêves les moins sages.'],
  douche: ['{A} prend une douche brûlante, et prend surtout son temps.', '{A} chante sous la douche, sans pitié pour les voisins.'],
  embrasser: ['{A} embrasse son miroir, qui ne dit pas non.', '{A} s\'entraîne sur le dos de sa main. Technique prometteuse.'],
  flirter: ['{A} se lance un clin d\'œil dans la glace, et rougit.', '{A} répète ses meilleures phrases d\'accroche devant le miroir.'],
  fuck: ['{A} a une envie folle, et personne sous la main. Enfin, presque.', '{A} se débrouille {a:seul|seule}, et ne s\'en sort pas si mal.'],
  gifle: ['{A} se met une petite gifle pour se réveiller.', '{A} se remet les idées en place, {a:tout seul|toute seule}.'],
  laisse: ['{A} tient sa propre laisse et ne sait plus très bien qui promène qui.', '{A} enroule une laisse autour de son poignet, en attendant preneur.'],
  lecher: ['{A} essaie de se lécher le coude. Encore raté.', '{A} se lèche les lèvres, avec une idée derrière la tête.'],
  lit: ['{A} s\'étale en diagonale sur un lit beaucoup trop grand.', '{A} tapote la place vide à côté, au cas où.'],
  masser: ['{A} se masse les épaules en rêvant d\'une deuxième paire de mains.', '{A} dénoue ses propres tensions, une par une.'],
  mordre: ['{A} se mord la lèvre, et ce n\'est pas de faim.', '{A} se mord la langue. Aïe.'],
  mouiller: ['{A} pense à quelque chose de précis, et son corps répond aussitôt.', '{A} fait monter la température, {a:tout seul|toute seule}.'],
  ordonner: ['{A} se donne un ordre, hésite, puis désobéit.', '{A} répète sa voix d\'autorité devant la glace.'],
  orgasme: ['{A} se fait jouir {a:seul|seule}, en étouffant un gémissement.', '{A} étouffe un gémissement dans son oreiller.'],
  orgie: ['{A} dresse la liste des invités. Pour l\'instant : {A}.', '{A} rêve d\'une nuit où l\'on ne compte plus les mains.'],
  oups: ['{A} trébuche sur rien du tout.', '{A} appuie sur le mauvais bouton. Oups.'],
  patpat: ['{A} se tapote la tête : bon travail aujourd\'hui.', '{A} s\'accorde trois pat-pats bien mérités.'],
  punir: ['{A} se prive de dessert, puis change d\'avis.', '{A} se met au coin {a:tout seul|toute seule}, avec un petit sourire.'],
  reanimer: ['{A} se réanime au triple expresso.', '{A} se fait un bouche-à-bouche imaginaire. Pouls stable.'],
  reconforter: ['{A} se prépare un chocolat chaud et se dit que ça ira.', '{A} s\'enroule dans un plaid avec sa série doudou.'],
  reveiller: ['{A} se réveille en sursaut, trois minutes avant le réveil.', '{A} émerge de la couette, {a:décoiffé|décoiffée} et magnifique.'],
  rose: ['{A} s\'offre une rose, parce qu\'on n\'est jamais mieux servi. 🌹', '{A} effeuille une rose : un peu, beaucoup, passionnément. 🌹'],
  seduire: ['{A} se trouve irrésistible, et le miroir confirme.', '{A} peaufine son regard de velours pour la prochaine occasion.'],
  sodo: ['{A} médite sur les limites de la souplesse humaine.', '{A} ouvre un tiroir secret et choisit son jouet préféré.'],
  spank: ['{A} se claque la fesse devant le miroir. Joli rebond.', '{A} s\'administre une fessée, avec sursis.'],
  sucer: ['{A} suçote une glace d\'un air beaucoup trop appliqué.', '{A} manque de souplesse, mais pas d\'ambition.'],
  tirercheveux: ['{A} se passe la main dans les cheveux, et tire juste un peu.', '{A} s\'arrache les cheveux. Au sens figuré, promis.'],
  touche: ['{A} laisse ses mains voyager sous son t-shirt.', '{A} s\'effleure le cou en repensant à hier soir.'],
  tromper: ['{A} trompe son oreiller avec un traversin.', '{A} efface son historique, on ne sait jamais.'],
  vin: ['{A} se sert un verre et trinque à sa propre santé. 🍷', '{A} savoure un grand cru, {a:seul|seule} et sans partager. 🍷']
};

module.exports = { AMBIANCES, REACTIONS, ACTIONS, SOLO, PUBLIC_ONLY };
