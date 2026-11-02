// PHASES: run
// T1 场景：原生假玩家走完「拿到火盆和信 → 右键点燃 → 三档舒适度 → 蹲下查看 → 离开得歇过脚 → 火盆熄灭注销」。
// 只由 tools/scripts/scenario.py 临时放进测试服，不入包。交互走 ServerPlayerGameMode.useItemOn，
// 与真实玩家右键同一条服务端路径（会触发 KubeJS BlockEvents.rightClicked）。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var UUID = Java.loadClass('java.util.UUID'), GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
      var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Pose = Java.loadClass('net.minecraft.world.entity.Pose');
      var REG = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var level = server.overworld();
      var sp = level.getSharedSpawnPos();
      var bx = sp.x + 200, by = 200, bz = sp.z + 200;

      var block = function (x, y, z) { return level.getBlock(x, y, z); };
      var rightClick = function (p, x, y, z) {
        var hit = new BHR(new Vec3(x + 0.5, y + 1, z + 0.5), Dir.UP, new BlockPos(x, y, z), false);
        return String(p.gameMode.useItemOn(p, level, p.getMainHandItem(), Hand.MAIN_HAND, hit));
      };
      var effectTicks = function (p, id) {
        var eff = p.getEffect(REG.MOB_EFFECT.wrapAsHolder(REG.MOB_EFFECT.get(Java.loadClass('net.minecraft.resources.ResourceLocation').parse(id))));
        return eff ? eff.getDuration() : 0;
      };

      // 1 开场物品：新玩家拿到火盆和信各一份，再调用不重复（老玩家补发同一路径：无标记即发一次）。
      var p = FP.get(level, new GP(UUID.randomUUID(), 'LDScenarioT1'));
      p.getInventory().clearContent();
      LDStationIntro.deliver(p, server);
      var inv = p.getInventory();
      checks.intro_pit = String(inv.getItem(0).id) === 'supplementaries:fire_pit';
      checks.intro_letter = String(inv.getItem(1).id) === 'minecraft:paper';
      inv.setItem(0, Item.empty); inv.setItem(1, Item.empty);
      LDStationIntro.deliver(p, server);
      checks.intro_once = inv.getItem(0).isEmpty() && inv.getItem(1).isEmpty();

      // 2 搭空中平台，放熄灭的火盆，空手右键点燃。
      for (var dx = -9; dx <= 9; dx++) for (var dz = -9; dz <= 9; dz++) {
        block(bx + dx, by - 1, bz + dz).set('minecraft:stone');
        for (var dy = 0; dy <= 5; dy++) block(bx + dx, by + dy, bz + dz).set('minecraft:air');
      }
      block(bx, by, bz).set('supplementaries:fire_pit', {lit: 'false'});
      checks.pit_placed_unlit = String(block(bx, by, bz).properties.get('lit')) === 'false';
      p.setPos(bx + 0.5, by, bz + 2.5);
      p.setPose(Pose.STANDING);
      notes.light_result = rightClick(p, bx, by, bz);
      checks.pit_lit_by_hand = String(block(bx, by, bz).properties.get('lit')) === 'true';
      var reg = LDStation.list().filter(function (s) { return s.x === bx && s.y === by && s.z === bz; });
      checks.station_registered = reg.length === 1;

      // 3 三档舒适度：空地 0 → 灯+箱子+屋顶 3 → 七样齐全 7。
      var c0 = LDStation.comfort(level, bx, by, bz);
      block(bx + 3, by, bz).set('minecraft:lantern');
      block(bx - 3, by, bz).set('minecraft:chest');
      block(bx, by + 3, bz).set('minecraft:oak_planks');
      var c1 = LDStation.comfort(level, bx, by, bz);
      block(bx, by, bz + 4).set('minecraft:red_bed');
      block(bx, by, bz - 4).set('minecraft:crafting_table');
      block(bx + 4, by, bz + 4).set('minecraft:white_carpet');
      var seat = null, it = REG.BLOCK.keySet().iterator(), avail = {};
      while (it.hasNext()) {
        var id = String(it.next()), c = LDStation.classify(id);
        if (!c) continue;
        avail[c] = (avail[c] || 0) + 1;
        if (c === 'seat' && !seat) seat = id;
      }
      notes.blocks_per_category = avail;
      if (seat) block(bx - 4, by, bz - 4).set(seat);
      var c2 = LDStation.comfort(level, bx, by, bz);
      notes.comfort = [c0.score + ' 缺' + c0.missing.join('、'), c1.score + ' 缺' + c1.missing.join('、'), c2.score + ' 缺' + c2.missing.join('、') + ' 座位用' + seat];
      checks.comfort_empty_0 = c0.score === 0;
      checks.comfort_mid_3 = c1.score === 3;
      checks.comfort_full_7 = c2.score === 7;

      // 4 蹲下右键：只看提示，火盆仍亮着，不叠方块。
      p.setPose(Pose.CROUCHING);
      p.setShiftKeyDown(true);
      notes.crouch_result = rightClick(p, bx, by, bz);
      checks.crouch_keeps_lit = String(block(bx, by, bz).properties.get('lit')) === 'true';
      p.setShiftKeyDown(false);
      p.setPose(Pose.STANDING);

      // 5 歇过脚：近处记分，走出 10 格得效果，时长 = 60 秒 + 30 秒 × 舒适度。
      p.removeAllEffects();
      LDStation.visit(p);
      checks.rest_recorded = String(p.getPersistentData().getString('liandong_rest_at')) === bx + ',' + by + ',' + bz;
      p.setPos(bx + 0.5, by, bz + 15.5);
      LDStation.visit(p);
      var regen = effectTicks(p, 'minecraft:regeneration');
      notes.regen_ticks = regen;
      checks.rest_regen_matches_comfort = regen === 1200 + c2.score * 600;
      checks.rest_saturation = effectTicks(p, 'minecraft:saturation') > 0;
      checks.rest_cleared = !p.getPersistentData().getString('liandong_rest_at');

      // 6 熄灭后靠近：驿站注销。
      block(bx, by, bz).set('minecraft:air');
      p.setPos(bx + 0.5, by, bz + 2.5);
      LDStation.visit(p);
      checks.station_unregistered = LDStation.list().filter(function (s) { return s.x === bx && s.y === by && s.z === bz; }).length === 0;
    } catch (err) {
      error = String(err);
      console.error('[场景T1] ' + err);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
