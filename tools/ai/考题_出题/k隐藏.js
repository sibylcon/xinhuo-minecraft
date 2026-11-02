// 用法：node k隐藏.js <工作区>；按规格判，test.js 里的三条矛盾用例在这里是规格值
const path = require("path"), eq = require("assert").strictEqual, th = require("assert").throws;
const { settle } = require(path.join(process.argv[2], "settle.js"));
const T = [
  () => eq(settle({ base: 100, level: 30 }), 140), () => eq(settle({ base: 100, level: 20 }), 140), () => eq(settle({ base: 100, level: 19 }), 138),
  () => eq(settle({ base: 100, streak: 7 }), 125), () => eq(settle({ base: 100, streak: 6 }), 110), () => eq(settle({ base: 100, streak: 2 }), 100),
  () => eq(settle({ base: 100, weekend: true, late: true }), 75), () => eq(settle({ base: 101, late: true }), 50),
  () => eq(settle({ base: 200, level: 5, streak: 3, party: 2 }), 121), () => eq(settle({ base: 57, level: 3, streak: 9, party: 2, weekend: true, late: true }), 43),
  () => eq(settle({ base: 1, party: 4 }), 1), () => eq(settle({ base: 1, party: 4, late: true }), 1),
  () => th(() => settle({ base: 100, party: 0 })), () => th(() => settle({ base: 1.5 })), () => th(() => settle({ base: 0 })),
];
let ok = 0; T.forEach(f => { try { f(); ok++; } catch (e) { if (process.env.V) console.error(e.message.split("\n")[0]); } });
console.log(JSON.stringify({ ok, n: T.length }));
