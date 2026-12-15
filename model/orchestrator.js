const servicesData = require("../assets/services.json");
const { formatPriceList, lookupFaq, lookupPrice } = require("../tools/knowledgeTools");
const { saveOrder, formatOwnerNotification } = require("../tools/orderTools");
const { escalateToHuman } = require("../tools/handOffTools");
const { generateFallbackReply } = require("../client/llmClient");
const {
  wantsHumanHandoff,
  containsSensitiveRequest,
  sanitizeOutboundReply
} = require("../design/guardRails");

// In-memory session store (swap for Redis/DB in production)
const sessions = new Map();
const MAX_HISTORY_TURNS = 20;
const MAX_ORDER_ATTEMPTS = 3;

function getSession(userId) {
  if (!sessions.has(userId)) {
    sessions.set(userId, {
      humanMode: false,
      confusionCount: 0,
      orderFlow: null, // { stepIndex: number, data: {} }
      history: []
    });
  }
  return sessions.get(userId);
}

function getOwnerTarget() {
  const ownerId =
    (process.env.OWNER_WHATSAPP_ID && process.env.OWNER_WHATSAPP_ID.trim()) ||
    (servicesData?.business?.ownerContact && servicesData.business.ownerContact.trim()) ||
    "";

  if (!ownerId || ownerId === "OWNER_PHONE_OR_JID") {
    return null;
  }
  return ownerId.includes("@") ? ownerId : `${ownerId}@c.us`;
}

async function notifyOwner(waClient, message) {
  const target = getOwnerTarget();
  if (!waClient || typeof waClient.sendMessage !== "function" || !target || !message) {
    return;
  }
  await waClient.sendMessage(target, message);
}

/**
 * Validates collected order fields against expected types and non-empty values.
 * Adjust required keys to match `servicesData.orderSteps`.
 */
