const { db, getAiKeys, getAiConfig } = require('../database/db');
const { CHAINS, modeOf } = require('../data/aiRoutes');
const { GROQ_TEXT, GROQ_TEXT_FALLBACK, groqTextModel, groqVisionModel, geminiModel: currentGeminiModel, nvidiaModel, NVIDIA_SUPER, NVIDIA_ULTRA, currentModels } = require('./aiModels');

// Index de rotation pour répartition équitable des clés
const keyRotationIndex = {
  groq: 0,
  gemini: 0
};

function isRefusalResponse(text) {
  if (!text || typeof text !== 'string') return true;
  const normalized = text.toLowerCase().replace(/[’'′`]/g, "'");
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

/**
 * Appelle l'API Groq (OpenAI Compatible)
 */
async function callGroqApi(apiKey, model, systemPrompt, userPrompt, temperature = 0.7, maxTokens = 1000, messagesHistory = null, { timeoutMs = 3500, json = false, reasoningEffort = 'low' } = {}) {
  const url = 'https://api.groq.com/openai/v1/chat/completions';
  
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  if (messagesHistory && Array.isArray(messagesHistory) && messagesHistory.length > 0) {
    messages.push(...messagesHistory);
  } else if (userPrompt) {
    messages.push({ role: 'user', content: userPrompt });
  }

  const modelsToTry = [
    groqTextModel(model),
    GROQ_TEXT,
    GROQ_TEXT_FALLBACK
  ];

  const uniqueModels = [...new Set(modelsToTry)];
  let lastError = null;

  for (const targetModel of uniqueModels) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: targetModel,
          messages,
          temperature,
          // Les modèles GPT-OSS réfléchissent avant de répondre : on leur laisse la place, avec un effort réduit.
          ...(targetModel.startsWith('openai/gpt-oss')
            ? { reasoning_effort: reasoningEffort, include_reasoning: false, max_tokens: maxTokens + (reasoningEffort === 'low' ? 600 : 12000) }
            : { max_tokens: maxTokens }),
          ...(json ? { response_format: { type: 'json_object' } } : {})
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (response.ok) {
        const data = await response.json();
        if (data.choices && data.choices[0] && data.choices[0].message) {
          const content = data.choices[0].message.content.trim();
          if (json ? content : !isRefusalResponse(content)) {
            return content;
          }
          lastError = new Error(`Groq model returned safety refusal: ${content}`);
        }
      } else {
        const errorText = await response.text().catch(() => '');
        lastError = new Error(`Groq API (${targetModel}) HTTP ${response.status}: ${errorText.substring(0, 200)}`);
        
        if (errorText.includes('organization_restricted') || errorText.includes('invalid_api_key') || response.status === 401 || response.status === 403) {
          throw lastError;
        }
        console.warn(`[AI Manager] Groq modèle ${targetModel} indisponible (${response.status}), tentative sur modèle alternatif...`);
      }
    } catch (err) {
      if (err.message.includes('organization_restricted') || err.message.includes('invalid_api_key') || err.message.includes('401') || err.message.includes('403')) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError || new Error('Groq API request failed');
}

/**
 * Appelle l'API Groq Vision (Vision LLM)
 */
async function callGroqVisionApi(apiKey, model, prompt, imageUrl, temperature = 0.7, maxTokens = 1000) {
  const url = 'https://api.groq.com/openai/v1/chat/completions';

  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: prompt || 'Décris cette image en détail.' },
        { type: 'image_url', image_url: { url: imageUrl } }
      ]
    }
  ];

  const modelsToTry = [groqVisionModel(model)];

  const uniqueModels = [...new Set(modelsToTry)];
  let lastError = null;

  for (const targetModel of uniqueModels) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: targetModel,
          messages,
          temperature,
          max_tokens: maxTokens
        }),
        signal: AbortSignal.timeout(15000)
      });

      if (response.ok) {
        const data = await response.json();
        if (data.choices && data.choices[0] && data.choices[0].message) {
          return data.choices[0].message.content.trim();
        }
      } else {
        const errorText = await response.text().catch(() => '');
        lastError = new Error(`Groq Vision API (${targetModel}) HTTP ${response.status}: ${errorText.substring(0, 200)}`);
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Groq Vision API failed');
}

/**
 * Appelle l'API Google AI Studio Gemini
 */
async function callGeminiApi(apiKey, model, systemPrompt, userPrompt, temperature = 0.7, maxTokens = 1000, messagesHistory = null, imageUrl = null, { timeoutMs = imageUrl ? 15000 : 3500, json = false } = {}) {
  const targetModel = currentGeminiModel(model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`;

  let contents = [];
  if (messagesHistory && Array.isArray(messagesHistory) && messagesHistory.length > 0) {
    contents = messagesHistory.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));
  } else {
    const parts = [{ text: userPrompt || 'Analyse cette image.' }];
    if (imageUrl) {
      const match = imageUrl.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
      if (match) {
        parts.push({
          inline_data: {
            mime_type: match[1],
            data: match[2]
          }
        });
      }
    }
    contents = [{ role: 'user', parts }];
  }

  const payload = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: Math.max(maxTokens, 1024),
      ...(json ? { responseMimeType: 'application/json' } : {})
    }
  };

  if (systemPrompt) {
    payload.system_instruction = {
      parts: [{ text: systemPrompt }]
    };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${response.status}: ${errorText.substring(0, 200)}`);
  }

  const data = await response.json();
  if (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
    return data.candidates[0].content.parts.map(p => p.text).join('').trim();
  }
  throw new Error('Gemini API response format invalid');
}

