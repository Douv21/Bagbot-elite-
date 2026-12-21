/**
 * Modèles IA en service. Les fournisseurs retirent régulièrement d'anciens modèles :
 * tout modèle arrêté encore enregistré en base est remplacé ici automatiquement.
 * Listes officielles : console.groq.com/docs/deprecations et ai.google.dev/gemini-api/docs/deprecations
 */
const GROQ_TEXT = 'openai/gpt-oss-120b';
const GROQ_TEXT_FALLBACK = 'openai/gpt-oss-20b';
const GROQ_VISION = 'qwen/qwen3.8-27b';
const GEMINI = 'gemini-3.5-flash-lite';

const RETIRED_GROQ = /^(groq\/)?compound|^llama-|^meta-llama\/|^mixtral|^gemma|^qwen\/qwen3(-32b|-2-27b|\.6-27b)|^moonshotai\/kimi-k2/;
const RETIRED_GEMINI = /^gemini-(1\.|2\.)/;

const groqTextModel = m => (!m || RETIRED_GROQ.test(m) ? GROQ_TEXT : m);
const groqVisionModel = m => (!m || RETIRED_GROQ.test(m) ? GROQ_VISION : m);
const geminiModel = m => (!m || RETIRED_GEMINI.test(m) ? GEMINI : m);

const currentModels = config => config && ({
  ...config,
  groq_text_model: groqTextModel(config.groq_text_model),
  groq_vision_model: groqVisionModel(config.groq_vision_model),
  groq_server_model: groqTextModel(config.groq_server_model),
  gemini_model: geminiModel(config.gemini_model)
});

module.exports = { GROQ_TEXT, GROQ_TEXT_FALLBACK, groqTextModel, groqVisionModel, geminiModel, currentModels };
