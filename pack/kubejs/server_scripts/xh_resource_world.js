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
  var READY_KEY = 'liandong_resource_ready_v1';
  var cachedSafeY = null;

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

  function ensureReady(level) {
    if (!isResource(level)) return null;
    ensureBorder(level);
    var pdata = level.getServer().persistentData;
    if (cachedSafeY !== null && pdata.getBoolean(READY_KEY)) return cachedSafeY;
    level.getChunk(0, 0);
    var y = Number(level.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, 0, 0));
    var safeY = Math.max(Number(level.getSeaLevel()) + 1, Math.min(240, y));
    if (pdata.getBoolean(READY_KEY)) {
      var spawn = level.getSharedSpawnPos();
      if (spawn && spawn.getX() === 0 && spawn.getZ() === 0 && spawn.getY() >= level.getMinBuildHeight() + 2) {
        cachedSafeY = Number(spawn.getY());
        return cachedSafeY;
      }
    }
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
    pdata.putBoolean(READY_KEY, true);
    cachedSafeY = safeY;
    return safeY;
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
    var attacker = src ? src.getEntity() : null;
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
    var cmd = String(e.getParseResults().getReader().getString() || '').trim().toLowerCase().replace(/^\//, '');
    if (cmd === 'sethome' || cmd.indexOf('sethome ') === 0 || cmd.indexOf('home set') === 0 ||
        cmd.indexOf('ftbessentials:' + 'sethome') === 0) {
      e.setCanceled(true);
      deny(p, '资源世界不可设置家');
    }
  }

  return {
    DIM: DIM, BORDER_SIZE: BORDER_SIZE, SAFE_RADIUS: SAFE_RADIUS,
    isResource: isResource, inProtectedCenter: inProtectedCenter,
    ensureReady: ensureReady, findResourceLevel: findResourceLevel,
    onBreak: onBreak, onPlace: onPlace, onRightBlock: onRightBlock,
    onExplosion: onExplosion, onDamage: onDamage, onCommand: onCommand
  };
})();

ServerEvents.loaded(e => {
  var lv = XHResourceWorld.findResourceLevel(e.server);
  if (lv) XHResourceWorld.ensureReady(lv);
});
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'), e => {
  var p = e.getEntity();
  if (p && XHResourceWorld.isResource(p.level)) XHResourceWorld.ensureReady(p.level);
});
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent'), e => XHResourceWorld.onBreak(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$EntityPlaceEvent'), e => XHResourceWorld.onPlace(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'), e => XHResourceWorld.onRightBlock(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.level.ExplosionEvent$Detonate'), e => XHResourceWorld.onExplosion(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent'), e => XHResourceWorld.onDamage(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.CommandEvent'), e => XHResourceWorld.onCommand(e));