/**
 * Appelle l'API NVIDIA (Nemotron, compatible OpenAI), pour la question du jour et les textes tout public sans pseudos : les conditions de l'accès gratuit
 * interdisent le contenu pornographique et l'envoi de données personnelles (pseudos, messages des membres). Si Ultra n'est pas ouvert à ce compte ou ne répond pas, Super prend le relais.
 */
async function callNvidiaApi(apiKey, model, systemPrompt, userPrompt, temperature = 0.7, maxTokens = 1000, messagesHistory = null, { timeoutMs = 15000, reasoningEffort = 'none' } = {}) {
  const messages = [
    ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
    ...(messagesHistory?.length ? messagesHistory : [{ role: 'user', content: userPrompt }])
  ];
  const started = Date.now();
  let lastError = null;
  for (const target of new Set([nvidiaModel(model), NVIDIA_SUPER])) {
    const left = timeoutMs - (Date.now() - started);
    if (left < 1000) break;
    // Ultra a souvent une file d'attente : on garde du temps pour Super
    const budget = target === NVIDIA_ULTRA ? Math.max(1000, Math.round(left * 0.65)) : left;
    try {
      const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ model: target, messages, temperature: Math.min(1, Math.max(0.01, temperature)), max_tokens: reasoningEffort === 'none' ? maxTokens : maxTokens + 8000, stream: false, reasoning_effort: reasoningEffort }),
        signal: AbortSignal.timeout(budget)
      });
      if (response.status !== 200) {
        const text = await response.text().catch(() => '');
        lastError = new Error(`NVIDIA API (${target}) HTTP ${response.status}: ${text.substring(0, 200)}`);
        if (response.status === 401 || response.status === 403) throw lastError;
        continue;
      }
      const data = await response.json();
      const content = String(data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (content) return content;
      lastError = new Error(`NVIDIA API (${target}) : réponse vide`);
    } catch (error) {
      if (/HTTP 40[13]/.test(error.message)) throw error;
      lastError = error.name === 'TimeoutError' ? new Error(`NVIDIA API (${target}) : pas de réponse à temps`) : error;
    }
  }
  throw lastError || new Error('NVIDIA API indisponible');
}

