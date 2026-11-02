const DAY = 86400000, TZ = 8 * 3600000;

function dayKey(ms) {
  return Math.floor((ms + TZ) / DAY);
}

// 1970-01-01 是周四，加 3 让周一成为每周第一天
function weekKey(ms) {
  return Math.floor((dayKey(ms) + 3) / 7);
}

function sameDay(a, b) {
  return dayKey(a) === dayKey(b);
}

module.exports = { DAY, dayKey, weekKey, sameDay };
