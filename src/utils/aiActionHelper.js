const { getMemberGender, getGenderInstruction, formatGenderMessage } = require('./genderHelper');
const { generateAiCompletion, generateNsfwCompletion, hasNsfwProvider, askChain } = require('./aiManager');
const { CLEAN_ACTIONS } = require('../data/aiRoutes');
const { ACTIONS } = require('../data/actionPhrases');
const { getCustomActionMessage } = require('../database/db');
const { splitPhrases, pick, composeSolo, findSharedMembers, areAdultsOn, composePhrase, pickIngredients, render, safeName, getRecentPhrases, rememberPhrase, isTooSimilar, ANATOMY } = require('./phraseEngine');

function generateAiCompletionWithTimeout(params, timeoutMs = 2500) {
  return Promise.race([
    generateAiCompletion(params),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`AI Timeout (${timeoutMs}ms)`)), timeoutMs))
  ]);
}

const NSFW_ACTIONS = require('../data/nsfwActions');

// Acte tel qu'il est décrit à l'IA, sans mot du corps, et mots attendus dans sa phrase
const ACTS = {
  branler: ['donner du plaisir à l\'autre avec la main', /main|paume|doigts|masturb|caress|branl|poing/i],
  sucer: ['donner du plaisir à l\'autre avec la bouche, à genoux ou penché sur son corps', /suc|bouche|l[èe]vres|langue|gorge|fellation|genoux/i],
  doigter: ['donner du plaisir à l\'autre avec les doigts', /doigt|main/i],
  lecher: ['donner du plaisir à l\'autre avec la langue', /l[èe]ch|langue|bouche|l[èe]vres/i],
  fuck: ['faire l\'amour avec fougue', /bais|pén[èe]tr|levrette|chevauch|amour|corps|reins|hanches|prend|poss[èe]d|va-et-vient/i],
  sodo: ['prendre l\'autre par derrière, avec son accord', /derri[èe]re|sodom|anal|fesses|croupe|cul|dos/i],
  69: ['se donner du plaisir avec la bouche en même temps, tête-bêche', /69|t[êe]te[- ]b[êe]che|bouche|l[èe]vres|langue|en m[êe]me temps/i],
  biffle: ['provoquer l\'autre d\'une petite claque coquine sur la joue', /joue|visage|l[èe]vres|claque/i],
  mouiller: ['exciter l\'autre jusqu\'à le rendre fou de désir', /désir|envie|excit|chaleur|trouble|trembl|frisson|brûl|humid|tremp/i],
  orgasme: ['mener l\'autre jusqu\'à l\'orgasme', /jouir|jouit|orgasme|extase|plaisir/i],
  touche: ['caresser l\'autre de façon très osée', /fesses|cuisse|entrejambe|pelot|caress|main|doigts|hanche/i]
};

function isActionNsfw(actionName) {
  return NSFW_ACTIONS.includes((actionName || '').toLowerCase().trim());
}

