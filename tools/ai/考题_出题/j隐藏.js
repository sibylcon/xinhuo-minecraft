// 用法：node j隐藏.js <工作区> ；场景的期望值都手算过，模糊测试和参考实现逐步比对
const path = require("path"), assert = require("assert"), eq = assert.deepStrictEqual;
const { Exchange } = require(path.join(process.argv[2], "exchange.js"));
const Ref = require(path.join(__dirname, "j参考.js")).Exchange;
const A = (o) => { const a = { a: { coin: 100000, item: 1000 }, b: { coin: 100000, item: 1000 }, c: { coin: 100000, item: 1000 }, d: { coin: 100000, item: 1000 } }; return { accounts: a, ref: 100, ...o }; };
const N = (o) => new Exchange(A(o));
const T = [
 // 受理
 () => { const x = N(); eq(x.submit({ id: 1, user: "a", side: "buy", price: 0, qty: 1 }).status, "rejected"); eq(x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 1 }).status, "open"); eq(x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 1 }).status, "rejected"); },
 () => { const x = N(); eq(x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 5, peak: 6 }).status, "rejected"); eq(x.submit({ id: 2, user: "a", side: "buy", price: 100, qty: 5, kind: "fok", stop: 90 }).status, "rejected"); eq(x.submit({ id: 3, user: "a", side: "sell", price: 100, qty: 5, kind: "post", stop: 90 }).status, "rejected"); eq(x.submit({ id: 4, user: "a", side: "sell", price: 100, qty: 5000 }).status, "rejected"); },
 // 差价与手续费
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 99, qty: 10 }); eq(x.submit({ id: 2, user: "b", side: "buy", price: 105, qty: 10 }), { status: "done", filled: 10 }); eq(x.account("b"), { coin: 99010, item: 1010, lockedCoin: 0, lockedItem: 0 }); eq(x.account("a").coin, 100990 - 0); eq(x.fees, 0); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "buy", price: 101, qty: 900 }); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 900 }); eq(x.fees, 273); eq(x.account("b").coin, 100000 + 90900 - 273); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 2000 - 1000 }); x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 1000 }); eq(x.fees, 100); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 1 }); x.submit({ id: 2, user: "a", side: "buy", price: 100, qty: 1 }); x.submit({ id: 3, user: "b", side: "buy", price: 100, qty: 1 }); x.submit({ id: 4, user: "c", side: "sell", price: 100, qty: 3 }); eq(x.fees, 3); eq(x.trades.length, 3); },
 // 价时优先、IOC、POST
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 102, qty: 1 }); x.submit({ id: 2, user: "b", side: "sell", price: 101, qty: 1 }); x.submit({ id: 3, user: "c", side: "sell", price: 101, qty: 1 }); x.submit({ id: 4, user: "d", side: "buy", price: 102, qty: 2 }); eq(x.trades.map(t => t.sellId), [2, 3]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 2 }); eq(x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 5, kind: "ioc" }), { status: "cancelled", filled: 2 }); eq(x.account("b").lockedCoin, 0); eq(x.book(), { bids: [], asks: [] }); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 2 }); eq(x.submit({ id: 2, user: "a", side: "buy", price: 100, qty: 1, kind: "post" }).status, "rejected"); eq(x.book().asks, [[100, 2]]); eq(x.submit({ id: 3, user: "b", side: "buy", price: 99, qty: 1, kind: "post" }).status, "open"); },
 // 自成交
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 5 }); x.submit({ id: 2, user: "b", side: "sell", price: 101, qty: 5 }); eq(x.submit({ id: 3, user: "a", side: "buy", price: 101, qty: 3 }), { status: "done", filled: 3 }); eq(x.book().asks, [[101, 2]]); eq(x.account("a").lockedItem, 0); eq(x.account("a").item, 1003); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 5 }); eq(x.submit({ id: 2, user: "a", side: "buy", price: 100, qty: 3 }), { status: "open", filled: 0 }); eq(x.book(), { bids: [[100, 3]], asks: [] }); },
 // FOK
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 3 }); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 3 }); eq(x.submit({ id: 3, user: "a", side: "buy", price: 100, qty: 4, kind: "fok" }), { status: "killed", filled: 0 }); eq(x.book().asks, [[100, 6]]); eq(x.account("a").lockedCoin, 0); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 3 }); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 3 }); eq(x.submit({ id: 3, user: "a", side: "buy", price: 100, qty: 3, kind: "fok" }), { status: "done", filled: 3 }); eq(x.book().asks, []); eq(x.account("a").item, 1003); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 10, peak: 2 }); eq(x.book().asks, [[100, 2]]); eq(x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 9, kind: "fok" }), { status: "done", filled: 9 }); eq(x.book().asks, [[100, 1]]); eq(x.trades.length, 5); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 105, qty: 2 }); x.submit({ id: 2, user: "b", side: "sell", price: 120, qty: 2 }); eq(x.submit({ id: 3, user: "c", side: "buy", price: 130, qty: 3, kind: "fok" }), { status: "killed", filled: 0 }); eq(x.halted(), false); },
 // 冰山
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 5, peak: 2 }); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 2 }); x.submit({ id: 3, user: "c", side: "buy", price: 100, qty: 3 }); eq(x.trades.map(t => [t.sellId, t.qty]), [[1, 2], [2, 1]]); eq(x.book().asks, [[100, 3]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 5, peak: 2 }); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 2 }); x.submit({ id: 3, user: "c", side: "buy", price: 100, qty: 5 }); eq(x.trades.map(t => [t.sellId, t.qty]), [[1, 2], [2, 2], [1, 1]]); eq(x.book().asks, [[100, 1]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 3 }); eq(x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 5, peak: 1 }), { status: "open", filled: 3 }); eq(x.trades[0].qty, 3); eq(x.book().bids, [[100, 1]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 5, peak: 2 }); x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 1 }); eq(x.cancel(1), true); eq(x.account("a").lockedItem, 0); eq(x.account("a").item, 999); },
 // 熔断
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 2 }); x.submit({ id: 2, user: "b", side: "sell", price: 111, qty: 2 }); eq(x.submit({ id: 3, user: "c", side: "buy", price: 115, qty: 5 }), { status: "open", filled: 2 }); eq(x.halted(), true); eq(x.book(), { bids: [[115, 3]], asks: [[111, 2]] }); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 110, qty: 2 }); eq(x.submit({ id: 2, user: "c", side: "buy", price: 110, qty: 2 }).filled, 2); eq(x.halted(), false); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 120, qty: 2 }); eq(x.submit({ id: 2, user: "c", side: "buy", price: 125, qty: 2, kind: "ioc" }), { status: "cancelled", filled: 0 }); eq(x.halted(), true); eq(x.submit({ id: 3, user: "c", side: "buy", price: 125, qty: 2, kind: "ioc" }).status, "rejected"); eq(x.submit({ id: 4, user: "c", side: "buy", price: 125, qty: 2, kind: "post" }).status, "open"); eq(x.book().bids, [[125, 2]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 1 }); x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 1 }); x.submit({ id: 3, user: "a", side: "sell", price: 120, qty: 2 }); x.submit({ id: 4, user: "c", side: "buy", price: 125, qty: 3 }); x.tick(); x.tick(); eq(x.halted(), true); eq(x.trades.length, 1); x.tick(); eq(x.halted(), false); eq(x.trades.length, 2); eq(x.trades[1].price, 120); eq(x.book(), { bids: [[125, 1]], asks: [] }); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 120, qty: 2 }); x.submit({ id: 2, user: "c", side: "buy", price: 125, qty: 1 }); x.submit({ id: 3, user: "d", side: "sell", price: 121, qty: 1 }); x.submit({ id: 4, user: "b", side: "buy", price: 130, qty: 1 }); x.tick(); x.tick(); x.tick(); eq(x.trades.map(t => [t.buyId, t.sellId, t.price]), [[4, 1, 120], [2, 1, 120]]); eq(x.fees, 0); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 120, qty: 2 }); x.submit({ id: 2, user: "c", side: "buy", price: 125, qty: 1 }); x.submit({ id: 3, user: "c", side: "sell", price: 118, qty: 1 }); x.tick(); x.tick(); x.tick(); eq(x.book().asks, [[120, 1]]); eq(x.trades.length, 1); },
 // 止损
 () => { const x = N(); eq(x.submit({ id: 1, user: "a", side: "buy", price: 105, qty: 1, stop: 100 }).status, "pending"); eq(x.account("a").lockedCoin, 105); eq(x.book().bids, []); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 1 }); x.submit({ id: 3, user: "c", side: "buy", price: 100, qty: 1 }); eq(x.book().bids, [[105, 1]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 1 }); x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 1 }); eq(x.submit({ id: 3, user: "c", side: "buy", price: 101, qty: 1, stop: 99 }), { status: "pending", filled: 0 }); eq(x.book().bids, [[101, 1]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 1, stop: 100 }); x.tick(); eq(x.book().bids, []); },
 () => { const x = N(); x.submit({ id: 10, user: "a", side: "sell", price: 104, qty: 1 }); x.submit({ id: 11, user: "a", side: "sell", price: 106, qty: 1 }); x.submit({ id: 1, user: "b", side: "buy", price: 104, qty: 1, stop: 100 }); x.submit({ id: 2, user: "c", side: "buy", price: 107, qty: 1, stop: 104 }); x.submit({ id: 3, user: "d", side: "buy", price: 101, qty: 1 , stop: 100}); x.submit({ id: 4, user: "d", side: "sell", price: 100, qty: 1 }); x.submit({ id: 5, user: "c", side: "buy", price: 100, qty: 1 }); eq(x.trades.map(t => t.price), [100, 104, 106]); eq(x.book().bids, [[101, 1]]); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 1, stop: 100, ttl: 1 }); x.tick(); eq(x.account("a").lockedCoin, 0); eq(x.cancel(1), false); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 100, qty: 1 }); x.submit({ id: 2, user: "b", side: "buy", price: 100, qty: 1 }); x.submit({ id: 8, user: "a", side: "sell", price: 120, qty: 1 }); x.submit({ id: 3, user: "c", side: "buy", price: 120, qty: 1 }); eq(x.halted(), true); eq(x.submit({ id: 4, user: "d", side: "buy", price: 90, qty: 1, stop: 100 }).status, "pending"); eq(x.book().bids.length, 1); x.tick(); x.tick(); x.tick(); eq(x.book().bids, [[90, 1]]); },
 // 过期
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "buy", price: 100, qty: 3, ttl: 2 }); x.tick(); eq(x.book().bids, [[100, 3]]); x.submit({ id: 2, user: "b", side: "sell", price: 100, qty: 1 }); x.tick(); eq(x.book().bids, []); eq(x.account("a").coin, 100000 - 100); eq(x.account("a").lockedCoin, 0); },
 () => { const x = N(); x.submit({ id: 1, user: "a", side: "sell", price: 120, qty: 1 }); x.submit({ id: 2, user: "b", side: "buy", price: 120, qty: 1, ttl: 3 }); eq(x.halted(), true); x.tick(); x.tick(); x.tick(); eq(x.trades.length, 0); eq(x.book().asks, [[120, 1]]); },
];
function fuzz(seed) {
  let s = seed; const rnd = n => (s = (s * 1103515245 + 12345) & 0x7fffffff) % n;
  const mk = C => new C({ accounts: { a: { coin: 5000, item: 30 }, b: { coin: 5000, item: 30 }, c: { coin: 5000, item: 30 } }, ref: 100 });
  const x = mk(Exchange), y = mk(Ref); const us = ["a", "b", "c"];
  for (let i = 0; i < 80; i++) {
    const r = rnd(10);
    if (r === 0) { x.tick(); y.tick(); }
    else if (r === 1) { const id = 1 + rnd(i + 1); eq(x.cancel(id), y.cancel(id)); }
    else {
      const q = { id: i + 1, user: us[rnd(3)], side: rnd(2) ? "buy" : "sell", price: 88 + rnd(26), qty: 1 + rnd(5) };
      const k = rnd(12);
      if (k === 0) q.kind = "ioc"; if (k === 1) q.kind = "fok"; if (k === 2) q.kind = "post"; if (k === 3) q.peak = 1 + rnd(q.qty); if (k === 4) q.stop = 92 + rnd(16); if (k === 5) q.ttl = 1 + rnd(3);
      eq(x.submit({ ...q }), y.submit({ ...q }));
    }
    eq(x.book(), y.book());
    for (const u of us) eq(x.account(u), y.account(u));
    eq(x.fees, y.fees); eq(x.halted(), y.halted());
    const coin = us.reduce((t, u) => t + x.account(u).coin + x.account(u).lockedCoin, x.fees);
    eq(coin, 15000);
  }
}
let ok = 0; const miss = [];
T.forEach((f, i) => { try { f(); ok++; } catch (e) { miss.push(i); if (process.env.V) console.error(i, e.message.slice(0, 300)); } });
let fz = 0; const F = 60;
for (let i = 1; i <= F; i++) { try { fuzz(i * 7919); fz++; } catch (e) { if (process.env.V) console.error("fuzz", i, e.message.slice(0, 200)); } }
console.log(JSON.stringify({ ok, n: T.length, miss, fz, F }));