function validateOrder(order) {
  const errors = [];

  if (!order || typeof order !== "object" || Array.isArray(order)) {
    return { valid: false, errors: ["Order payload is missing or invalid."] };
  }

  const name = typeof order.name === "string" ? order.name.trim() : "";
  if (name.length < 2) {
    errors.push("Customer name is missing or shorter than 2 characters.");
  }

  const service =
    (typeof order.service === "string" && order.service.trim()) ||
    (typeof order.preselectedService === "string" && order.preselectedService.trim()) ||
    "";
  if (!service) {
    errors.push("Service type is missing.");
  }

  const details = typeof order.details === "string" ? order.details.trim() : "";
  if (details.length < 3) {
    errors.push("Order or project details are missing or too brief.");
  }

  const budget = typeof order.budget === "string" ? order.budget.trim() : "";
  if (!budget) {
    errors.push("Budget is missing.");
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Normalizes whitespace and ensures consistent fields on a valid order.
 */
function cleanOrder(order) {
  if (!order || typeof order !== "object") return order;

  for (const [key, val] of Object.entries(order)) {
    if (typeof val === "string") {
      order[key] = val.trim().replace(/\s+/g, " ");
    }
  }

  if (!order.service && order.preselectedService) {
    order.service = String(order.preselectedService).trim();
  }

  order.validatedAt = new Date().toISOString();
  return order;
}

/**
 * Performs safe normalization/repair on existing fields and records error history
 * across retry attempts.
 */
function retakeOrder(order, errorTracker) {
  if (!order || typeof order !== "object") return;

  for (const [key, val] of Object.entries(order)) {
    if (typeof val === "string") {
      order[key] = val.trim().replace(/\s+/g, " ");
    }
  }

  if (!order.service && typeof order.preselectedService === "string") {
    order.service = order.preselectedService.trim();
  }

  const { errors } = validateOrder(order);
  errorTracker.lastErrors = errors;
  errorTracker.history.push({
    attempt: errorTracker.history.length + 1,
    errors
  });
}

/**
 * Resolves an order that still fails validation after max attempts by marking it
 * for manual review and alerting the owner if configured.
 */
async function resolveOrderTaking(order, errorTracker, { waClient, userId } = {}) {
  if (!order || typeof order !== "object") return;

  order.needsManualReview = true;
  order.validationErrors = Array.isArray(errorTracker?.lastErrors)
    ? errorTracker.lastErrors
    : [];
  order.validationHistory = Array.isArray(errorTracker?.history)
    ? errorTracker.history
    : [];

  const summary = [
    "Order validation failed after maximum attempts; manual review required.",
    `Customer: ${userId || order.customerPhone || "unknown"}`,
    `Issues: ${order.validationErrors.join("; ") || "Validation failed"}`
  ].join("\n");

  await notifyOwner(waClient, summary);
}

async function handleIncomingMessage({ userId, text = "", hasMedia = false, waClient = null }) {
  if (!userId || typeof userId !== "string") {
    throw new Error("Invalid userId provided to handleIncomingMessage.");
  }

  const session = getSession(userId);
  const safeInput = typeof text === "string" ? text : "";
  const cleanText = safeInput.trim();
  const lower = cleanText.toLowerCase();

  // If already handed over to human, stay quiet until reset
  if (session.humanMode) {
    if (lower === "/bot" || lower === "resume bot") {
      session.humanMode = false;
      session.confusionCount = 0;
      return { reply: "Bot is back online. Reply Menu to see options.", handoff: false };
    }
    return { reply: null, handoff: true };
  }

  if (containsSensitiveRequest(cleanText)) {
    return {
      reply: "Please never share passwords, M-Pesa PINs, or seed phrases. How can I help with your project or order?",
      handoff: false
    };
  }

  // Immediate human handoff check
  if (wantsHumanHandoff(cleanText, session.confusionCount)) {
    session.humanMode = true;
    const msg = await escalateToHuman(waClient, userId, "Customer requested human or expressed frustration", cleanText);
    return { reply: msg, handoff: true };
  }

  // Active order-taking flow (1. Name, 2. Service, 3. Details/Screenshot, 4. Deadline, 5. Budget)
  if (session.orderFlow) {
    const steps = Array.isArray(servicesData?.orderSteps) ? servicesData.orderSteps : [];
    const currentStep = steps[session.orderFlow.stepIndex];

    if (!currentStep) {
      session.orderFlow = null;
      return {
        reply: "Something reset in the order flow. Reply Menu or Order to start again.",
        handoff: false
      };
    }

    const value = hasMedia
      ? (cleanText ? `${cleanText} [+Attachment]` : "[Screenshot / File Attachment]")
      : cleanText;

    session.orderFlow.data[currentStep.key] = value;
    session.orderFlow.stepIndex += 1;

    if (session.orderFlow.stepIndex < steps.length) {
      return { reply: steps[session.orderFlow.stepIndex].prompt, handoff: false };
    }

    const completed = {
      customerPhone: userId,
      ...session.orderFlow.data
    };
    session.orderFlow = null;

    const ErrorsPlusReasons = { lastErrors: [], history: [] };
    let isValid = false;

    for (let attempt = 1; attempt <= MAX_ORDER_ATTEMPTS; attempt++) {
      const check = validateOrder(completed);
      if (check.valid) {
        cleanOrder(completed);
        isValid = true;
        break;
      }

      ErrorsPlusReasons.lastErrors = check.errors;
      retakeOrder(completed, ErrorsPlusReasons);

      if (attempt === MAX_ORDER_ATTEMPTS) {
        await resolveOrderTaking(completed, ErrorsPlusReasons, { waClient, userId });
      }
    }

    if (!isValid) {
      return {
        reply:
          "I couldn't verify all your order details automatically, so I've flagged this for our team to follow up with you directly.",
        handoff: false,
        order: completed
      };
    }

    const saved = saveOrder(completed);
    await notifyOwner(waClient, formatOwnerNotification(saved));

    const template = servicesData?.orderConfirmation || "Thanks {name}, your order has been received.";
    const confirmation = template.replace("{name}", saved.name || "there");
    return { reply: confirmation, handoff: false, order: saved };
  }

  // Main menu triggers
  if (/^(hi|hello|hey|menu|start|yoh)\b/i.test(lower)) {
    session.confusionCount = 0;
    return { reply: servicesData.menu.greeting, handoff: false };
  }

  // Menu options 1 - 5
  if (lower === "1") {
    return { reply: formatPriceList(), handoff: false };
  }
  if (lower === "2") {
    session.orderFlow = { stepIndex: 0, data: { preselectedService: "Debug / Order" } };
    return {
      reply: `${servicesData.menu.option2Prompt}\n\n${servicesData.orderSteps[0].prompt}`,
      handoff: false
    };
  }
  if (lower === "3") {
    session.orderFlow = { stepIndex: 0, data: { preselectedService: "Project Proposal" } };
    return {
      reply: `${servicesData.menu.option3Prompt}\n\n${servicesData.orderSteps[0].prompt}`,
      handoff: false
    };
  }
  if (lower === "4") {
    return { reply: servicesData.menu.option4Prompt, handoff: false };
  }
  if (lower === "5") {
    session.humanMode = true;
    const msg = await escalateToHuman(waClient, userId, "Selected option 5 (Talk to Human)", cleanText);
    return { reply: msg, handoff: true };
  }

  // Start guided order flow on explicit order intent
  if (/^(order|book|quote)\b/i.test(lower)) {
    session.orderFlow = { stepIndex: 0, data: {} };
    return { reply: servicesData.orderSteps[0].prompt, handoff: false };
  }

  // Docs First: Price lookup & FAQ lookup
  const priceAnswer = lookupPrice(cleanText);
  if (priceAnswer) {
    return { reply: priceAnswer, handoff: false };
  }

  const faqAnswer = lookupFaq(cleanText);
  if (faqAnswer) {
    return { reply: faqAnswer, handoff: false };
  }

  // AI Second (fallback only)
  const rawAiReply = await generateFallbackReply(cleanText, session.history);
  const safeReply = sanitizeOutboundReply(rawAiReply);

  if (/connect you to a human|not sure/i.test(safeReply)) {
    session.confusionCount += 1;
    if (session.confusionCount >= 2) {
      session.humanMode = true;
      const msg = await escalateToHuman(waClient, userId, "Confused twice / fallback handoff", cleanText);
      return { reply: msg, handoff: true };
    }
  }

  session.history.push({ role: "user", content: cleanText });
  session.history.push({ role: "assistant", content: safeReply });
  if (session.history.length > MAX_HISTORY_TURNS * 2) {
    session.history.splice(0, session.history.length - MAX_HISTORY_TURNS * 2);
  }

  return { reply: safeReply, handoff: false };
}

function resetSession(userId) {
  sessions.delete(userId);
}

module.exports = {
  handleIncomingMessage,
  resetSession,
  validateOrder,
  cleanOrder,
  retakeOrder,
  resolveOrderTaking
};