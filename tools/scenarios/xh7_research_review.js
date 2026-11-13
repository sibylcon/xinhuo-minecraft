// PHASES: setup,wait:3,run,finish
// Sol独立反例，亲手制造与搭水轮，分别核登录补奖及写奖后刷新失败。
var XH7Review = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Dir = Java.loadClass('net.minecraft.core.Direction'), Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var GameMode = Java.loadClass('net.minecraft.world.level.GameType');
      function right(p, pos) {
        p.setPos(pos.x + 0.5, pos.y, pos.z + 2.5);
        return p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec(pos.x + 0.5, pos.y + 1, pos.z + 0.5), Dir.UP, pos, false));
      }
      function craft(p, ingredients, expected) {
        var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu');
        var Access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess');
        p.containerMenu = new Menu(49, p.getInventory(), Access.create(world, XH7Review.table));
        ingredients.forEach((id, i) => { if (id) p.containerMenu.getSlot(i + 1).set(Item.of(id)); });
        if (String(p.containerMenu.getSlot(0).getItem().id) !== expected) throw Error('原生配方结果不符');
        p.containerMenu.clicked(0, 0, Click.PICKUP, p);
        if (String(p.containerMenu.getCarried().id) !== expected) throw Error('原生取件失败');
        p.getInventory().placeItemBackInInventory(p.containerMenu.getCarried());
        p.containerMenu.setCarried(Item.empty); p.doCloseContainer();
      }
      function setupPlayer(p, pos) {
        p.setGameMode(GameMode.SURVIVAL); p.initInventoryMenu(); LDLevel.refresh(p);
        craft(p, ['minecraft:iron_nugget', 'minecraft:andesite', null, 'minecraft:andesite', 'minecraft:iron_nugget'], 'create:andesite_alloy');
        craft(p, ['create:andesite_alloy', null, null, 'create:andesite_alloy'], 'create:shaft');
        world.getBlock(pos.x, pos.y - 1, pos.z).set('minecraft:stone');
        p.setItemInHand(Hand.MAIN_HAND, Item.of('create:water_wheel')); right(p, pos.below());
        world.getBlock(pos.x, pos.y, pos.z).set('create:water_wheel', {facing: 'east'});
        world.getBlock(pos.x, pos.y + 2, pos.z + 1).set('minecraft:water');
        p.setItemInHand(Hand.MAIN_HAND, Item.empty);
      }
      try {
        if (phase === 'setup') {
          var spawn = world.getSharedSpawnPos(), x = spawn.x + 80, y = 220, z = spawn.z + 80;
          XH7Review.table = new Pos(x, y, z); world.getBlock(x, y, z).set('minecraft:crafting_table');
          XH7Review.one = new Pos(x + 4, y, z); XH7Review.two = new Pos(x + 12, y, z);
          XH7Review.chunks = [];
          for (var cx = (x - 8) >> 4; cx <= (x + 20) >> 4; cx++) for (var cz = (z - 8) >> 4; cz <= (z + 8) >> 4; cz++) {
            world.setChunkForced(cx, cz, true); XH7Review.chunks.push([cx, cz]);
          }
          XH7Review.login = LDTest.relogin(server, LDTest.online(server, {stayInWorld: true}));
          XH7Review.refresh = LDTest.player(server, 'LDXH7Refresh');
          setupPlayer(XH7Review.login, XH7Review.one); setupPlayer(XH7Review.refresh, XH7Review.two);
          checks['独立玩家真实制造与放置完成准备'] = !XHResearch.completed(XH7Review.login, 'xh1:research_water_wheel') &&
            !XHResearch.completed(XH7Review.refresh, 'xh1:research_water_wheel');
        } else if (phase === 'run') {
          var id = 'xh1:research_water_wheel', award = LDLevel.cfg.growth.research_award;
          var p = XH7Review.login, before = LDLevel.xp(p), directionBefore = LDLevel.directions(p).engineering.xp;
          var version = p.persistentData.getInt('ld_growth_version');
          p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version + 1);
          right(p, XH7Review.one);
          checks['登录反例真实动力完成但迁移异常未获奖'] = XHResearch.completed(p, id) && !p.persistentData.getCompound('ld_level_awards').getBoolean(award);
          p.persistentData.putInt('ld_growth_version', version);
          p = LDTest.relogin(server, p); XH7Review.login = p;
          notes['重登补奖实况'] = {before: before, after: LDLevel.xp(p), directionBefore: directionBefore,
            directionAfter: LDLevel.directions(p).engineering.xp, creative: p.isCreative(), spectator: p.isSpectator(), proof: XHResearch.completed(p, id)};
          checks['修复后真实重登补足一次经验与方向'] = LDLevel.xp(p) - before === LDLevel.cfg.growth.research_xp &&
            LDLevel.directions(p).engineering.xp - directionBefore === LDLevel.cfg.growth.research_xp;
          var awarded = LDLevel.xp(p); p = LDTest.relogin(server, p); XH7Review.login = p;
          checks['第二次真实重登保持单次研究奖'] = LDLevel.xp(p) === awarded && LDLevel.research(p, id) === 0;

          p = XH7Review.refresh; before = LDLevel.xp(p);
          var homes = LDLevel.cfg.conveniences.homes;
          try { LDLevel.cfg.conveniences.homes = null; right(p, XH7Review.two); }
          finally { LDLevel.cfg.conveniences.homes = homes; }
          checks['写奖后刷新异常仍保留奖与本人凭证'] = XHResearch.completed(p, id) &&
            p.persistentData.getCompound('ld_level_awards').getBoolean(award) && LDLevel.xp(p) - before === LDLevel.cfg.growth.research_xp;
          var refresh = LDLevel.refresh, calls = 0;
          try {
            LDLevel.refresh = function (player) { if (String(player.uuid) === String(p.uuid)) calls++; return refresh(player); };
            right(p, XH7Review.two); right(p, XH7Review.two);
          } finally { LDLevel.refresh = refresh; }
          checks['真实操作恢复刷新一次且奖不重复'] = calls === 1 && LDLevel.xp(p) - before === LDLevel.cfg.growth.research_xp;
          notes['派生刷新重试次数'] = calls;
        } else if (phase === 'finish') {
          XH7Review.chunks.forEach(c => world.setChunkForced(c[0], c[1], false));
          notes['清理'] = LDTest.cleanup(server); checks['场景清理'] = true;
        }
      } catch (err) { error = String(err); notes['堆栈'] = String(err.stack); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
