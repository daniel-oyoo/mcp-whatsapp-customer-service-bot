const fs = require("fs");
const path = require("path");

const ORDERS_PATH = path.join(__dirname, "../model/orders.json");

function ensureOrdersFile() {
  if (!fs.existsSync(ORDERS_PATH)) {
    fs.writeFileSync(ORDERS_PATH, "[]", "utf8");
  }
}

function saveOrder(order) {
  ensureOrdersFile();
  const current = JSON.parse(fs.readFileSync(ORDERS_PATH, "utf8"));
  const record = {
    id: `ORD-${Date.now()}`,
    createdAt: new Date().toISOString(),
    status: "pending_quote",
    ...order
  };
  current.push(record);
  fs.writeFileSync(ORDERS_PATH, JSON.stringify(current, null, 2), "utf8");
  return record;
}

function formatOwnerNotification(record) {
  return [
    `🚨 *NEW ORDER (${record.id})*`,
    `From: ${record.customerPhone}`,
    `Name: ${record.name}`,
    `Service: ${record.service}`,
    `Details: ${record.details}`,
    `Deadline: ${record.deadline}`,
    `Budget: ${record.budget || "Not specified"}`
  ].join("\n");
}

module.exports = {
  saveOrder,
  formatOwnerNotification
};