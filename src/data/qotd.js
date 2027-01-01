/** Question du jour : ordres d'essai des IA, sujets à varier et questions de secours. */
const PROVIDERS = {
  'auto-gemini': ['gemini', 'groq', 'nvidia-super', 'nvidia-ultra'],
  'auto-groq': ['groq', 'gemini', 'nvidia-super', 'nvidia-ultra'],
  'auto-nvidia': ['nvidia-super', 'nvidia-ultra', 'groq', 'gemini'],
  'auto-nvidia-gemini': ['nvidia-super', 'nvidia-ultra', 'gemini', 'groq'],
  gemini: ['gemini', 'groq', 'nvidia-super', 'nvidia-ultra'],
  groq: ['groq', 'gemini', 'nvidia-super', 'nvidia-ultra'],
  'nvidia-super': ['nvidia-super', 'nvidia-ultra', 'gemini', 'groq'],
  'nvidia-ultra': ['nvidia-ultra', 'nvidia-super', 'gemini', 'groq']
};
const LABELS = [
  ['auto-gemini', 'Auto : Gemini, puis Groq, puis NVIDIA'], ['auto-groq', 'Auto : Groq, puis Gemini, puis NVIDIA'],
  ['auto-nvidia', 'Auto : NVIDIA, puis Groq, puis Gemini'], ['auto-nvidia-gemini', 'Auto : NVIDIA, puis Gemini, puis Groq'],
  ['nvidia-super', 'NVIDIA Nemotron 3.5 Super d\'abord'], ['nvidia-ultra', 'NVIDIA Nemotron 3 Ultra (le plus gros) d\'abord, puis Gemini']
];

const TOPICS = ['la musique', 'la cuisine', 'les voyages', 'le cinéma', 'les séries', 'les livres', 'les animaux', 'la nature', 'la mer', 'la montagne', 'les fêtes', 'l\'amitié', 'la famille', 'le travail', 'les vacances', 'le sport',
  'les jeux', 'la danse', 'l\'humour', 'les souvenirs', 'les rêves', 'les projets', 'la maison', 'le jardinage', 'le bricolage', 'les saisons', 'la pluie', 'la nuit', 'le matin', 'le dimanche', 'les cadeaux', 'les surprises', 'les traditions',
  'les marchés', 'le café', 'les desserts', 'les photos', 'les vêtements', 'les parfums', 'les vieux objets', 'les trajets en voiture', 'les concerts', 'les langues', 'les métiers', 'les petites manies', 'la chance', 'le courage', 'la patience', 'la curiosité', 'le silence'];

const BACKUP_QUESTIONS = [
  'Quel petit plaisir du quotidien te met toujours de bonne humeur ?', 'Si tu pouvais dîner avec une personne, vivante ou disparue, qui choisirais-tu ?', 'Quelle odeur te ramène directement en enfance ?', 'Quel talent aimerais-tu avoir du jour au lendemain ?',
  'Quel est le meilleur conseil qu\'on t\'ait donné ?', 'Plutôt lever de soleil ou coucher de soleil, et pourquoi ?', 'Quel film peux-tu revoir sans jamais te lasser ?', 'Quelle est la chose la plus drôle qui te soit arrivée au travail ?', 'Si tu partais demain, quelle serait ta destination ?',
  'Quel plat pourrais-tu manger toute ta vie ?', 'Quelle chanson te donne envie de danser à coup sûr ?', 'Qu\'as-tu appris sur toi cette année ?', 'Quel objet inutile refuses-tu de jeter ?', 'Quel métier rêvais-tu de faire enfant ?', 'Quelle est ta plus grande fierté ?',
  'Quel défaut trouves-tu attachant chez les autres ?', 'Quelle époque aurais-tu aimé vivre ?', 'Quel est ton meilleur souvenir de vacances ?', 'Plutôt soirée canapé ou soirée dehors ?', 'Quel mot ou quelle expression utilises-tu beaucoup trop ?', 'Qu\'est-ce qui te fait rire à tous les coups ?',
  'Quelle habitude aimerais-tu prendre ?', 'Quel cadeau t\'a le plus touché ?', 'Si tu avais une journée de plus par semaine, qu\'en ferais-tu ?', 'Quel est le plat que tu réussis le mieux ?', 'Quelle est la première chose que tu remarques chez quelqu\'un ?', 'Quel livre, film ou jeu conseillerais-tu à tout le monde ?',
  'Quelle peur as-tu réussi à dépasser ?', 'Quel serait le titre du film de ta vie ?', 'Qu\'est-ce qui te manque le plus de tes 20 ans ?'
];
// Quand les questions de secours sont épuisées : chaque tournure avec chaque sujet, soit 400 de plus
const TEMPLATES = ['Quand on te dit « {x} », à quoi penses-tu en premier ?', 'Quel souvenir te vient en tête avec ce thème : {x} ?', 'Si tu devais parler de ce sujet pendant une heure, {x}, par quoi commencerais-tu ?', 'Sur ce sujet, {x}, qu\'est-ce que les autres ne comprennent pas toujours chez toi ?',
  'Quelle anecdote peux-tu nous raconter sur ce thème : {x} ?', 'Qu\'est-ce qui a changé pour toi avec le temps sur ce sujet : {x} ?', 'Quel conseil donnerais-tu à quelqu\'un sur ce thème : {x} ?', 'Sur une échelle de 1 à 10, quelle place ce sujet a-t-il dans ta vie : {x} ?'];

module.exports = { PROVIDERS, LABELS, TOPICS, BACKUP_QUESTIONS, TEMPLATES };
