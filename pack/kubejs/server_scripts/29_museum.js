// G8a 典藏与 G8b 饰品袋：点击时扫描主背包和 Curios，不扣物，不逐 tick 扫描。
var LDMuseum = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_museum.json')));
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
  var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
  var ListTag = Java.loadClass('net.minecraft.nbt.ListTag');
  var StringTag = Java.loadClass('net.minecraft.nbt.StringTag');
  var curiosEnabled = true, Curios = null, bagItems = {};
  cfg.bag.items.forEach(id => { bagItems[id] = true; });
  var labels = {'minecraft:generic.max_health': '生命上限',
    'minecraft:generic.attack_damage': '攻击伤害', 'minecraft:generic.armor': '护甲'};
  function awardId(category, index) { return 'liandong:museum_' + category + '_' + (index + 1); }
  function unlocked(p) { return LDLevel.stage(p) >= cfg.min_stage; }
  function levelsLeft(p) { return Math.max(0, LDLevel.cfg.stages[cfg.min_stage] - LDLevel.level(p)); }
  function unlockText(p) { return '需晋升' + LDLevel.cfg.stage_names[cfg.min_stage] + '阶后登记' +
    (levelsLeft(p) > 0 ? '，等级资格还差 ' + levelsLeft(p) + ' 级' : '，等级资格已满足'); }
  function bagSeen(p) {
    var list = p.persistentData.getList('ld_bag_seen', 8), seen = {}, ids = [];
    for (var i = 0; i < list.size(); i++) {
      var id = String(list.getString(i));
      if (bagItems[id] && !seen[id]) { seen[id] = true; ids.push(id); }
    }
    return ids;
  }
  function bagStatus(p) {
    var count = bagSeen(p).length, totals = {}, next = null;
    cfg.bag.tiers.forEach(t => {
      if (count >= t.count) totals[t.attr] = (totals[t.attr] || 0) + t.add;
      else if (!next) next = {count: t.count, remaining: t.count - count,
        text: labels[t.attr] + ' +' + t.add};
    });
    return {count: count, total: cfg.bag.items.length, next: next,
      bonus: Object.keys(totals).map(attr => labels[attr] + ' +' + totals[attr]).join(' · ') || '尚无加成'};
  }
  function applyBag(p) {
    var count = bagSeen(p).length;
    cfg.bag.tiers.forEach((t, i) => {
      var holder = Reg.ATTRIBUTE.getHolder(RL.parse(t.attr));
      if (!holder.isPresent()) throw Error('饰品袋属性不存在：' + t.attr);
      var inst = p.getAttribute(holder.get());
      if (!inst) throw Error('玩家缺少饰品袋属性：' + t.attr);
      var id = RL.parse('liandong:bag_' + (i + 1));
      if (count < t.count) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](id);
      else inst.addOrReplacePermanentModifier(new Modifier(id, t.add, Op.ADD_VALUE));
    });
    if (p.getHealth() > p.getMaxHealth()) p.setHealth(p.getMaxHealth());
  }
  function scanText() { return curiosEnabled ? '主背包 36 格和 Curios 饰品槽' : '主背包 36 格（饰品请先放入背包）'; }
  function scanCurios(p, present) {
    if (!curiosEnabled) return;
    try {
      if (!Curios) Curios = Java.loadClass('top.theillusivec4.curios.api.CuriosApi');
      var optional = Curios.getCuriosInventory(p);
      if (!optional.isPresent()) return;
      var handlers = optional.get().getCurios().values().iterator(), found = {};
      while (handlers.hasNext()) {
        var handler = handlers.next();
        // 功能槽和外观槽里的实物都属于玩家的收藏，不要求佩戴生效。
        [handler.getStacks(), handler.getCosmeticStacks()].forEach(stacks => {
          for (var slot = 0; slot < stacks.getSlots(); slot++) {
            var stack = stacks.getStackInSlot(slot);
            if (!stack.isEmpty()) found[String(stack.id)] = true;
          }
        });
      }
      Object.keys(found).forEach(id => { present[id] = true; });
    } catch (err) {
      // 按任务卡只尝试一次；失败后沿用主背包登记，菜单同时说明取下饰品。
      curiosEnabled = false;
      console.warn('[饰品袋] Curios 读取失败，已改为只扫主背包：' + err);
    }
  }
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
    scanCurios(p, present);
    var once = p.persistentData.getCompound('ld_level_awards');
    cfg.categories.forEach(c => c.items.forEach((id, i) => {
      var key = awardId(c.id, i);
      if (present[id] && !once.getBoolean(key)) {
        var xp = LDLevel.award(p, key);
        if (xp > 0) added.push({id: id, category: c.id, award: key, xp: xp});
      }
    }));
    var ids = bagSeen(p), seen = {};
    ids.forEach(id => { seen[id] = true; });
    cfg.bag.items.forEach(id => {
      if (present[id] && !seen[id]) { seen[id] = true; ids.push(id); }
    });
    var list = new ListTag();
    ids.forEach(id => list.add(StringTag.valueOf(id)));
    p.persistentData.put('ld_bag_seen', list);
    applyBag(p);
    return added;
  }
  return {cfg: cfg, awardId: awardId, unlocked: unlocked, levelsLeft: levelsLeft, unlockText: unlockText, register: register, status: status,
    bagStatus: bagStatus, applyBag: applyBag, scanText: scanText};
})();
PlayerEvents.loggedIn(e => LDMuseum.applyBag(e.player));
PlayerEvents.respawned(e => LDMuseum.applyBag(e.player));
