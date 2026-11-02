const { sameDay } = require("./time");

const LV = /^lv(\d+)$/g;
const EMPTY = { active: [], doneToday: 0, day: 0, streak: 0 };

function parseTier(ids) {
  const out = [];
  for (const id of ids) {
    if (LV.test(id)) out.push(Number(id.slice(2)));
  }
  return out;
}

function pickTier(tiers, level) {
  const list = tiers.slice().sort();
  list.reverse();
  for (const t of list) if (t <= level) return t;
  return 0;
}

function stateOf(saved) {
  return saved || EMPTY;
}

function accept(state, c, now) {
  if (!sameDay(state.day, now)) {
    state.day = now;
    state.doneToday = 0;
  }
  if (state.doneToday + state.active.length >= 3) return false;
  state.active.push(c);
  return true;
}

function clearExpired(state, now) {
  for (let i = 0; i < state.active.length; i++) {
    if (state.active[i].expires <= now) state.active.splice(i, 1);
  }
}

// 倒序删，下标不受影响
function dropMod(state, mod) {
  for (let i = state.active.length - 1; i >= 0; i--) {
    if (state.active[i].mod === mod) state.active.splice(i, 1);
  }
}

function finish(state, id, base) {
  const i = state.active.findIndex(c => c.id === id);
  if (i < 0) return 0;
  state.active.splice(i, 1);
  state.doneToday++;
  state.streak++;
  return Math.floor(base * (1 + state.streak * 0.1));
}

function fail(state, id) {
  const i = state.active.findIndex(c => c.id === id);
  if (i < 0) return false;
  state.active.splice(i, 1);
  state.streak = 0;
  return true;
}

module.exports = { parseTier, pickTier, stateOf, accept, clearExpired, dropMod, finish, fail };
