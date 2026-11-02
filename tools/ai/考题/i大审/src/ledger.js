const MAX_HISTORY = 100;
const DEFAULT_FEE = 5;

function record(p, entry) {
  p.history.push(entry);
  while (p.history.length > MAX_HISTORY) p.history.shift();
}

function open(name, balance) {
  return { name, balance: balance == null ? 0 : balance, history: [] };
}

function transfer(from, to, amount, opts = {}) {
  const fee = opts.fee || DEFAULT_FEE;
  if (!Number.isInteger(amount)) return false;
  if (from === to) return false;
  const total = amount + fee;
  if (from.balance < total) return false;
  from.balance -= total;
  to.balance += amount;
  record(from, { t: "out", amount, fee });
  record(to, { t: "in", amount });
  return true;
}

function netFlow(p) {
  let n = 0;
  for (const h of p.history) n += h.t === "in" ? h.amount : -(h.amount + h.fee);
  return n;
}

module.exports = { open, transfer, netFlow, record };
