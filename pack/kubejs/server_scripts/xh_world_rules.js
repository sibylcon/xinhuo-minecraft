// XH10 永久家园。只启用已经不依赖新供料的爆炸方块保护、袭击规则。
// 生物来源迁移由 XH6 实证后逐项切换，现有生成、刷怪笼、召唤与掉落继续供应。
var XHWorldRules = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_worlds.json');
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

  function tick(server) {
    if (!cfg.enabled || server.tickCount % Math.max(1, Number(cfg.raid_check_ticks)) !== 0) return;
    server.players.forEach(clearOmen);
    server.getAllLevels().forEach(stopRaids);
  }

  return {cfg: cfg, home: home, explosion: explosion, applicable: applicable,
    stopRaids: stopRaids, clearOmen: clearOmen, tick: tick};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.ExplosionEvent$Detonate'), e => XHWorldRules.explosion(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable'), e => XHWorldRules.applicable(e));
PlayerEvents.loggedIn(e => XHWorldRules.clearOmen(e.player));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'),
  e => XHWorldRules.clearOmen(e.getEntity()));
ServerEvents.loaded(e => e.server.getAllLevels().forEach(XHWorldRules.stopRaids));
ServerEvents.tick(e => XHWorldRules.tick(e.server));
