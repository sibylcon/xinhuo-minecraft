// PHASES: pad0,pad1,pad2,pad3,setup,wait:5,moon,wait:8,check,wait:1800,tps
// K1 综合运行时复核，只进隔离测试世界。原生 ServerPlayer 借用假玩家空连接：
// 神化 killed_by_real_player 明确排除 FakePlayer，直接用 FakePlayer 会把正常掉落误判成失败。
var LDK1 = {pads: [], entities: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var server = ctx.source.server, level = server.overworld(), checks = {}, notes = {}, error = '';
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
    var IE = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var run = function(name, fn) {
      try { fn(); } catch (err) { checks[name] = false; notes[name + '异常'] = String(err); }
    };
    var items = function(pad) {
      var out = {}, affixes = 0;
      var found = level.getEntitiesOfClass(IE, new AABB(pad.x - 8, pad.y - 2, pad.z - 8, pad.x + 9, pad.y + 4, pad.z + 9));
      for (var i = 0; i < found.size(); i++) {
        var stack = found.get(i).getItem(), id = String(stack.id);
        out[id] = (out[id] || 0) + stack.getCount();
        if (String(stack.getComponents().keySet()).indexOf('apotheosis:') >= 0) affixes += stack.getCount();
      }
      return {counts: out, affixes: affixes};
    };
    var spawn = function(id, pad) {
      var entity = level.createEntity(id);
      entity.setPos(pad.x + 0.5, pad.y, pad.z + 0.5);
      entity.setNoAi(true);
      entity.setPersistenceRequired();
      level.addFreshEntity(entity);
      LDK1.entities.push(entity);
      return entity;
    };
    try {
      // 11-11 F29 夹具：60 秒看门狗下，生成远处新区块会把单 tick 拖过 60 秒（setChunkForced 阻塞在
      // getChunkBlocking，连挂 3 次）。台面改建在出生点旁已生成的区块上空（y=200），pad0..pad3 每阶段一块；
      // 台面尺寸、间距和全部断言不变，只是坐标从出生点 +160 挪进已生成范围。
      if (phase.indexOf('pad') === 0 && phase.length === 4) {
        var padIndex = Number(phase.charAt(3));
        var sp0 = level.getSharedSpawnPos();
        var padB = {x: sp0.x + 8 + 32 * padIndex, y: 200, z: sp0.z + 8};
        LDK1.pads[padIndex] = padB;
        for (var cx = (padB.x - 8) >> 4; cx <= (padB.x + 8) >> 4; cx++) {
          for (var cz = (padB.z - 8) >> 4; cz <= (padB.z + 8) >> 4; cz++) level.setChunkForced(cx, cz, true);
        }
        for (var dx = -8; dx <= 8; dx++) for (var dz = -8; dz <= 8; dz++) {
          level.getBlock(padB.x + dx, padB.y - 1, padB.z + dz).set('minecraft:stone');
        }
      } else if (phase === 'setup') {
        var p = LDTest.player(server, 'LDK1Player');
        LDK1.player = p;
        p.setPos(LDK1.pads[0].x + 0.5, 200, LDK1.pads[0].z + 3.5);
        server.runCommandSilent('gamerule doDaylightCycle false');
        server.runCommandSilent('gamerule doWeatherCycle false');
        server.runCommandSilent('time set 18000');
        server.runCommandSilent('weather clear');
        run('技能运行', function() {
          var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
          ['combat', 'engineering', 'farming', 'fishing', 'husbandry', 'mining'].forEach(function(cat) {
            checks['技能包/' + cat] = API.getCategory(RL.parse('liandong:' + cat)).isPresent();
          });
          var category = API.getCategory(RL.parse('liandong:mining')).get();
          var xp = category.getExperience().get();
          category.unlock(p);
          var pos = new BP(LDK1.pads[0].x + 3, 200, LDK1.pads[0].z);
          level.getBlock(pos.x, pos.y, pos.z).set('minecraft:stone');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
          var before = xp.getTotal(p), destroyed = p.gameMode.destroyBlock(pos), after = xp.getTotal(p);
          checks['挖石头增加经验'] = destroyed && after > before;
          var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
          var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
          var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
          var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
          var pick = Item.of('minecraft:iron_pickaxe'), enchants = new Mutable(pick.getEnchantments());
          enchants.set(server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
            .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse('minecraft:silk_touch'))), 1);
          EH.setEnchantments(pick, enchants.toImmutable());
          p.setItemInHand(Hand.MAIN_HAND, pick);
          var silkPos = new BP(pos.x + 1, pos.y, pos.z);
          level.getBlock(silkPos.x, silkPos.y, silkPos.z).set('minecraft:stone');
          var silkDestroyed = p.gameMode.destroyBlock(silkPos), silkAfter = xp.getTotal(p);
          checks['精准采集不增加经验'] = silkDestroyed && silkAfter === after;
          notes['采矿经验'] = {before: before, after: after, silkAfter: silkAfter, destroyed: destroyed, silkDestroyed: silkDestroyed};
        });
        run('开场发放', function() {
          p.getInventory().clearContent();
          LDStationIntro.deliver(p, server);
          var count = function() {
            var out = {};
            for (var slot = 0; slot < p.getInventory().getContainerSize(); slot++) {
              var stack = p.getInventory().getItem(slot);
              if (!stack.isEmpty()) out[String(stack.id)] = (out[String(stack.id)] || 0) + stack.getCount();
            }
            return out;
          };
          var first = count();
          // F29 总监 11-10：K2 去掉了祁远的信，开场只发火盆和床，背包里不该再有纸。
          checks['开场火盆和床'] = first['supplementaries:fire_pit'] === 1 && first['minecraft:white_bed'] === 1 && Object.keys(first).length === 2;
          LDStationIntro.deliver(p, server);
          checks['开场不重复发放'] = JSON.stringify(first) === JSON.stringify(count());
          notes['开场物品'] = first;
        });
        run('进度注册', function() {
          // F29 总监 11-10：K13 删了 tongxing 旧进度；现行各树的根进度要在，旧根不能回来。
          ['journey/root_0', 'journey/root_1', 'journey/root_2', 'gates/clear_rot_1', 'epoch/relic_1'].forEach(function(id) {
            checks['进度/' + id] = server.getAdvancements().get(RL.parse('liandong:' + id)) !== null;
          });
          checks['旧进度tongxing已删'] = server.getAdvancements().get(RL.parse('liandong:tongxing/root')) === null;
        });
        run('首领血量', function() {
          var expected = JsonIO.read('kubejs/exported/k1-expected.json');
          LDK1.boss = spawn('mowziesmobs:ferrous_wroughtnaut', LDK1.pads[1]);
          LDK1.bossSpawnedMs = Date.now();
          var measured = {};
          ['mowziesmobs:ferrous_wroughtnaut', 'cataclysm:ignis', 'cataclysm:ender_guardian'].forEach(function(id, index) {
            var boss = index === 0 ? LDK1.boss : spawn(id, LDK1.pads[3]);
            var hp = Number(boss.getMaxHealth());
            measured[id] = {actual: hp, expected: expected[id]};
            if (id === 'cataclysm:ignis') {
              var pad3 = LDK1.pads[3];
              // 炎魔只在 AI tick 里举盾，夹具里是 noAI，盾不会开，不需要设朝向（setYRot 脚本侧不可见）。
              p.setPos(pad3.x + 0.5, pad3.y, pad3.z + 0.5 - 4);
              var before = Number(boss.getHealth());
              // KubeJS attack(source, amount) 原样委托原生 Entity.hurt，hurt 名称在脚本侧不可见。
              var accepted = boss.attack(level.damageSources().playerAttack(p), 1000);
              LDK1.damageBucket = {before: before, after: Number(boss.getHealth()), accepted: accepted, distance: Number(boss.getDistance(pad3.x + 0.5, pad3.y, pad3.z + 0.5 - 4))};
              LDK1.damageBucket.loss = before - LDK1.damageBucket.after;
              p.setPos(LDK1.pads[0].x + 0.5, 200, LDK1.pads[0].z + 3.5);
            }
            if (index !== 0) boss.discard();
          });
          LDK1.bossHealth = measured;
          notes['首领血量'] = measured;
        });
        run('普通怪死亡路径', function() {
          var dead = 0;
          for (var n = 0; n < 200; n++) {
            var zombie = spawn('minecraft:zombie', LDK1.pads[2]);
            zombie.setLastHurtByPlayer(p);
            zombie.setHealth(0);
            zombie.die(level.damageSources().playerAttack(p));
            if (zombie.isDeadOrDying()) dead++;
          }
          checks['普通怪击杀二百只'] = dead === 200;
          notes['普通怪死亡数'] = dead;
        });
        run('经济自检', function() {
          server.runCommandSilent('guild-audit');
          var audit = JsonIO.read('kubejs/exported/liandong-economy-audit.json');
          checks['经济自检零失败'] = audit.failed.length === 0;
          notes['经济失败项'] = audit.failed;
        });
      } else if (phase === 'moon') {
        var d = server.getCommands().getDispatcher();
        notes['预报重建返回'] = d.execute('ec lunarForecast recompute', ctx.source);
        notes['血月命令返回'] = d.execute('ec setLunarEvent enhancedcelestials:blood_moon', ctx.source);
        var EC = Java.loadClass('dev.corgitaco.enhancedcelestials.EnhancedCelestials');
        var data = EC.lunarForecastWorldData(level).orElseThrow();
        notes['当前月相'] = String(data.currentLunarEventHolder().unwrapKey().get().location());
        checks['血月已设为当前月相'] = notes['当前月相'] === 'enhancedcelestials:blood_moon';
        LDK1.bloodZombie = spawn('minecraft:zombie', LDK1.pads[3]);
        run('首领死亡路径', function() {
          // 铁甲战魂有正面无敌；这里只复核死亡掉落，不用伤害绕过它的战斗机制。
          // 沿用已验证的 T4 原生死亡夹具，保留玩家击杀上下文与模组死亡动画。
          // tickCount 脚本侧读不到；存活毫秒 >= 5000 即 tickCount 约 100，玩家击杀计时不为 0。
          notes['首领击杀时存活毫秒'] = Date.now() - LDK1.bossSpawnedMs;
          LDK1.boss.setLastHurtByPlayer(LDK1.player);
          LDK1.boss.setHealth(0);
          LDK1.boss.die(level.damageSources().playerAttack(LDK1.player));
          checks['首领进入死亡流程'] = LDK1.boss.isDeadOrDying();
        });
      } else if (phase === 'check') {
        run('灾变伤害桶', function() {
          checks['灾变单下伤害大于零且不超过二十'] = LDK1.damageBucket.loss > 0 && LDK1.damageBucket.loss <= 20;
          notes['灾变伤害桶'] = LDK1.damageBucket;
        });
        // 属性断言放在掉落就绪的同一阶段，失败仍会阻止后续稳定性等待。
        // 不因已知属性偏差丢失其他系统的独立运行证据。
        run('首领血量', function() {
          Object.keys(LDK1.bossHealth).forEach(function(id) {
            var value = LDK1.bossHealth[id];
            checks['首领血量/' + id] = Math.abs(value.actual - value.expected) <= value.expected * 0.02;
          });
          notes['首领血量'] = LDK1.bossHealth;
        });
        run('首领掉落', function() {
          notes['首领已播完死亡动画'] = LDK1.boss.isRemoved();
          var loot = items(LDK1.pads[1]);
          // 1.0.10「清理旧故事线」（F21）已删掉 liandong:old_rivet，旧断言「首领掉三枚铆钉」已过期；
          // 按现行源改准：注册表里不该有这个物品，首领掉落里也不该再出现。
          var ITEMS = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
          checks['旧铆钉已下线'] = !ITEMS.ITEM.containsKey(RL.parse('liandong:old_rivet')) && loot.counts['liandong:old_rivet'] === undefined;
          checks['首领布四份'] = loot.counts['apotheosis:timeworn_fabric'] === 4;
          checks['首领遗物经验两瓶'] = loot.counts['relics:relic_experience_bottle'] === 2;
          checks['首领词缀装备保底'] = loot.affixes >= 1;
          notes['首领掉落'] = loot;
        });
        run('普通怪词缀掉落', function() {
          var loot = items(LDK1.pads[2]);
          checks['普通怪装备二至二十五件'] = loot.affixes >= 2 && loot.affixes <= 25;
          notes['普通怪掉落'] = loot;
        });
        run('血月抗火记号', function() {
          var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
          checks['血月怪物获得抗火'] = LDK1.bloodZombie.hasEffect(Effects.FIRE_RESISTANCE);
          notes['血月怪物效果'] = String(LDK1.bloodZombie.getActiveEffects());
        });
        server.runCommandSilent('time set 1000');
        LDK1.entities.forEach(function(entity) { if (!entity.isRemoved()) entity.discard(); });
        // 保留四个加载平台供同一次启动内的 30 分钟稳定性抽查。
        checks['稳定性抽查开始'] = true;
      } else if (phase === 'tps') {
        server.runCommandSilent('neoforge tps');
        checks['三十分钟运行完成'] = true;
      } else {
        throw '未知阶段：' + phase;
      }
    } catch (err) {
      error = String(err);
      console.error('[场景K1] ' + err);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
