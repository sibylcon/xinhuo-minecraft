// XH7 猎场 I 本人试炼；探索需要安全落点附近开始的服务器接受行走统计。
var XHTrial = (() => {
  var cfg = LDLevel.cfg.civilization.promotions['1'].trial_criteria;
  var explorationRule = String(JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json'))).exploration_rule);
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Regions = Java.tryLoadClass('cn.xinhuo.region.RegionRules');
  var ledgerKey = 'xh7_trial_hunting_1_v1', damageKey = 'xh7_trial_damage_v1';
  var pendingHits = {}, movement = {};

  function realPlayer(p) { return p instanceof ServerPlayer && !(p instanceof FakePlayer); }
  function realSurvival(p) {
    return realPlayer(p) && String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL';
  }
  function source(mob) {
    if (!Regions || !mob || String(mob.type) !== String(cfg.entity)) return null;
    var tag = Regions.source(mob);
    if (!tag || String(tag.getString('dimension')) !== String(cfg.dimension) ||
        String(tag.getString('region')) !== String(cfg.region) ||
        cfg.spawn_reasons.indexOf(String(tag.getString('spawn_reason'))) < 0 || Number(tag.getInt('version')) <= 0) return null;
    return tag;
  }
  function inside(entity) {
    if (!Regions || !entity) return false;
    var tag = Regions.regionAt(entity.level, entity.blockPosition());
    return !!tag && String(tag.getString('dimension')) === String(cfg.dimension) &&
      String(tag.getString('region')) === String(cfg.region) && Number(tag.getInt('version')) > 0;
  }
  function frameKey(mob) { return String(mob.uuid); }
  function pre(e) {
    var mob = e.getEntity();
    if (!source(mob)) return;
    var key = frameKey(mob), stack = pendingHits[key] || [];
    stack.push({health: Number(mob.getHealth()), ambiguous: stack.length > 0});
    // 同实体伤害重入时不猜测任何一层的实际生命差。
    if (stack.length > 1) {
      stack.forEach(f => { f.ambiguous = true; });
      var record = mob.persistentData.getCompound(damageKey);
      record.putBoolean('ambiguous', true); mob.persistentData.put(damageKey, record);
    }
    pendingHits[key] = stack;
  }
  function post(e) {
    var mob = e.getEntity(), key = frameKey(mob), stack = pendingHits[key];
    if (!stack || !stack.length) return;
    var frame = stack.pop(); if (!stack.length) delete pendingHits[key];
    if (frame.ambiguous || !source(mob)) return;
    var after = Number(mob.getHealth()), amount = Number(e.getNewDamage());
    if (!isFinite(frame.health) || !isFinite(after) || !isFinite(amount) || frame.health <= 0 || amount <= 0) return;
    // Post 的 newDamage 已扣护甲、魔法与吸收；生命已减，致死时限制到伤前生命。
    var actual = Math.max(0, Math.min(frame.health, amount, frame.health - after));
    if (!(actual > 0)) return;
    var data = mob.persistentData, record = data.getCompound(damageKey);
    record.putDouble('total', Number(record.getDouble('total')) + actual);
    var attacker = e.getSource().actual;
    if (realSurvival(attacker) && inside(attacker)) {
      var credits = record.getCompound('players'), id = String(attacker.uuid);
      credits.putDouble(id, Number(credits.getDouble(id)) + actual); record.put('players', credits);
    }
    data.put(damageKey, record);
  }
  function progress(p) {
    if (!realPlayer(p)) return {kills: 0, required: Number(cfg.kills), exploration: false, completed: false};
    var root = p.server.persistentData.getCompound(ledgerKey), user = root.getCompound(String(p.uuid));
    var count = user.getCompound('kills').getAllKeys().size();
    var explored = user.getBoolean('exploration') && String(user.getString('exploration_rule')) === explorationRule;
    return {kills: Math.min(Number(cfg.kills), Number(count)), required: Number(cfg.kills), exploration: explored, completed: explored && Number(count) >= Number(cfg.kills)};
  }
  function completed(p) { return progress(p).completed; }
  // 仅猎场I玩家每10 tick采样：原生行走统计才会随服务端接受的移动增长。
  function forgetMovement(p) { if (p) delete movement[String(p.uuid)]; }
  function observeMovement(p, region) {
    if (!realSurvival(p) || !region || region.id !== String(cfg.region) || !XHHunting.allowed(p, region)) { forgetMovement(p); return; }
    var origin = XHHunting.landing(region.id), policy = XHHunting.cfg;
    if (!origin) { forgetMovement(p); return; }
    var stats = p.getStats(), count = Number(stats.getWalkDistance()) + Number(stats.getSprintDistance()) + Number(stats.getCrouchDistance());
    var x = Number(p.getX()), y = Number(p.getY()), z = Number(p.getZ()), id = String(p.uuid), prev = movement[id];
    if (![count,x,y,z].every(Number.isFinite)) { forgetMovement(p); return; }
    var inSafe = XHHunting.safe(p.level,p.blockPosition(),region);
    if (inSafe) { movement[id] = {count:count, x:x, y:y, z:z, lastCount:count}; return; }
    if (!prev || count < prev.lastCount) { forgetMovement(p); return; }
    var step = Math.sqrt(Math.pow(x-prev.x,2)+Math.pow(y-prev.y,2)+Math.pow(z-prev.z,2));
    if (step > Number(policy.max_sample_step)) { forgetMovement(p); return; }
    prev.x=x; prev.y=y; prev.z=z; prev.lastCount=count;
    var distance = Math.hypot(x-(Number(origin.x)+0.5),z-(Number(origin.z)+0.5));
    if (count-prev.count < Number(policy.exploration_walk_cm) || distance < Number(policy.exploration_distance)) return;
    var root = p.server.persistentData.getCompound(ledgerKey), user = root.getCompound(id);
    if (!user.getBoolean('exploration') || String(user.getString('exploration_rule')) !== explorationRule) {
      user.putBoolean('exploration',true); user.putString('exploration_rule',explorationRule);
      user.putString('exploration_region',region.id); root.put(id,user); p.server.persistentData.put(ledgerKey,root);
      p.tell('§a猎场 I 的本人探索已记录，继续完成三只自然僵尸试炼。');
    }
    forgetMovement(p);
  }
  function award(mob, server) {
    // 等事件返回并确认原版进入 DYING，排除取消死亡的其他监听器。
    if (mob.isRemoved() || String(mob.getPose()) !== 'DYING' || !source(mob)) return;
    var record = mob.persistentData.getCompound(damageKey), total = Number(record.getDouble('total'));
    if (record.getBoolean('ambiguous') || !isFinite(total) || !(total > 0)) return;
    var players = record.getCompound('players'), root = server.persistentData.getCompound(ledgerKey);
    var mobId = String(mob.uuid), threshold = Number(cfg.minimum_damage_fraction);
    players.getAllKeys().forEach(k => {
      var id = String(k), value = Number(players.getDouble(id));
      if (!isFinite(value) || value <= 0 || value / total < threshold) return;
      var user = root.getCompound(id), kills = user.getCompound('kills');
      if (kills.contains(mobId) || Number(kills.getAllKeys().size()) >= Number(cfg.kills)) return;
      kills.putBoolean(mobId, true); user.put('kills', kills); root.put(id, user);
    });
    server.persistentData.put(ledgerKey, root);
  }
  function death(e) {
    var mob = e.getEntity();
    if (!source(mob) || !inside(mob) || !realSurvival(e.getSource().actual)) return;
    var server = mob.server;
    server.scheduleInTicks(1, () => award(mob, server));
  }
  return {progress: progress, completed: completed, observeMovement: observeMovement, forgetMovement: forgetMovement, pre: pre, post: post, death: death};
})();
var XHTrialPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre'), e => XHTrial.pre(e));
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post'), e => XHTrial.post(e));
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent'), e => XHTrial.death(e));

PlayerEvents.loggedOut(e => XHTrial.forgetMovement(e.player));
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'), e => XHTrial.forgetMovement(e.getEntity()));
