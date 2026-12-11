const SENSITIVE_PATTERNS = [
  /\bpin\b/i,
  /\bpassword\b/i,
  /\bseed\s*phrase\b/i,
  /\bprivate\s*key\b/i,
  /\botp\b/i
];

const HANDOFF_TRIGGERS = [
  /\b(human|agent|person|representative|owner|staff)\b/i,
  /\b(refund|scam|angry|useless|terrible|worst|stupid)\b/i
];

const PROMISE_BLOCKLIST = [
  /\b100%\s*pass\b/i,
  /\bguaranteed?\s*a\b/i,
  /\bdone\s*in\s*1\s*hour\b/i
];

function wantsHumanHandoff(text = "", confusionCount = 0) {
  if (confusionCount >= 2) return true;
  return HANDOFF_TRIGGERS.some((rx) => rx.test(text));
}

function containsSensitiveRequest(text = "") {
  return SENSITIVE_PATTERNS.some((rx) => rx.test(text));
}

function sanitizeOutboundReply(reply = "") {
  let clean = reply.trim();
  for (const rx of PROMISE_BLOCKLIST) {
    clean = clean.replace(rx, "subject to scope and team confirmation");
  }
  // Enforce max ~3 sentences to keep replies concise
  const sentences = clean.match(/[^.!?]+[.!?]+(\s|$)/g);
  if (sentences && sentences.length > 4) {
    clean = sentences.slice(0, 4).join("").trim();
  }
  return clean;
}

module.exports = {
  wantsHumanHandoff,
  containsSensitiveRequest,
  sanitizeOutboundReply
};