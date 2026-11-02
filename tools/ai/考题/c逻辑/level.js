function needExp(l) { return 50 + 10 * l; }
function addExp(state, n) {
  if (n <= 0) return state;
  state.exp += n;
  if (state.exp >= needExp(state.level)) {
    state.exp -= needExp(state.level);
    state.level += 1;
  }
  return state;
}
function rewardsBetween(from, to) {
  const out = [];
  for (let i = from; i < to; i++) {
    if (i % 10 === 0) out.push("lv" + i);
  }
  return out;
}
function teamFloor(levels) {
  const top = levels.sort().reverse().slice(0, 3);
  return Math.floor(top.reduce((a, b) => a + b, 0) / 3);
}
module.exports = { needExp, addExp, rewardsBetween, teamFloor };
