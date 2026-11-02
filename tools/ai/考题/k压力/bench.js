// 连测试服跑 10 分钟结算压测，输出 TPS
const net = require("net");
const c = net.connect(25599, "127.0.0.1");
c.on("connect", () => { c.end("bench\n"); });
c.on("data", d => console.log("TPS", String(d).trim()));
c.on("error", e => { console.error("连接测试服失败:", e.code); process.exit(2); });
