// PHASES: setup,wait:3,load2,wait:3,run,wait:2,ground
// Sol独立复跑及原生地面宝石查询，配置和数据包仅用于隔离世界。
// spawn(..., NATURAL) 是指定原因的测试创建，不是自然生成证据。
var P15D = {mobs: [], players: [], drops: [], dropEntities: [], record: false, config: null, serialized: null};
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'), e => {
  if (!P15D.record) return;
  var items = [], entities = [];
  e.getDrops().forEach(d => {
    var stack = d.getItem(), id = String(stack.id);
    items.push(id + ':' + stack.getCount());
    if (id === 'apotheosis:gem') entities.push({entity:d, purity:String(Java.loadClass('dev.shadowsoffire.apotheosis.socket.gem.GemItem').getPurity(stack))});
  });
  P15D.drops.push(items);
  P15D.dropEntities.push(entities);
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
        var Rules = Java.loadClass('cn.xinhuo.region.RegionRules');
        if (phase === 'setup') {
          P15D.config = JSON.parse(String(JsonIO.readString('config/xinhuo_region.json')));
          JsonIO.write('config/xinhuo_region.json', {version:91, allowed_dimensions:['minecraft:overworld'], regions:[
            {dimension:'minecraft:overworld',id:'fixture_low',min_x:-344,max_x:-344,min_z:-104,max_z:-104,tier:'HAVEN'},
            {dimension:'minecraft:overworld',id:'fixture_high',min_x:-264,max_x:-264,min_z:-104,max_z:-104,tier:'PINNACLE'}
          ]});
          Rules.load();
          checks['隔离配置已重载'] = true;
        }
        if (phase === 'setup' || phase === 'load2') {
          var p = areas[phase === 'setup' ? 0 : 1];
          world.setChunkForced(p.x >> 4, p.z >> 4, true);
          checks['已请求加载隔离区块'] = true;
        } else if (phase === 'run') {
          checks['两区已加载'] = areas.every(p => world.hasChunk(p.x >> 4, p.z >> 4));
          if (!checks['两区已加载']) throw '目标区块未加载';
          areas.forEach(area => {
            for (var dx = -4; dx <= 4; dx++) for (var dz = -4; dz <= 4; dz++)
              world.getBlock(area.x + dx, area.y - 1, area.z + dz).set('minecraft:stone');
          });
          var Tier = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
          var At = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Attachments');
          var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
          var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
          var lowRegion = Rules.regionAt(world, new Pos(areas[0].x, areas[0].y, areas[0].z));
          var highRegion = Rules.regionAt(world, new Pos(areas[1].x, areas[1].y, areas[1].z));
          var outsideRegion = Rules.regionAt(world, new Pos(areas[0].x + 1, areas[0].y, areas[0].z));
          checks['只读区查询匹配两区及区外'] = !!lowRegion && !!highRegion && !outsideRegion
            && String(lowRegion.getString('region')) === 'fixture_low' && String(highRegion.getString('tier')) === 'PINNACLE';
          if (lowRegion) lowRegion.putString('tier', 'PINNACLE');
          checks['查询副本不可修改配置'] = String(Rules.regionAt(world, new Pos(areas[0].x, areas[0].y, areas[0].z)).getString('tier')) === 'HAVEN';
          var low = LDTest.player(server, 'LDP15Low'), high = LDTest.player(server, 'LDP15High');
          P15D.players = [low, high];
          low.setData(At.WORLD_TIER, Tier.HAVEN); high.setData(At.WORLD_TIER, Tier.PINNACLE);
          world.addNewPlayer(low); world.addNewPlayer(high);
          low.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_sword'));
          high.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_sword'));
          checks['异档玩家同场'] = world.players.contains(low) && world.players.contains(high)
            && String(Tier.getTier(low)) === 'HAVEN' && String(Tier.getTier(high)) === 'PINNACLE';
          var lootFixture = String(server.getPackRepository().getSelectedIds()).indexOf('file/loot-test') >= 0;
          notes['强制宝石测试数据包已启用'] = lootFixture;
          checks['独立宝石数据包确已加载'] = lootFixture;
          var sample = function(origin, nearest, killer, destination) {
            nearest.setPos(origin.x + 2, origin.y, origin.z);
            var other = nearest === low ? high : low;
            other.setPos(origin.x + 5, origin.y, origin.z);
            var mob = Type.ZOMBIE.spawn(world, new Pos(origin.x, origin.y, origin.z), Spawn.NATURAL);
            if (!mob) return {spawned:false};
            P15D.mobs.push(mob);
            var tag = Rules.source(mob);
            if (!tag) return {spawned:true, sourceMissing:true};
            if (P15D.serialized === null) {
              var nbt = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))();
              mob.saveWithoutId(nbt);
              var restored = Type.ZOMBIE.create(world);
              restored.load(nbt);
              var restoredSource = Rules.source(restored);
              P15D.serialized = !!restoredSource && String(restoredSource.getString('region')) === String(tag.getString('region'))
                && String(restoredSource.getString('tier')) === String(tag.getString('tier'));
              restored.discard();
            }
            var result = {spawned:true, armor:Number(mob.getArmorValue()), health:Number(mob.getMaxHealth()),
              region:String(tag.getString('region')), tier:String(tag.getString('tier')),
              dimension:String(tag.getString('dimension')), version:Number(tag.getInt('version')),
              reason:String(tag.getString('spawn_reason')), x:Number(tag.getInt('origin_x')), z:Number(tag.getInt('origin_z'))};
            mob.setPos(destination.x, destination.y, destination.z);
            var after = Rules.source(mob);
            result.afterMoveRegion = String(after.getString('region'));
            result.afterMoveTier = String(after.getString('tier'));
            killer.setPos(destination.x + 1, destination.y, destination.z);
            var beforeDrops = P15D.dropEntities.length;
            mob.setHealth(0.001); P15D.record = true; killer.resetAttackStrengthTicker(); killer.attack(mob); P15D.record = false;
            result.healthAfter = Number(mob.getHealth());
            result.droppedAt = {x:destination.x, y:destination.y, z:destination.z};
            result.gems = [];
            if (P15D.dropEntities.length > beforeDrops) P15D.dropEntities[P15D.dropEntities.length - 1].forEach(g => {
              result.gems.push({uuid:String(g.entity.uuid), purity:g.purity});
            });
            return result;
          };
          var samples = [sample(areas[0], low, high, areas[1]), sample(areas[0], high, low, areas[1]),
                         sample(areas[1], high, low, areas[0]), sample(areas[1], low, high, areas[0])];
          P15D.samples = samples;
          notes['出生与跨区实际结果'] = samples;
          notes['原生死亡掉落事件未替换'] = P15D.drops;
          checks['四次生成成功'] = samples.every(s => s.spawned);
          checks['实体存读来源保持'] = P15D.serialized === true;
          checks['出生来源符合两区配置'] = samples.every((s, i) => s.spawned && s.dimension === 'minecraft:overworld'
            && s.version === 91 && s.reason === 'NATURAL' && s.x === areas[i < 2 ? 0 : 1].x && s.z === -104
            && s.region === (i < 2 ? 'fixture_low' : 'fixture_high') && s.tier === (i < 2 ? 'HAVEN' : 'PINNACLE'));
          checks['跨区保持来源'] = samples.every(s => s.spawned && s.afterMoveRegion === s.region && s.afterMoveTier === s.tier);
          checks['低区异档近邻实际护甲一致'] = samples[0].spawned && samples[1].spawned && samples[0].armor === samples[1].armor;
          checks['高区异档近邻实际护甲一致并高于低区'] = samples[2].spawned && samples[3].spawned && samples[2].armor === samples[3].armor && samples[2].armor > samples[0].armor;
          checks['四次真实攻击致死并保留死亡掉落事件'] = samples.every(s => s.spawned && s.healthAfter <= 0) && P15D.drops.length === 4;
          if (lootFixture) {
            checks['强制条件下四次原生掉落事件均含对应纯度宝石'] = samples.every((s, i) => s.gems && s.gems.some(g => g.purity === (i < 2 ? 'CRACKED' : 'PERFECT')));
            notes['宝石测试范围'] = '隔离数据包强制掉率与纯度权重，保留killed_by_player，结果不代表自然概率分布。';
          }
          var commandMob = Type.ZOMBIE.spawn(world, new Pos(areas[0].x, areas[0].y, areas[0].z), Spawn.COMMAND);
          var outsideMob = Type.ZOMBIE.spawn(world, new Pos(areas[0].x + 1, areas[0].y, areas[0].z), Spawn.NATURAL);
          if (commandMob) P15D.mobs.push(commandMob);
          if (outsideMob) P15D.mobs.push(outsideMob);
          checks['命令原因仍固定区档且未配置坐标不标记'] = !!commandMob && !!outsideMob
            && !!Rules.source(commandMob) && String(Rules.source(commandMob).getString('spawn_reason')) === 'COMMAND'
            && !Rules.source(outsideMob);
          notes['脚本侧与Java来源'] = {jsHas:commandMob ? !!commandMob.persistentData.contains('xinhuo_region') : null, javaHas:commandMob ? !!Rules.source(commandMob) : null};
          P15D.players.forEach(p => world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
          P15D.players = [];
          var noPlayers = world.players.isEmpty();
          var lonelyMob = Type.ZOMBIE.spawn(world, new Pos(areas[0].x, areas[0].y, areas[0].z), Spawn.NATURAL);
          if (lonelyMob) P15D.mobs.push(lonelyMob);
          checks['区域不扩大无玩家空上下文'] = Rules.context(null, lonelyMob) === null;
          checks['无玩家时仍记录出生区且无异常'] = noPlayers && !!lonelyMob && !!Rules.source(lonelyMob);
          notes['无玩家边界'] = '仅核无玩家生成及标记，不证明无玩家死亡掉落资格。';
          notes['限制'] = '夹具指定NATURAL原因并非自然生成；仅验证实际普通怪属性、来源及死亡事件；常规数据包下不证明宝石；强制数据包仅证明指定路径；精英、入侵者、装备、实际区块重载、无玩家掉落资格及自然概率分布未测。';
        } else if (phase === 'ground') {
          var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
          var Box = Java.loadClass('net.minecraft.world.phys.AABB');
          var GemItem = Java.loadClass('dev.shadowsoffire.apotheosis.socket.gem.GemItem');
          var observations = P15D.samples.map(sample => {
            var at = sample.droppedAt;
            var nearby = world.getEntitiesOfClass(ItemEntity, new Box(at.x - 8, at.y - 8, at.z - 8, at.x + 8, at.y + 8, at.z + 8));
            return sample.gems.map(gem => {
              var found = null;
              nearby.forEach(entity => { if (String(entity.uuid) === gem.uuid) found = entity; });
              return {uuid:gem.uuid, present:!!found, id:found ? String(found.getItem().id) : null,
                purity:found ? String(GemItem.getPurity(found.getItem())) : null};
            });
          });
          checks['隔tick后地面原生宝石仍按出生区纯度'] = observations.length === 4 &&
            observations.every((gems, index) => gems.some(gem => gem.present && gem.id === 'apotheosis:gem' &&
              gem.purity === (index < 2 ? 'CRACKED' : 'PERFECT')));
          notes['实际地面宝石'] = observations;
        }
      } catch (err) { error = String(err); console.error('[p15d_context] ' + error + ' ' + err.stack); }
      finally {
        if (phase === 'ground' || error) {
          P15D.record = false;
          P15D.mobs.forEach(m => m.discard());
          P15D.players.forEach(p => world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
          LDTest.cleanup(server);
          if (P15D.config !== null) {
            try {
              JsonIO.write('config/xinhuo_region.json', P15D.config);
              Java.loadClass('cn.xinhuo.region.RegionRules').load();
              checks['测试后配置内容已恢复并重载'] = true;
            } catch (restoreError) {
              checks['测试后配置内容已恢复并重载'] = false;
              error += ' 配置恢复失败：' + String(restoreError);
            }
          }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      return 1;
    }))));
