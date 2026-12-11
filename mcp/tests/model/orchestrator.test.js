const test = require("node:test");
const assert = require("node:assert/strict");
const { handleIncomingMessage, resetSession } = require("../../../model/orchestrator");

test("Main menu and price lookup follow spec", async () => {
  const userId = "254700000001@c.us";
  resetSession(userId);

  const menuRes = await handleIncomingMessage({ userId, text: "Hi" });
  assert.match(menuRes.reply, /Tech Core Hub/i);
  assert.match(menuRes.reply, /1 - Prices/);

  const priceRes = await handleIncomingMessage({ userId, text: "1" });
  assert.match(priceRes.reply, /\$5 \/ Ksh 650/);
});

test("Human handoff stops bot replies", async () => {
  const userId = "254700000002@c.us";
  resetSession(userId);

  const handoffRes = await handleIncomingMessage({ userId, text: "I want to talk to a human" });
  assert.equal(handoffRes.handoff, true);

  const nextRes = await handleIncomingMessage({ userId, text: "Are you there?" });
  assert.equal(nextRes.reply, null);
});