// 猎场 I/II 本人试炼；探索需要安全落点附近开始的服务器接受行走统计。
var XHTrial = (() => {
  function criteria(target) { var rule = LDLevel.cfg.civilization.promotions[String(target || 1)]; return rule && rule.trial_criteria; }
  function ledger(target) { return Number(target) === 5 ? 'xh_stage6_trial_v1' : Number(target) === 4 ? 'xh_stage5_trial_v1' : Number(target) === 3 ? 'xh_stage4_trial_v1' : Number(target) === 2 ? 'xh14_trial_hunting_2_v1' : 'xh7_trial_hunting_1_v1'; }
  var explorationRule = String(JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json'))).exploration_rule);
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Regions = Java.tryLoadClass('cn.xinhuo.region.RegionRules');
  var damageKey = 'xh7_trial_damage_v1';
  var pendingHits = {}, movement = {};

  function realPlayer(p) { return p instanceof ServerPlayer && !(p instanceof FakePlayer); }
  function realSurvival(p) {
    return realPlayer(p) && String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL';
  }
  function source(mob) {
    if (!Regions || !mob) return 0;
    var tag = Regions.source(mob); if (!tag || Number(tag.getInt('version')) <= 0) return 0;
    var target = 0;
    [1, 2, 3, 4, 5].forEach(t => {
      var cfg = criteria(t);
      if (cfg && String(mob.type) === String(cfg.entity) && String(tag.getString('dimension')) === String(cfg.dimension) &&
          String(tag.getString('region')) === String(cfg.region) && cfg.spawn_reasons.indexOf(String(tag.getString('spawn_reason'))) >= 0) target = t;
    });
    return target;
  }
  function inside(entity, target) {
    var cfg = criteria(target);
    if (!Regions || !entity || !cfg) return false;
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
    if (realSurvival(attacker) && (source(mob) !== 5 || LDLevel.stage(attacker) >= 4) && inside(attacker, source(mob))) {
      var credits = record.getCompound('players'), id = String(attacker.uuid);
      credits.putDouble(id, Number(credits.getDouble(id)) + actual); record.put('players', credits);
    }
    data.put(damageKey, record);
  }
  function progress(p, target) {
    target = Number(target || 1); var cfg = criteria(target);
    if (target === 8 || target === 9) {
      var receipt = realPlayer(p) ? p.server.persistentData.getCompound('xh_stage9_dragon_trial_v1').getCompound(String(p.uuid)) : null;
      var doneDragon = !!receipt && receipt.getInt('version') === 1 && String(receipt.getString('rule')) === 'xh_stage9:trial_dragon_melee_v1' && String(receipt.getString('player')) === String(p.uuid) && receipt.hasUUID('dragon') && Number.isFinite(Number(receipt.getDouble('max_health'))) && Number.isFinite(Number(receipt.getDouble('damage'))) && Number(receipt.getDouble('max_health')) > 0 && Number(receipt.getDouble('damage')) >= Number(receipt.getDouble('max_health')) * 0.20;
      return {kills:doneDragon ? 1 : 0, required:1, exploration:false, completed:doneDragon};
    }
    if (target === 7) { var endDone = realPlayer(p) && p.server.persistentData.getCompound('xh_stage8_trial_v1').getCompound(String(p.uuid)).getBoolean('end_walk'); return {kills:0, required:0, exploration:endDone, completed:endDone}; }
    if (target === 6) { var done = realPlayer(p) && p.server.persistentData.getCompound('xh_stage7_trial_v1').getCompound(String(p.uuid)).getBoolean('twilight_walk'); return {kills:0, required:0, exploration:done, completed:done}; }
    if (!cfg) return {kills: 0, required: 0, exploration: false, completed: false};
    var ledgerKey = ledger(target);
    if (!realPlayer(p)) return {kills: 0, required: Number(cfg.kills), exploration: false, completed: false};
    var root = p.server.persistentData.getCompound(ledgerKey), user = root.getCompound(String(p.uuid));
    var count = user.getCompound('kills').getAllKeys().size();
    var explored = user.getBoolean('exploration') && String(user.getString('exploration_rule')) === explorationRule;
    var nether = target !== 3 || user.getBoolean('nether_walk_v1');
    return {kills: Math.min(Number(cfg.kills), Number(count)), required: Number(cfg.kills), exploration: explored, nether: nether, completed: explored && nether && Number(count) >= Number(cfg.kills)};
  }
  function completed(p, target) { return progress(p, target).completed; }
  // 对对应猎场每10 tick采样：原生行走统计随服务端接受的移动增长。
  function forgetMovement(p) { if (p) { delete movement[String(p.uuid)]; delete netherMovement[String(p.uuid)]; delete twilightMovement[String(p.uuid)]; delete endMovement[String(p.uuid)]; } }
  function observeMovement(p, region) {
    var target = region && region.id === String(criteria(1).region) ? 1 : region && criteria(2) && region.id === String(criteria(2).region) ? 2 : region && criteria(3) && region.id === String(criteria(3).region) ? 3 : region && criteria(4) && region.id === String(criteria(4).region) ? (LDLevel.stage(p) >= 4 && criteria(5) ? 5 : 4) : 0;
    if (!realSurvival(p) || !target || !XHHunting.allowed(p, region)) { forgetMovement(p); return; }
    var ledgerKey = ledger(target);
    var origin = XHHunting.landing(region.id), policy = XHHunting.cfg;
    if (!origin) { forgetMovement(p); return; }
    var stats = p.getStats(), count = Number(stats.getWalkDistance()) + Number(stats.getSprintDistance()) + Number(stats.getCrouchDistance());
    var x = Number(p.getX()), y = Number(p.getY()), z = Number(p.getZ()), id = String(p.uuid), prev = movement[id];
    if (![count,x,y,z].every(Number.isFinite)) { forgetMovement(p); return; }
    var inSafe = XHHunting.safe(p.level,p.blockPosition(),region);
    if (inSafe) { movement[id] = {target:target, count:count, x:x, y:y, z:z, lastCount:count}; return; }
    if (!prev || prev.target !== target || count < prev.lastCount) { forgetMovement(p); return; }
    var step = Math.sqrt(Math.pow(x-prev.x,2)+Math.pow(y-prev.y,2)+Math.pow(z-prev.z,2));
    if (step > Number(policy.max_sample_step)) { forgetMovement(p); return; }
    prev.x=x; prev.y=y; prev.z=z; prev.lastCount=count;
    var distance = Math.hypot(x-(Number(origin.x)+0.5),z-(Number(origin.z)+0.5));
    if (count-prev.count < Number(policy.exploration_walk_cm) || distance < Number(policy.exploration_distance)) return;
    var root = p.server.persistentData.getCompound(ledgerKey), user = root.getCompound(id);
    if (!user.getBoolean('exploration') || String(user.getString('exploration_rule')) !== explorationRule) {
      user.putBoolean('exploration',true); user.putString('exploration_rule',explorationRule);
      user.putString('exploration_region',region.id); root.put(id,user); p.server.persistentData.put(ledgerKey,root);
      p.tell('§a猎场 ' + (target === 1 ? 'I' : target === 2 ? 'II' : target === 3 ? 'III' : target === 5 ? 'IV（六阶试炼）' : 'IV') + ' 的本人探索已记录，继续完成自然怪物试炼。');
      if (target === 1 && typeof XHResearch !== 'undefined' && typeof XHResearch.recover === 'function') XHResearch.recover(p);
    }
    forgetMovement(p);
  }
  var netherMovement = {};
  var twilightMovement = {};
  var endMovement = {};
  function endTick(e) {
    var p=e.getEntity(), id=String(p.uuid);
    if (!realSurvival(p) || LDLevel.stage(p)<6 || String(p.level.dimension)!=='minecraft:the_end') { delete endMovement[id]; return; }
    if (Number(p.server.tickCount)%10!==0) return;
    var cfg=criteria(7), stats=p.getStats(); if (!cfg) return;
    var count=Number(stats.getWalkDistance())+Number(stats.getSprintDistance())+Number(stats.getCrouchDistance());
    var x=Number(p.getX()), y=Number(p.getY()), z=Number(p.getZ()), prev=endMovement[id];
    if (![count,x,y,z].every(Number.isFinite)) { delete endMovement[id]; return; }
    if (!prev || count<prev.last || Math.hypot(x-prev.x,y-prev.y,z-prev.z)>Number(XHHunting.cfg.max_sample_step)) { endMovement[id]={count:count,last:count,x:x,y:y,z:z,originX:x,originZ:z}; return; }
    prev.x=x; prev.y=y; prev.z=z; prev.last=count;
    if (count-prev.count<Number(cfg.walk_cm) || Math.hypot(x-prev.originX,z-prev.originZ)<Number(cfg.distance)) return;
    var root=p.server.persistentData.getCompound('xh_stage8_trial_v1'), user=root.getCompound(id);
    if (!user.getBoolean('end_walk')) { user.putBoolean('end_walk',true); root.put(id,user); p.server.persistentData.put('xh_stage8_trial_v1',root); p.tell('§a末地本人步行探索已记录。'); }
    delete endMovement[id];
  }
  function twilightTick(e) {
    var p = e.getEntity(), id = String(p.uuid);
    if (!realSurvival(p) || LDLevel.stage(p) < 5 || String(p.level.dimension) !== 'twilightforest:twilight_forest') { delete twilightMovement[id]; return; }
    if (Number(p.server.tickCount) % 10 !== 0) return;
    var cfg = criteria(6), stats = p.getStats(); if (!cfg) return;
    var count = Number(stats.getWalkDistance()) + Number(stats.getSprintDistance()) + Number(stats.getCrouchDistance());
    var x=Number(p.getX()), y=Number(p.getY()), z=Number(p.getZ()), prev=twilightMovement[id];
    if (![count,x,y,z].every(Number.isFinite)) { delete twilightMovement[id]; return; }
    if (!prev || count < prev.last || Math.hypot(x-prev.x,y-prev.y,z-prev.z) > Number(XHHunting.cfg.max_sample_step)) { twilightMovement[id]={count:count,last:count,x:x,y:y,z:z,originX:x,originZ:z}; return; }
    prev.x=x; prev.y=y; prev.z=z; prev.last=count;
    if (count-prev.count < Number(cfg.walk_cm) || Math.hypot(x-prev.originX,z-prev.originZ) < Number(cfg.distance)) return;
    var root=p.server.persistentData.getCompound('xh_stage7_trial_v1'), user=root.getCompound(id);
    if (!user.getBoolean('twilight_walk')) { user.putBoolean('twilight_walk',true); root.put(id,user); p.server.persistentData.put('xh_stage7_trial_v1',root); p.tell('§a暮色本人步行探索已记录。'); }
    delete twilightMovement[id];
  }
  function netherTick(e) {
    var p = e.getEntity(), id = String(p.uuid);
    if (!realSurvival(p) || LDLevel.stage(p) < 2 || String(p.level.dimension) !== 'minecraft:the_nether') { delete netherMovement[id]; return; }
    if (Number(p.server.tickCount) % 10 !== 0) return;
    var cfg = criteria(3), stats = p.getStats(); if (!cfg) return;
    var count = Number(stats.getWalkDistance()) + Number(stats.getSprintDistance()) + Number(stats.getCrouchDistance());
    var x = Number(p.getX()), y = Number(p.getY()), z = Number(p.getZ()), prev = netherMovement[id];
    if (![count,x,y,z].every(Number.isFinite)) { delete netherMovement[id]; return; }
    if (!prev || count < prev.last || Math.hypot(x-prev.x,y-prev.y,z-prev.z) > Number(XHHunting.cfg.max_sample_step)) {
      netherMovement[id] = {count:count,last:count,x:x,y:y,z:z,originX:x,originZ:z}; return;
    }
    prev.x=x; prev.y=y; prev.z=z; prev.last=count;
    if (count-prev.count < Number(cfg.nether_walk_cm) || Math.hypot(x-prev.originX,z-prev.originZ) < Number(cfg.nether_distance)) return;
    var root = p.server.persistentData.getCompound(ledger(3)), user = root.getCompound(id);
    if (!user.getBoolean('nether_walk_v1')) { user.putBoolean('nether_walk_v1',true); root.put(id,user); p.server.persistentData.put(ledger(3),root); p.tell('§a下界本人步行探索已记录。'); }
    delete netherMovement[id];
  }
  function award(mob, server) {
    // 等事件返回并确认原版进入 DYING，排除取消死亡的其他监听器。
    var target = source(mob), cfg = criteria(target);
    if (mob.isRemoved() || String(mob.getPose()) !== 'DYING' || !target || !cfg) return;
    var ledgerKey = ledger(target);
    var record = mob.persistentData.getCompound(damageKey), total = Number(record.getDouble('total'));
    if (record.getBoolean('ambiguous') || !isFinite(total) || !(total > 0)) return;
    var players = record.getCompound('players'), root = server.persistentData.getCompound(ledgerKey);
    var mobId = String(mob.uuid), threshold = Number(cfg.minimum_damage_fraction);
    var credited = [];
    players.getAllKeys().forEach(k => {
      var id = String(k), value = Number(players.getDouble(id));
      if (!isFinite(value) || value <= 0 || value / total < threshold) return;
      var user = root.getCompound(id), kills = user.getCompound('kills');
      if (kills.contains(mobId) || Number(kills.getAllKeys().size()) >= Number(cfg.kills)) return;
      kills.putBoolean(mobId, true); user.put('kills', kills); root.put(id, user);
      credited.push(id);
    });
    server.persistentData.put(ledgerKey, root);
    if (target === 1 && credited.length && typeof XHResearch !== 'undefined' && typeof XHResearch.recover === 'function') {
      var UUID = Java.loadClass('java.util.UUID');
      credited.forEach(id => {
        var online = server.getPlayerList().getPlayer(UUID.fromString(id));
        if (online) XHResearch.recover(online);
      });
    }
  }
  function death(e) {
    var mob = e.getEntity();
    if (!source(mob) || !inside(mob, source(mob)) || !realSurvival(e.getSource().actual)) return;
    var server = mob.server;
    server.scheduleInTicks(1, () => award(mob, server));
  }
  function dimTick(e) {
    var p = e.getEntity();
    if (!p || !p.server || Number(p.server.tickCount) % 10 !== 0) return;
    var dim = String(p.level.dimension);
    if (dim === 'minecraft:the_nether') netherTick(e);
    else if (dim === 'twilightforest:twilight_forest') twilightTick(e);
    else if (dim === 'minecraft:the_end') endTick(e);
  }
  return {progress: progress, completed: completed, observeMovement: observeMovement, forgetMovement: forgetMovement, dimTick: dimTick, netherTick: netherTick, twilightTick: twilightTick, endTick: endTick, pre: pre, post: post, death: death};
})();
var XHTrialPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre'), e => XHTrial.pre(e));
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post'), e => XHTrial.post(e));
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent'), e => XHTrial.death(e));

PlayerEvents.loggedOut(e => XHTrial.forgetMovement(e.player));
NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'), e => XHTrial.forgetMovement(e.getEntity()));

NativeEvents.onEvent(XHTrialPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Post'), e => XHTrial.dimTick(e));