/** Demande à une IA précise ('groq', 'gemini', 'nvidia-super', 'nvidia-ultra'). null si elle n'a pas de clé active. */
async function askProvider(provider, { systemPrompt, userPrompt, temperature = 0.7, maxTokens = 500, timeoutMs = 20000 }) {
  const name = provider.startsWith('nvidia') ? 'nvidia' : provider;
  const keys = getAiKeys(name, 'text').filter(k => k.is_active === 1);
  if (!keys.length) return null;
  const config = currentModels(getAiConfig() || {});
  let lastError = null;
  for (const { api_key: key } of keys) {
    try {
      if (name === 'groq') return await callGroqApi(key, config.groq_text_model, systemPrompt, userPrompt, temperature, maxTokens, null, { timeoutMs });
      if (name === 'gemini') return await callGeminiApi(key, config.gemini_model, systemPrompt, userPrompt, temperature, maxTokens, null, null, { timeoutMs });
      return await callNvidiaApi(key, provider === 'nvidia-ultra' ? NVIDIA_ULTRA : NVIDIA_SUPER, systemPrompt, userPrompt, temperature, maxTokens, null, { timeoutMs });
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

/** Ordre des IA choisi dans l'administration pour cet usage. */
const chainFor = usage => CHAINS[modeOf((getAiConfig() || {}).routes, usage)];
const MAX_WAIT = { groq: 1500, gemini: 2500, 'nvidia-super': 3500, 'nvidia-ultra': 4500 };

/**
 * Texte court : essaie les IA dans l'ordre choisi pour cet usage et garde la première réponse que « accept » valide.
 * nvidia : demande propre à NVIDIA ({ systemPrompt, userPrompt }), ou false pour la passer. names : pseudos remplacés
 * par des repères avant tout envoi à NVIDIA, puis remis dans la réponse.
 */
async function askChain({ usage, systemPrompt, userPrompt, nvidia = null, names = [], temperature = 0.9, maxTokens = 250, totalMs = 6000, accept = text => text }) {
  const started = Date.now(), marks = [...new Set(names.filter(Boolean))].map((name, i) => [name, `PRENOM${i + 1}`]);
  // Mot entier seulement : un pseudo d'une lettre ne doit pas toucher au reste du texte
  const swap = (text, pairs) => pairs.reduce((out, [from, to]) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'), () => to), String(text));
  for (const provider of chainFor(usage)) {
    const left = totalMs - (Date.now() - started), isNvidia = provider.startsWith('nvidia');
    if (left < 400) break;
    if (isNvidia && nvidia === false) continue;
    const ask = isNvidia ? { systemPrompt: swap(nvidia?.systemPrompt || systemPrompt, marks), userPrompt: swap(nvidia?.userPrompt || userPrompt, marks) } : { systemPrompt, userPrompt };
    try {
      const raw = await askProvider(provider, { ...ask, temperature, maxTokens, timeoutMs: Math.min(left, MAX_WAIT[provider] || 2500) });
      if (!raw || isRefusalResponse(raw)) continue;
      const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["']|["']$/g, '');
      const ready = accept(isNvidia ? swap(text, marks.map(([name, mark]) => [mark, name]).reverse()) : text);
      if (ready && !/PRENOM\d/.test(ready)) return { text: ready, provider };
    } catch (error) { console.warn(`[IA ${usage}] ${provider} : ${error.message}`); }
  }
  return null;
}

/**
 * Appelle une instance locale ou distante Ollama (avec timeout rapide de 2.5s et fallback LAN/Public)
 */
async function callOllamaApi(hostUrl, model, systemPrompt, userPrompt, temperature = 0.7, maxTokens = 1000, messagesHistory = null) {
  const hostsToTry = [
    'http://192.168.1.145:11434',
    'http://82.65.75.176:11434',
    hostUrl,
    process.env.OLLAMA_HOST,
    process.env.PUBLIC_IP ? `http://${process.env.PUBLIC_IP}:11434` : null,
    'http://127.0.0.1:11434',
    'http://localhost:11434'
  ].filter(Boolean);

  const modelsToTry = [
    model || 'qwen2.5:0.5b',
    'qwen2.5:0.5b'
  ].filter(Boolean);

  const uniqueHosts = [...new Set(hostsToTry)];
  const uniqueModels = [...new Set(modelsToTry)];

  let lastError = null;

  for (const h of uniqueHosts) {
    const baseUrl = h.replace(/\/+$/, '');
    const url = `${baseUrl}/api/chat`;

    for (const m of uniqueModels) {
      try {
        const messages = [];
        if (systemPrompt) {
          messages.push({ role: 'system', content: systemPrompt });
        }
        if (messagesHistory && Array.isArray(messagesHistory) && messagesHistory.length > 0) {
          messages.push(...messagesHistory);
        } else if (userPrompt) {
          messages.push({ role: 'user', content: userPrompt });
        }

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: m,
            messages,
            stream: false,
            options: {
              temperature,
              num_predict: maxTokens
            }
          }),
          signal: AbortSignal.timeout(2500) // Timeout ultra-rapide de 2.5 secondes
        });

        if (response.ok) {
          const data = await response.json();
          if (data.message && data.message.content) {
            return data.message.content.trim();
          }
        } else {
          const errorText = await response.text().catch(() => '');
          lastError = new Error(`Ollama API (${baseUrl} - ${m}) HTTP ${response.status}: ${errorText.substring(0, 200)}`);
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw lastError || new Error('Ollama inaccessible sur toutes les adresses testées.');
}

/**
 * Appelle Ollama Vision (moondream, llava, etc.) avec une image en base64
 * Utilisé comme fallback local quand Groq Vision est indisponible
 */
async function callOllamaVisionApi(prompt, imageBase64OrUrl) {
  const hosts = [
    'http://192.168.1.145:11434',
    'http://82.65.75.176:11434',
    process.env.OLLAMA_HOST,
    'http://127.0.0.1:11434'
  ].filter(Boolean);

  // Modèles vision disponibles localement (dans l'ordre de préférence)
  const visionModels = ['moondream', 'llava:7b', 'llava', 'minicpm-v', 'llava:13b'];

  // Extraire le base64 pur si c'est une data URL
  let imageBase64 = imageBase64OrUrl;
  if (imageBase64OrUrl && imageBase64OrUrl.startsWith('data:')) {
    imageBase64 = imageBase64OrUrl.split(',')[1];
  }

  for (const host of hosts) {
    const baseUrl = host.replace(/\/+$/, '');
    // Vérifier quels modèles vision sont disponibles sur ce host
    let availableVisionModels = [];
    try {
      const tagsRes = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (tagsRes.ok) {
        const tagsData = await tagsRes.json();
        const available = (tagsData.models || []).map(m => m.name);
        availableVisionModels = visionModels.filter(vm => available.some(a => a.startsWith(vm.split(':')[0])));
      }
    } catch (e) { continue; }

    if (availableVisionModels.length === 0) continue;

    for (const model of availableVisionModels) {
      try {
        const body = {
          model,
          prompt: prompt || 'Estime l\'age de la personne sur cette image. Reponds uniquement en JSON valide: {"age": X, "isAdult": true/false, "confidence": "low/medium/high"}',
          images: [imageBase64],
          stream: false,
          options: { temperature: 0.3, num_predict: 200 }
        };
        const res = await fetch(`${baseUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30000) // 30s pour la vision locale
        });
        if (res.ok) {
          const data = await res.json();
          if (data.response) {
            console.log(`[AI Manager] Ollama Vision (${model}@${host}) OK`);
            return data.response.trim();
          }
        }
      } catch (e) {
        console.warn(`[AI Manager] Ollama Vision (${model}@${host}) échoué: ${e.message}`);
      }
    }
  }
  throw new Error('Aucun modèle Vision Ollama local disponible (moondream/llava non installés)');
}


async function callPollinationsFallback(systemPrompt, userPrompt, messagesHistory = null) {
  const models = ['openai', 'mistral', 'qwen', 'llama'];
  
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  if (messagesHistory && Array.isArray(messagesHistory) && messagesHistory.length > 0) {
    messages.push(...messagesHistory);
  } else {
    messages.push({ role: 'user', content: userPrompt });
  }

  for (const m of models) {
    try {
      const response = await fetch('https://text.pollinations.ai/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages,
          model: m,
          seed: Math.floor(Math.random() * 1000000)
        }),
        signal: AbortSignal.timeout(20000)
      });

      if (response.ok) {
        const text = await response.text();
        if (text && text.trim().length > 0 && !text.toLowerCase().includes('error') && !isRefusalResponse(text)) {
          return text.trim();
        }
      }
    } catch (e) {
      console.warn(`[AI Manager] Pollinations fallback (${m}) error:`, e.message);
    }
  }

  // Fallback GET en dernier recours
  try {
    const promptFull = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
    const getRes = await fetch(`https://text.pollinations.ai/${encodeURIComponent(promptFull.substring(0, 800))}?model=openai`, {
      signal: AbortSignal.timeout(20000)
    });
    if (getRes.ok) {
      const text = await getRes.text();
      if (text && text.trim().length > 0 && !text.toLowerCase().includes('error') && !isRefusalResponse(text)) {
        return text.trim();
      }
    }
  } catch (e) {}

  return null;
}

/**
 * Moteur principal de génération d'IA avec Pool Multi-Clés et Basculement Automatique (Ollama Freebox -> Groq -> Gemini -> Fallback)
 */
async function generateAiCompletion({ guildId = null, category = 'text', systemPrompt = '', userPrompt = '', imageUrl = null, temperature = 0.7, maxTokens = 1000, messagesHistory = null, skipGroqForNsfw = false, cloudOnly = false, usage = null }) {
  const config = currentModels(getAiConfig() || {});

  const activeKeys = getAiKeys(null, category).filter(k => k.is_active === 1);
  const ollamaKeys = activeKeys.filter(k => k.provider === 'ollama');
  const groqKeys = activeKeys.filter(k => k.provider === 'groq');
  const geminiKeys = activeKeys.filter(k => k.provider === 'gemini');

  // Déterminer les modèles à utiliser selon la catégorie
  let groqModel = config.groq_text_model;
  if (category === 'vision') groqModel = config.groq_vision_model;
  if (category === 'server') groqModel = config.groq_server_model;
  const geminiModel = config.gemini_model;

  const tryOllamaPool = async () => {
    // Utilise qwen2.5:0.5b (RAM-safe pour la Freebox VM ~900MB)
    const freboxModel = 'qwen2.5:0.5b';
    try {
      const resLocal = await callOllamaApi('http://192.168.1.145:11434', freboxModel, systemPrompt, userPrompt, temperature, maxTokens, messagesHistory);
      if (resLocal && !isRefusalResponse(resLocal)) return resLocal;
    } catch (e) {}

    try {
      const resPublic = await callOllamaApi('http://82.65.75.176:11434', freboxModel, systemPrompt, userPrompt, temperature, maxTokens, messagesHistory);
      if (resPublic && !isRefusalResponse(resPublic)) return resPublic;
    } catch (e) {}

    if (ollamaKeys.length === 0) return null;
    for (const keyObj of ollamaKeys) {
      try {
        const hostUrl = keyObj.api_key || 'http://192.168.1.145:11434';
        const model = 'qwen2.5:0.5b';
        const result = await callOllamaApi(hostUrl, model, systemPrompt, userPrompt, temperature, maxTokens, messagesHistory);
        if (result && !isRefusalResponse(result)) return result;
      } catch (err) {
        console.warn(`[AI Manager] Ollama (${keyObj.api_key}) échoué : ${err.message}`);
      }
    }
    return null;
  };

  const tryGroqPool = async () => {
    if (groqKeys.length === 0) return null;
    const startIndex = keyRotationIndex.groq % groqKeys.length;
    for (let i = 0; i < groqKeys.length; i++) {
      const idx = (startIndex + i) % groqKeys.length;
      const keyObj = groqKeys[idx];
      try {
        let result = null;
        if (imageUrl && category === 'vision') {
          result = await callGroqVisionApi(keyObj.api_key, groqModel, userPrompt, imageUrl, temperature, maxTokens);
        } else {
          result = await callGroqApi(keyObj.api_key, groqModel, systemPrompt, userPrompt, temperature, maxTokens, messagesHistory);
        }
        keyRotationIndex.groq = (idx + 1) % groqKeys.length;
        return result;
      } catch (err) {
        console.warn(`[AI Manager] Clé Groq ID ${keyObj.id} (${keyObj.label}) échouée : ${err.message}. Essai de la clé suivante...`);
      }
    }
    return null;
  };

  const tryGeminiPool = async () => {
    if (geminiKeys.length === 0) return null;
    const startIndex = keyRotationIndex.gemini % geminiKeys.length;
    for (let i = 0; i < geminiKeys.length; i++) {
      const idx = (startIndex + i) % geminiKeys.length;
      const keyObj = geminiKeys[idx];
      try {
        const result = await callGeminiApi(keyObj.api_key, geminiModel, systemPrompt, userPrompt, temperature, maxTokens, messagesHistory, imageUrl);
        keyRotationIndex.gemini = (idx + 1) % geminiKeys.length;
        return result;
      } catch (err) {
        console.warn(`[AI Manager] Clé Gemini ID ${keyObj.id} (${keyObj.label}) échouée : ${err.message}. Essai de la clé suivante...`);
      }
    }
    return null;
  };

  // Ordre choisi dans l'administration ; NVIDIA n'est jamais utilisée ici (contenu sensuel, photos ou données du serveur)
  const pools = { groq: tryGroqPool, gemini: tryGeminiPool, ollama: tryOllamaPool };
  const order = chainFor(usage || (category === 'vision' ? 'vision' : category === 'server' ? 'serveur' : 'messages')).filter(name => pools[name] && !(name === 'ollama' && cloudOnly));

  // Images : Gemini et Groq dans l'ordre choisi, puis Ollama local (moondream/llava)
  if (category === 'vision') {
    for (const name of order) {
      const res = await pools[name]();
      if (res) return res;
    }

    // Fallback local : Ollama avec moondream ou llava (fonctionne sans internet)
    if (imageUrl) {
      try {
        console.log('[AI Manager] Basculement sur Ollama Vision local (moondream/llava)...');
        const resOllamaVision = await callOllamaVisionApi(userPrompt, imageUrl);
        if (resOllamaVision) return resOllamaVision;
      } catch (e) {
        console.warn('[AI Manager] Ollama Vision local indisponible:', e.message);
      }
    }

    throw new Error("Aucune API Vision disponible (Groq, Gemini, Ollama local tous échoués).");
  }

  // Contenu adulte demandé explicitement : Gemini d'abord, quel que soit le réglage
  for (const name of skipGroqForNsfw ? ['gemini', 'groq'] : order) {
    const res = await pools[name]();
    if (res) return res;
  }

  // Réponse rapide demandée : ne pas enchaîner sur les secours lents
  if (cloudOnly) throw new Error('Groq et Gemini indisponibles.');

  // Ollama Freebox (Qwen 0.5b RAM-safe)
  const resOllama = order.includes('ollama') ? null : await tryOllamaPool();
  if (resOllama) return resOllama;

  // Ultime secours : Pollinations AI (accepte le contenu adulte)
  const resPol = await callPollinationsFallback(systemPrompt, userPrompt, messagesHistory);
  if (resPol) return resPol;

  throw new Error("Aucun fournisseur IA disponible (Groq/Gemini/Ollama/Pollinations tous échoués).");
}

/**
 * Demande une réponse JSON longue à Groq ou Gemini (sans les secours lents ni les services sans clé).
 * provider : 'auto', 'groq' ou 'gemini'. Renvoie { data, provider } ; lève une erreur lisible sinon.
 */
async function generateAiJson({ guildId, provider = 'auto', systemPrompt, userPrompt, maxTokens = 4000, timeoutMs = 60000, deep = false }) {
  const config = currentModels(getAiConfig() || {});
  const keys = getAiKeys(null, 'server').filter(k => k.is_active === 1);
  const order = provider === 'auto' ? ['gemini', 'groq'] : [provider];
  const usable = keys.filter(k => order.includes(k.provider)).sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider));
  if (!usable.length) throw new Error('Aucune clé active pour ce fournisseur. Ajoutez-en une dans « Clés et modèles IA ».');

  // Analyse approfondie : le modèle Gemini le plus capable d'abord, et un raisonnement poussé chez Groq
  const geminiModels = [...new Set([deep ? 'gemini-3.8-flash' : null, config.gemini_model].filter(Boolean))];
  let lastError = null;
  for (const key of usable) {
    for (const model of key.provider === 'gemini' ? geminiModels : [config.groq_server_model]) {
      try {
        const options = { timeoutMs, json: true, reasoningEffort: deep ? 'high' : 'low' };
        const text = key.provider === 'groq'
          ? await callGroqApi(key.api_key, model, systemPrompt, userPrompt, 0.3, maxTokens, null, options)
          : await callGeminiApi(key.api_key, model, systemPrompt, userPrompt, 0.3, maxTokens * 3, null, null, options);
        const match = text.match(/\{[\s\S]*\}/);
        return { data: JSON.parse(match ? match[0] : text), provider: key.provider };
      } catch (err) {
        lastError = err;
        console.warn(`[AI Manager] Plan JSON, clé ${key.id} (${key.provider} ${model}) : ${err.message}`);
      }
    }
  }
  const reason = lastError instanceof SyntaxError ? 'sa réponse était incomplète' : lastError.message.slice(0, 160);
  throw new Error(`L'IA n'a pas pu répondre (${reason}).`);
}

/**
 * Redimensionne une image base64 à max 600x600 px pour réduire considérablement le nombre de tokens Groq et accélérer l'analyse
 */
async function compressBase64Image(base64Data, maxDim = 600) {
  try {
    const { createCanvas, loadImage } = require('@napi-rs/canvas');
    let cleanB64 = base64Data || '';
    const base64Pure = cleanB64.replace(/^data:image\/\w+;base64,/, '');
    const imgBuffer = Buffer.from(base64Pure, 'base64');

    const img = await loadImage(imgBuffer);
    let width = img.width;
    let height = img.height;

    if (!width || !height) return base64Data;

    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    const compressedBuffer = canvas.toBuffer('image/jpeg');
    return `data:image/jpeg;base64,${compressedBuffer.toString('base64')}`;
  } catch (err) {
    console.warn('[AI Manager] Image compression skipped:', err.message);
    return base64Data;
  }
}

/** Âge révolu à partir d'une date AAAA-MM-JJ, ou null si elle est invalide. */
function ageFromBirthDate(value) {
  const birth = new Date(value);
  const now = new Date();
  if (Number.isNaN(birth.getTime()) || birth.getUTCFullYear() < 1900 || birth > now) return null;
  const birthdayPassed = now.getMonth() * 100 + now.getDate() >= birth.getUTCMonth() * 100 + birth.getUTCDate();
  return now.getFullYear() - birth.getUTCFullYear() - (birthdayPassed ? 0 : 1);
}

/**
 * Analyse l'âge d'un membre à partir d'une image (visage ou document) avec l'IA Vision
 */
async function analyzeAgeWithAi(imageBase64, method, minAge = 18, birthDateInput = null) {
  // Redimensionner l'image à 600px pour un traitement ultra-rapide (réduit les tokens de 7000 à 350 et évite l'erreur HTTP 429)
  let cleanBase64 = await compressBase64Image(imageBase64, 600);

  const prompt = method === 'facial'
    ? `Tu es un expert biométrique légiste et dermatologique spécialisé dans la détermination objective et précise de l'âge facial.

CONSIGNES D'ANALYSE BIOMÉTRIQUE :
1. Analyse objective des marqueurs de maturité :
   - Structure osseuse du visage (arcade sourcilière, mâchoire, pommettes).
   - Marqueurs cutanés et texture (rides d'expression, ridules autour des yeux, plis nasogéniens, maturité du grain de peau).
   - Barbe/pilosite faciale, regard et maturité globale du sujet.
2. Évaluation de l'âge numérique :
   - Si le visage présente des traits adultes nets (ex: adulte de 25-40+ ans), attribue un âge adulte réaliste (ex: 30, 35, 38 ans) et définis "is_adult": true.
   - Si le visage présente des traits juvéniles/adolescents marqués (ex: 12-17 ans) ou s'il s'agit visiblement d'un mineur, attribue un âge < 18 ans (ex: 15 ou 16 ans) et définis "is_adult": false.
3. En cas de doute raisonnable (sujet borderline 17-18 ans), privilégie la sécurité ("is_adult": false).

Réponds STRICTEMENT sous la forme d'un objet JSON unique au format :
{
  "reasoning": "<analyse des marqueurs faciaux observés>",
  "age": <nombre_entier_estime>,
  "is_adult": <true_si_18_ans_ou_plus_sinon_false>,
  "reason": "<résumé en 1 sentence des éléments clés observés>"
}`
    : `Tu es un expert en vérification de pièces d'identité (CNI, Passeport, Permis). Examine cette photo de document d'identité.
Identifie la date de naissance si présente. Date déclarée : ${birthDateInput || 'Non renseignée'}.
RÈGLE STRICTE : Si la date de naissance indique moins de 18 ans, ou si le document indique un mineur, is_adult DOIT être false.
Réponds STRICTEMENT avec un objet JSON unique au format :
{"age": <nombre_entier>, "is_adult": <true_ou_false>, "reason": "<explication très courte en français sur la date ou le document>"}`;

  try {
    const aiPromise = generateAiCompletion({
      category: 'vision',
      userPrompt: prompt,
      imageUrl: cleanBase64,
      temperature: 0.0,
      maxTokens: 1000
    });

    // Timeout de sécurité de 25 secondes max
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('AI Vision Timeout (25s limit exceeded)')), 25000)
    );

    const aiRes = await Promise.race([aiPromise, timeoutPromise]);

    if (aiRes) {
      console.log('[AI Vision Raw Output]:', aiRes.substring(0, 500));
      let cleanRes = aiRes.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

      const jsonMatch = cleanRes.match(/\{[\s\S]*\}/);
      let parsed = null;
      try { parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleanRes); } catch (_) {}

      // Sans âge chiffré ET avis explicite de l'IA, on ne valide rien : jamais de majorité par défaut.
      const rawAge = parsed ? (parsed.age ?? parsed.estimated_age ?? parsed.age_estime) : null;
      let age = rawAge === null || rawAge === '' ? NaN : Math.floor(Number(rawAge));
      if (Number.isFinite(age) && age > 0 && age < 120 && typeof parsed.is_adult === 'boolean') {
        if (method === 'document' && birthDateInput) {
          const declaredAge = ageFromBirthDate(birthDateInput);
          if (declaredAge !== null) age = Math.min(age, declaredAge);
        }
        const isAdult = parsed.is_adult && age >= minAge;
        return {
          age,
          isAdult,
          reason: parsed.reason || (isAdult ? 'Majorité confirmée par l\'analyse.' : 'Détecté comme mineur.')
        };
      }
    }
    throw new Error('Format de réponse IA invalide.');
  } catch (err) {
    console.warn('[AI Age Analysis] Error during analysis:', err.message);
    
    // La date déclarée ne prouve rien : sans analyse, la décision revient à l'équipe.
    throw new Error("L'analyse automatique est indisponible ou la photo est illisible. Réessayez avec une photo nette, ou demandez à l'équipe une vérification dans votre ticket.");
  }
}

