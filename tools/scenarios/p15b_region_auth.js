// PHASES: setup,wait:3,load2,wait:3,run
// 仅测试探针：出生区域固定 HAVEN/PINNACLE，跨区保持出生归属；产物采用显式替换。
var P15R = { drops: [], mobs: [], players: [], enabled: false };
var P15RPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(P15RPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent'), e => {
  if (!P15R.enabled) return;
  var mob = e.getEntity(), level = e.getLevel();
  var T = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
  var R = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.augments.TierAugmentRegistry');
  var target = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.augments.TierAugment$Target').MONSTERS;
  var region = e.getX() < -300 ? 'low' : 'high';
  T.values().forEach(t => R.getAugments(t, target).forEach(a => a.remove(level, mob)));
  R.getAugments(region === 'low' ? T.HAVEN : T.PINNACLE, target).forEach(a => a.apply(level, mob));
  mob.persistentData.putString('p15d_region', region);
});
NativeEvents.onEvent(P15RPriority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'), e => {
  var mob = e.getEntity();
  var region = String(mob.persistentData.getString('p15d_region'));
  if (region !== 'low' && region !== 'high') return;
  var before = [];
  e.getDrops().forEach(d => before.push(String(d.getItem().id) + ':' + d.getItem().getCount()));
  e.getDrops().clear();
  var item = region === 'low' ? 'minecraft:iron_ingot' : 'minecraft:gold_ingot';
  var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
  e.getDrops().add(new ItemEntity(mob.level, mob.x, mob.y, mob.z, Item.of(item)));
  var after = [];
  e.getDrops().forEach(d => after.push(String(d.getItem().id) + ':' + d.getItem().getCount()));
  var killer = e.getSource().actual;
  P15R.drops.push({region: region, killer: killer ? String(killer.getName().getString()) : null, before: before, after: after});
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var checks = {}, notes = {}, error = '';
      var areas = [{x:-344,z:-104,y:220}, {x:-264,z:-104,y:220}];
      try {
        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        if (phase === 'setup' || phase === 'load2') {
          var p = areas[phase === 'setup' ? 0 : 1];
          world.setChunkForced(p.x >> 4, p.z >> 4, true);
          checks['请求加载区域'] = true;
        } else {
          checks['两区已加载'] = areas.every(p => world.hasChunk(p.x >> 4, p.z >> 4));
          if (!checks['两区已加载']) throw '目标区块未加载';
          var Tier = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
          var At = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Attachments');
          var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
          var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
          var low = LDTest.player(server, 'LDP15Low'), high = LDTest.player(server, 'LDP15High');
          P15R.players = [low, high];
          low.setData(At.WORLD_TIER, Tier.HAVEN); high.setData(At.WORLD_TIER, Tier.PINNACLE);
          world.addNewPlayer(low); world.addNewPlayer(high);
          low.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
          high.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
          checks['异档玩家同场'] = world.players.contains(low) && world.players.contains(high) && String(Tier.getTier(low)) === 'HAVEN' && String(Tier.getTier(high)) === 'PINNACLE';
          var sample = function(origin, nearest, killer, destination) {
            nearest.setPos(origin.x + 2, origin.y, origin.z);
            var other = nearest === low ? high : low;
            other.setPos(origin.x + 5, origin.y, origin.z);
            P15R.enabled = true;
            var mob = Type.ZOMBIE.spawn(world, new Pos(origin.x, origin.y, origin.z), Spawn.NATURAL);
            P15R.enabled = false;
            if (!mob) return {spawned:false};
            P15R.mobs.push(mob);
            var result = {spawned:true, nearest:String(nearest.getName().getString()), region:String(mob.persistentData.getString('p15d_region')), armor:Number(mob.getArmorValue()), maxHealth:Number(mob.getMaxHealth())};
            mob.setPos(destination.x, destination.y, destination.z);
            killer.setPos(destination.x + 2, destination.y, destination.z);
            mob.setHealth(0.1); killer.resetAttackStrengthTicker(); killer.attack(mob);
            result.healthAfter = Number(mob.getHealth());
            return result;
          };
          var samples = [sample(areas[0],low,high,areas[1]), sample(areas[0],high,low,areas[1]), sample(areas[1],low,high,areas[0]), sample(areas[1],high,low,areas[0])];
          notes['按出生区固定并跨区击杀'] = samples;
          notes['原生掉落事件替换前后'] = P15R.drops;
          checks['四只原生怪物生成且双人交叉攻击击杀'] = samples.every(s => s.spawned && s.healthAfter <= 0) && P15R.drops.length === 4;
          checks['低区异档靠近强度一致'] = samples.every(s=>s.spawned) && samples[0].armor === samples[1].armor && samples[0].maxHealth === samples[1].maxHealth;
          checks['高区异档靠近强度一致且不同于低区'] = samples.every(s=>s.spawned) && samples[2].armor === samples[3].armor && samples[2].maxHealth === samples[3].maxHealth && (samples[0].armor !== samples[2].armor || samples[0].maxHealth !== samples[2].maxHealth);
          checks['跨区击杀奖励按出生区替换'] = P15R.drops.length === 4 && P15R.drops[0].after.join() === 'minecraft:iron_ingot:1' && P15R.drops[1].after.join() === 'minecraft:iron_ingot:1' && P15R.drops[2].after.join() === 'minecraft:gold_ingot:1' && P15R.drops[3].after.join() === 'minecraft:gold_ingot:1';
          notes['范围'] = '仅普通僵尸固定TierAugment及测试品替换；不证明神化精英、入侵者、词缀、其他属性或掉率分布；死亡事件列表不自动证明地面掉落实体。';
        }
      } catch (err) { P15R.enabled = false; error = String(err); console.error('[p15d] ' + error + ' ' + err.stack); }
      finally {
        if (phase === 'run' || error) {
          P15R.mobs.forEach(m => m.discard());
          P15R.players.forEach(p => world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
          LDTest.cleanup(server);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      return 1;
    }))));
