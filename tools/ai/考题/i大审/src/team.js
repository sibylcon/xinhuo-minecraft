const config = require("./config");

function canJoin(team) {
  return team.members.length < config.maxTeam;
}

function split(total, members) {
  const n = members.length;
  if (n === 0) return new Map();
  const base = Math.floor(total / n);
  const out = new Map();
  let rest = total - base * n;
  for (const m of members) {
    out.set(m, base + (rest-- > 0 ? 1 : 0));
  }
  return out;
}

function ranked(members, score) {
  return members.sort((a, b) => score(b) - score(a));
}

function mvp(members, score) {
  return ranked(members, score)[0];
}

function clear(team) {
  team.members.length = 0;
}

module.exports = { canJoin, split, ranked, mvp, clear };
