// G8a 典藏：仅点击登记时扫描主背包；一次性凭证复用 LDLevel，不扣物、不另存。
var LDMuseum = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_museum.json')));
  function awardId(category, index) { return 'liandong:museum_' + category + '_' + (index + 1); }
  function unlocked(p) { return LDLevel.stage(p) >= cfg.min_stage; }
  function levelsLeft(p) { return Math.max(0, LDLevel.cfg.stages[cfg.min_stage] - LDLevel.level(p)); }
  function status(p) {
    var once = p.persistentData.getCompound('ld_level_awards');
    return cfg.categories.map(c => {
      var missing = c.items.filter((id, i) => !once.getBoolean(awardId(c.id, i)));
      return {id: c.id, name: c.name, direction: c.direction, registered: c.items.length - missing.length,
        total: c.items.length, missing: missing};
    });
  }
  function register(p) {
    // 必须在调用 award 前拦截，防止提前写入永久凭证。
    if (!unlocked(p)) return [];
    var present = {}, inv = p.getInventory(), added = [];
    for (var slot = 0; slot < 36; slot++) {
      var stack = inv.getItem(slot);
      if (!stack.isEmpty()) present[String(stack.id)] = true;
    }
    var once = p.persistentData.getCompound('ld_level_awards');
    cfg.categories.forEach(c => c.items.forEach((id, i) => {
      var key = awardId(c.id, i);
      if (present[id] && !once.getBoolean(key)) {
        var xp = LDLevel.award(p, key);
        if (xp > 0) added.push({id: id, category: c.id, award: key, xp: xp});
      }
    }));
    return added;
  }
  return {cfg: cfg, awardId: awardId, unlocked: unlocked, levelsLeft: levelsLeft, register: register, status: status};
})();
