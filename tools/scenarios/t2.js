// PHASES: run,wait:60,check
// T2 场景：黑松岭层——物品与配方、残页表与全局战利品修改器、Boss 石屋开井、Boss 掉落、驿站二级升级与修理。
// 只由 tools/scripts/scenario.py 临时放进测试服，不入包。驿站交互走 ServerPlayerGameMode.useItemOn（真实右键路径）。
var LDT2 = {};
// 保险：原版无真人在线 300 tick 后停实体 tick（假玩家不算在线），场景期间每 tick 重置空置计时，让 Boss 死亡动画照常走完。
ServerEvents.tick(e => { if (LDT2.keepAwake) LDT2.keepAwake.resetEmptyTime(); });
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var UUID = Java.loadClass('java.util.UUID'), GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
      var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
      var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var LPB = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
      var LCP = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
      var LCPS = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
      var level = server.overworld();
      var sp = level.getSharedSpawnPos();
      var p = FP.get(level, new GP(UUID.randomUUID(), 'LDScenarioT2'));

      if (phase === 'run') {
        // 1 物品注册、配方替换（读 90_validation 写出的运行态审计）、暖身食物标签。
        checks.item_old_rivet = !Item.of('liandong:old_rivet').isEmpty();
        checks.item_axe_haft = !Item.of('liandong:notched_axe_haft').isEmpty() && Item.of('liandong:notched_axe_haft').maxStackSize === 1;
        var rm = server.getRecipeManager();
        ['liandong:precision_mechanism', 'liandong:cooking_pot'].forEach(id => { checks['recipe/' + id] = rm.byKey(RL.parse(id)).isPresent(); });
        ['create:sequenced_assembly/precision_mechanism', 'farmersdelight:cooking_pot'].forEach(id => { checks['removed/' + id] = !rm.byKey(RL.parse(id)).isPresent(); });
        var audit = JsonIO.read('kubejs/exported/liandong-runtime-audit.json');
        notes.audit_failed = audit ? audit.failed : '无审计文件';
        checks.runtime_audit_clean = !!audit && audit.failed.length === 0;
        var stew = ['farmersdelight:beef_stew', 'minecraft:mushroom_stew', 'minecraft:rabbit_stew'].filter(id => Ingredient.of('#liandong:warming_meals').test(Item.of(id)));
        notes.warming_samples = stew;
        checks.warming_tag_has_stew = stew.length > 0;

        // 2 残页表：直接抽 40 次，五种都应出现；草图应变成带标记的地图。
        var roll = function (id, n) {
          var table = server.reloadableRegistries().getLootTable(RK.create(Registries.LOOT_TABLE, RL.parse(id)));
          var out = [];
          for (var i = 0; i < n; i++) {
            var params = new LPB(level).withParameter(LCP.ORIGIN, new Vec3(sp.x, 64, sp.z)).create(LCPS.CHEST);
            table.getRandomItems(params).forEach(st => out.push(st));
          }
          return out;
        };
        var pageNames = JsonIO.read('kubejs/config/liandong_pages.json')['liandong:pages/black_pine'].map(pg => pg.name);
        var pages = roll('liandong:pages/black_pine', 40), seen = {};
        var mapStack = null;
        pages.forEach(st => {
          var name = String(st.hoverName.string);
          seen[name] = (seen[name] || 0) + 1;
          if (String(st.id) === 'minecraft:filled_map' && !mapStack) mapStack = st;
        });
        notes.page_rolls = seen;
        checks.pages_all_five = pageNames.every(n => seen[n] > 0);
        checks.sketch_is_filled_map = !!mapStack && String(mapStack.hoverName.string) === '卢铁衣的草图';
        if (mapStack) {
          var DC = Java.loadClass('net.minecraft.core.component.DataComponents');
          var deco = mapStack.get(DC.MAP_DECORATIONS);
          notes.map_decorations = deco ? String(deco) : null;
          checks.sketch_has_red_x = !!deco && String(deco).indexOf('red_x') >= 0;
        }

        // 3 全局战利品修改器：废弃矿井箱子抽 200 次，残页约 40%。
        var mine = roll('minecraft:chests/abandoned_mineshaft', 200), hits = 0;
        mine.forEach(st => { if (pageNames.indexOf(String(st.hoverName.string)) >= 0) hits++; });
        notes.mineshaft_pages_per_200 = hits;
        checks.glm_mineshaft_pages = hits >= 50 && hits <= 115;
        var other = roll('minecraft:chests/village/village_plains_house', 100), stray = 0;
        other.forEach(st => { if (pageNames.indexOf(String(st.hoverName.string)) >= 0) stray++; });
        checks.glm_not_in_village = stray === 0;

        // 4 Boss 石屋：测试世界种子与线上不同，按草图同一个结构标签找最近的一间，站在上面应开出带梯子的竖井。
        var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
        var near = level.findNearestMapStructure(TagKey.create(Registries.STRUCTURE, RL.parse('liandong:layer_1_boss')), new BlockPos(sp.x, 64, sp.z), 100, false);
        notes.nearest_chamber = near ? [near.x, near.z, Math.round(Math.sqrt((near.x - sp.x) * (near.x - sp.x) + (near.z - sp.z) * (near.z - sp.z)))] : null;
        var cx = near ? near.x : 40, cz = near ? near.z : 504;
        level.getChunk(cx >> 4, cz >> 4);
        var box = LDBlackPine.chamberBox(level, cx, cz, 'mowziesmobs:wrought_chamber');
        notes.chamber_box = box ? String(box) : null;
        checks.chamber_found = !!box;
        if (box) {
          var top = level.getHeight(Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types').WORLD_SURFACE, box.minX() + 2, box.minZ() + 3);
          p.setPos(cx + 0.5, top + 1, cz + 0.5);
          LDBlackPine.checkChamber(p);
          var sx = box.minX() + 2, sz = box.minZ() + 3, ladders = 0;
          for (var y = box.minY() + 1; y < top; y++) if (String(level.getBlock(sx, y, sz).id) === 'minecraft:ladder') ladders++;
          notes.shaft = {surface: top, roof: box.maxY(), ladders: ladders, lantern: String(level.getBlock(sx + 1, top + 1, sz).id)};
          checks.shaft_ladder_to_surface = ladders === top - box.minY() - 1;
          checks.shaft_recorded = String(server.persistentData.getString('liandong_shafts')).indexOf(box.minX() + ',' + box.minY() + ',' + box.minZ()) >= 0;
          var wrought = level.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.LivingEntity'),
            new AABB(box.minX(), box.minY(), box.minZ(), box.maxX() + 1, box.maxY() + 1, box.maxZ() + 1)).stream()
            .filter(en => String(en.type) === 'mowziesmobs:ferrous_wroughtnaut').count();
          notes.boss_in_chamber = Number(wrought);
          // 第二次站上去不重复开井。
          level.getBlock(sx, top - 1, sz).set('minecraft:dirt');
          LDBlackPine.checkChamber(p);
          checks.shaft_idempotent = String(level.getBlock(sx, top - 1, sz).id) === 'minecraft:dirt';
        }

        // 5 Boss 掉落：出生点上空（区块已生成且常驻加载，不触发同步生成）搭平台生成铁甲，按玩家击杀处理；另一只非玩家击杀不掉。
        var bx = sp.x + 12, by = 250, bz = sp.z;
        for (var dx = -6; dx <= 6; dx++) for (var dz = -6; dz <= 6; dz++) {
          level.getBlock(bx + dx, by - 1, bz + dz).set('minecraft:stone');
          for (var dy = 0; dy <= 5; dy++) level.getBlock(bx + dx, by + dy, bz + dz).set('minecraft:air');
        }
        var spawn = function (x) {
          var b = level.createEntity('mowziesmobs:ferrous_wroughtnaut');
          b.setPos(x + 0.5, by, bz + 0.5);
          level.addFreshEntity(b);
          return b;
        };
        p.setPos(bx + 0.5, by, bz - 3.5);
        var boss = spawn(bx);
        // 与真实击杀一致：血量归零再 die（Mowzie 在死亡动画结束时按 die 记下的来源掉落）。
        boss.setLastHurtByPlayer(p);
        boss.setHealth(0);
        boss.die(level.damageSources().playerAttack(p));
        var other2 = spawn(bx - 24);
        other2.setHealth(0);
        other2.die(level.damageSources().generic());
        LDT2.boss = {x: bx, y: by, z: bz}; LDT2.keepAwake = level;

        // 6 驿站二级：A 料齐升级、给传送石、修剑；B 料不齐不扣；一级驿站不修。
        var stationAt = function (x, z) {
          for (var dx = -3; dx <= 3; dx++) for (var dz = -3; dz <= 3; dz++) {
            level.getBlock(x + dx, by - 1, z + dz).set('minecraft:stone');
            for (var dy = 0; dy <= 3; dy++) level.getBlock(x + dx, by + dy, z + dz).set('minecraft:air');
          }
          level.getBlock(x, by, z).set('supplementaries:fire_pit', {lit: 'true'});
          LDStation.register(server, level, level.getBlock(x, by, z));
          return LDStation.find(level, level.getBlock(x, by, z));
        };
        var rightClick = function (x, z) {
          p.setPos(x + 0.5, by, z + 2.5);
          var hit = new BHR(new Vec3(x + 0.5, by + 1, z + 0.5), Dir.UP, new BlockPos(x, by, z), false);
          return String(p.gameMode.useItemOn(p, level, p.getMainHandItem(), Hand.MAIN_HAND, hit));
        };
        var inv = p.getInventory();
        var cnt = function (id) { var n = 0; for (var i = 0; i < inv.getContainerSize(); i++) if (String(inv.getItem(i).id) === id) n += inv.getItem(i).count; return n; };
        var ax = sp.x + 200, az = sp.z + 200;
        var sa = stationAt(ax, az), sb = stationAt(ax + 20, az);
        checks.station_a_registered = !!sa;

        inv.clearContent();
        var sword = Item.of('minecraft:iron_sword');
        sword.setDamageValue(120);
        inv.setItem(0, sword);
        inv.selected = 0;
        rightClick(ax, az);
        checks.lv1_no_repair = inv.getItem(0).getDamageValue() === 120;

        inv.clearContent();
        inv.setItem(0, Item.of('liandong:old_rivet', 1));
        inv.setItem(1, Item.of('create:zinc_ingot', 4));
        rightClick(ax + 20, az);
        checks.short_keeps_level = LDStation.levelOf(sb) === 1;
        checks.short_takes_nothing = cnt('liandong:old_rivet') === 1 && cnt('create:zinc_ingot') === 4;

        inv.clearContent();
        inv.setItem(0, Item.of('liandong:old_rivet', 3));
        inv.setItem(1, Item.of('create:zinc_ingot', 5));
        notes.upgrade_result = rightClick(ax, az);
        checks.upgrade_level_2 = LDStation.levelOf(sa) === 2;
        checks.upgrade_costs_exact = cnt('liandong:old_rivet') === 1 && cnt('create:zinc_ingot') === 1;
        checks.upgrade_gives_waystone = cnt('waystones:waystone') === 1;
        var saved = JSON.stringify(LDStation.list().filter(s => s.x === ax && s.z === az));
        checks.upgrade_saved = saved.indexOf('"level":2') >= 0;

        // 料齐后再拿铆钉右键：已是最高级，不再扣。
        inv.clearContent();
        inv.setItem(0, Item.of('liandong:old_rivet', 2));
        inv.setItem(1, Item.of('create:zinc_ingot', 4));
        rightClick(ax, az);
        checks.max_level_no_more_cost = cnt('liandong:old_rivet') === 2 && LDStation.levelOf(sa) === 2;

        inv.clearContent();
        sword = Item.of('minecraft:iron_sword');
        sword.setDamageValue(120);
        inv.setItem(0, sword);
        rightClick(ax, az);
        checks.lv2_repairs = inv.getItem(0).getDamageValue() === 0;
      }

      if (phase === 'check') {
        // Boss 掉落在死亡动画结束后才生成（Mowzie dropAfterDeathAnim，>30 秒），所以 run 后等 60 秒再数。
        var b = LDT2.boss || {x: sp.x + 12, y: 250, z: sp.z};
        var count = function (x0, id) {
          var n = 0;
          level.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.item.ItemEntity'),
            new AABB(x0 - 8, b.y - 4, b.z - 8, x0 + 8, b.y + 8, b.z + 8)).forEach(en => { if (String(en.item.id) === id) n += en.item.count; });
          return n;
        };
        notes.boss_at = [b.x, b.y, b.z];
        notes.player_kill_drops = {rivet: count(b.x, 'liandong:old_rivet'), haft: count(b.x, 'liandong:notched_axe_haft')};
        notes.other_kill_drops = {rivet: count(b.x - 24, 'liandong:old_rivet'), haft: count(b.x - 24, 'liandong:notched_axe_haft')};
        checks.boss_drops_rivets_3 = notes.player_kill_drops.rivet === 3;
        checks.boss_drops_haft_1 = notes.player_kill_drops.haft === 1;
        checks.nonplayer_kill_no_drops = notes.other_kill_drops.rivet === 0 && notes.other_kill_drops.haft === 0;
      }
    } catch (err) {
      error = String(err);
      console.error('[场景T2] ' + err);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
