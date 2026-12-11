const fs = require("fs");
const path = require("path");

const pricesData = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../assets/prices.json"), "utf8")
);
const faqsData = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../assets/faqs.json"), "utf8")
);

function formatPriceList() {
  const lines = pricesData.items.map(
    (item) => `• *${item.service}*: ${item.price} (${item.delivery})`
  );
  return `*Tech Core Hub Prices*\n${lines.join("\n")}\n\n_${pricesData.currencyNote}_`;
}

function lookupFaq(query = "") {
  const q = query.toLowerCase();
  if (!q.trim()) return null;

  let bestMatch = null;
  let bestScore = 0;

  for (const faq of faqsData) {
    let score = 0;
    for (const kw of faq.keywords) {
      if (q.includes(kw.toLowerCase())) {
        score += kw.length;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = faq;
    }
  }

  return bestScore > 0 ? bestMatch.answer : null;
}

function lookupPrice(query = "") {
  const q = query.toLowerCase();
  const asksPrice = /\b(price|cost|how much|charge|fee|rate|ksh|usd|\$)\b/i.test(q);
  if (!asksPrice) return null;

  const matched = pricesData.items.filter((item) => {
    const words = item.service.toLowerCase().split(/[\s/+-]+/).filter((w) => w.length > 2);
    return words.some((w) => q.includes(w));
  });

  if (matched.length > 0) {
    return matched
      .map((m) => `*${m.service}*: ${m.price} (${m.delivery}). ${pricesData.currencyNote}`)
      .join("\n");
  }

  return pricesData.unknownPriceReply;
}

module.exports = {
  formatPriceList,
  lookupFaq,
  lookupPrice
};