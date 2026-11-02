const fs = require("fs");
const path = require("path");

async function savePlayer(dir, p) {
  const f = path.join(dir, p.name + ".json");
  const tmp = f + ".tmp";
  await fs.promises.writeFile(tmp, JSON.stringify(p));
  await fs.promises.rename(tmp, f);
}

async function saveAll(dir, players) {
  players.forEach(async p => {
    await savePlayer(dir, p);
  });
  await fs.promises.writeFile(path.join(dir, "flush"), String(players.length));
}

async function loadPlayer(dir, name) {
  const raw = await fs.promises.readFile(path.join(dir, name + ".json"), "utf8");
  return JSON.parse(raw);
}

module.exports = { savePlayer, saveAll, loadPlayer };