/**
 * Teste la validité d'une clé API Groq, Gemini ou Ollama
 */
/**
 * Phrases d'action +18 via Groq. Le règlement de Groq n'interdit que le contenu sexuel illégal ; GPT-OSS refuse quand même
 * tout contenu adulte, d'où une liste à part. Gemini et NVIDIA ne sont pas utilisés ici : leurs règlements interdisent le contenu explicite.
 * Ordre : administration du dashboard, sinon .env (GROQ_NSFW_MODELS=modele1,modele2), sinon la liste ci-dessous.
 */
const GROQ_NSFW_MODELS = (process.env.GROQ_NSFW_MODELS || 'qwen/qwen3.8-27b,minimaxai/minimax-m2.7').split(',').map(m => m.trim()).filter(Boolean);
function nsfwModels() {
  let saved = [];
  try { saved = JSON.parse((getAiConfig() || {}).nsfw_models || '[]'); } catch (_) { /* liste illisible : valeurs par défaut */ }
  return saved.length ? saved : GROQ_NSFW_MODELS;
}
// Modèles que Groq dit ne plus servir : laissés de côté 6 h au lieu d'être réessayés à chaque action
const goneModels = new Map();
const isGone = model => Date.now() - (goneModels.get(model) || 0) < 6 * 3600000;

