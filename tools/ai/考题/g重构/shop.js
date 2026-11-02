const PRICES = { torch: 5, map: 250, relic: 1000 };
function buy(p, item, qty = 1) {
  const cost = PRICES[item] * qty;
  if (p.coins < cost) return false;
  p.coins -= cost;
  return true;
}
module.exports = { buy, PRICES };
