const OpenAI = require("openai");
const { SYSTEM_PROMPT } = require("../design/SystemPrompt");

let openaiClient = null;

function getClient() {
  if (!process.env.LLM_API_KEY) return null;
  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey: process.env.LLM_API_KEY,
      baseURL: process.env.LLM_BASE_URL || "https://api.x.ai/v1" // Grok/OpenAI-compatible endpoint
    });
  }
  return openaiClient;
}

async function generateFallbackReply(userMessage, history = []) {
  const ai = getClient();
  if (!ai) {
    return "I'm not sure about that one—let me connect you to a human from the team.";
  }

  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(-6),
    { role: "user", content: userMessage }
  ];

  try {
    const completion = await ai.chat.completions.create({
      model: process.env.LLM_MODEL || "grok-3-mini",
      messages,
      max_tokens: 180,
      temperature: 0.3
    });
    return completion.choices?.[0]?.message?.content?.trim() ||
      "I'm not sure, let me connect you to a human.";
  } catch (err) {
    console.error("LLM fallback error:", err.message);
    return "I'm not sure, let me connect you to a human.";
  }
}

module.exports = { generateFallbackReply };