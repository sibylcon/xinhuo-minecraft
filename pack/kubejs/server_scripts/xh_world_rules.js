// XH10 永久家园。只启用已经不依赖新供料的爆炸方块保护、袭击规则。
// 生物来源迁移由 XH6 实证后逐项切换，现有生成、刷怪笼、召唤与掉落继续供应。
var XHWorldRules = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_worlds.json');
  var access = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_access.json')));
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  var CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Result = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable$Result');

  function home(level) {
    return cfg.enabled && cfg.home_dimensions.indexOf(String(level.dimension)) >= 0;
  }

  function explosion(e) {
    if (cfg.protect_explosion_blocks && home(e.getLevel())) e.getAffectedBlocks().clear();
  }

  function applicable(e) {
    if (cfg.prevent_raids && home(e.getEntity().level) &&
        e.getEffectInstance().getEffect() === MobEffects.RAID_OMEN) e.setResult(Result.DO_NOT_APPLY);
  }

  // 既有袭击和外部入口直接创建的袭击也需要停止。
  // 用公开的 SavedData 序列化接口枚举 ID，不改存档格式、不删除村民或袭击实体。
  function stopRaids(level) {
    if (!cfg.prevent_raids || !home(level)) return;
    var raids = level.getRaids();
    var entries = raids['save(net.minecraft.nbt.CompoundTag,net.minecraft.core.HolderLookup$Provider)'](
      new CompoundTag(), level.registryAccess()).getList('Raids', 10);
    for (var i = 0; i < entries.size(); i++) {
      var raid = raids.get(entries.getCompound(i).getInt('Id'));
      if (raid && !raid.isStopped()) raid.stop();
    }
  }

  function clearOmen(p) {
    if (cfg.prevent_raids && home(p.level)) p.removeEffect(MobEffects.RAID_OMEN);
  }

  function protectedDimension(level) {
    var id = String(level.dimension);
    return id === 'liandong:hunting' || id === 'liandong:resource';
  }

  function denyPlace(e) {
    var p = e.entity;
    if (!protectedDimension(e.level) || !(p instanceof Player)) return;
    var id = String(e.block.id);
    if (id.indexOf('waystones:') !== 0) return;
    p.displayClientMessage(Text.of('§7[低语] 此地地脉紊乱，石碑无法扎根；请借营地归途石碑往返主城。'), false);
    e.cancel();
  }

  function command(e) {
    var source = e.getParseResults().getContext().getSource();
    var p = source ? source.getPlayer() : null;
    if (!(p instanceof Player) || p instanceof Fake) return;
    var cmd = String(e.getParseResults().getReader().getString() || '').trim().toLowerCase();
    cmd = cmd.replace(/^\//, '').replace(/^ftbessentials:/, '');
    var cut = cmd.indexOf(' ');
    var name = cut < 0 ? cmd : cmd.substring(0, cut);
    if (name === 'enderchest' || name === 'ec') {
      if (typeof LDAccess === 'undefined' || !LDAccess.allowed(p, 2)) {
        e.setCanceled(true);
        p.displayClientMessage(Text.of('§c随身密匣需先点燃【三阶·精工】§7（薪火仪可查晋升条件）'), false);
      }
      return;
    }
    if (name !== 'rtp' || !protectedDimension(p.level)) return;
    e.setCanceled(true);
    p.displayClientMessage(Text.of('§7[低语] 此地岔路被雾封住，先回营地石碑再启程。'), false);
  }

  // 原生跨维度事件覆盖传送门及其他正常 changeDimension 入口；老玩家保留有效阶位。
  var dimNames = (JsonIO.read('kubejs/config/liandong_menu.json') || {}).dim_names || {};
  function travel(e) {
    var p = e.getEntity();
    if (!(p instanceof Player)) return;
    var dimId = String(e.getDimension().location());
    var rule = (access.dimensions || {})[dimId];
    if (!rule || Number(LDLevel.stage(p)) >= Number(rule.required_stage)) return;
    e.setCanceled(true);
    var dimLabel = dimNames[dimId] || dimId;
    p.displayClientMessage(Text.of('§c前方迷雾尚浓，踏入【' + dimLabel + '】需达【' + LDLevel.cfg.stage_names[Number(rule.required_stage)] + '】'), true);
  }

  function tick(server) {
    if (!cfg.enabled || server.tickCount % Math.max(1, Number(cfg.raid_check_ticks)) !== 0) return;
    server.players.forEach(clearOmen);
    server.getAllLevels().forEach(stopRaids);
  }

  return {cfg: cfg, home: home, explosion: explosion, applicable: applicable,
    stopRaids: stopRaids, clearOmen: clearOmen, travel: travel, denyPlace: denyPlace, command: command, tick: tick};
})();
var XHWorldRulesPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XHWorldRulesPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.CommandEvent'), e => XHWorldRules.command(e));
NativeEvents.onEvent(XHWorldRulesPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.entity.EntityTravelToDimensionEvent'), e => XHWorldRules.travel(e));
BlockEvents.placed(e => XHWorldRules.denyPlace(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.ExplosionEvent$Detonate'), e => XHWorldRules.explosion(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable'), e => XHWorldRules.applicable(e));
PlayerEvents.loggedIn(e => XHWorldRules.clearOmen(e.player));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'),
  e => XHWorldRules.clearOmen(e.getEntity()));
ServerEvents.loaded(e => e.server.getAllLevels().forEach(XHWorldRules.stopRaids));
ServerEvents.tick(e => XHWorldRules.tick(e.server));
