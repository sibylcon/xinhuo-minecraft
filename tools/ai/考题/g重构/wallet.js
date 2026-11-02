function balance(p) { return p.coins; }
function add(p, n) { p.coins += n; return p.coins; }
function pay(p, n) { if (p.coins < n) return false; p.coins -= n; return true; }
module.exports = { balance, add, pay };
