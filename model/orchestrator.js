const servicesData = require("../assets/services.json");
const { formatPriceList, lookupFaq, lookupPrice } = require("../tools/knowledgeTools");
const { saveOrder, formatOwnerNotification } = require("../tools/orderTools");
const { escalateToHuman } = require("../tools/handOffTools")
const { generateFallbackReply } = require("../client/llmClient");
const {
  wantsHumanHandoff,
  containsSensitiveRequest,
  sanitizeOutboundReply
} = require("../design/guardRails");

// In-memory session store (swap for Redis/DB in production)
const sessions = new Map();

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

async function handleIncomingMessage({ userId, text = "", hasMedia = false, waClient = null }) {
  const session = getSession(userId);
  const cleanText = text.trim();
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
    const steps = servicesData.orderSteps;
    const currentStep = steps[session.orderFlow.stepIndex];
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

    //validate order here
    let orderAttempts = 3;

    while(orderAttempts<=3){

      //valid json
      //types and all match -- good let it pass as a valid order
        if(validateOrder(completed)){
          cleanOrder(completed);
          break;
        }else{
          //let ai redo it again
          //this mayb frustrate users so lets only recollect valida parts
          //or validate one by one 
          retakeOrder(completed,ErrorsPlusReasons);
        }
        //try resoltuion either exit ,human calling or just end session with notice
        if(orderAttempts==3)resolveOrderTaking(completed,ErrorsPlusReasons);
        orderAttempts++;
    }

    
    const saved = saveOrder(completed);
    const ownerId = process.env.OWNER_WHATSAPP_ID || servicesData.business.ownerContact;
    if (waClient && ownerId && ownerId !== "OWNER_PHONE_OR_JID") {
      const target = ownerId.includes("@") ? ownerId : `${ownerId}@c.us`;
      await waClient.sendMessage(target, formatOwnerNotification(saved));
    }

    const confirmation = servicesData.orderConfirmation.replace("{name}", saved.name || "there");
    return { reply: confirmation, handoff: false, order: saved };
  }

  // Main menu triggers
  if (/^(hi|hello|hey|menu|start)\b/i.test(lower)) {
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

  return { reply: safeReply, handoff: false };
}

function resetSession(userId) {
  sessions.delete(userId);
}

module.exports = { handleIncomingMessage, resetSession };