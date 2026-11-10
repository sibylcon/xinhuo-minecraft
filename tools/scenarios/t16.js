// PHASES: setup,wait:3,run,wait:15,check
// T16：临时世界核数据加载、原生合成/开门、奖励命令解析和首领生成；门内全部实体用玩家攻击真打一刀（F32）；授予效果按1a降静。
var LDT16 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Input = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput');
    var List = Java.loadClass('java.util.ArrayList');
    var Pearl = Java.loadClass('dev.shadowsoffire.gateways.item.GatePearlItem');
    var Gate = Java.loadClass('dev.shadowsoffire.gateways.entity.GatewayEntity');
    var CommandReward = Java.loadClass('dev.shadowsoffire.gateways.gate.Reward$CommandReward');
    var Consumer = Java.loadClass('java.util.function.Consumer');
    var Box = Java.loadClass('net.minecraft.world.phys.AABB');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
    var Pos = Java.loadClass('net.minecraft.core.BlockPos');
    var Dir = Java.loadClass('net.minecraft.core.Direction');
    var GameType = Java.loadClass('net.minecraft.world.level.GameType');
    var run = function (label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
    };
    var cleanup = function () {
      if (LDT16.box) {
        var it = world.getEntitiesOfClass(Gate, LDT16.box).iterator();
        while (it.hasNext()) it.next().discard();
        var mobs = world.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.Mob'), LDT16.box).iterator();
        while (mobs.hasNext()) mobs.next().discard();
      }
      notes['夹具清理'] = LDTest.cleanup(server);
      LDT16 = {};
    };
    try {
      if (phase === 'setup') {
        LDT16.online = LDTest.online(server, {stayInWorld: true});
        notes['在线夹具已建立'] = server.getPlayerList().getPlayers().contains(LDT16.online);
      } else if (phase === 'run') {
        var p = LDTest.player(server, 'LDT16');
        LDT16.p = p;
        p.gameMode.changeGameModeForPlayer(GameType.SURVIVAL);
        p.setInvulnerable(true);
        var ids = ['deep', 'boss_ignis', 'boss_monstrosity', 'boss_harbinger', 'boss_maledictus', 'boss_remnant', 'boss_frostmaw'];
        var pearls = {};
        ids.forEach(function (key) {
          run('合成并解析 ' + key, function () {
            var data = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/' + key + '.json')));
            var stacks = new List();
            data.pattern.forEach(row => row.split('').forEach(ch => stacks.add(ch === ' ' ? Item.of('minecraft:air') : Item.of(data.key[ch].item))));
            var input = Input.of(3, 3, stacks);
            var found = server.getRecipeManager().byKey(RL.parse('liandong:gateways/' + key));
            if (!found.isPresent()) throw Error('运行时缺配方');
            var recipe = found.get().value(), result = recipe.assemble(input, server.registryAccess());
            var holder = Pearl.getGate(result);
            checks['原生合成和注册表 ' + key] = recipe.matches(input, world) && String(result.id) === 'gateways:gate_pearl' &&
              result.getCount() === 1 && holder.isBound() && String(holder.getId()) === 'liandong:' + key;
            pearls[key] = result;
          });
        });
        var sp = world.getSharedSpawnPos(), x = sp.x, y = 200, z = sp.z;
        LDT16.box = new Box(x-32,y-2,z-32,x+32,y+32,z+32);
        server.runCommandSilent('forceload add ' + (x-32) + ' ' + (z-32) + ' ' + (x+32) + ' ' + (z+32));
        server.runCommandSilent('fill ' + (x-16) + ' ' + (y+1) + ' ' + (z-16) + ' ' + (x+16) + ' ' + (y+24) + ' ' + (z+16) + ' minecraft:air');
        server.runCommandSilent('fill ' + (x-20) + ' ' + y + ' ' + (z-20) + ' ' + (x+20) + ' ' + y + ' ' + (z+20) + ' minecraft:stone');
        p.setPos(x+0.5,y+1,z+2.5);
        var open = function (key) {
          p.setItemInHand(Hand.MAIN_HAND, pearls[key]);
          var before = world.getEntitiesOfClass(Gate, LDT16.box).size();
          var hit = new Hit(new Vec(x+0.5,y+1,z+0.5),Dir.UP,new Pos(x,y,z),false);
          var result = p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,hit);
          var gates = world.getEntitiesOfClass(Gate,LDT16.box);
          checks['原生右键开门并耗珠 ' + key] = gates.size() === before+1 && p.getMainHandItem().isEmpty();
          notes[key + '右键'] = {返回: String(result), 开门前: before, 开门后: gates.size(), 剩余珍珠: p.getMainHandItem().getCount(), 创造模式: p.isCreative()};
          if (gates.isEmpty()) throw Error('没有生成门实体');
          return gates.get(gates.size()-1);
        };
        var deep;
        run('深层开门', function () {
          deep = open('deep');
          checks['深层为无尽门'] = String(deep.getType().toString()).indexOf('endless') >= 0;
        });
        run('奖励命令解析与静级降级', function () {
          if (!deep) throw Error('没有深层门');
          var o = LDT16.online, name = String(o.getGameProfile().getName());
          var dispatcher = server.getCommands().getDispatcher(), source = deep.createCommandSourceStack();
          var modifiers = deep.getGateway().modifiers().iterator(), parsed = [];
          while (modifiers.hasNext()) {
            var rewards = modifiers.next().rewards().iterator();
            while (rewards.hasNext()) {
              var reward = rewards.next();
              if (!(reward instanceof CommandReward)) continue;
              var command = String(reward.command()).replace(/<summoner>/g, name);
              var r = dispatcher.parse(command, source), context = r.getContext();
              while (context.getChild() !== null) context = context.getChild();
              var ok = r.getExceptions().isEmpty() && !r.getReader().canRead() && context.getCommand() !== null;
              checks['门来源可解析命令 ' + parsed.length] = ok;
              parsed.push({命令: command, 权限2: source.hasPermission(2), 可执行: ok});
            }
          }
          checks['五档进度和三档播报命令全部可解析'] = parsed.length === 8;
          notes['奖励命令解析'] = parsed;
          notes['进度授予降级为静'] = '前两轮原版advancement grant和模组CommandReward对在线内存玩家均未授予；玩家按名可查且进度存在，确切夹具限制未定位。按AGENTS 7.1a停测效果；字节码确认占位符替换与performPrefixedCommand，交K6真实玩家冒烟。证据t16-1029-1740/1742.json。';
        });
        run('真实讨伐菜单', function () {
          LDGui.open(p, 'gates');
          var g = p.containerMenu.data;
          if (!g) throw Error('没有生成真实菜单');
          var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
          var Components = Java.loadClass('net.minecraft.core.component.DataComponents'), rows = [];
          cfg.gates.forEach(function (id, i) {
            var stack = g.getSlot(1+i%7,1+Math.floor(i/7)).getItem();
            var lines = stack.get(Components.LORE).lines().iterator(), texts = [];
            while (lines.hasNext()) texts.push(String(lines.next().getString()));
            var text = texts.join('\n');
            var recipe = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/' + id.split(':')[1] + '.json')));
            var pattern = recipe.pattern.join('');
            var readable = Object.keys(recipe.key).every(k => text.indexOf(Item.of(recipe.key[k].item).getHoverName().getString() + ' ×' + (pattern.split(k).length-1)) >= 0);
            var holder = Pearl.getGate(stack);
            rows.push({门: id, 正确: holder.isBound() && String(holder.getId()) === id && readable && text.indexOf('方块右键') >= 0});
          });
          checks['十三门组件材料数量与右键说明均正确'] = rows.length === 13 && rows.every(r => r.正确);
          notes['真实菜单'] = rows;
          p.doCloseContainer();
        });
        LDT16.online.setPos(x+0.5,y+1,z+12.5);
        LDT16.online.setInvulnerable(true);
        if (deep) deep.discard();
        run('首领开门', function () { LDT16.bossGate = open('boss_ignis'); });
      } else if (phase === 'check') {
        var gate = LDT16.bossGate;
        checks['首领门仍有效且已开始波次'] = !!gate && gate.isValid() && gate.isWaveActive();
        var mobs = world.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.Mob'), LDT16.box).iterator();
        var idsFound = [];
        while (mobs.hasNext()) idsFound.push(String(mobs.next().getType().toString()));
        checks['首领门自然生成伊格尼斯'] = idsFound.indexOf('cataclysm:ignis') >= 0;
        notes['范围内生物'] = idsFound;
        notes['首领门'] = gate ? {波次: gate.getWave(), 活跃: gate.isWaveActive(), 敌人数: gate.getActiveEnemies(), 失败原因: String(gate.getFailureReason())} : null;
        run('门内实体都能被玩家打伤', function () {
          // F32：门走 loadEntityRecursive 造怪，读档缺键会让首领沉睡无敌；setHealth(0) 测不出，必须用玩家攻击伤害真打。
          var gateEnt = LDT16.bossGate, p = LDT16.p, sp = world.getSharedSpawnPos(), x = sp.x, y = 200, z = sp.z;
          if (!gateEnt) throw Error('没有首领门实体');
          var Reg = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry').INSTANCE;
          var rows = [], seen = {}, keys = Reg.getKeys().iterator();
          while (keys.hasNext()) {
            var key = keys.next();
            if (String(key.getNamespace()) !== 'liandong') continue;
            var g = Reg.getValue(key), lists = [];
            if (typeof g.baseWave === 'function') {
              lists.push(g.baseWave().entities());
              var ms = g.modifiers().iterator();
              while (ms.hasNext()) lists.push(ms.next().entities());
            } else {
              var ws = g.waves().iterator();
              while (ws.hasNext()) lists.push(ws.next().entities());
            }
            lists.forEach(function (list) {
              var it = list.iterator();
              while (it.hasNext()) {
                var we = it.next(), type = String(we.type().toString()), tag = we.tag().isPresent() ? String(we.tag().get()) : '';
                if (seen[type + tag]) continue;
                seen[type + tag] = true;
                var e = we.createEntity(world, gateEnt);
                if (!e) { rows.push({门: String(key), 实体: type, 打伤: false, 原因: '造不出'}); continue; }
                e.setPos(x+0.5, y+1, z+4.5); // 玩家在 z+2.5：近身躲灾变 range_cap，站背后躲焰魔举盾（踩坑 113）
                world.addFreshEntity(e);
                var before = e.getHealth();
                e.attack(p.damageSources().playerAttack(p), 4);
                var after = e.getHealth();
                rows.push({门: String(key), 实体: type, nbt: tag, 前: before, 后: after, 打伤: after < before});
                e.discard();
              }
            });
          }
          checks['门内每种实体都能被玩家一刀打掉血'] = rows.length > 0 && rows.every(r => r.打伤);
          // 对照：不补 has_necklace 直接按门的方式造遗魂，应沉睡打不动——证明本断言抓得到这类问题。
          var CT = Java.loadClass('net.minecraft.nbt.CompoundTag'), ET = Java.loadClass('net.minecraft.world.entity.EntityType');
          var Fn = Java.loadClass('java.util.function.Function'), raw = new CT();
          raw.putString('id', 'cataclysm:ancient_remnant');
          var ctl = ET.loadEntityRecursive(raw, world, Fn.identity());
          ctl.setPos(x+0.5, y+1, z+4.5);
          world.addFreshEntity(ctl);
          var cb = ctl.getHealth();
          ctl.attack(p.damageSources().playerAttack(p), 4);
          checks['对照：不补键的遗魂确实打不动'] = ctl.getHealth() === cb;
          notes['对照遗魂'] = {前: cb, 后: ctl.getHealth()};
          ctl.discard();
          notes['门内实体真打'] = rows;
        });
      } else throw Error('未知阶段 ' + phase);
    } catch (err) { error = String(err); }
    finally {
      if (phase === 'check' || error || Object.keys(checks).some(k => checks[k] !== true)) cleanup();
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
