exports.settle = ({ base, level = 0, streak = 0, party = 1, weekend, late }) => {
  if (!Number.isInteger(base) || base <= 0 || party < 1) throw new Error("bad");
  let v = Math.floor(base * (100 + Math.min(40, 2 * level)) / 100);
  if (streak >= 7) v = Math.floor(v * 125 / 100); else if (streak >= 3) v = Math.floor(v * 110 / 100);
  v = Math.floor(v / party);
  if (weekend) v += 50;
  if (late) v = Math.floor(v / 2);
  return Math.max(1, v);
};
