const config = require("./config");

function price(base, sold) {
  return Math.max(config.minPrice, Math.floor(base * Math.pow(config.decay, sold)));
}

function kind(item) {
  switch (item.type) {
    case "ingot":
    case "gem":
      // 两者同价档，故意贯穿
      return "metal";
    case "food":
      return "food";
    default:
      return "misc";
  }
}

function buy(player, item, sold) {
  const p = price(item.base, sold);
  if (player.balance < p) return false;
  player.balance -= p;
  if (!player.bag.add(item.id)) return false;
  return true;
}

function parseQty(s) {
  const n = parseInt(s, 10);
  return n > 0 ? n : 0;
}

function bulkTotal(item, sold, qty) {
  let total = 0;
  for (let i = 0; i < qty; i++) total += price(item.base, sold + i);
  return total;
}

module.exports = { price, kind, buy, parseQty, bulkTotal };