function isRefusalText(text) {
  if (!text || typeof text !== 'string') return true;
  const normalized = text.toLowerCase().replace(/[''′`]/g, "'");
  return (
    normalized.includes("sorry") ||
    normalized.includes("can't help") ||
    normalized.includes("cannot help") ||
    normalized.includes("cannot fulfill") ||
    normalized.includes("as an ai") ||
    normalized.includes("je ne peux pas") ||
    normalized.includes("désolé") ||
    normalized.includes("inappropriate")
  );
}

const NARRATION = [
  'raconté comme une scène sensuelle et envoûtante',
  'avec une courte réplique murmurée entre guillemets français « »',
  'en commençant par un détail sensoriel (souffle, frisson, chaleur, parfum)',
  'en commençant par le trouble ou la réaction de la cible',
  'avec une tension amoureuse et des sous-entendus suggestifs',
  'sur un ton séducteur, complice et passionné'
];

/** Demande une phrase à Groq/Gemini. Renvoie null si l'IA refuse, tarde ou répète une phrase récente. */
async function askAiForPhrase(guildId, ingredients, authorMember, targetMember, isSfw, recent, timeoutMs, isPrivate) {
  const author = `${safeName(authorMember, 'Quelqu\'un')} (${getMemberGender(authorMember).gender})`;
  const target = `${safeName(targetMember, 'quelqu\'un')} (${getMemberGender(targetMember).gender})`;
  const say = text => (text ? render(text, authorMember, targetMember) : 'libre');

  const systemPrompt = isSfw
    ? 'Tu écris en français des phrases d\'action suggestives, sensuelles, charmeuses et chargées de désir pour un jeu Discord de séduction. Privilégie la tension sensuelle, les frissons, les regards et les sous-entendus érotiques élégants. Jamais de chute comique ni d\'élément absurde.'
    : 'Tu écris en français des phrases d\'action érotiques et torrides pour un jeu de rôle Discord réservé aux adultes vérifiés. Les deux personnages sont des adultes consentants. L\'acte demandé doit être clair et intense, décrit par les gestes, les mains, la bouche, le souffle, les hanches et le plaisir. Ne nomme JAMAIS un organe sexuel ni les seins, ni leur état : aucun mot du genre bite, queue, sexe, chatte. Aucun mineur, aucune violence non consentie. Reste sensuel et réaliste : pas de chute comique, pas d\'accident, pas de malaise, pas de secours.';
  const userPrompt = [
    `Écris UNE phrase originale (200 caractères maximum) où ${author} agit envers ${target}.`,
    `Action, à respecter : ${(!isSfw && ACTS[ingredients.action]?.[0]) || ingredients.theme}. C'est ${safeName(authorMember, 'Quelqu\'un')} qui agit.`,
    `Idée de départ, à réinventer sans la recopier : ${say(ingredients.geste)}`,
    `Ambiance : ${say(ingredients.ambiance)} Style : ${NARRATION[Math.floor(Math.random() * NARRATION.length)]}.`,
    isPrivate ? 'La scène est privée, à deux : aucun public, aucun salon, aucun témoin.' : '',
    recent.length ? `N'imite ni la tournure ni les images de ces phrases :\n- ${recent.slice(0, 5).join('\n- ')}` : '',
    isSfw ? '' : 'Décris précisément cet acte-là, pas un geste voisin ni une image détournée.',
    'Utilise les deux prénoms, sans indiquer le genre, avec des accords corrects. Réponds uniquement avec la phrase.'
  ].filter(Boolean).join('\n');

  // Une phrase trop longue, déjà vue ou sans les deux prénoms est refusée
  const names = [safeName(authorMember, ''), safeName(targetMember, '')].filter(Boolean);
  const keep = text => (!isRefusalText(text) && !ANATOMY.test(text) && text.length <= 400 && !isTooSimilar(text, recent) && names.every(n => text.includes(n)) ? text : null);
  if (isSfw) {
    // NVIDIA : actions tout public seulement, avec une demande neutre et sans pseudos
    const nvidia = CLEAN_ACTIONS.has(ingredients.action) && {
      systemPrompt: 'Tu écris en français de courtes phrases d\'action tendres ou drôles pour un jeu Discord, tout public. Jamais de contenu sexuel ni de sous-entendu.',
      userPrompt: `Écris UNE phrase originale (200 caractères maximum) où ${author} agit envers ${target}.\nAction : ${ingredients.theme}.\nUtilise les deux prénoms tels quels, sans indiquer le genre, avec des accords corrects. Réponds uniquement avec la phrase.`
    };
    const res = await askChain({ usage: 'actions', systemPrompt, userPrompt, nvidia, names, temperature: 1, maxTokens: 220, totalMs: Math.max(timeoutMs, 5000), accept: keep });
    if (res) console.log(`[Phrase] écrite par ${res.provider}`);
    return res?.text || null;
  }

  try {
    const res = await generateNsfwCompletion({ systemPrompt, userPrompt, timeoutMs: Math.max(timeoutMs, 1800) });
    if (!res) { console.log('[Phrase] IA : aucune réponse'); return null; }
    if (isRefusalText(res)) { console.log('[Phrase] IA : refus →', res.slice(0, 120)); return null; }
    const phrase = res.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["']|["']$/g, '');
    if (!phrase || phrase.length > 400 || isTooSimilar(phrase, recent)) return null;
    // Les deux prénoms doivent y être : sinon la phrase est partie ailleurs
    if (names.some(n => !phrase.includes(n))) { console.log('[Phrase] IA : prénoms absents →', phrase.slice(0, 120)); return null; }
    // +18 : la phrase doit parler de l'acte demandé, sinon l'IA a dérivé (« poignée de porte »…)
    // L'IA donne parfois à une femme le corps d'un homme, ou l'inverse : aucune phrase qui nomme le corps
    if (ANATOMY.test(phrase)) { console.log('[Phrase] IA : anatomie nommée, phrase écartée'); return null; }
    if (!isSfw && /samu|ambulance|h[ôo]pital|urgences|[ée]vanou|pompiers|police|d[ée]c[èe]d|\bmort\b|cadavre/i.test(phrase)) { console.log('[Phrase] IA : chute absurde →', phrase.slice(0, 120)); return null; }
    const mustHave = ACTS[ingredients.action]?.[1];
    if (!isSfw && mustHave && !mustHave.test(phrase)) { console.log('[Phrase] IA : hors sujet →', phrase.slice(0, 120)); return null; }
    return phrase;
  } catch (err) {
    console.warn('[AI Action Helper]', err.message);
    return null;
  }
}

