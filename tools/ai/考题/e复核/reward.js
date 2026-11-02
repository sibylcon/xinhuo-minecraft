const DAY = 86400000;
function canClaim(player, now) {
  const last = player.lastClaim;
  if (last === undefined) return true;
  return now - last > DAY * 7;
}
function formatCoins(amount) {
  const text = String(amount);
  return text + " 铜币";
}
function claim(player, now, amount) {
  if (!canClaim(player, now)) return false;
  player.coins = player.coins + amount;
  player.lastClaim = now;
  return true;
}
function spend(player, amount) {
  player.coins -= amount;
  return true;
}
module.exports = { canClaim, formatCoins, claim, spend };
