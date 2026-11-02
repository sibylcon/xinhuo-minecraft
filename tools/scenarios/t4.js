// PHASES: run,wait:60,check
// T4 串联路线场景：同一个假玩家从开场走到驿站 Lv2，每一步用上一步真实得到的东西，不凭空发料。
// 开场 → 手放火盆 → 蹲下提示 → 首夜保护 → 走进黑松岭（到达提示）→ 开矿道箱子拿草图 → 按草图红叉找到石屋、开井
// → 石屋里击杀铁甲战魂 →（等死亡动画）捡掉落 → 挖锌矿、按配方冶炼 → 三把联动锁 → 用捡到的铆钉和炼出的锌升 Lv2 → 修理、歇脚。
// 只由 tools/scripts/scenario.py 临时放进测试服，不入包。放火盆、投料、修理走 ServerPlayerGameMode.useItemOn，挖矿走 destroyBlock。
// 假玩家的聊天会被丢弃，所以提示文字用「只截文字、其余照转真玩家」的代理对象调用同一个提示函数来断言。
// 计时：只记能从游戏里量出来的数（距离、开箱数、挖掘 tick、冶炼 tick、Boss 血量、井深），在 timing 里按公式算各段最快用时。
var LDT4 = {};
// 原版无真人在线 300 tick 后停实体 tick（假玩家不算在线），场景期间每 tick 重置，让 Boss 死亡动画照常走完。
ServerEvents.tick(e => { if (LDT4.keepAwake) LDT4.keepAwake.resetEmptyTime(); });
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
      var Pose = Java.loadClass('net.minecraft.world.entity.Pose');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
      var HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
      var LPB = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
      var LCP = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
      var LCPS = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
      var DC = Java.loadClass('net.minecraft.core.component.DataComponents');
      var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
      var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
      var level = server.overworld();
      var sp = level.getSharedSpawnPos();
      var layer = JsonIO.read('kubejs/config/liandong_layers.json').layers[1];
      var pageNames = JsonIO.read('kubejs/config/liandong_pages.json')[layer.pages_table].map(pg => pg.name);
      // 固定 UUID：三个阶段拿到的是同一个假玩家，背包跨阶段保留。
      var p = FP.get(level, new GP(UUID.fromString('6c64a7e4-0000-4000-8000-00000000a004'), 'LDScenarioT4'));
      var inv = p.getInventory();
      var cnt = function (id) {
        var n = 0;
        for (var i = 0; i < inv.getContainerSize(); i++) if (String(inv.getItem(i).id) === id) n += inv.getItem(i).count;
        return n;
      };
      var slotOf = function (id) {
        for (var i = 0; i < inv.getContainerSize(); i++) if (String(inv.getItem(i).id) === id) return i;
        return -1;
      };
      // 选中某样东西：不在快捷栏就和 0 号格对换，跟玩家拖到手上一样。
      var hold = function (id) {
        var i = slotOf(id);
        if (i < 0) return false;
        if (i > 8) { var t = inv.getItem(0).copy(); inv.setItem(0, inv.getItem(i).copy()); inv.setItem(i, t); i = 0; }
        inv.selected = i;
        return true;
      };
      var rightClick = function (x, y, z) {
        var hit = new BHR(new Vec3(x + 0.5, y + 1, z + 0.5), Dir.UP, new BlockPos(x, y, z), false);
        return String(p.gameMode.useItemOn(p, level, p.getMainHandItem(), Hand.MAIN_HAND, hit));
      };
      var said = [];
      // 文字组件存成 JSON：物品名是可翻译键，服务端 getString 只能看到键名，要按 translate 字段断言。
      var CSer = Java.loadClass('net.minecraft.network.chat.Component$Serializer');
      var text = function (m) { return m && m.getString ? String(CSer.toJson(m, server.registryAccess())) : String(m); };
      // 代理：提示函数要的字段照转真假玩家，tell 截下来。
      var proxyAt = function (x, z) {
        return {level: level, x: x, z: z, username: 'LDScenarioT4',
          getPersistentData: () => p.getPersistentData(), getServer: () => server, getGameProfile: () => p.getGameProfile(),
          tell: m => said.push(text(m))};
      };
      var dist = function (ax, az, bx, bz) { return Math.round(Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz))); };
      var pickUp = function (box) {
        var got = {};
        level.getEntitiesOfClass(ItemEntity, box).forEach(en => {
          var st = en.item.copy();
          got[String(st.id)] = (got[String(st.id)] || 0) + st.count;
          inv.add(st);
          en.discard();
        });
        return got;
      };
      var bx = sp.x + 30, by = 200, bz = sp.z;

      if (phase === 'run') {
        LDT4 = {timing: {}};
        LDT4.keepAwake = level;
        inv.clearContent();
        var data = p.getPersistentData();
        ['liandong_station_intro', 'liandong_night_protect_until', 'liandong_spawn_guard_until', 'liandong_layer_seen_1'].forEach(k => data.remove(k));

        // 1 开场：进服发放（与 loggedIn 同一个函数），拿到火盆、信、首夜和开场保护。
        LDStationIntro.deliver(p, server);
        checks['1_intro_pit'] = cnt('supplementaries:fire_pit') === 1;
        checks['1_intro_letter_points_south'] = (() => {
          var i = slotOf('minecraft:paper');
          return i >= 0 && String(inv.getItem(i).get(DC.LORE)).indexOf('往南是黑松岭') >= 0;
        })();
        checks['1_night_protect_set'] = Number(data.getLong('liandong_night_protect_until')) > Number(level.getDayTime());

        // 2 手拿火盆放到地上：放下即点着、即登记。
        for (var dx = -6; dx <= 6; dx++) for (var dz = -6; dz <= 6; dz++) {
          level.getBlock(bx + dx, by - 1, bz + dz).set('minecraft:stone');
          for (var dy = 0; dy <= 4; dy++) level.getBlock(bx + dx, by + dy, bz + dz).set('minecraft:air');
        }
        // 舒适度给一张工作台和一个箱子，像玩家落脚时顺手摆的。
        level.getBlock(bx + 2, by, bz).set('minecraft:crafting_table');
        level.getBlock(bx - 2, by, bz).set('minecraft:chest');
        hold('supplementaries:fire_pit');
        p.setPos(bx + 0.5, by, bz + 2.5);
        p.setPose(Pose.STANDING);
        notes.place_result = rightClick(bx, by - 1, bz);
        var st = LDStation.find(level, level.getBlock(bx, by, bz));
        checks['2_pit_lit_and_registered'] = String(level.getBlock(bx, by, bz).properties.get('lit')) === 'true' && !!st;
        checks['2_pit_used'] = cnt('supplementaries:fire_pit') === 0;

        // 3 蹲下右键（真实路径），再用代理截同一个提示函数的文字：指向黑松岭、写明升级要什么。
        p.setShiftKeyDown(true); p.setPose(Pose.CROUCHING);
        notes.crouch_result = rightClick(bx, by, bz);
        p.setShiftKeyDown(false); p.setPose(Pose.STANDING);
        said = [];
        LDStation.hint(proxyAt(bx, bz), level.getBlock(bx, by, bz));
        notes.hint_text = said.slice();
        var hintAll = said.join('\n');
        checks['3_hint_points_south'] = hintAll.indexOf('往南是黑松岭') >= 0;
        // 物品名必须是给客户端翻译的键（旧写法在服务端拼字符串，玩家看到 item.liandong.old_rivet / Zinc Ingot）。
        checks['3_hint_lv2_cost_rivet_zinc'] = hintAll.indexOf('"translate":"item.liandong.old_rivet"') >= 0 && hintAll.indexOf('"translate":"item.create.zinc_ingot"') >= 0
          && hintAll.indexOf('brass') < 0 && hintAll.indexOf('黄铜') < 0;

        // 4 首夜：判定函数只看在线玩家，假玩家不在名单里，临时给它一个只含假玩家的服务器代理；入夜后出生点 96 格内拦刷怪、外面不拦。
        var day0 = Number(level.getDayTime());
        LDNight.setServer({players: {size: () => 1, get: () => p}, overworld: () => level});
        try {
          level.setDayTime(day0 - day0 % 24000 + 14000);
          checks['4_night_spawn_blocked_near_spawn'] = LDNight.protect(level, sp.x + 40, sp.z) === true;
          checks['4_night_not_blocked_far'] = LDNight.protect(level, sp.x + 200, sp.z) === false;
          level.setDayTime(day0 - day0 % 24000 + 24000 + 14000 + 24000);
          checks['4_second_night_normal'] = LDNight.protect(level, sp.x + 40, sp.z) === false;
        } finally {
          LDNight.setServer(server);
          level.setDayTime(day0);
        }

        // 5 往南走进黑松岭：出生点不报，进了范围报一次（标题 + 聊天两行），第二次不报。
        said = [];
        var atSpawn = LDBlackPine.checkArrival(proxyAt(sp.x, sp.z));
        checks['5_no_arrival_at_spawn'] = atSpawn === null;
        // 从出生点朝层中心走，算第一次进入范围的点。
        var c = layer.center, d0 = Math.sqrt((c[0] - sp.x) * (c[0] - sp.x) + (c[1] - sp.z) * (c[1] - sp.z));
        var f = Math.max(0, (d0 - layer.radius + 2) / d0);
        var ex = Math.round(sp.x + (c[0] - sp.x) * f), ez = Math.round(sp.z + (c[1] - sp.z) * f);
        notes.layer_edge = [ex, ez];
        var arrived = LDBlackPine.checkArrival(proxyAt(ex, ez));
        notes.arrival_text = said.slice();
        checks['5_arrival_fires_at_edge'] = arrived === 1 && said.length === 2;
        checks['5_arrival_says_where_and_what'] = said.join('').indexOf('矿道') >= 0 && said.join('').indexOf('残页') >= 0;
        checks['5_arrival_once'] = LDBlackPine.checkArrival(proxyAt(c[0], c[1])) === null;
        LDT4.timing.walk_spawn_to_layer_blocks = Math.round(Math.max(0, d0 - layer.radius));
        var mine = level.findNearestMapStructure(TagKey.create(Registries.STRUCTURE, RL.parse('minecraft:mineshaft')), new BlockPos(ex, 64, ez), 50, false);
        notes.nearest_mineshaft_from_edge = mine ? [mine.x, mine.z, dist(ex, ez, mine.x, mine.z)] : null;
        LDT4.timing.walk_edge_to_mineshaft_blocks = mine ? dist(ex, ez, mine.x, mine.z) : null;

        // 6 开废弃矿井箱子（真实战利品表 + 全局修改器），直到出草图；原点放在黑松岭里。
        var table = server.reloadableRegistries().getLootTable(RK.create(Registries.LOOT_TABLE, RL.parse('minecraft:chests/abandoned_mineshaft')));
        var opened = 0, pagesSeen = 0, sketchAt = 0, sketch = null, firstPage = 0, kinds = {};
        var ox = mine ? mine.x : c[0], oz = mine ? mine.z : c[1];
        for (var n = 1; n <= 200; n++) {
          opened = n;
          var params = new LPB(level).withParameter(LCP.ORIGIN, new Vec3(ox, 30, oz)).create(LCPS.CHEST);
          table.getRandomItems(params).forEach(s => {
            var name = String(s.hoverName.string);
            if (pageNames.indexOf(name) < 0) return;
            pagesSeen++;
            kinds[name] = (kinds[name] || 0) + 1;
            if (!firstPage) firstPage = n;
            if (!sketch && String(s.id) === 'minecraft:filled_map') { sketch = s.copy(); sketchAt = n; }
          });
          if (n >= 60 && sketch) break;
        }
        notes.chests = {opened: opened, pages: pagesSeen, kinds: kinds, first_page_at: firstPage, first_sketch_at: sketchAt};
        LDT4.timing.chests_opened = opened;
        LDT4.timing.page_rate = Math.round(pagesSeen / opened * 1000) / 1000;
        LDT4.timing.sketch_rate = Math.round((kinds['卢铁衣的草图'] || 0) / opened * 1000) / 1000;
        checks['6_pages_from_mineshaft_chests'] = pagesSeen > 0;
        checks['6_got_sketch_map'] = !!sketch;
        if (!sketch) throw '200 个矿道箱子没开出草图';
        inv.add(sketch.copy());  // add 会把这叠移走、原变量变空，所以放副本

        // 7 按草图红叉走：红叉坐标就是石屋；站上去开出带梯子的竖井。
        var deco = String(sketch.get(DC.MAP_DECORATIONS));
        var mx = /x=(-?[\d.]+)/.exec(deco), mz = /z=(-?[\d.]+)/.exec(deco);
        checks['7_sketch_has_red_x'] = deco.indexOf('red_x') >= 0 && !!mx && !!mz;
        var cx = Math.floor(Number(mx[1])), cz = Math.floor(Number(mz[1]));
        notes.red_x = [cx, cz];
        LDT4.timing.walk_mineshaft_to_chamber_blocks = dist(ox, oz, cx, cz);
        LDT4.timing.walk_chamber_to_station_blocks = dist(cx, cz, bx, bz);
        level.getChunk(cx >> 4, cz >> 4);
        var box = LDBlackPine.chamberBox(level, cx, cz, layer.boss_structure);
        checks['7_red_x_is_chamber'] = !!box;
        if (!box) throw '红叉处没有石屋';
        // 真玩家站在那儿时周围区块都加载着；假玩家不带区块，把石屋外扩一圈的区块都强制加载（实体照常 tick）。
        LDT4.forced = [];
        for (var fx = (box.minX() >> 4) - 1; fx <= (box.maxX() >> 4) + 1; fx++) for (var fz = (box.minZ() >> 4) - 1; fz <= (box.maxZ() >> 4) + 1; fz++) {
          level.setChunkForced(fx, fz, true);
          level.getChunk(fx, fz);
          LDT4.forced.push([fx, fz]);
        }
        notes.chamber_box = String(box);
        var top = level.getHeight(HM.WORLD_SURFACE, box.minX() + 2, box.minZ() + 3);
        notes.chamber_surface = {top: top, roof: box.maxY(), shafts_before: String(server.persistentData.getString('liandong_shafts'))};
        said = [];
        var walker = proxyAt(cx + 0.5, cz + 0.5);
        LDBlackPine.checkChamber(walker);
        notes.chamber_text = said.slice();
        var sx = box.minX() + 2, sz = box.minZ() + 3, ladders = 0;
        for (var y = box.minY() + 1; y < top; y++) if (String(level.getBlock(sx, y, sz).id) === 'minecraft:ladder') ladders++;
        checks['7_shaft_opened'] = ladders === top - box.minY() - 1 && said.join('').indexOf('梯子') >= 0;
        LDT4.timing.shaft_ladders = ladders;

        // 8 石屋里的铁甲战魂：按玩家击杀处理（血量归零再 die，Mowzie 在死亡动画结束时掉落）。
        var LE = Java.loadClass('net.minecraft.world.entity.LivingEntity');
        var inside = new AABB(box.minX(), box.minY(), box.minZ(), box.maxX() + 1, box.maxY() + 1, box.maxZ() + 1);
        var bosses = level.getEntitiesOfClass(LE, inside).stream().filter(en => String(en.type) === layer.boss).toList();
        notes.boss_already_in_chamber = Number(bosses.size());
        var boss;
        if (bosses.size() > 0) boss = bosses.get(0);
        else {
          boss = level.createEntity(layer.boss);
          boss.setPos((box.minX() + box.maxX()) / 2 + 0.5, box.minY() + 1, (box.minZ() + box.maxZ()) / 2 + 0.5);
          level.addFreshEntity(boss);
        }
        LDT4.timing.boss_max_health = Number(boss.getMaxHealth());
        p.setPos(boss.x, boss.y, boss.z - 3);
        boss.setLastHurtByPlayer(p);
        boss.setHealth(0);
        boss.die(level.damageSources().playerAttack(p));
        LDT4.boss = {x: Math.floor(boss.x), y: Math.floor(boss.y), z: Math.floor(boss.z)};
        LDT4.bossEntity = boss;
        notes.boss_entity_ticking = level.isPositionEntityTicking(new BlockPos(LDT4.boss.x, LDT4.boss.y, LDT4.boss.z));

        // 9 挖锌：手拿铁镐 destroyBlock，掉粗锌；按配方冶炼。挖掘 tick 用方块的真实挖掘进度算。
        var zx = sp.x + 30, zy = 230, zz = sp.z + 20;
        for (var k = 0; k < 4; k++) level.getBlock(zx + k, zy, zz).set('create:zinc_ore');
        inv.setItem(8, Item.of('minecraft:iron_pickaxe'));
        inv.selected = 8;
        var zState = level.getBlockState(new BlockPos(zx, zy, zz));
        var prog = Number(zState.getDestroyProgress(p, level, new BlockPos(zx, zy, zz)));
        LDT4.timing.zinc_ticks_per_ore_iron_pick = prog > 0 ? Math.ceil(1 / prog) : null;
        for (var k2 = 0; k2 < 4; k2++) {
          p.setPos(zx + k2 + 0.5, zy + 1, zz + 1.5);
          p.gameMode.destroyBlock(new BlockPos(zx + k2, zy, zz));
        }
        var dug = pickUp(new AABB(zx - 3, zy - 3, zz - 3, zx + 8, zy + 4, zz + 4));
        notes.zinc_mined = dug;
        checks['9_iron_pick_drops_raw_zinc'] = cnt('create:raw_zinc') === 4;
        var RT = Java.loadClass('net.minecraft.world.item.crafting.RecipeType');
        var SRI = Java.loadClass('net.minecraft.world.item.crafting.SingleRecipeInput');
        var smelt = server.getRecipeManager().getRecipeFor(RT.SMELTING, new SRI(Item.of('create:raw_zinc')), level);
        checks['9_raw_zinc_smelts_to_ingot'] = smelt.isPresent() && String(smelt.get().value().getResultItem(level.registryAccess()).id) === 'create:zinc_ingot';
        if (smelt.isPresent()) {
          LDT4.timing.smelt_ticks_each = Number(smelt.get().value().getCookingTime());
          var raw = cnt('create:raw_zinc');
          for (var r = 0; r < inv.getContainerSize(); r++) if (String(inv.getItem(r).id) === 'create:raw_zinc') inv.setItem(r, Item.empty);
          inv.add(Item.of('create:zinc_ingot', raw));
        }
        checks['9_four_zinc_ingots'] = cnt('create:zinc_ingot') === 4;

        // 10 锁一 · 厨锅：按配方的真实 matches 判定，锌锭那格换成铁锭就不成立。
        var CI = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput');
        var List = Java.loadClass('java.util.List');
        var potGrid = function (mid) {
          return CI.of(3, 3, List.of(
            Item.of('minecraft:brick'), Item.of('minecraft:wooden_shovel'), Item.of('minecraft:brick'),
            Item.of('minecraft:iron_ingot'), Item.of('minecraft:water_bucket'), Item.of('minecraft:iron_ingot'),
            Item.of('minecraft:iron_ingot'), Item.of(mid), Item.of('minecraft:iron_ingot')));
        };
        var pot = server.getRecipeManager().byKey(RL.parse('liandong:cooking_pot'));
        checks['10_lock_pot_zinc_works'] = pot.isPresent() && pot.get().value().matches(potGrid('create:zinc_ingot'), level);
        checks['10_lock_pot_needs_zinc'] = pot.isPresent() && !pot.get().value().matches(potGrid('minecraft:iron_ingot'), level);
        checks['10_lock_pot_original_removed'] = !server.getRecipeManager().byKey(RL.parse('farmersdelight:cooking_pot')).isPresent();

        // 11 精密构件（F20）：原版无铆钉路线恢复，旧铆钉配方移除；铆钉只留传送石用途。
        var rm2 = server.getRecipeManager();
        checks['11_mechanism_original_restored'] = rm2.byKey(RL.parse('create:sequenced_assembly/precision_mechanism')).isPresent();
        checks['11_mechanism_rivet_route_removed'] = !rm2.byKey(RL.parse('liandong:precision_mechanism')).isPresent();
        LDT4.stationAt = [bx, by, bz];
      }

      if (phase === 'check') {
        // 12 捡 Boss 掉落：铆钉 3、斧柄 1。
        var b = LDT4.boss;
        notes.boss_after_wait = {removed: String(LDT4.bossEntity.getRemovalReason()), dead_ticks: Number(LDT4.bossEntity.deathTime),
          ticking: level.isPositionEntityTicking(new BlockPos(b.x, b.y, b.z))};
        var got = pickUp(new AABB(b.x - 10, b.y - 4, b.z - 10, b.x + 10, b.y + 8, b.z + 10));
        notes.boss_drops_picked = got;
        checks['12_boss_rivets_3'] = cnt('liandong:old_rivet') === 3;
        checks['12_boss_axe_haft'] = cnt('liandong:notched_axe_haft') === 1;

        // 13 锁三 · 驿站 Lv2：手拿捡来的铆钉右键火盆，用的是本场景挖出来炼好的 4 块锌锭。
        var s0 = LDT4.stationAt, x0 = s0[0], y0 = s0[1], z0 = s0[2];
        var st0 = LDStation.find(level, level.getBlock(x0, y0, z0));
        p.setPos(x0 + 0.5, y0, z0 + 2.5);
        hold('liandong:old_rivet');
        notes.upgrade_result = rightClick(x0, y0, z0);
        checks['13_lv2_reached'] = LDStation.levelOf(LDStation.find(level, level.getBlock(x0, y0, z0))) === 2;
        checks['13_cost_exact_one_rivet_left'] = cnt('liandong:old_rivet') === 1 && cnt('create:zinc_ingot') === 0;
        checks['13_waystone_reward'] = cnt('waystones:waystone') === 1;
        // 蹲下看提示：升到 2 级后改说修理。
        said = [];
        LDStation.hint(proxyAt(x0, z0), level.getBlock(x0, y0, z0));
        notes.hint_lv2 = said.slice();
        checks['13_hint_lv2_mentions_repair'] = said.join('').indexOf('右键火盆') >= 0 && said.join('').indexOf('往南是黑松岭') < 0;

        // 14 修理：打 Boss 用坏的铁剑，在青火上修好。
        var sword = Item.of('minecraft:iron_sword');
        sword.setDamageValue(150);
        inv.setItem(7, sword);
        inv.selected = 7;
        rightClick(x0, y0, z0);
        checks['14_lv2_repairs'] = inv.getItem(7).getDamageValue() === 0;

        // 15 歇脚：站在火盆边，再走开，拿到恢复效果。
        p.removeAllEffects();
        LDStation.visit(p);
        p.setPos(x0 + 0.5, y0, z0 + 15.5);
        LDStation.visit(p);
        checks['15_rest_buff'] = p.hasEffect(MobEffects.REGENERATION);

        // 计时：只用上面量出来的数，公式在 timing_formula。
        var t = LDT4.timing, WALK = 5.6, LADDER = 2.35, DPS = 6 * 1.6;
        var min = function (sec) { return Math.round(sec / 6) / 10; };
        var chestsForSketch = t.sketch_rate > 0 ? Math.round(1 / t.sketch_rate * 10) / 10 : null;
        var seg = {
          a_intro_to_pit: min(10),
          b_walk_spawn_to_blackpine: min(t.walk_spawn_to_layer_blocks / WALK),
          c_walk_edge_to_mineshaft: t.walk_edge_to_mineshaft_blocks === null ? null : min(t.walk_edge_to_mineshaft_blocks / WALK),
          d_chests_until_sketch: chestsForSketch,
          e_walk_mineshaft_to_chamber: min(t.walk_mineshaft_to_chamber_blocks / WALK),
          f_shaft_down: min(t.shaft_ladders / LADDER),
          g_boss_min_hits_time: min(t.boss_max_health / DPS),
          h_mine_4_zinc: min(4 * t.zinc_ticks_per_ore_iron_pick / 20),
          i_smelt_4_zinc: min(4 * t.smelt_ticks_each / 20),
          j_walk_chamber_to_station: min(t.walk_chamber_to_station_blocks / WALK)
        };
        notes.timing_raw = t;
        notes.timing_minutes = seg;
        notes.timing_formula = '距离/疾跑5.6格每秒；井深/爬梯2.35格每秒；Boss 血量/(铁剑6伤×1.6次每秒)，不计格挡和走位；挖矿=4×挖掘tick/20；冶炼=4×配方tick/20（一炉连烧）；d 为平均开箱数（=1/草图率），每箱耗时另估';
      }
      if (phase === 'check' && LDT4.forced) LDT4.forced.forEach(c2 => level.setChunkForced(c2[0], c2[1], false));
    } catch (err) {
      error = String(err);
      console.error('[场景T4] ' + err);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
