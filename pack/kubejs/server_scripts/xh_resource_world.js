// 资源世界维度规则：边界 4000、中心安全落点与保护区、禁设床/重生锚/设家、血月兼容（刷怪拦截由纯 Java HuntingSpawnBridge 执行）。
var XHResourceWorld = (() => {
  var DIM = 'liandong:resource';
  var BORDER_SIZE = 4000;
  var SAFE_RADIUS = 16;
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
  var Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
  var BedBlock = Java.loadClass('net.minecraft.world.level.block.BedBlock');
  var RespawnAnchorBlock = Java.loadClass('net.minecraft.world.level.block.RespawnAnchorBlock');
  var BucketItem = Java.loadClass('net.minecraft.world.item.BucketItem');
  var BlockItem = Java.loadClass('net.minecraft.world.item.BlockItem');
  var DamageTypes = Java.loadClass('net.minecraft.world.damagesource.DamageTypes');
  var ChunkPos = Java.loadClass('net.minecraft.world.level.ChunkPos');
  var READY_KEY = 'liandong_resource_ready_v1';
  var SAFE_Y_KEY = READY_KEY + '_safe_y';
  var cachedSafeY = null;
  var warmLevel = null, warmStarted = 0, warmLastLog = 0;
  var STATION_KEY = 'xh_resource_station_w5_v1';

  function isResource(level) {
    return !!level && String(level.dimension) === DIM;
  }

  function inProtectedCenter(x, z) {
    return Math.abs(Number(x)) <= SAFE_RADIUS && Math.abs(Number(z)) <= SAFE_RADIUS;
  }

  function inProtectedPos(pos) {
    return !!pos && inProtectedCenter(pos.getX(), pos.getZ());
  }

  function ensureBorder(level) {
    var wb = level.getWorldBorder();
    if (Math.abs(wb.getCenterX()) > 0.1 || Math.abs(wb.getCenterZ()) > 0.1) wb.setCenter(0, 0);
    if (Math.abs(wb.getSize() - BORDER_SIZE) > 0.1) wb.setSize(BORDER_SIZE);
  }

  function prepareCenter(level) {
    var y = Number(level.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, 0, 0));
    var safeY = Math.max(Number(level.getSeaLevel()) + 1, Math.min(240, y));
    for (var dx = -2; dx <= 2; dx++) {
      for (var dz = -2; dz <= 2; dz++) {
        var floor = new BlockPos(dx, safeY - 1, dz);
        var under = new BlockPos(dx, safeY - 2, dz);
        if (!level.getBlockState(under).isSolid()) level.setBlock(under, Blocks.COBBLESTONE.defaultBlockState(), 3);
        level.setBlock(floor, Blocks.STONE_BRICKS.defaultBlockState(), 3);
        for (var dy = 0; dy <= 2; dy++) {
          var airPos = new BlockPos(dx, safeY + dy, dz);
          if (!level.getBlockState(airPos).isAir()) level.setBlock(airPos, Blocks.AIR.defaultBlockState(), 3);
        }
      }
    }
    level.setDefaultSpawnPos(new BlockPos(0, safeY, 0), 0);
    var pdata = level.getServer().persistentData;
    pdata.putInt(SAFE_Y_KEY, safeY);
    pdata.putBoolean(READY_KEY, true);
    cachedSafeY = safeY;
    return safeY;
  }

  function storedSafeY(level) {
    if (cachedSafeY !== null) return cachedSafeY;
    var pdata = level.getServer().persistentData;
    if (!pdata.getBoolean(READY_KEY) || !pdata.contains(SAFE_Y_KEY)) return null;
    var safeY = Number(pdata.getInt(SAFE_Y_KEY));
    if (Number.isSafeInteger(safeY) && safeY >= Number(level.getSeaLevel()) + 1 && safeY < level.getMaxBuildHeight()) {
      cachedSafeY = safeY;
      return cachedSafeY;
    }
    return null;
  }

  function ensureStation(level, y) {
    if (y === null || !level.getChunkSource().getChunkNow(0, 0)) return false;
    var data = level.getServer().persistentData;
    if (data.getBoolean(STATION_KEY)) return true;
    var stone = new BlockPos(2, y, 0), fire = new BlockPos(-2, y, 0);
    var bs = level.getBlockState(stone), fs = level.getBlockState(fire);
    if ((!bs.isAir() && String(bs.getBlock().getId()) !== 'minecraft:lodestone') || (!fs.isAir() && String(fs.getBlock().getId()) !== 'minecraft:campfire')) {
      console.warn('[资源世界] 驿站位置被占用，保留原方块'); return false;
    }
    level.setBlock(stone, Blocks.LODESTONE.defaultBlockState(), 3);
    level.setBlock(fire, Blocks.CAMPFIRE.defaultBlockState(), 3);
    var text = JSON.stringify({text:'§b✦ 薪火归途石碑 §7（右键免费返回主城圣殿）'}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    level.getServer().runCommandSilent('execute in ' + DIM + ' run summon minecraft:text_display 2.5 ' + (y + 2.5) + ' 0.5 {billboard:"center",alignment:"center",Tags:["xh_resource_return"],text:\'' + text + '\'}');
    var notice = JSON.stringify({text:'§7本界每 4 周重置，请勿建永久家园'}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    level.getServer().runCommandSilent('execute in ' + DIM + ' run summon minecraft:text_display 0.5 ' + (y + 2.5) + ' 2.5 {billboard:"center",alignment:"center",Tags:["xh_resource_notice"],text:\'' + notice + '\'}');
    data.putBoolean(STATION_KEY, true);
    return true;
  }

  function releaseWarm(level) {
    if (!warmLevel || warmLevel !== level) return;
    try {
      level.getChunkSource()['updateChunkForced(net.minecraft.world.level.ChunkPos,boolean)'](new ChunkPos(0, 0), false);
    } catch (err) {
      console.error('[资源世界] 释放预热票失败：' + String(err));
    }
    warmLevel = null;
  }

  function startWarm(level) {
    if (!isResource(level) || warmLevel === level) return;
    try {
      // updateChunkForced 只登记强制票，不读取区块；生成由服务端异步推进。
      level.getChunkSource()['updateChunkForced(net.minecraft.world.level.ChunkPos,boolean)'](new ChunkPos(0, 0), true);
      warmLevel = level;
      warmStarted = Number(level.getServer().tickCount);
      warmLastLog = warmStarted;
      console.info('[资源世界] 中心区块开始后台预热，服务入口在就绪前会安全拒绝');
    } catch (err) {
      console.error('[资源世界] 后台预热票登记失败：' + String(err));
    }
  }

  function ensureReady(level) {
    if (!isResource(level)) return null;
    ensureBorder(level);
    var saved = storedSafeY(level);
    if (saved !== null) { ensureStation(level, saved); return saved; }
    if (level.getChunkSource().getChunkNow(0, 0)) {
      var ready = prepareCenter(level);
      releaseWarm(level);
      ensureStation(level, ready); return ready;
    }
    startWarm(level);
    return null;
  }

  function requireReady(level) {
    var y = ensureReady(level);
    if (y === null) throw Error('资源世界准备中，请稍后再试');
    return y;
  }

  function tick(server) {
    if (Number(server.tickCount) % 20 !== 0) return;
    var level = findResourceLevel(server);
    if (!level) return;
    ensureBorder(level);
    var saved = storedSafeY(level);
    if (saved !== null) {
      ensureStation(level, saved);
      releaseWarm(level);
      return;
    }
    if (level.getChunkSource().getChunkNow(0, 0)) {
      try {
        var ready = prepareCenter(level);
        ensureStation(level, ready);
        releaseWarm(level);
        console.info('[资源世界] 中心区块预热完成，安全落点 Y=' + ready);
      } catch (err) {
        console.error('[资源世界] 中心区块预热收尾失败：' + String(err));
      }
      return;
    }
    startWarm(level);
    var now = Number(server.tickCount);
    if (warmLevel === level && now - warmLastLog >= 200) {
      warmLastLog = now;
      console.info('[资源世界] 中心区块仍在后台生成，已等待 ' + Math.floor((now - warmStarted) / 20) + ' 秒');
    }
  }

  function findResourceLevel(server) {
    var found = null;
    server.getAllLevels().forEach(lv => { if (isResource(lv)) found = lv; });
    return found;
  }

  function admin(p) {
    return p instanceof ServerPlayer && !(p instanceof FakePlayer) && p.hasPermissions(2) && p.isCreative();
  }

  function deny(p, msg) {
    if (p instanceof ServerPlayer && !(p instanceof FakePlayer)) {
      p.displayClientMessage(Text.yellow(msg), true);
    }
  }

  function onBreak(e) {
    var p = e.getPlayer();
    if (!p || !isResource(p.level) || admin(p)) return;
    if (inProtectedPos(e.getPos())) {
      e.setCanceled(true);
      deny(p, '资源世界中心保护区内禁止破坏方块');
    }
  }

  function onPlace(e) {
    var ent = e.getEntity();
    var level = e.getLevel();
    if (!isResource(level) || (ent instanceof ServerPlayer && admin(ent))) return;
    if (inProtectedPos(e.getPos())) {
      e.setCanceled(true);
      if (ent instanceof ServerPlayer) deny(ent, '资源世界中心保护区内禁止放置方块');
    }
  }

  function onRightBlock(e) {
    var p = e.getEntity();
    if (!(p instanceof ServerPlayer) || !isResource(p.level) || admin(p)) return;
    var block = p.level.getBlockState(e.getPos()).getBlock();
    var sy = storedSafeY(p.level), pos = e.getPos();
    if (sy !== null && pos.getX() === 2 && pos.getY() === sy && pos.getZ() === 0 && String(block.getId()) === 'minecraft:lodestone') {
      e.setCanceled(true);
      if (typeof LDHub !== 'undefined') { LDHub.toHub(p); p.persistentData.remove('ld_hub_prev'); LDHub.warp(p, 'south'); }
      return;
    }
    if (block instanceof BedBlock || block instanceof RespawnAnchorBlock) {
      e.setCanceled(true);
      deny(p, '资源世界不可设置重生点');
      return;
    }
    var held = e.getItemStack();
    if (held && !held.isEmpty() && (held.getItem() instanceof BucketItem || held.getItem() instanceof BlockItem)) {
      var target = e.getPos().relative(e.getFace());
      if (inProtectedPos(e.getPos()) || inProtectedPos(target)) {
        e.setCanceled(true);
        deny(p, '资源世界中心保护区内禁止修改方块');
      }
    }
  }

  function onExplosion(e) {
    var level = e.getLevel();
    if (!isResource(level)) return;
    var blocks = e.getAffectedBlocks();
    for (var i = blocks.size() - 1; i >= 0; i--) {
      if (inProtectedPos(blocks.get(i))) blocks.remove(i);
    }
  }

  function onDamage(e) {
    var target = e.getEntity(), src = e.getSource();
    if (!target || !isResource(target.level)) return;
    var attacker = src ? src.actual : null;
    if (target instanceof ServerPlayer && inProtectedPos(target.blockPosition())) {
      if (attacker instanceof Mob || (src && src.is(DamageTypes.MOB_PROJECTILE))) {
        e.setCanceled(true);
        return;
      }
    }
    if (target instanceof Mob && attacker instanceof ServerPlayer && inProtectedPos(attacker.blockPosition())) {
      e.setCanceled(true);
      deny(attacker, '资源世界中心保护区内禁止攻击怪物');
    }
  }

  function onCommand(e) {
    var src = e.getParseResults().getContext().getSource();
    var p = src ? src.getPlayer() : null;
    if (!p || !isResource(p.level) || admin(p)) return;
    var cmd = String(e.getParseResults().getReader().getString() || '').trim().toLowerCase().replace(/^\//, '').replace(/^ftbessentials:/, '');
    if (cmd === 'sethome' || cmd.indexOf('sethome ') === 0 || cmd.indexOf('home set') === 0 ||
        cmd.indexOf('ftbessentials:' + 'sethome') === 0) {
      e.setCanceled(true);
      deny(p, '资源世界不可设置家');
    }
  }

  return {
    DIM: DIM, BORDER_SIZE: BORDER_SIZE, SAFE_RADIUS: SAFE_RADIUS,
    isResource: isResource, inProtectedCenter: inProtectedCenter,
    ensureReady: ensureReady, requireReady: requireReady, tick: tick, findResourceLevel: findResourceLevel,
    onBreak: onBreak, onPlace: onPlace, onRightBlock: onRightBlock,
    onExplosion: onExplosion, onDamage: onDamage, onCommand: onCommand
  };
})();

ServerEvents.loaded(e => {
  var lv = XHResourceWorld.findResourceLevel(e.server);
  if (lv) XHResourceWorld.ensureReady(lv);
});
ServerEvents.tick(e => XHResourceWorld.tick(e.server));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'), e => {
  var p = e.getEntity();
  if (p && XHResourceWorld.isResource(p.level)) {
    XHResourceWorld.ensureReady(p.level);
    p.server.scheduleInTicks(2, function () {
      if (!XHResourceWorld.isResource(p.level)) return;
      var name = String(p.getGameProfile().getName());
      p.server.runCommandSilent('title ' + name + ' times 5 40 5');
      p.server.runCommandSilent('title ' + name + ' subtitle ' + JSON.stringify({text:'§7山海万象任你采掘 · 每四周轮转重置'}));
      p.server.runCommandSilent('title ' + name + ' title ' + JSON.stringify({text:'§b无 垠 资 源 界'}));
    });
  }
});
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent'), e => XHResourceWorld.onBreak(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$EntityPlaceEvent'), e => XHResourceWorld.onPlace(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'), e => XHResourceWorld.onRightBlock(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.ExplosionEvent$Detonate'), e => XHResourceWorld.onExplosion(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent'), e => XHResourceWorld.onDamage(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.CommandEvent'), e => XHResourceWorld.onCommand(e));
