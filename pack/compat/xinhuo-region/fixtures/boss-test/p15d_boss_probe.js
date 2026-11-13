// PHASES: setup,wait:3,load2,wait:3,build,wait:3,run
// 隔离世界、boss-test 数据包专用；显式 NATURAL 是夹具原因，不是自然生成。
var P15Boss = {players:[], entities:[], joins:[], recording:false, config:null};
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent'), e => {
    if (!P15Boss.recording) return;
    var ent = e.getEntity(), source = Java.loadClass('cn.xinhuo.region.RegionRules').source(ent);
    if (!source) return;
    P15Boss.joins.push({name:String(ent.getName().getString()), region:String(source.getString('region')),
      tier:String(source.getString('tier')), reason:String(source.getString('spawn_reason'))});
  });
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var checks = {}, notes = {}, error = '';
      var areas = [{x:-344,z:-104,y:220}, {x:-264,z:-104,y:220}];
      try {
        var Rules = Java.loadClass('cn.xinhuo.region.RegionRules');
        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        if (phase === 'setup') {
          P15Boss.config = JSON.parse(String(JsonIO.readString('config/xinhuo_region.json')));
          JsonIO.write('config/xinhuo_region.json', {version:91,allowed_dimensions:['minecraft:overworld'],regions:[
            {dimension:'minecraft:overworld',id:'fixture_low',min_x:-344,max_x:-344,min_z:-104,max_z:-104,tier:'HAVEN'},
            {dimension:'minecraft:overworld',id:'fixture_high',min_x:-264,max_x:-264,min_z:-104,max_z:-104,tier:'PINNACLE'}
          ]});
          Rules.load();
          checks['隔离区配置已重载'] = true;
        }
        if (phase === 'setup' || phase === 'load2') {
          var a = areas[phase === 'setup' ? 0 : 1];
          world.setChunkForced(a.x >> 4, a.z >> 4, true);
          checks['已请求加载隔离区块'] = true;
        } else if (phase === 'build') {
          areas.forEach(a => {
            server.runCommandSilent('fill '+(a.x-3)+' '+(a.y-1)+' '+(a.z-3)+' '+(a.x+3)+' '+(a.y+7)+' '+(a.z+3)+' minecraft:stone');
            server.runCommandSilent('fill '+(a.x-2)+' '+a.y+' '+(a.z-2)+' '+(a.x+2)+' '+(a.y+6)+' '+(a.z+2)+' minecraft:air');
          });
          checks['已建隔离暗室并等待光照更新'] = true;
        } else {
          var fixture = String(server.getPackRepository().getSelectedIds()).indexOf('file/boss-test') >= 0;
          checks['隔离首领数据包已加载'] = fixture;
          if (!fixture) throw '未启用 boss-test 数据包';
          var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
          var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Tier = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
          var At = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Attachments');
          var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
          var Box = Java.loadClass('net.minecraft.world.phys.AABB');
          var low = LDTest.player(server, 'LDP15Low'), high = LDTest.player(server, 'LDP15High');
          P15Boss.players = [low, high];
          low.setData(At.WORLD_TIER,Tier.HAVEN); high.setData(At.WORLD_TIER,Tier.PINNACLE);
          world.addNewPlayer(low); world.addNewPlayer(high);
          var inspect = function(a, near, other, expectedRegion, expectedTier, expectedItem) {
            near.setPos(a.x+2,a.y,a.z); other.setPos(a.x+8,a.y,a.z);
            P15Boss.recording = true;
            var cow = Type.COW.spawn(world,new Pos(a.x,a.y,a.z),Spawn.NATURAL);
            if (cow) P15Boss.entities.push(cow);
            var cowSource = cow ? Rules.source(cow) : null;
            var cowItem = cow ? String(cow.getMainHandItem().id) : '';
            if (cow) cow.setPos(a.x - 2, a.y, a.z);
            // 触发神化原监听器及替身链；不调用 createBoss。
            var original = Type.ZOMBIE.spawn(world,new Pos(a.x,a.y,a.z),Spawn.NATURAL);
            if (original) P15Boss.entities.push(original);
            P15Boss.recording = false;
            var bosses = [];
            world.getEntitiesOfClass(Mob,new Box(a.x-3,a.y-1,a.z-3,a.x+4,a.y+7,a.z+4)).forEach(m => {
              if (String(m.getName().getString()) === 'P15d Invader Fixture') bosses.push(m);
            });
            var boss = bosses.length === 1 ? bosses[0] : null;
            if (boss) P15Boss.entities.push(boss);
            var bossSource = boss ? Rules.source(boss) : null;
            var passengers = boss ? boss.getPassengers() : null;
            var child = passengers && passengers.size() === 1 ? passengers.get(0) : null;
            if (child) P15Boss.entities.push(child);
            var childSource = child ? Rules.source(child) : null;
            var early = P15Boss.joins.filter(j => j.name === 'P15d Invader Fixture' && j.region === expectedRegion && j.tier === expectedTier);
            return {elite:!!cow && !!cowSource && String(cowSource.getString('region')) === expectedRegion && cowItem === expectedItem,
              eliteItem:cowItem, bossCount:bosses.length, bossItem:boss ? String(boss.getMainHandItem().id) : '',
              bossSource:!!bossSource && String(bossSource.getString('region')) === expectedRegion && String(bossSource.getString('tier')) === expectedTier,
              childSource:!!childSource && String(childSource.getString('region')) === expectedRegion && String(childSource.getString('tier')) === expectedTier,
              joinSawSource:early.length > 0};
          };
          var samples = [inspect(areas[0],high,low,'fixture_low','HAVEN','minecraft:stone_sword'),
                         inspect(areas[1],low,high,'fixture_high','PINNACLE','minecraft:iron_sword')];
          notes['实体原生结果'] = samples;
          notes['加入事件最高优先级观察'] = P15Boss.joins;
          checks['异档玩家下精英延迟按出生区装备'] = samples.every(s => s.elite);
          checks['入侵者每区一个且已继承出生区'] = samples.every(s => s.bossCount === 1 && s.bossSource);
          checks['入侵者乘客继承出生区'] = samples.every(s => s.childSource);
          checks['加入世界事件前已写入来源'] = samples.every(s => s.joinSawSource);
          checks['入侵者装备按出生区'] = samples[0].bossItem === 'minecraft:stone_sword' && samples[1].bossItem === 'minecraft:iron_sword';
          notes['未覆盖'] = '强制入侵概率、精英概率、测试装备；不代表自然概率。不证明原普通实体已取消、冷却、实际区块重载、死亡掉落或真人玩法。';
        }
      } catch (err) { error = String(err); console.error('[p15d_boss_probe] '+error+' '+err.stack); }
      finally {
        if (phase === 'run' || error) {
          P15Boss.recording = false;
          P15Boss.entities.forEach(m => m.discard());
          P15Boss.players.forEach(p => world.removePlayerImmediately(p,Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
          LDTest.cleanup(server);
          if (P15Boss.config !== null) {
            try { JsonIO.write('config/xinhuo_region.json',P15Boss.config); Java.loadClass('cn.xinhuo.region.RegionRules').load(); checks['配置内容已恢复'] = true; }
            catch (restore) { checks['配置内容已恢复'] = false; error += ' 配置恢复失败：'+String(restore); }
          }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
      return 1;
    }))));