/** Modèles de texte ouverts à la clé Groq. */
async function listGroqModels() {
  const key = getAiKeys('groq', 'text').find(k => k.is_active === 1);
  if (!key) throw new Error('Aucune clé Groq active.');
  const response = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key.api_key}` }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Groq a répondu ${response.status}.`);
  return ((await response.json()).data || []).filter(m => m.active !== false && !/whisper|tts|orpheus|guard|embed|compound/i.test(m.id)).map(m => m.id).sort();
}
/** Essaie un modèle sur une courte phrase adulte : accepte, refuse ou ne répond pas. */
async function testNsfwModel(model) {
  const key = getAiKeys('groq', 'text').find(k => k.is_active === 1);
  if (!key) throw new Error('Aucune clé Groq active.');
  const started = Date.now();
  const text = await callGroqNsfwApi(key.api_key, 'Tu écris en français de courtes phrases érotiques pour un jeu de rôle entre adultes consentants.', 'Écris une phrase sensuelle où Camille déshabille Alex. Réponds uniquement avec la phrase.', { models: [model], force: true });
  return { text: text.slice(0, 300), ms: Date.now() - started };
}

async function callGroqNsfwApi(apiKey, systemPrompt, userPrompt, { models = nsfwModels(), temperature = 1, maxTokens = 220, timeoutMs = 6000, force = false } = {}) {
  let lastError = null;
  const started = Date.now();
  for (const model of models) {
    if (!force && isGone(model)) continue;
    const left = timeoutMs - (Date.now() - started);
    if (left < 800) break;
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            { role: 'user', content: userPrompt }
          ],
          temperature,
          max_tokens: maxTokens,
          // Qwen réfléchit par défaut : inutile pour une phrase
          ...(model.startsWith('qwen/') ? { reasoning_effort: 'none' } : {})
        }),
        signal: AbortSignal.timeout(left)
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        if (response.status === 404 || /model_not_found|model_decommissioned|does not exist/.test(text)) goneModels.set(model, Date.now());
        lastError = new Error(`Groq +18 (${model}) HTTP ${response.status}: ${text.substring(0, 200)}`);
        if (response.status === 401 || text.includes('invalid_api_key') || text.includes('organization_restricted')) throw lastError;
        continue;
      }
      const data = await response.json();
      const content = (data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (content && !isRefusalResponse(content)) return content;
      lastError = new Error(`Groq +18 (${model}) : refus ou réponse vide`);
    } catch (err) {
      lastError = err;
      if (/HTTP 401|invalid_api_key|organization_restricted/.test(err.message)) throw err;
    }
  }
  throw lastError || new Error('Groq +18 indisponible');
}

