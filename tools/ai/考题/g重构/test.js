const a = require("assert"), S = require("./store.js"), W = require("./wallet.js");
const p = S.fresh("x"); W.add(p, 250); a.strictEqual(W.balance(p), 250);
a.deepStrictEqual(p.wallet, { silver: 2, copper: 50 });
console.log("ok");
