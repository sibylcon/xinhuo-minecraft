const wallet = require("./wallet.js");
const DAY = 86400000;
function claim(p, now) {
  if (now - p.lastDaily < DAY) return 0;
  p.lastDaily = now;
  const bonus = Math.min(500, Math.floor(p.coins / 10));
  wallet.add(p, 50 + bonus);
  return 50 + bonus;
}
module.exports = { claim };