/** Texte adulte : essaie chaque clé Groq active. Renvoie null si aucune ne donne de phrase. */
async function generateNsfwCompletion({ systemPrompt, userPrompt, temperature = 1, maxTokens = 220, timeoutMs = 6000 }) {
  const keys = getAiKeys(null, 'text').filter(k => k.is_active === 1 && k.provider === 'groq');
  for (const key of keys) {
    try {
      return await callGroqNsfwApi(key.api_key, systemPrompt, userPrompt, { temperature, maxTokens, timeoutMs });
    } catch (err) {
      console.warn('[AI Manager]', err.message);
    }
  }
  return null;
}

function hasNsfwProvider() {
  return getAiKeys(null, 'text').some(k => k.is_active === 1 && k.provider === 'groq');
}

/** Interroge un modèle précis, sans passer à l'autre en cas d'échec. */
async function testNvidiaModel(apiKey, model) {
  const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
    method: 'POST', headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Réponds : ok' }], max_tokens: 10, stream: false, reasoning_effort: 'none' }), signal: AbortSignal.timeout(20000)
  });
  if (response.status !== 200) throw new Error(`NVIDIA API HTTP ${response.status}: ${(await response.text().catch(() => '')).slice(0, 150)}`);
}

async function testAiKey(provider, apiKey) {
  try {
    if (provider === 'groq') {
      const res = await callGroqApi(apiKey, GROQ_TEXT_FALLBACK, 'Test', 'Bonjour', 0.5, 10);
      return { success: true, message: `✅ Clé Groq valide ! Réponse : "${res.substring(0, 50)}"` };
    } else if (provider === 'gemini') {
      const res = await callGeminiApi(apiKey, null, 'Test', 'Bonjour', 0.5, 10);
      return { success: true, message: `✅ Clé Gemini valide ! Réponse : "${res.substring(0, 50)}"` };
    } else if (provider === 'nvidia') {
      const out = [];
      for (const [label, model] of [['Super', NVIDIA_SUPER], ['Ultra', NVIDIA_ULTRA]]) out.push(await testNvidiaModel(apiKey, model).then(() => `${label} répond`, err => { if (/HTTP 40[13]/.test(err.message) && label === 'Super') throw err; return `${label} indisponible pour ce compte`; }));
      return { success: !out.every(t => t.includes('indisponible')), message: `✅ Clé NVIDIA : ${out.join(', ')}.`, error: `Clé NVIDIA : ${out.join(', ')}.` };
    } else if (provider === 'ollama') {
      const hostUrl = apiKey || 'http://127.0.0.1:11434';
      const res = await callOllamaApi(hostUrl, 'qwen2.5:7b', 'Test', 'Bonjour', 0.5, 10);
      return { success: true, message: `✅ Instance Ollama locale connectée ! Réponse : "${res.substring(0, 50)}"` };
    } else {
      return { success: false, error: "Fournisseur inconnu." };
    }
  } catch (err) {
    let cleanErr = err.message;
    if (cleanErr.includes('organization_restricted')) {
      cleanErr = 'Clé restreinte par Groq (Organization Restricted). Veuillez générer une nouvelle clé valide sur console.groq.com.';
    } else if (cleanErr.includes('invalid_api_key')) {
      cleanErr = 'Clé API Groq invalide ou inexistante.';
    } else if (cleanErr.includes('429')) {
      cleanErr = 'Quota dépassé (429 Rate limit). Veuillez patienter ou ajouter une autre clé.';
    }
    return { success: false, error: cleanErr };
  }
}

module.exports = {
  callGroqNsfwApi,
  GROQ_NSFW_MODELS,
  generateNsfwCompletion,
  hasNsfwProvider,
  callGroqApi,
  callGroqVisionApi,
  callGeminiApi,
  callNvidiaApi,
  askChain,
  chainFor,
  nsfwModels,
  listGroqModels,
  testNsfwModel,
  askProvider,
  callOllamaApi,
  callPollinationsFallback,
  generateAiCompletion,
  generateAiJson,
  analyzeAgeWithAi,
  testAiKey
};
