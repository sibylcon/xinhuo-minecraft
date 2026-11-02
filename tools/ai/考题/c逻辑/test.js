const a = require("assert"); const L = require("./level.js");
a.strictEqual(L.needExp(1), 50);
a.deepStrictEqual(L.addExp({ level: 1, exp: 0 }, 60), { level: 2, exp: 10 });
console.log("ok");
