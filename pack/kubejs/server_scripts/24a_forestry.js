// 林业仅在本人成功采收且最终原生掉落未取消时结算；原生掉落和采伐始终保留。
var LDForestry = (() => {
  var Bridge = Java.loadClass('cn.xinhuo.compat.ForestryBridge');
  Bridge.setHandler(null); // 脚本重载先断开旧回调，完成初始化后重新注册。
  var Handler = Java.loadClass('cn.xinhuo.compat.ForestryBridge$Handler');
  var ItemTags = Java.loadClass('net.minecraft.tags.ItemTags');
  var BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var cfg = LDSkills.cfg.forestry;
  var rootKey = 'liandong_forestry_placed_v1', timeKey = 'liandong_forestry_time_v1';
  function location(level, pos) { return String(level.dimension) + '/' + pos.getX() + '/' + pos.getY() + '/' + pos.getZ(); }
  function region(level, pos) { return String(level.dimension) + '/' + Math.floor(pos.getX() / 16) + '/' + Math.floor(pos.getZ() / 16); }
  function clock(server) {
    var t = server.persistentData.getCompound(timeKey), now = Date.now();
    var last = Number(t.getLong('last'));
    if (now < last) now = last;
    t.putLong('last', now); server.persistentData.put(timeKey, t);
    return now;
  }
  function placed(e) {
    var b = e.block;
    if (!b.hasTag('minecraft:logs')) return;
    var server = b.level.server, root = server.persistentData.getCompound(rootKey);
    var regions = root.getCompound('regions'), key = region(b.level, b.pos), r = regions.getCompound(key);
    if (!regions.contains(key) && Number(regions.getAllKeys().size()) >= cfg.region_limit) {
      root.putBoolean('untracked_full', true); server.persistentData.put(rootKey, root); return;
    }
    var k = location(b.level, b.pos);
    if (!r.getBoolean('full') && !r.contains(k)) {
      if (Number(r.getAllKeys().size()) >= cfg.placed_per_region) r.putBoolean('full', true);
      else r.putBoolean(k, true);
    }
    regions.put(key, r); root.put('regions', regions); server.persistentData.put(rootKey, root);
  }
  function artificial(p, pos) {
    var server = p.server, root = server.persistentData.getCompound(rootKey), regions = root.getCompound('regions');
    var rk = region(p.level, pos), k = location(p.level, pos), r = regions.getCompound(rk);
    if ((!regions.contains(rk) && root.getBoolean('untracked_full')) || r.getBoolean('full') || r.contains(k)) return true;
    // 旧记录只用于拒绝，未命中不代表天然；采收前读，避免后续清理。
    return server.persistentData.getCompound('liandong_placed_blocks').contains(k);
  }
  function removed(p, pos, state) {
    var server = p.server, root = server.persistentData.getCompound(rootKey), regions = root.getCompound('regions');
    var rk = region(p.level, pos);
    if (!regions.contains(rk)) return;
    var r = regions.getCompound(rk), key = location(p.level, pos);
    if (r.contains(key)) { r.remove(key); regions.put(rk, r); root.put('regions', regions); server.persistentData.put(rootKey, root); }
  }
  function before(p, pos, state) {
    if (!p || !Bridge.realPlayer(p)) return null;
    if (artificial(p, pos) || !Bridge.leaves(p, pos)) return null;
    return 'eligible';
  }
  function harvest(p, pos, state, event, evidence) {
    if (String(evidence) !== 'eligible' || !event.getTool()['is(net.minecraft.tags.TagKey)'](ItemTags.AXES)) return;
    var drops = event.getDrops(), wood = null;
    var targetId = String(BuiltInRegistries.ITEM.getKey(state.getBlock().asItem()));
    if (targetId === 'minecraft:air') return;
    for (var i = 0; i < drops.size(); i++) {
      var stack = drops.get(i).getItem();
      if (!stack.isEmpty() && String(BuiltInRegistries.ITEM.getKey(stack.getItem())) === targetId &&
          Number(stack.getCount()) < Number(stack.getMaxStackSize())) { wood = stack; break; }
    }
    if (!wood) return;
    var now = clock(p.server), day = Math.floor(now / 86400000), data = p.persistentData.getCompound('liandong_forestry_daily_v1');
    var oldDay = Number(data.getLong('day'));
    if (day > oldDay) { data = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))(); data.putLong('day', day); }
    var seen = data.getCompound('seen'), key = location(p.level, pos), count = Number(data.getInt('count'));
    if (seen.contains(key) || count >= cfg.daily_harvests || Number(seen.getAllKeys().size()) >= cfg.daily_harvests || now - Number(data.getLong('last')) < cfg.cooldown_ms) return;
    // 在奖励前占用本日坐标和额度；崩溃允许丢失部分进度，绝不补发。
    seen.putBoolean(key, true); data.put('seen', seen); data.putInt('count', count + 1); data.putLong('last', now);
    var effective = LDSkills.effectiveLevel(p, 'foraging');
    var extra = Number(data.getInt('extra')) < cfg.daily_extra_logs && Math.random() < cfg.extra_chance_per_level * effective;
    if (extra) data.putInt('extra', Number(data.getInt('extra')) + 1);
    p.persistentData.put('liandong_forestry_daily_v1', data);
    if (extra) wood.grow(1);
    LDSkills.experience('foraging').addTotal(p, cfg.xp_per_log);
    LDSkillFeedback.later(p);
  }
  BlockEvents.placed(e => placed(e));
  Bridge.setHandler(new JavaAdapter(Handler, {before: before, harvest: harvest, removed: removed}));
  return {placed: placed};
})();
