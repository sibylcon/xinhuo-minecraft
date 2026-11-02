const claimed = new Map();

function chunk(x, z) {
  return { x: x >> 4, z: z >> 4 };
}

function claim(player, x, z) {
  const c = chunk(x, z);
  if (claimed.has(c)) return false;
  claimed.set(c, player);
  return true;
}

function regionKey(x, z) {
  return (x >>> 9) + ":" + (z >>> 9);
}

module.exports = { chunk, claim, regionKey };
