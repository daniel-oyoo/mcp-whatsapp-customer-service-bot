const servicesData = require("../assets/services.json");

async function escalateToHuman(client, customerPhone, reason, lastMessage = "") {
  const ownerId = process.env.OWNER_WHATSAPP_ID || servicesData.business.ownerContact;
  const alertText = [
    `👤 *HUMAN HANDOFF NEEDED*`,
    `Customer: ${customerPhone}`,
    `Reason: ${reason}`,
    `Last message: "${lastMessage}"`
  ].join("\n");

  if (client && ownerId && ownerId !== "OWNER_PHONE_OR_JID") {
    const target = ownerId.includes("@") ? ownerId : `${ownerId}@c.us`;
    await client.sendMessage(target, alertText);
  }

  return "I'm connecting you to a human from Tech Core Hub now. Bot replies are paused for this chat.";
}

module.exports = { escalateToHuman };