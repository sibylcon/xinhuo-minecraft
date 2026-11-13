// PHASES: setup,wait:8,protected,wait:8,control,wait:8,finish
// Terra 独立复核：真人服务端右键点燃 TNT，保护开启和关闭分别验证。
var XH10Review = {x: 0, y: 200, z: 0, p: null, original: null, golem: null, hp: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
    var Dir = Java.loadClass('net.minecraft.core.Direction');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var x = XH10Review.x, y = XH10Review.y, z = XH10Review.z;
    function startTnt(dx) {
      var tx = x + dx;
      world.getBlock(tx, y - 1, z).set('minecraft:stone');
      world.getBlock(tx + 1, y, z).set('minecraft:stone');
      world.getBlock(tx, y, z).set('minecraft:tnt');
      var p = XH10Review.p;
      p.setPos(tx + 0.5, y, z + 3.5);
      p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:flint_and_steel'));
      var hit = new Hit(new Vec(tx + .5, y + 1, z + .5), Dir.UP, new BP(tx, y, z), false);
      var result = String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit));
      return {result: result, block: String(world.getBlock(tx, y, z).id)};
    }
    try {
      if (phase === 'setup') {
        var sp = world.getSharedSpawnPos();
        XH10Review.x = x = sp.getX() + 8; XH10Review.z = z = sp.getZ() + 8;
        checks['前次停服前建筑持久标记保留'] = world.persistentData.getBoolean('xh10_structure_saved');
        checks['跨Java重启建筑与入门机器保留'] = String(world.getBlock(x, 220, z).id) === 'minecraft:gold_block' &&
          String(world.getBlock(x - 3, 220, z).id) === 'create:hand_crank';
        XH10Review.original = XHWorldRules.cfg.protect_explosion_blocks;
        server.runCommandSilent('forceload add ' + x + ' ' + z);
        server.runCommandSilent('forceload add ' + (x + 16) + ' ' + z);
        XH10Review.p = LDTest.online(server, {stayInWorld: true});
        checks['规则开启'] = XHWorldRules.cfg.enabled && XHWorldRules.cfg.protect_explosion_blocks && XHWorldRules.home(world);
        var effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
        var effectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
        var prevRaid = XHWorldRules.cfg.prevent_raids;
        var p = XH10Review.p;
        var netherPlayer = null, raid = null;
        try {
          p.addEffect(new effectInstance(effects.RAID_OMEN, 600, 0));
          checks['家园规则开启时阻止袭击前兆'] = !p.hasEffect(effects.RAID_OMEN);
          XHWorldRules.cfg.prevent_raids = false;
          p.addEffect(new effectInstance(effects.RAID_OMEN, 600, 0));
          checks['关闭袭击规则时允许袭击前兆'] = p.hasEffect(effects.RAID_OMEN);
          XHWorldRules.cfg.prevent_raids = true;
          XHWorldRules.clearOmen(p);
          checks['恢复规则后清除已有袭击前兆'] = !p.hasEffect(effects.RAID_OMEN);
          var nether = null;
          server.getAllLevels().forEach(level => { if (String(level.dimension) === 'minecraft:the_nether') nether = level; });
          if (!nether) throw Error('下界未加载，无法检查维度隔离');
          netherPlayer = LDTest.player(server, 'XH10OtherDimension', null, nether);
          netherPlayer.addEffect(new effectInstance(effects.RAID_OMEN, 600, 0));
          XHWorldRules.clearOmen(netherPlayer);
          checks['其他维度袭击前兆保留'] = netherPlayer.hasEffect(effects.RAID_OMEN);
          XHWorldRules.cfg.prevent_raids = false;
          raid = world.getRaids().createOrExtendRaid(p, new BP(x, y, z));
          checks['真实袭击对象创建且未停止'] = !!raid && !raid.isStopped();
          if (raid) {
            XHWorldRules.stopRaids(world);
            checks['关闭袭击规则时处理器保留袭击'] = !raid.isStopped();
            XHWorldRules.cfg.prevent_raids = true;
            XHWorldRules.stopRaids(world);
            checks['开启袭击规则后处理器立即停止袭击'] = raid.isStopped();
          }
        } finally {
          XHWorldRules.cfg.prevent_raids = prevRaid;
          p.removeEffect(effects.RAID_OMEN);
          if (netherPlayer) netherPlayer.removeEffect(effects.RAID_OMEN);
          if (raid && !raid.isStopped()) raid.stop();
        }
      } else if (phase === 'protected') {
        world.getBlock(x, y - 1, z + 1).set('minecraft:stone');
        var golem = world.createEntity('minecraft:iron_golem');
        golem.setPos(x + .5, y, z + 1.5);
        golem.setNoAi(true); golem.setNoGravity(true); golem.spawn();
        XH10Review.golem = golem; XH10Review.hp = Number(golem.getHealth());
        var lit = startTnt(0);
        notes['开启时真实右键'] = lit;
        checks['开启时真实右键点燃'] = lit.block === 'minecraft:air' && lit.result !== 'FAIL';
      } else if (phase === 'control') {
        checks['爆炸后保护邻近方块'] = String(world.getBlock(x + 1, y, z).id) === 'minecraft:stone';
        notes['铁傀儡爆炸前后生命'] = [XH10Review.hp, Number(XH10Review.golem.getHealth())];
        checks['保护方块时爆炸仍伤害实体'] = Number(XH10Review.golem.getHealth()) < XH10Review.hp;
        XH10Review.golem.discard();
        notes['保护场景点燃方块'] = String(world.getBlock(x, y, z).id);
        // 反证也采用真实右键，保持配置关闭至原生引信完成。
        XHWorldRules.cfg.protect_explosion_blocks = false;
        var control = startTnt(16);
        notes['关闭时真实右键'] = control;
        checks['关闭时真实右键点燃'] = control.block === 'minecraft:air' && control.result !== 'FAIL';
      } else if (phase === 'finish') {
        checks['关闭后爆炸摧毁邻近方块'] = String(world.getBlock(x + 17, y, z).id) !== 'minecraft:stone';
        XHWorldRules.cfg.protect_explosion_blocks = XH10Review.original;
      } else throw Error('未知阶段 ' + phase);
    } catch (err) { error = String(err); XHWorldRules.cfg.protect_explosion_blocks = XH10Review.original; }
    if (phase === 'finish' || error) notes['夹具清理'] = LDTest.cleanup(server);
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
