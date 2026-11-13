// PHASES: setup,wait:3,load2,wait:3,run
// 两个区域均位于出生点保护圈外；事先核查世界 region 文件中区块存在。
var P15N = { drops: [], mobs: [], players: [] };
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'), e => {
  if (!P15N.record) return;
  var items = [];
  e.getDrops().forEach(d => items.push(String(d.getItem().id) + ':' + d.getItem().getCount()));
  var source = e.getSource().getEntity();
  P15N.drops.push({ killer: source ? String(source.getName().getString()) : null, items: items });
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var checks = {}, notes = {}, error = '';
      var areas = [{ x: -344, z: -104, y: 220 }, { x: -264, z: -104, y: 220 }];
      try {
        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        if (phase === 'setup' || phase === 'load2') {
          var p = areas[phase === 'setup' ? 0 : 1];
          world.setChunkForced(p.x >> 4, p.z >> 4, true);
          checks['已请求加载一个已生成区块'] = true;
          notes['区块'] = { x: p.x >> 4, z: p.z >> 4 };
        } else {
          checks['两区已加载'] = areas.every(p => world.hasChunk(p.x >> 4, p.z >> 4));
          if (!checks['两区已加载']) throw '目标区块未加载';
          var Tier = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
          var At = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Attachments');
          var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
          var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
          var low = LDTest.player(server, 'LDP15Low'), high = LDTest.player(server, 'LDP15High');
          P15N.players = [low, high];
          low.setPos(areas[0].x + 2, 220, areas[0].z);
          high.setPos(areas[0].x + 5, 220, areas[0].z);
          low.setData(At.WORLD_TIER, Tier.HAVEN); high.setData(At.WORLD_TIER, Tier.PINNACLE);
          world.addNewPlayer(low); world.addNewPlayer(high);
          low.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
          high.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
          checks['异档玩家同场'] = world.players.contains(low) && world.players.contains(high) &&
            String(Tier.getTier(low)) === 'HAVEN' && String(Tier.getTier(high)) === 'PINNACLE';
          var sample = function (area, nearest, killer) {
            nearest.setPos(area.x + 2, area.y, area.z);
            var other = nearest === low ? high : low;
            other.setPos(area.x + 5, area.y, area.z);
            var mob = Type.ZOMBIE.spawn(world, new Pos(area.x, area.y, area.z), Spawn.NATURAL);
            if (!mob) return { spawned: false };
            P15N.mobs.push(mob);
            var result = { spawned: true, nearest: String(nearest.getName().getString()), armor: Number(mob.getArmorValue()) };
            mob.setHealth(0.1); P15N.record = true; killer.resetAttackStrengthTicker(); killer.attack(mob); P15N.record = false;
            result.healthAfter = Number(mob.getHealth());
            return result;
          };
          var samples = [sample(areas[0], low, high), sample(areas[0], high, low),
            sample(areas[1], high, low), sample(areas[1], low, high)];
          notes['两区域交换最近玩家的原生怪物'] = samples;
          notes['交叉玩家攻击的实际掉落事件'] = P15N.drops;
          checks['四只原生怪物成功生成'] = samples.every(s => s.spawned);
          if (checks['四只原生怪物成功生成']) {
            checks['同区实际护甲随最近玩家变化'] = samples[0].armor !== samples[1].armor;
            checks['第二区实际护甲随最近玩家变化'] = samples[2].armor !== samples[3].armor;
          }
          checks['四次攻击均触发死亡掉落事件'] = P15N.drops.length === 4;
          notes['范围'] = '单次实际掉落样本，不证明概率分布；未实现固定区档隔离。';
        }
      } catch (err) { error = String(err); }
      finally {
        if (phase === 'run' || error) {
          P15N.mobs.forEach(m => m.discard());
          P15N.players.forEach(p => world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
          LDTest.cleanup(server);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', { checks: checks, notes: notes, error: error });
      return 1;
    }))));
