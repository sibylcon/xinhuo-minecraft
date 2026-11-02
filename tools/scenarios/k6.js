// PHASES: run,wait:3,check
// K6 发布冒烟：线上账本离线读取、首领死亡真实刷新、deep_10 命令授予、deep 门生成无报错。
// 不重跑 t14/t15/t16 全套；只在 scenario.py 复制的临时世界运行。
var LDK6 = {checks: {}, notes: {}, p: null, name: 'LDK6', guardian: null, deep: null, oldXp: 0};
// 只读探针：记录真实死亡事件里 KubeJS 的 source.player 是否可用。
EntityEvents.death(e => {
  LDK6.lastDeath = {有source: !!e.source,
    玩家: e.source && e.source.player ? String(e.source.player.getGameProfile().getName()) : null,
    实体: e.entity ? String(e.entity.type) : null,
    是首领: e.entity ? LDLevel.isBoss(e.entity) : null,
    事件内击杀统计: e.source && e.source.player && e.entity ? Number(e.source.player.getStats().getKilled(e.entity.getType())) : null};
  var p = e.source ? e.source.player : null;
  if (p && e.entity && e.entity.type && String(e.entity.type) === 'minecraft:elder_guardian') {
    p.server.scheduleInTicks(5, () => {
      LDK6.probeScheduleRan = true;
      LDK6.probeStatsAfter = Number(p.getStats().getKilled(e.entity.getType()));
    });
  }
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = LDK6.checks, notes = LDK6.notes;
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var Box = Java.loadClass('net.minecraft.world.phys.AABB');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
    var Pos = Java.loadClass('net.minecraft.core.BlockPos');
    var Dir = Java.loadClass('net.minecraft.core.Direction');
    var Input = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput');
    var List = Java.loadClass('java.util.ArrayList');
    var Pearl = Java.loadClass('dev.shadowsoffire.gateways.item.GatePearlItem');
    var Gate = Java.loadClass('dev.shadowsoffire.gateways.entity.GatewayEntity');
    var Guardian = Java.loadClass('net.minecraft.world.entity.monster.ElderGuardian');
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var save = q => NbtIo.writeCompressed(q.saveWithoutId(new NBT()), String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + q.uuid + '.dat');
    var run = function (label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''});
    };
    try {
      if (phase === 'run') {
        run('①线上账本', function () {
          var before = JSON.parse(String(JsonIO.readString('kubejs/exported/k6-ledger-before.json')));
          var ledger = LDShop.getLedger() || {};
          var n = Object.keys(ledger.players || {}).length;
          checks['账本读入玩家数与线上一致'] = n === Number(before.玩家数);
          var p = LDTest.player(server, LDK6.name);
          LDK6.p = p;
          LDSkills.CATS.forEach(id => API.getCategory(RL.parse('liandong:' + id)).get().unlock(p));
          var today = LDShop.today(), quote = LDShop.price('flesh', today);
          p.getInventory().setItem(0, Item.of('minecraft:rotten_flesh', 32));
          var balBefore = LDShop.balance(LDShop.snapshot(p));
          var msg = LDShop.transact(server, p, 'syssell', 'flesh', today, save);
          var balAfter = LDShop.balance(LDShop.snapshot(p));
          checks['卖出后到账与报价一致'] = balAfter - balBefore === quote;
          checks['卖出后账本出现market且记一笔'] = !!ledger.market && Number(ledger.market.s.flesh) === 1;
          checks['卖出只多这一名玩家'] = Object.keys(ledger.players).length === n + 1 && !!ledger.players[String(p.uuid)];
          var playersBefore = JSON.stringify(ledger.players), marketBefore = JSON.stringify(ledger.market);
          LDShop.load(server);
          var again = LDShop.getLedger() || {};
          checks['账本重读玩家与market一致'] = JSON.stringify(again.players) === playersBefore && JSON.stringify(again.market) === marketBefore;
          notes['①账本'] = {线上玩家数: Number(before.玩家数), 卖价: quote, 到账: balAfter - balBefore, 消息: msg,
            market: again.market, 重读玩家数: Object.keys(again.players || {}).length};
        });
        run('②首领死亡', function () {
          var p = LDK6.p, sp = world.getSharedSpawnPos();
          p.setPos(sp.x + 0.5, sp.y + 1, sp.z + 0.5);
          // 原生创建实体，不依赖 summon 命令解析；setNoAi 避免三秒内激光干扰。
          var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
          var g = EntityType.ELDER_GUARDIAN.create(world);
          if (!g) throw Error('无法创建 elder_guardian');
          g.setPos(sp.x + 2.5, sp.y + 1, sp.z + 0.5);
          g.setNoAi(true);
          g.setSilent(true);
          world.addFreshEntity(g);
          LDK6.guardian = g;
          checks['首领实体已生成'] = g.isAlive();
          if (g.isAlive()) {
            // KubeJS 实体包装不暴露 hurt，attack 原样委托原生 Entity.hurt（同 k1/t2 场景）。
            var hit = g.attack(world.damageSources().playerAttack(p), 1000);
            checks['原生伤害已生效'] = hit || g.isDeadOrDying();
          }
          notes['②击杀前'] = {等级: LDLevel.stored(server, LDK6.name), 经验: LDLevel.xp(p),
            击杀统计: p.getStats().getKilled(Reg.ENTITY_TYPE.get(RL.parse('minecraft:elder_guardian')))};
        });
        run('③deep_10授予', function () {
          // 另建一名三十分钟内只会得到 10 经验的玩家：命令授予 +30 后正好跨一级，能看清事件是否刷新计分板。
          var p = LDTest.player(server, 'LDK6Gate');
          LDK6.gate = p;
          LDSkills.CATS.forEach(id => API.getCategory(RL.parse('liandong:' + id)).get().unlock(p));
          API.getCategory(RL.parse('liandong:engineering')).get().getExperience().get().setLevel(p, 1);
          LDSkills.onLevel(p, 'engineering', 0, 1);
          LDLevel.refresh(p);
          LDK6.oldXp = LDLevel.xp(p);
          LDK6.oldStored = LDLevel.stored(server, 'LDK6Gate');
          var adv = server.getAdvancements().get(RL.parse('liandong:gates/deep_10'));
          checks['deep_10进度已加载'] = !!adv;
          LDK6.adv = adv;
          var deep = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/gateways/deep.json')));
          var command = null;
          deep.modifiers.forEach(function (m) {
            (m.rewards || []).forEach(function (r) {
              if (r.type === 'gateways:command' && String(r.command).indexOf('deep_10') >= 0) command = String(r.command);
            });
          });
          checks['从deep.json取到deep_10命令'] = !!command;
          if (command) {
            // 命令原样保留，只把占位符换成 @s；以玩家为源、给门奖励同样的权限 2，不需要玩家进列表。
            var source = p.createCommandSourceStack().withPermission(2);
            server.getCommands().performPrefixedCommand(source, command.replace('<summoner>', '@s'));
          }
          notes['③授予'] = {命令: command, 进度项: adv && adv.value().criteria().size(),
            完成项: adv && p.getAdvancements().getOrStartProgress(adv).getCompletedCriteria().size(),
            经验前: LDK6.oldXp, 等级前: LDK6.oldStored};
        });
        run('④deep门生成', function () {
          var p = LDK6.p, sp = world.getSharedSpawnPos(), x = sp.x, y = 200, z = sp.z;
          server.runCommandSilent('forceload add ' + (x - 16) + ' ' + (z - 16) + ' ' + (x + 16) + ' ' + (z + 16));
          server.runCommandSilent('fill ' + (x - 12) + ' ' + (y + 1) + ' ' + (z - 12) + ' ' + (x + 12) + ' ' + (y + 16) + ' ' + (z + 12) + ' minecraft:air');
          server.runCommandSilent('fill ' + (x - 12) + ' ' + y + ' ' + (z - 12) + ' ' + (x + 12) + ' ' + y + ' ' + (z + 12) + ' minecraft:stone');
          p.setPos(x + 0.5, y + 1, z + 2.5);
          var data = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/deep.json')));
          var stacks = new List();
          data.pattern.forEach(row => row.split('').forEach(ch => stacks.add(ch === ' ' ? Item.of('minecraft:air') : Item.of(data.key[ch].item))));
          var result = server.getRecipeManager().byKey(RL.parse('liandong:gateways/deep')).get().value().assemble(Input.of(3, 3, stacks), server.registryAccess());
          var pearl = Pearl.getGate(result);
          checks['deep门珍珠可合成并绑定'] = pearl.isBound() && String(pearl.getId()) === 'liandong:deep';
          p.setItemInHand(Hand.MAIN_HAND, result);
          var box = new Box(x - 16, y, z - 16, x + 16, y + 20, z + 16);
          var before = world.getEntitiesOfClass(Gate, box).size();
          var reply = p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
            new Hit(new Vec(x + 0.5, y + 1, z + 0.5), Dir.UP, new Pos(x, y, z), false));
          var gates = world.getEntitiesOfClass(Gate, box);
          checks['deep门生成无报错'] = gates.size() === before + 1 && p.getMainHandItem().isEmpty();
          if (gates.size() > 0) {
            var g = gates.get(gates.size() - 1);
            checks['deep门为无尽类型'] = String(g.getType().toString()).indexOf('endless') >= 0;
            LDK6.deep = g;
            g.discard();
          }
          notes['④deep门'] = {返回: String(reply), 开门前: before, 开门后: gates.size(), 绑定: String(pearl.getId())};
        });
      } else if (phase === 'check') {
        var p = LDK6.p, g = LDK6.gate;
        checks['首领击杀统计已记录'] = p && p.getStats().getKilled(Reg.ENTITY_TYPE.get(RL.parse('minecraft:elder_guardian'))) > 0;
        checks['首领死亡真实刷新联动等级'] = LDLevel.stored(server, LDK6.name) === 1;
        notes['死亡事件探针'] = LDK6.lastDeath;
        notes['探针调度'] = {已执行: !!LDK6.probeScheduleRan, 延时后统计: LDK6.probeStatsAfter};
        if (p) { LDLevel.refresh(p); checks['手动刷新可写计分板'] = LDLevel.stored(server, LDK6.name) === 1; }
        checks['deep_10进度完成'] = g && LDK6.adv && g.getAdvancements().getOrStartProgress(LDK6.adv).isDone();
        checks['deep_10经验计入总经验'] = g && LDLevel.xp(g) - LDK6.oldXp === 30;
        checks['deep_10命令使联动等级加一'] = g && LDK6.oldStored === 0 && LDLevel.stored(server, 'LDK6Gate') === 1;
        notes['check'] = {首领玩家经验: p && LDLevel.xp(p), 首领玩家等级: LDLevel.stored(server, LDK6.name),
          门玩家经验: g && LDLevel.xp(g), 门玩家等级: LDLevel.stored(server, 'LDK6Gate'),
          原先等级: LDK6.oldStored, 现算等级: g && LDLevel.level(g)};
        notes['夹具清理'] = LDTest.cleanup(server);
      }
    } catch (err) { checks['场景异常'] = false; notes['场景异常'] = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''});
    return 1;
  }))));