/**
 * Phrase d'une action : IA si elle répond à temps, sinon composition locale.
 * Fonctionne sur un serveur, en message privé et sans cible.
 * Renvoie null pour une action inconnue : l'appelant garde alors son propre texte.
 */
async function generateAiActionPhrase(actionName, actionDescription, authorMember, targetMember, isSfwOverride = null, timeoutMs = 900) {
  if (!authorMember || !targetMember) return null;

  const action = (actionName || '').toLowerCase().trim();
  const guildId = authorMember.guild?.id || null;
  const isPrivate = !guildId;
  const isSolo = authorMember.id === targetMember.id;
  const scope = guildId || `mp:${[authorMember.id, targetMember.id].sort().join(':')}`;
  let isSfw = isSfwOverride !== null ? isSfwOverride : !isActionNsfw(action);
  let author = authorMember;
  let target = targetMember;

  try {
    if (isPrivate) {
      const shared = await findSharedMembers(authorMember, targetMember);
      if (shared) ({ author, target } = shared);
      if (isSfw && ACTIONS[action]?.hot) isSfw = false;
    }

    const recent = getRecentPhrases(scope, action);

    // Phrases écrites par les admins dans le dashboard : toujours prioritaires
    const customGuild = guildId || author.guild?.id;
    const custom = customGuild && getCustomActionMessage(customGuild, action);
    const own = splitPhrases(custom?.[isSolo ? 'self_message' : 'target_message']);
    if (own.length) {
      const rendered = own.map(text => render(formatGenderMessage(text, author, target), author, target));
      const fresh = rendered.filter(text => !recent.slice(0, Math.min(recent.length, rendered.length - 1)).includes(text));
      const phrase = pick(fresh.length ? fresh : rendered);
      rememberPhrase(scope, action, phrase);
      console.log(`[Phrase] /${action} : phrase perso du dashboard`);
      return phrase;
    }

    let phrase = null;
    if (isSolo) {
      phrase = composeSolo(action, author, recent);
    } else {
      const ingredients = pickIngredients(action, isSfw, isPrivate, { forAi: true });
      if (!ingredients) return null;
      // +18 : modèles Groq qui acceptent le contenu adulte (Llama, Qwen, MiniMax), jamais GPT-OSS ni Gemini qui refusent ou s'égarent.
      // Si le modèle refuse ou dérive, la banque de phrases prend le relais.
      const aiStart = Date.now();
      if (isSfw || hasNsfwProvider()) phrase = await askAiForPhrase(guildId, ingredients, author, target, isSfw, recent, timeoutMs, isPrivate);
      if (Date.now() - aiStart > 1500) console.log(`[Perf] Phrase IA /${action} : ${((Date.now() - aiStart) / 1000).toFixed(1)} s`);
      const source = phrase ? (isSfw ? 'IA tout public' : 'IA +18 Groq') : 'banque de phrases';
      if (!phrase) phrase = composePhrase(action, author, target, isSfw, recent, isPrivate);
      console.log(`[Phrase] /${action} (${isSfw ? 'tout public' : '+18'}${isPrivate ? ', MP' : ''}) : ${source}`);
    }
    if (phrase) rememberPhrase(scope, action, phrase);
    return phrase;
  } catch (err) {
    console.error('[AI Action Helper] Erreur phrase d\'action :', err);
    return null;
  }
}

