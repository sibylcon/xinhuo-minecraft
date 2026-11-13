// PHASES: setup,wait:3,run,wait:2,check,wait:2,finish
// Sol独立反证与精确比例；隔离测试：fixture 显式指定 NATURAL/CHUNK_GENERATION 原因，不证明自然世界刷怪。
var XH7T = {players: [], mobs: [], observed: {}, forced: false};
var XH7TPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XH7TPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre'), e => {
  var id = String(e.getEntity().uuid); if (XH7T.observed[id]) XH7T.observed[id].push('pre:' + Number(e.getEntity().getHealth()));
});
NativeEvents.onEvent(XH7TPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post'), e => {
  var id = String(e.getEntity().uuid); if (XH7T.observed[id]) XH7T.observed[id].push('post:' + Number(e.getEntity().getHealth()) + ':' + Number(e.getNewDamage()));
});
NativeEvents.onEvent(XH7TPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent'), e => {
  var id = String(e.getEntity().uuid); if (XH7T.observed[id]) XH7T.observed[id].push('death');
  if (e.getEntity().persistentData.getBoolean('xh7_fixture_cancel')) e.setCanceled(true);
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Type = Java.loadClass('net.minecraft.world.entity.EntityType');
      var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType'), GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand'), Remove = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason');
      var coords = {x:-344,y:220,z:-104}, pos = new Pos(coords.x, coords.y, coords.z);
      var criteria = LDLevel.cfg.civilization.promotions['1'].trial_criteria;
      function mk(name, mode) {
        var p = LDTest.player(server, name); p.connection = XH7T.carrier.connection; p.setGameMode(mode || GameType.SURVIVAL);
        p.setPos(coords.x + 0.5, coords.y, coords.z + 0.5); world.addNewPlayer(p);
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_sword')); XH7T.players.push(p); return p;
      }
      function spawn(reason) {
        var m = Type.ZOMBIE.spawn(world, pos, reason); if (!m) throw '夹具生成僵尸失败 ' + reason;
        m.setNoAi(true); m.setNoGravity(true); XH7T.mobs.push(m); return m;
      }
      function hit(m, p, amount) {
        m.invulnerableTime = 0; var before = Number(m.getHealth());
        m.attack(world.damageSources().playerAttack(p), amount);
        return before - Number(m.getHealth());
      }
      function attack(m, p) {
        m.invulnerableTime = 0; p.resetAttackStrengthTicker(); p.attack(m);
      }
      try {
        if (phase === 'setup') {
          var Rules = Java.loadClass('cn.xinhuo.region.RegionRules');
          XH7T.oldConfig = JSON.parse(String(JsonIO.readString('config/xinhuo_region.json')));
          JsonIO.write('config/xinhuo_region.json', {version:91, allowed_dimensions:['minecraft:overworld'], regions:[
            {dimension:'minecraft:overworld',id:'fixture_low',min_x:-344,max_x:-344,min_z:-104,max_z:-104,tier:'HAVEN'}
          ]});
          Rules.load();
          world.setChunkForced(coords.x >> 4, coords.z >> 4, true); XH7T.forced = true;
          checks['隔离配置已重载且区块请求加载'] = true;
        } else if (phase === 'run') {
          XH7T.oldCriteria = {dimension: criteria.dimension, region: criteria.region};
          criteria.dimension = 'minecraft:overworld'; criteria.region = 'fixture_low';
          var Region = Java.loadClass('cn.xinhuo.region.RegionRules');
          var probe = Region.regionAt(world, pos);
          checks['隔离区域与来源接口已启用'] = !!probe && String(probe.getString('region')) === 'fixture_low';
          if (!checks['隔离区域与来源接口已启用']) throw '需要 P15d 隔离配置和新兼容jar；不得在正式区运行';
          XH7T.carrier = LDTest.online(server, {stayInWorld: true});
          var solo = mk('XH7Solo'), killer = mk('XH7Killer'), low = mk('XH7Low'), share = mk('XH7Share');
          var buyer = mk('XH7Buyer'), creative = mk('XH7Creative', GameType.CREATIVE), falseOwner = mk('XH7FakeOwner');
          var nonnatural = mk('XH7NonNatural'), canceled = mk('XH7Canceled'), adventure = mk('XH7Adventure', GameType.ADVENTURE);
          var outside = mk('XH7Outside'), moved = mk('XH7Moved'), mixed = mk('XH7Mixed');
          XH7T.solo=solo; XH7T.low=low; XH7T.share=share; XH7T.buyer=buyer; XH7T.creative=creative;
          XH7T.falseOwner=falseOwner; XH7T.nonnatural=nonnatural; XH7T.canceled=canceled; XH7T.adventure=adventure;
          XH7T.outside=outside; XH7T.moved=moved; XH7T.mixed=mixed;
          buyer.getInventory().setItem(5, Item.of('minecraft:rotten_flesh', 64));
          var order = spawn(Spawn.NATURAL); XH7T.observed[String(order.uuid)] = []; XH7T.orderId = String(order.uuid);
          order.setHealth(0.1); attack(order, solo);
          var second = spawn(Spawn.NATURAL); second.setHealth(0.1); attack(second, solo);
          var third = spawn(Spawn.CHUNK_GENERATION); third.setHealth(0.1); attack(third, solo);
          checks['三次真实玩家攻击产生死亡'] = Number(order.getHealth()) <= 0 && Number(second.getHealth()) <= 0 && Number(third.getHealth()) <= 0;
          var under = spawn(Spawn.NATURAL), underFull = Number(under.getHealth());
          var underHit = hit(under, low, 2); hit(under, killer, 10000);
          var over = spawn(Spawn.NATURAL), overFull = Number(over.getHealth()); XH7T.shareMob = over; XH7T.killer = killer;
          var overHit = hit(over, share, 8); share.setPos(coords.x + 2, coords.y, coords.z); hit(over, killer, 10000);
          XH7T.ratios = {under: underHit / underFull, share: overHit / overFull, underDamage:underHit, shareDamage:overHit, underHealth:underFull, shareHealth:overFull};
          checks['25%两侧夹具伤害实际落在阈值两侧'] = underHit > 0 && underHit / underFull < 0.25 && overHit / overFull >= 0.25;
          outside.setPos(coords.x + 2, coords.y, coords.z); var outsideMob = spawn(Spawn.NATURAL);
          var outsideDamage = hit(outsideMob, outside, 8); hit(outsideMob, killer, 10000);
          mixed.setPos(coords.x + 2, coords.y, coords.z); var mixedMob = spawn(Spawn.NATURAL);
          var mixedOutside = hit(mixedMob, mixed, 8); mixed.setPos(coords.x + 0.5, coords.y, coords.z + 0.5);
          var mixedInside = hit(mixedMob, mixed, 1); hit(mixedMob, killer, 10000);
          var movedMob = spawn(Spawn.NATURAL); var movedDamage = hit(movedMob, moved, 8);
          movedMob.setPos(coords.x + 2, coords.y, coords.z); hit(movedMob, killer, 10000);
          checks['跨区反证均产生实际生命伤害'] = outsideDamage > 0 && mixedOutside > 0 && mixedInside > 0 && movedDamage > 0;
          notes['跨区反证实际伤害'] = {outside:outsideDamage, mixedOutside:mixedOutside, mixedInside:mixedInside, moved:movedDamage};
          var made = spawn(Spawn.COMMAND), cage = spawn(Spawn.SPAWNER);
          made.setHealth(0.1); cage.setHealth(0.1); attack(made, nonnatural); attack(cage, nonnatural);
          checks['命令及刷怪笼原因怪实际死亡'] = Number(made.getHealth()) <= 0 && Number(cage.getHealth()) <= 0;
          var realFakeProfile = falseOwner.getGameProfile();
          var fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(world, realFakeProfile);
          var f = spawn(Spawn.NATURAL); hit(f, fake, 10000);
          var c = spawn(Spawn.NATURAL); hit(c, creative, 10000);
          var adv = spawn(Spawn.NATURAL); hit(adv, adventure, 10000);
          var cancelledMob = spawn(Spawn.NATURAL); cancelledMob.persistentData.putBoolean('xh7_fixture_cancel', true);
          cancelledMob.setHealth(0.1); attack(cancelledMob, canceled);
          checks['自然来源只作夹具声明'] = String(Region.source(order).getString('spawn_reason')) === 'NATURAL';
          var exactPlayer = mk('XH7Exact25'), belowPlayer = mk('XH7Below25'), abovePlayer = mk('XH7Above25');
          XH7T.exactPlayer = exactPlayer; XH7T.belowPlayer = belowPlayer; XH7T.abovePlayer = abovePlayer;
          var Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
          var edgeResults = [];
          [exactPlayer, belowPlayer, abovePlayer].forEach((player, index) => {
            var mob = spawn(Spawn.NATURAL), armor = mob.getAttribute(Attributes.ARMOR);
            armor.removeModifiers(); armor.setBaseValue(0); mob.setHealth(16); mob.setAbsorptionAmount(0);
            var requested = [4, 3.999, 4.001][index];
            var actual = hit(mob, player, requested); hit(mob, killer, 10000);
            edgeResults.push({armor:Number(mob.getArmorValue()), initialHealth:16, actual:actual, fraction:actual / 16, dead:mob.getHealth() <= 0});
          });
          XH7T.edgeResults = edgeResults;
          checks['精确比例夹具恰25%及浮点两侧'] = edgeResults.every(row => row.armor === 0 && row.dead) &&
            edgeResults[0].fraction === 0.25 && edgeResults[1].fraction < 0.25 && edgeResults[2].fraction > 0.25;
          notes['精确比例原生伤害'] = edgeResults;
          notes['伤害真实值'] = XH7T.ratios;
          notes['边界'] = '显式spawn原因仅夹具，不证明自然世界刷怪；hit直接走真实服务端伤害管线用来构造比例；三只单人僵尸走真实玩家attack。';
        } else if (phase === 'check') {
          var solo = XH7T.solo, share = XH7T.share, low = XH7T.low;
          checks['三只不同自然原因僵尸计本人3次'] = XHTrial.progress(solo).kills === 3;
          checks['区内25%贡献后本人离开仍计1次'] = XHTrial.progress(share).kills === 1;
          checks['区外贡献不计且分母不排除区外伤害'] = XHTrial.progress(XH7T.outside).kills === 0 && XHTrial.progress(XH7T.mixed).kills === 0;
          checks['出生猎场I但跨区死亡不计'] = XHTrial.progress(XH7T.moved).kills === 0;
          checks['低于25%队友独杀不计'] = XHTrial.progress(low).kills === 0;
          checks['购买持有掉落不计'] = XHTrial.progress(XH7T.buyer).kills === 0;
          checks['创造和冒险击杀均不计'] = XHTrial.progress(XH7T.creative).kills === 0 && XHTrial.progress(XH7T.adventure).kills === 0;
          checks['假玩家复用本人UUID不计'] = XHTrial.progress(XH7T.falseOwner).kills === 0;
          checks['命令及刷怪笼不计'] = XHTrial.progress(XH7T.nonnatural).kills === 0;
          checks['取消死亡不计'] = XHTrial.progress(XH7T.canceled).kills === 0;
          checks['恰25%有效伤害计一次'] = XHTrial.progress(XH7T.exactPlayer).kills === 1;
          checks['紧低于25%不计且紧高于25%计一次'] = XHTrial.progress(XH7T.belowPlayer).kills === 0 && XHTrial.progress(XH7T.abovePlayer).kills === 1;
          notes['精确比例结果'] = XH7T.edgeResults;
          checks['三杀不能替代探索'] = XHTrial.progress(solo).exploration === false && !XHTrial.completed(solo);
          var order = XH7T.observed[XH7T.orderId] || [];
          checks['实际顺序Pre再Post再Death'] = order.length === 3 && order[0].indexOf('pre:') === 0 && order[1].indexOf('post:') === 0 && order[2] === 'death';
          var profile = solo.getGameProfile(); world.removePlayerImmediately(solo, Remove.DISCARDED);
          var again = LDTest.player(server, 'XH7Solo', profile); again.connection = XH7T.carrier.connection; again.setGameMode(GameType.SURVIVAL); again.setPos(coords.x + 0.5, coords.y, coords.z + 0.5); world.addNewPlayer(again); XH7T.players.push(again);
          checks['相同本人重新创建后仍有三次记录'] = XHTrial.progress(again).kills === 3 && !XHTrial.completed(again);
          notes['事件顺序'] = order; notes['有效伤害比例'] = XH7T.ratios;
          // 对已经自然死亡处理过的同一实体，仅重放本模块的死亡回调以检验持久去重，不冒充第二次真实死亡。
          var Death = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent');
          XHTrial.death(new Death(XH7T.shareMob, world.damageSources().playerAttack(XH7T.killer)));
          notes['尚未覆盖'] = '真实探索/XH6接线、完整重启持久化、真实网络重登、自然刷怪与游戏路线、端/人/久；直接伤害比例构造不是挥剑动作。';
        } else if (phase === 'finish') {
          checks['同一怪重复回调不重复计数'] = XHTrial.progress(XH7T.share).kills === 1;
        }
      } catch (err) { error = String(err); }
      finally {
        if (phase === 'finish' || error || Object.keys(checks).some(k => checks[k] !== true)) {
          var cleanup = [];
          try { if (XH7T.oldCriteria) { criteria.dimension = XH7T.oldCriteria.dimension; criteria.region = XH7T.oldCriteria.region; } } catch (err) { cleanup.push('恢复条件:' + err); }
          try { if (XH7T.oldConfig) { JsonIO.write('config/xinhuo_region.json', XH7T.oldConfig); Java.loadClass('cn.xinhuo.region.RegionRules').load(); } } catch (err) { cleanup.push('恢复隔离配置:' + err); }
          XH7T.mobs.forEach(m => { try { m.discard(); } catch (err) { cleanup.push('怪物:' + err); } });
          XH7T.players.forEach(p => { try { world.removePlayerImmediately(p, Remove.DISCARDED); } catch (err) { cleanup.push('玩家:' + err); } });
          try { LDTest.cleanup(server); } catch (err) { cleanup.push('夹具:' + err); }
          try { if (XH7T.forced) world.setChunkForced(coords.x >> 4, coords.z >> 4, false); } catch (err) { cleanup.push('区块:' + err); }
          if (cleanup.length) { notes['清理异常'] = cleanup; checks['清理成功'] = false; }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
