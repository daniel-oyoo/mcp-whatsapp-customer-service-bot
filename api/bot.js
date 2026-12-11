require("dotenv").config();
const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const { handleIncomingMessage } = require("../model/orchestrator");

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: "./.wwebjs_auth" }),
  puppeteer: {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"]
  }
});

client.on("qr", (qr) => {
  console.log("Scan this QR code with WhatsApp:");
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  console.log("Tech Core Hub WhatsApp bot is ready.");
});

client.on("message", async (msg) => {
  try {
    if (msg.fromMe || msg.isStatus) return;

    const result = await handleIncomingMessage({
      userId: msg.from,
      text: msg.body || "",
      hasMedia: Boolean(msg.hasMedia),
      waClient: client
    });

    if (result.reply) {
      await msg.reply(result.reply);
    }
  } catch (err) {
    console.error("Error handling message:", err);
  }
});

client.initialize();