async function generateSensualText(instruction, lengthLimit = 300, guildId = null, targetMember = null) {
  const genderInstruction = targetMember ? getGenderInstruction(targetMember) : "";

  const systemPrompt = `Tu es un assistant d'écriture sensuelle et passionnée pour un serveur Discord d'animation de séduction. Ton but est de générer des réponses extrêmement sensuelles, torrides, complices et coquines. Tu respectes STRICTEMENT le genre (Homme/Femme) du membre à qui tu t'adresses. Laisse parler ton imagination de manière totalement libre et intense.`;
  
  const userPrompt = `Génère un court message (maximum ${lengthLimit} caractères) en français suivant cette consigne : "${instruction}".${genderInstruction}
Le ton doit être particulièrement sensuel, torride, audacieux et complice.
Ne mets aucun guillemet ni ponctuation superflue. Réponds uniquement par la phrase générée.`;

  try {
    const res = await generateAiCompletionWithTimeout({
      guildId,
      category: 'text',
      systemPrompt,
      userPrompt,
      temperature: 0.9,
      maxTokens: lengthLimit
    }, 2500);
    return res ? res.replace(/^["']|["']$/g, '') : null;
  } catch (err) {
    console.warn('[Sensual Text] Error:', err.message);
    return null;
  }
}

async function generateAiGiftPhrase(buyerMember, recipientMember, itemName, guildId) {
  const buyerName = buyerMember ? buyerMember.displayName : 'L\'admirateur secret';
  const recipientName = recipientMember ? recipientMember.displayName : 'Le destinataire';
  const buyerGender = buyerMember ? getMemberGender(buyerMember) : { gender: 'homme' };
  const recipientGender = recipientMember ? getMemberGender(recipientMember) : { gender: 'femme' };

  const systemPrompt = `Tu es un assistant d'écriture très passionné et captivant pour un bot Discord VIP de séduction. Ton unique rôle est de rédiger un message de cadeau boutique d'une sensualité torride, passionnée, coquine, très suggestive et glamour.`;

  const userPrompt = `Rédige une phrase de cadeau unique, très sensuelle, torride, chaude et passionnée (max 240 caractères) annonçant que ${buyerName} offre l'article boutique "${itemName}" à ${recipientName}.
Genre de ${buyerName}: ${buyerGender.gender}. Genre de ${recipientName}: ${recipientGender.gender}.
Le message doit célébrer le désir, la séduction, le charme et la passion entre eux deux.
Fais des accords de genre parfaits. Ne mets aucun guillemet. Réponds uniquement avec le texte du message.`;

  try {
    const res = await generateAiCompletionWithTimeout({
      guildId,
      category: 'text',
      systemPrompt,
      userPrompt,
      temperature: 0.95,
      maxTokens: 250
    }, 2500);
    return res ? res.replace(/^["']|["']$/g, '') : null;
  } catch (err) {
    console.warn('[AI Gift Helper] Error:', err.message);
    return null;
  }
}

async function generateAiEconomyPhrase(actionName, userMember, amountMoney, amountKarma, isSuccess = true, guildId = null, extraContext = null) {
  const userGender = userMember ? getMemberGender(userMember) : { gender: 'homme', pronoun: 'il' };
  const userName = userMember ? userMember.displayName : 'Le membre';
  const gId = guildId || (userMember?.guild?.id || null);

  const systemPrompt = `Tu es un assistant d'écriture dynamique, sensuel, joueur, amusant et entraînant pour un bot Discord d'animation VIP et séduction. Ton but est d'écrire une description originale, immersive, piquante ou complice (selon l'action) pour une commande d'économie ou de gain/perte de karma et de pièces.`;

  let userPrompt = `Rédige une phrase originale, vivante et captivante (max 200 caractères) pour le membre ${userName} (${userGender.gender}) qui vient de réaliser l'action "${actionName}".
Situation : ${isSuccess ? 'Succès / Récompense réclamée' : 'Échec / Amende ou revers'}.
Gains/Pertes : ${amountMoney} pièces, ${amountKarma} karma.
${extraContext ? `Détails supplémentaires: ${extraContext}` : ''}
Fais des accords de genre parfaits. Ne mets aucun guillemet. Ne commence pas par "Voici la phrase". Réponds uniquement avec le texte immersif généré.`;

  try {
    const res = await generateAiCompletionWithTimeout({
      guildId: gId,
      category: 'text',
      systemPrompt,
      userPrompt,
      temperature: 0.9,
      maxTokens: 220,
      cloudOnly: true
    }, 3500);
    if (res && !isRefusalText(res)) {
      return res.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["']|["']$/g, '');
    }
    return null;
  } catch (err) {
    console.warn('[AI Economy Helper] Error:', err.message);
    return null;
  }
}

async function generateAiBoostPhrase(member, guildId = null) {
  const userName = member ? member.displayName : 'Le membre';
  const gId = guildId || (member?.guild?.id || null);

  const systemPrompt = `Tu es l'animateur VIP dynamique, chaleureux et enthousiaste d'un bot Discord premium. Ton rôle est de remercier de manière éclatante, drôle et glorieuse un membre qui vient de booster le serveur avec son abonnement Nitro.`;
  const userPrompt = `Rédige un message de remerciement épique, festif et chaleureux (max 250 caractères) pour ${userName} qui vient de booster le serveur avec Nitro. Mets en valeur son geste héroïque pour la communauté avec des emojis festifs (🚀, 💖, 💎, ✨, 🔥). Ne mets pas de guillemets autour de la phrase.`;

  try {
    const res = await askChain({ usage: 'annonces', systemPrompt, userPrompt, names: [userName], maxTokens: 250 });
    if (res) return res.text;
  } catch (err) {
    console.warn('[AI Boost Helper] Error:', err.message);
  }
  return null;
}

async function generateAiDropPhrase(dropType, amount, authorMember, guildId = null) {
  const authorName = authorMember ? authorMember.displayName : 'Le Staff';
  const gId = guildId || (authorMember?.guild?.id || null);

  const unit = dropType === 'dropargent' ? '🪙 pièces' : (dropType === 'dropkarma' ? '✨ Karma' : '⚡ XP');
  const systemPrompt = `Tu es l'animateur d'un serveur Discord dynamique. Ton but est de rédiger une annonce excitante et captivante pour un largage / drop gratuit d'économie ou de bonus dans le salon.`;
  const userPrompt = `Rédige un court message d'annonce d'événement largage / drop de ${amount} ${unit} offert par ${authorName} (max 180 caractères). Sois motivant, festif et incitatif pour inciter les membres à cliquer rapidement sur le bouton de réclamation. Ne mets pas de guillemets.`;

  try {
    const res = await askChain({ usage: 'annonces', systemPrompt, userPrompt, names: [authorName], maxTokens: 200, totalMs: 2300 });
    if (res) return res.text;
  } catch (err) {
    console.warn('[AI Drop Helper] Error:', err.message);
  }
  return null;
}

async function generateAiBumpPhrase(botName, guildId = null) {
  const systemPrompt = `Tu es l'animateur VIP dynamique, chaleureux et complice d'un bot Discord premium. Ton rôle est de rédiger un message de rappel de bump captivant et amusant pour encourager les membres à relancer le référencement du serveur sur Discord.`;
  const userPrompt = `Rédige un message de rappel de bump original et incitatif (max 220 caractères) pour informer que le délai de bump avec **${(botName || 'Disboard').toUpperCase()}** est écoulé et que le serveur peut être bumpé à nouveau ! Sois motivant avec des emojis (🔔, 🚀, ✨, 🔥). Ne mets pas de guillemets autour du texte.`;

  try {
    const res = await askChain({ usage: 'annonces', systemPrompt, userPrompt, names: [], maxTokens: 250 });
    if (res) return res.text;
  } catch (err) {
    console.warn('[AI Bump Helper] Error:', err.message);
  }
  return null;
}

module.exports = { isActionNsfw, generateAiActionPhrase, generateSensualText, generateAiGiftPhrase, generateAiEconomyPhrase, generateAiBoostPhrase, generateAiDropPhrase, generateAiBumpPhrase };
