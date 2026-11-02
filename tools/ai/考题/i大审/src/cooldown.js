const config = require("./config");
const until = new Map();

function start(player, now) {
  until.set(player, now + config.cooldownSeconds);
}

function ready(player, now) {
  const u = until.get(player);
  return u === undefined || now >= u;
}

function reset() {
  until.clear();
}

module.exports = { start, ready, reset };
