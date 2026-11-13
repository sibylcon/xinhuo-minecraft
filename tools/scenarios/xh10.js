// PHASES: setup,wait:3,run,wait:2,ignite,wait:12,verify
// XH10 使用原生生成、原生爆炸和生存玩家真实右键/采集。只在隔离场景世界搭台。
var XH10Test = {checks: {}, notes: {}, mobs: {}, raid: null, player: null, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var state = XH10Test, checks = state.checks, notes = state.notes;
    var server = ctx.source.server, world = server.overworld(), sp = world.getSharedSpawnPos();
    var x = sp.x + 8, y = 220, z = sp.z + 8;
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    try {
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var ET = Java.loadClass('net.minecraft.world.entity.EntityType');
      var ST = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
      var Effect = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
      var alive = function (m) { return !!m && m.isAlive() && !m.isRemoved(); };
      var block = function (dx, dy, dz) { return world.getBlock(x + dx, y + dy, z + dz); };
      var click = function (p, dx, dy, dz) {
        return String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec(x + dx + 0.5, y + dy + 1, z + dz + 0.5), Dir.UP,
            new BP(x + dx, y + dy, z + dz), false)));
      };
      if (phase === 'setup') {
        if (world.persistentData.getBoolean('xh10_structure_saved')) {
          checks['跨Java重启建筑与机器保留'] = String(block(0, 0, 0).id) === 'minecraft:gold_block' &&
            String(block(-3, 0, 0).id) === 'create:hand_crank';
        }
        world.setChunkForced(x >> 4, z >> 4, true);
        world.setChunkForced((sp.x + 55) >> 4, sp.z >> 4, true);
        for (var dx = -4; dx <= 6; dx++) {
          for (var dz = -3; dz <= 3; dz++) block(dx, -1, dz).set('minecraft:oak_planks');
        }
        block(0, 0, 0).set('minecraft:gold_block');
        state.player = LDTest.player(server, 'XH10Home');
        state.player.setPos(x + 0.5, y, z + 2.5);
        notes['生存玩家'] = !state.player.isCreative();
        var moon = JsonIO.read('kubejs/data/minecraft/enhancedcelestials/lunar/dimension_settings/overworld.json');
        checks['沿用主世界无月相事件配置'] = !moon.events;
        checks['爆炸与袭击仅配置主世界'] = XHWorldRules.cfg.home_dimensions.length === 1 &&
          XHWorldRules.cfg.home_dimensions[0] === 'minecraft:overworld';
      } else if (phase === 'run') {
        var p = state.player;
        var spawn = function (name, type, level, pos, how) { state.mobs[name] = type.spawn(level, pos, how); };
        spawn('near', ET.HUSK, world, new BP(x, y, z + 3), ST.NATURAL);
        spawn('far', ET.HUSK, world, new BP(sp.x + 55, y, sp.z), ST.NATURAL);
        spawn('cow', ET.COW, world, new BP(x, y, z + 3), ST.NATURAL);
        spawn('command', ET.HUSK, world, new BP(x, y, z + 3), ST.COMMAND);
        spawn('spawner', ET.HUSK, world, new BP(x, y, z + 3), ST.SPAWNER);
        spawn('egg', ET.HUSK, world, new BP(x, y, z + 3), ST.SPAWN_EGG);
        var hub = null;
        server.getAllLevels().forEach(level => { if (String(level.dimension) === 'liandong:hub') hub = level; });
        spawn('hub', ET.HUSK, hub, hub.getSharedSpawnPos(), ST.NATURAL);
        checks['出生点原版自然怪被保护'] = !alive(state.mobs.near);
        checks['野外原版自然怪保留'] = alive(state.mobs.far);
        checks['被动动物保留'] = alive(state.mobs.cow);
        checks['指令刷怪笼刷怪蛋供料入口保留'] = alive(state.mobs.command) && alive(state.mobs.spawner) && alive(state.mobs.egg);
        checks['主城自然怪保护保留'] = !alive(state.mobs.hub);
        p.addEffect(new Effect(Effects.RAID_OMEN, 600, 0));
        checks['主世界袭击前兆原生添加被拦'] = !p.hasEffect(Effects.RAID_OMEN);
        p.addEffect(new Effect(Effects.BAD_OMEN, 600, 0));
        checks['不祥之兆供料效果保留'] = p.hasEffect(Effects.BAD_OMEN);
        p.removeEffect(Effects.BAD_OMEN);
        state.raid = world.getRaids().createOrExtendRaid(p, new BP(x, y, z));
        checks['原生外部袭击创建成功用于反证'] = !!state.raid && !state.raid.isStopped();
        block(-3, 0, 0).set('create:hand_crank', {facing: 'up'});
        p.setItemInHand(Hand.MAIN_HAND, Item.empty);
        notes['摇把右键'] = click(p, -3, 0, 0);
        var crank = world.getBlockEntity(new BP(x - 3, y, z));
        notes['摇把转速'] = Number(crank.getGeneratedSpeed());
        checks['生存玩家真实右键入门Create摇把运转'] = !p.isCreative() && Number(crank.getGeneratedSpeed()) !== 0;
        block(-1, 0, -2).set('minecraft:iron_ore');
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
        checks['真实挖取首段铁矿'] = p.gameMode.destroyBlock(new BP(x - 1, y, z - 2));
        block(-2, -1, -2).set('minecraft:farmland');
        block(-2, 0, -2).set('minecraft:wheat', {age: '7'});
        p.setItemInHand(Hand.MAIN_HAND, Item.empty);
        checks['真实收割首段小麦'] = p.gameMode.destroyBlock(new BP(x - 2, y, z - 2));
      } else if (phase === 'ignite' || phase === 'verify') {
        var Box = Java.loadClass('net.minecraft.world.phys.AABB');
        var area = new Box(x - 6, y - 2, z - 5, x + 8, y + 5, z + 5);
        if (phase === 'ignite') {
          var loot = {};
          world.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.item.ItemEntity'), area).forEach(en => {
            var item = en.getItem(), id = String(item.id);
            loot[id] = (loot[id] || 0) + Number(item.getCount());
          });
          notes['真实采集掉落'] = loot;
          checks['首段铁与小麦真实掉落'] = loot['minecraft:raw_iron'] >= 1 && loot['minecraft:wheat'] >= 1;
          block(4, 0, 0).set('minecraft:tnt');
          state.player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:flint_and_steel'));
          notes['点燃TNT右键'] = click(state.player, 4, 0, 0);
          checks['真实右键点燃TNT'] = String(block(4, 0, 0).id) === 'minecraft:air';
          state.player.setPos(x - 3.5, y, z + 2.5);
        } else {
          checks['真实TNT爆炸后木板全保留'] = true;
          for (var xx = -4; xx <= 6; xx++) for (var zz = -3; zz <= 3; zz++) {
            if (xx === -2 && zz === -2) continue;
            if (String(block(xx, -1, zz).id) !== 'minecraft:oak_planks') checks['真实TNT爆炸后木板全保留'] = false;
          }
          checks['点燃的TNT已走完原生tick'] = world.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.item.PrimedTnt'), area).isEmpty();
          checks['外部入口袭击由周期检查停止'] = state.raid.isStopped();
          checks['测试建筑和入门机器保留'] = String(block(0, 0, 0).id) === 'minecraft:gold_block' && String(block(-3, 0, 0).id) === 'create:hand_crank';
          world.persistentData.putBoolean('xh10_structure_saved', true);
          Object.keys(state.mobs).forEach(k => { if (alive(state.mobs[k])) state.mobs[k].discard(); });
          LDTest.cleanup(server);
        }
      }
    } catch (err) { state.error = String(err) + '\n' + String(err.stack || ''); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: state.error});
    return 1;
  }))));
