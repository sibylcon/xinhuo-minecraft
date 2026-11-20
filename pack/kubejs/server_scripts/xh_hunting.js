// XH6：猎场权限与来源隔离；区域边界只由兼容模组配置提供。
var XHHunting = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json')));
  var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
  var EntityTypes = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var SpawnerData = Java.loadClass('net.minecraft.world.level.biome.MobSpawnSettings$SpawnerData');
  var LootrBlock = Java.loadClass('noobanidus.mods.lootr.common.api.data.blockentity.ILootrBlockEntity');
  var TriState = Java.loadClass('net.neoforged.neoforge.common.util.TriState');
  var PlacementResult = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobSpawnEvent$SpawnPlacementCheck$Result');
  var mark = 'xh6_hunting_drop_v1';
  function inDimension(level) { return !!level && String(level.dimension) === cfg.dimension; }
  function area(level, pos) {
    if (!inDimension(level)) return null;
    var v = Regions.regionAt(level, pos); if (!v) return null;
    var id = String(v.getString('region')), rule = cfg.regions[id];
    return rule ? {id:id, tier:String(v.getString('tier')), rule:rule} : null;
  }
  function position(entity) { return entity ? area(entity.level, entity.blockPosition()) : null; }
  function sector(region, pos) {
    if (!region || !region.rule.sectors) return null;
    // AT1：可选采集带以小矩形优先匹配；未配置X界的旧南北路线仍按原Z界。
    return region.rule.sectors.filter(row =>
      Number(pos.z) >= row.min_z && Number(pos.z) <= row.max_z &&
      (row.min_x === undefined || Number(pos.x) >= row.min_x) &&
      (row.max_x === undefined || Number(pos.x) <= row.max_x))[0] || null;
  }
  // 仅配置的遗迹路线替换自然候选；沿原生暗度/落脚/数量上限，不主动召怪或逐tick补怪。
  var spawnRows = {};
  function potentialSpawns(e) {
    var level = e.getLevel().getLevel();
    if (!inDimension(level) || String(e.getMobCategory()) !== 'MONSTER') return;
    var region = area(level,e.getPos());
    if (!region || !region.rule.sectors) return;
    var route = sector(region,e.getPos());
    if (!route || safe(level,e.getPos(),region)) { e.setCanceled(true); return; }
    var key = region.id + '/' + route.id;
    if (!spawnRows[key]) spawnRows[key] = route.spawns.map(row => {
      var type = ResourceLocation.parse(row.type);
      if (!EntityTypes.containsKey(type)) throw Error('猎场路线实体未注册: ' + row.type);
      return new SpawnerData(EntityTypes.get(type),Number(row.weight),Number(row.min),Number(row.max));
    });
    // API返回只读视图，先复制；只通过原生增删方法改候选。
    var previous = []; e.getSpawnerDataList().forEach(row => previous.push(row));
    previous.forEach(row => e.removeSpawnerData(row));
    spawnRows[key].forEach(row => e.addSpawnerData(row));
  }
  function origin(entity) {
    var tag = entity ? Regions.source(entity) : null;
    if (!tag || String(tag.getString('dimension')) !== cfg.dimension || tag.getInt('version') <= 0) return null;
    var id = String(tag.getString('region')), rule = cfg.regions[id];
    return rule ? {id:id, tier:String(tag.getString('tier')), rule:rule} : null;
  }
  function allowed(player, region) {
    return !!region && player instanceof Player && !(player instanceof Fake) && LDLevel.stage(player) >= Number(region.rule.stage);
  }
  function landing(id) {
    var row = LDServices.cfg.services[id];
    return row && row.destination && row.destination.type === 'fixed' && row.destination.dim === cfg.dimension ? row.destination : null;
  }
  function safe(level, pos, region) {
    if (!region) return false;
    var p = landing(region.id); if (!p) return false;
    return Math.abs(Number(pos.x)-Number(p.x)) <= Number(cfg.safe_radius) && Math.abs(Number(pos.z)-Number(p.z)) <= Number(cfg.safe_radius);
  }
  // Born in Chaos 的三个原生谓词不接受猎场群系。仅六区自然候选增加例外，
  // 保留模组各自 gamerule 与原天空/亮度限制；不覆盖其他监听器已有决定。
  var placementRules = {'born_in_chaos_v1:door_knight':'DOORKNIGHTSPAWN',
    'born_in_chaos_v1:skeleton_thrasher':'SKELETONTHRASHERSPAWN',
    'born_in_chaos_v1:zombie_bruiser':'ZOMBIE_BRUISER_SPAWN'};
  var placementErrorReported = false;
  function placement(e) {
    if (String(e.getResult()) !== 'DEFAULT' || String(e.getSpawnType()) !== 'NATURAL') return;
    var id = String(EntityTypes.getKey(e.getEntityType())), field = placementRules[id];
    if (!field) return;
    var access = e.getLevel(), level = access.getLevel(), pos = e.getPos(), region = area(level,pos);
    if (!region || region.id !== 'hunting_6' || safe(level,pos,region)) return;
    var route = sector(region,pos);
    if (!route || !route.spawns.some(row => row.type === id)) return;
    try {
      var rules = Java.loadClass('net.mcreator.borninchaosv.init.BornInChaosV1ModGameRules');
      if (!access.getLevelData().getGameRules().getBoolean(rules[field])) return;
      var light = Number(access.getMaxLocalRawBrightness(pos));
      if (light > (access.canSeeSkyFromBelowWater(pos.above()) ? 4 : 0)) return;
      var biome = access.getBiome(pos);
      if (biome.is(ResourceLocation.parse('minecraft:deep_dark')) || biome.is(ResourceLocation.parse('minecraft:mushroom_fields'))) return;
      e.setResult(PlacementResult.SUCCEED);
    } catch (err) {
      if (!placementErrorReported) { placementErrorReported = true; console.error('[猎场] 六区生成规则不可确认，保留原条件: ' + err); }
    }
  }
  function spawn(e) {
    var level = e.getLevel().getLevel(); if (!inDimension(level)) return;
    var mob = e.getEntity();
    var category;
    try {
      var key = ResourceLocation.parse(String(mob.type));
      if (!EntityTypes.containsKey(key)) throw new Error('实体类型未注册: ' + key);
      category = String(EntityTypes.get(key).getCategory());
    } catch (err) {
      console.error('[猎场] 无法确定出生实体分类，取消出生: ' + err);
      e.setSpawnCancelled(true); return;
    }
    if (category !== 'MONSTER') return;
    var region = area(level,mob.blockPosition());
    if (!region || safe(level,mob.blockPosition(),region) || region.rule.monsters.indexOf(String(mob.type)) < 0) e.setSpawnCancelled(true);
    else if (region.rule.sectors) {
      var route = sector(region,mob.blockPosition());
      if (!route || !route.spawns.some(row => row.type === String(mob.type))) e.setSpawnCancelled(true);
    }
  }
  function damage(e) {
    var target = e.getEntity(), attacker = e.getSource().actual;
    if (!target) return;
    var targetSource = target instanceof Mob ? origin(target) : null;
    var attackerSource = attacker instanceof Mob ? origin(attacker) : null;
    if (!inDimension(target.level) && !targetSource && !attackerSource) return;
    var targetArea = position(target), attackerArea = position(attacker);
    if (attacker instanceof Player) {
      if (targetSource && (!inDimension(target.level) || !allowed(attacker,targetSource) || !targetArea || !attackerArea || targetArea.id !== targetSource.id || attackerArea.id !== targetSource.id)) { e.setCanceled(true); return; }
      if (inDimension(target.level) && (!allowed(attacker,targetArea) || !attackerArea || attackerArea.id !== targetArea.id)) { e.setCanceled(true); return; }
      if (inDimension(target.level) && target instanceof Mob && !targetSource) { e.setCanceled(true); return; }
      if (inDimension(target.level) && target instanceof Mob && safe(attacker.level,attacker.blockPosition(),attackerArea)) { e.setCanceled(true); return; }
    } else if (target instanceof Player && attacker instanceof Mob) {
      if (attackerSource && (!inDimension(target.level) || !allowed(target,attackerSource) || !targetArea || !attackerArea || targetArea.id !== attackerSource.id || attackerArea.id !== attackerSource.id)) { e.setCanceled(true); return; }
      if (inDimension(target.level) && (!attackerSource || !targetArea || !allowed(target,targetArea) || safe(target.level,target.blockPosition(),targetArea))) { e.setCanceled(true); return; }
    }
  }
  function drops(e) {
    var mob = e.getEntity(), source = origin(mob); if (!source) return;
    e.getDrops().forEach(item => {
      var data = item.persistentData;
      data.putString(mark,source.id);
    });
  }
  function pickup(e) {
    var item = e.getItemEntity(), id = String(item.persistentData.getString(mark)), p = e.getPlayer();
    var itemArea = position(item), playerArea = position(p);
    if (inDimension(item.level) && (!itemArea || !playerArea || !allowed(p,itemArea) || playerArea.id !== itemArea.id)) { e.setCanPickup(TriState.FALSE); return; }
    if (id) {
      var rule = cfg.regions[id];
      if (!rule || !allowed(p,{id:id,rule:rule}) || (inDimension(item.level) && itemArea.id !== id)) e.setCanPickup(TriState.FALSE);
    }
  }
  function interact(e) {
    var p = e.getEntity(); if (!(p instanceof Player) || !inDimension(p.level)) return;
    var target = area(p.level,e.getPos()), current = position(p);
    if (!allowed(p,target) || !current || current.id !== target.id) { e.setCanceled(true); return; }
    var be = p.serverLevel().getBlockEntity(e.getPos());
    if (!(be instanceof LootrBlock)) return;
    var previous = be.getInfoLootTable();
    if (!previous || String(previous.location()) !== 'minecraft:chests/ruined_portal') return;
    var route = sector(target,e.getPos()), table = route ? route.loot_table : target.rule.loot_table;
    if (be.hasBeenOpened() || !table) {
      e.setCanceled(true);
      console.error('[猎场] 旧结构容器已使用或缺少区域战利品表，拒绝开启：' + e.getPos());
      return;
    }
    try {
      var wanted = String(table);
      var key = ResourceKey.create(Registries.LOOT_TABLE,ResourceLocation.parse(wanted));
      be.setLootTableInternal(key,0); be.setChanged();
      var written = be.getInfoLootTable();
      if (!written || String(written.location()) !== wanted) throw Error('战利品表未写入');
    } catch (err) {
      e.setCanceled(true);
      console.error('[猎场] 结构容器战利品表切换失败，拒绝开启：' + err);
    }
  }
  function tick(e) {
    var p = e.getEntity();
    if (!(p instanceof Player) || p instanceof Fake || !inDimension(p.level)) return;
    if (Number(p.server.tickCount) % Number(cfg.sample_ticks) !== 0) return;
    var region = position(p);
    if (region && !allowed(p,region)) {
      var point;
      try { point = LDServices.checkedDestination(p,'hunting_1'); }
      catch (err) {
        if (Number(p.server.tickCount) % 40 === 0) p.displayClientMessage(Text.of('猎场回退落点不可用，请用传送页免费回主城。').red(),true);
        return;
      }
      p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](p.serverLevel(),point.x,point.y,point.z,0,0);
      p.displayClientMessage(Text.of('文明阶位不足，已返回猎场 I 安全落点。').red(),true);
      return;
    }
    if (region && safe(p.level,p.blockPosition(),region)) {
      var home = landing(region.id), pid = String(p.uuid);
      p.level.getEntitiesOfClass(Mob,p.getBoundingBox().inflate(12)).forEach(m => {
        if (!m || !m.isAlive() || m.isRemoved() || String(m.getEntityType().getCategory()) !== 'MONSTER') return;
        var tgt = m.getTarget();
        if (tgt && String(tgt.uuid) === pid) {
          m.setTarget(null);
          if (m.getNavigation()) m.getNavigation().stop();
        }
        if (home && safe(p.level,m.blockPosition(),region)) {
          var dx = Number(m.getX()) - (Number(home.x) + 0.5), dz = Number(m.getZ()) - (Number(home.z) + 0.5);
          var len = Math.hypot(dx,dz);
          var ux = len > 0.05 ? dx / len : 1, uz = len > 0.05 ? dz / len : 0;
          m.setDeltaMovement(new Vec(ux * 0.35, 0.08, uz * 0.35));
          m.hurtMarked = true;
        }
      });
    }
    if (typeof XHTrial !== 'undefined') XHTrial.observeMovement(p,region);
  }
  return {cfg:cfg, area:area, position:position, origin:origin, allowed:allowed, landing:landing, safe:safe, sector:sector,
    placementRules:placementRules,
    potentialSpawns:potentialSpawns, placement:placement, spawn:spawn, damage:damage, drops:drops, pickup:pickup, interact:interact, tick:tick};
})();
var XHHuntingPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
(function () {
  var Bridge = Java.loadClass('cn.xinhuo.compat.HuntingSpawnBridge');
  var Consumer = Java.loadClass('java.util.function.Consumer');
  var ArrayList = Java.loadClass('java.util.ArrayList');
  var sectorIds = new ArrayList();
  Object.keys(XHHunting.cfg.regions || {}).forEach(id => {
    if (XHHunting.cfg.regions[id] && XHHunting.cfg.regions[id].sectors) sectorIds.add(id);
  });
  var placementIds = new ArrayList();
  Object.keys(XHHunting.placementRules || {}).forEach(id => placementIds.add(id));
  Bridge.install(
    String(XHHunting.cfg.dimension),
    sectorIds,
    placementIds,
    new Consumer({accept: function (e) { XHHunting.potentialSpawns(e); }}),
    new Consumer({accept: function (e) { XHHunting.placement(e); }})
  );
  Bridge.installFinalize(new Consumer({accept: function (e) { XHHunting.spawn(e); }}));
})();
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent'),e => XHHunting.damage(e));
NativeEvents.onEvent(XHHuntingPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'),e => XHHunting.drops(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.ItemEntityPickupEvent$Pre'),e => XHHunting.pickup(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'),e => XHHunting.interact(e));
NativeEvents.onEvent(XHHuntingPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Post'),e => XHHunting.tick(e));
