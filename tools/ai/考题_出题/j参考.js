// j撮合 的参考实现（不进模型工作区）
class Exchange {
  constructor({ accounts, ref }) {
    this.acc = {}; for (const k in accounts) this.acc[k] = { coin: accounts[k].coin, item: accounts[k].item, lockedCoin: 0, lockedItem: 0 };
    this.ref = ref; this.trades = []; this.fees = 0; this.ids = new Set(); this.seq = 0; this.orders = []; this.stops = [];
    this.last = null; this.halt = 0; this.ticks = 0; this.queue = [];
  }
  halted() { return this.halt > 0; }
  book() {
    const side = (s, dir) => { const m = new Map(); for (const o of this.orders) if (o.side === s) m.set(o.price, (m.get(o.price) || 0) + o.vis); return [...m].sort((a, b) => dir * (a[0] - b[0])); };
    return { bids: side("buy", -1), asks: side("sell", 1) };
  }
  account(n) { return { ...this.acc[n] }; }
  rest(o) { o.seq = ++this.seq; o.vis = o.peak ? Math.min(o.peak, o.rem) : o.rem; this.orders.push(o); }
  sorted(side) { const d = side === "buy" ? -1 : 1; return this.orders.filter(o => o.side === side).sort((a, b) => d * (a.price - b.price) || a.seq - b.seq); }
  crosses(o, p) { return o.side === "buy" ? p <= o.price : p >= o.price; }
  release(o) {
    const a = this.acc[o.user];
    if (o.side === "buy") { const c = o.price * o.rem; a.lockedCoin -= c; a.coin += c; } else { a.lockedItem -= o.rem; a.item += o.rem; }
  }
  drop(o) { this.orders.splice(this.orders.indexOf(o), 1); this.release(o); o.rem = 0; }
  outBand(p) { return Math.abs(p - this.ref) * 10 > this.ref; }
  fill(buy, sell, price, q, sellerTaker) {
    const b = this.acc[buy.user], s = this.acc[sell.user], n = price * q;
    b.lockedCoin -= buy.price * q; b.coin += (buy.price - price) * q; b.item += q;
    s.lockedItem -= q;
    const fee = sellerTaker ? Math.ceil(n * 3 / 1000) : Math.floor(n / 1000);
    s.coin += n - fee; this.fees += fee;
    this.trades.push({ buy: buy.user, sell: sell.user, price, qty: q, buyId: buy.id, sellId: sell.id });
    buy.rem -= q; sell.rem -= q; this.last = price;
  }
  afterHit(r) { // 被吃方可见部分减完后的处理
    if (r.rem === 0) { this.orders.splice(this.orders.indexOf(r), 1); return; }
    if (r.vis === 0) { r.vis = Math.min(r.peak, r.rem); r.seq = ++this.seq; }
  }
  match(o) {
    const opp = o.side === "buy" ? "sell" : "buy"; let tripped = false;
    while (o.rem > 0) {
      const r = this.sorted(opp)[0];
      if (!r || !this.crosses(o, r.price)) break;
      if (r.user === o.user) { this.drop(r); continue; }
      if (this.outBand(r.price)) { tripped = true; break; }
      const q = Math.min(o.rem, r.vis); r.vis -= q;
      if (o.side === "buy") this.fill(o, r, r.price, q, false); else this.fill(r, o, r.price, q, true);
      this.afterHit(r);
    }
    if (tripped) this.halt = 3;
    return tripped;
  }
  fokOk(o) {
    let need = o.rem; const opp = o.side === "buy" ? "sell" : "buy";
    for (const r of this.sorted(opp)) {
      if (!this.crosses(o, r.price) || this.outBand(r.price)) break;
      if (r.user !== o.user) need -= r.rem;
    }
    return need <= 0;
  }
  submit(q) {
    const R = (status, filled = 0) => ({ status, filled }), kind = q.kind === undefined ? "gtc" : q.kind, a = this.acc[q.user], isInt = x => Number.isInteger(x) && x > 0;
    if (!isInt(q.price) || !isInt(q.qty) || !a || !["buy", "sell"].includes(q.side) || !["gtc", "ioc", "fok", "post"].includes(kind) || this.ids.has(q.id)) return R("rejected");
    if (q.peak !== undefined && (!isInt(q.peak) || q.peak > q.qty)) return R("rejected");
    if ((kind === "ioc" || kind === "fok") && (q.peak !== undefined || q.stop !== undefined)) return R("rejected");
    if (kind === "post" && q.stop !== undefined) return R("rejected");
    if (this.halt > 0 && (kind === "ioc" || kind === "fok")) return R("rejected");
    if (q.side === "buy" ? a.coin < q.price * q.qty : a.item < q.qty) return R("rejected");
    const o = { id: q.id, user: q.user, side: q.side, price: q.price, rem: q.qty, peak: q.peak, kind, stop: q.stop, expire: q.ttl ? this.ticks + q.ttl : null, vis: 0, sub: ++this.seq };
    if (kind === "post" && this.halt === 0) { const r = this.sorted(o.side === "buy" ? "sell" : "buy")[0]; if (r && this.crosses(o, r.price)) return R("rejected"); }
    if (kind === "fok" && !this.fokOk(o)) { this.ids.add(q.id); return R("killed"); }
    this.ids.add(q.id);
    if (q.side === "buy") { a.coin -= q.price * q.qty; a.lockedCoin += q.price * q.qty; } else { a.item -= q.qty; a.lockedItem += q.qty; }
    if (q.stop !== undefined) { this.stops.push(o); this.check(); return R("pending"); }
    let res;
    if (this.halt > 0 || kind === "post") { this.rest(o); res = R("open"); }
    else {
      this.match(o); const f = q.qty - o.rem;
      if (o.rem === 0) res = R("done", f);
      else if (kind === "ioc") { this.release(o); o.rem = 0; res = R("cancelled", f); }
      else { this.rest(o); res = R("open", f); }
    }
    this.check(); return res;
  }
  cancel(id) {
    let o = this.orders.find(x => x.id === id);
    if (o) { this.drop(o); return true; }
    const i = this.stops.findIndex(x => x.id === id);
    if (i >= 0) { o = this.stops[i]; this.stops.splice(i, 1); this.release(o); o.rem = 0; return true; }
    return false;
  }
  check() {
    const q = [];
    while (this.halt === 0 && this.last !== null) {
      const hit = this.stops.filter(o => !q.includes(o) && (o.side === "buy" ? this.last >= o.stop : this.last <= o.stop)).sort((a, b) => a.sub - b.sub);
      q.push(...hit);
      if (!q.length) break;
      const o = q.shift(); this.stops.splice(this.stops.indexOf(o), 1);
      this.match(o); if (o.rem > 0) this.rest(o);
    }
  }
  uncross() {
    for (;;) {
      const b = this.sorted("buy")[0], s = this.sorted("sell")[0];
      if (!b || !s || b.price < s.price) break;
      const early = b.seq < s.seq ? b : s, late = early === b ? s : b;
      if (b.user === s.user) { this.drop(late); continue; }
      const q = Math.min(b.vis, s.vis); b.vis -= q; s.vis -= q;
      this.fill(b, s, early.price, q, s === late);
      this.afterHit(early); this.afterHit(late);
    }
  }
  tick() {
    this.ticks++;
    for (const o of this.orders.filter(o => o.expire !== null && o.expire <= this.ticks)) this.drop(o);
    for (const o of this.stops.filter(o => o.expire !== null && o.expire <= this.ticks)) { this.stops.splice(this.stops.indexOf(o), 1); this.release(o); o.rem = 0; }
    if (this.halt > 0 && --this.halt === 0) { if (this.last !== null) this.ref = this.last; this.uncross(); }
    this.check();
  }
}
module.exports = { Exchange };
