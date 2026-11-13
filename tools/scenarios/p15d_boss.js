// PHASES: setup,wait:3,load2,wait:3,build,wait:3,spawn,wait:3,verify
// 隔离世界和 boss-test 数据包专用；显式 NATURAL 是夹具声明，并非自然生成证据。
var P15Boss = {players:[], entities:[], joins:[], listenerErrors:[], samples:[], recording:false, config:null};
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent'), e => {
    if (!P15Boss.recording) return;
    try {
      var ent = e.getEntity(), source = Java.loadClass('cn.xinhuo.region.RegionRules').source(ent);
      if (!source) return;
      var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
      if (ent instanceof Mob) { ent.setNoAi(true); ent.setPersistenceRequired(); }
      P15Boss.entities.push(ent);
      P15Boss.joins.push({entity:ent, uuid:String(ent.uuid), name:String(ent.getName().getString()),
        region:String(source.getString('region')), tier:String(source.getString('tier')),
        reason:String(source.getString('spawn_reason'))});
    } catch (err) { P15Boss.listenerErrors.push(String(err)); }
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
          checks['两区已加载'] = areas.every(p => world.hasChunk(p.x >> 4,p.z >> 4));
          if (!checks['两区已加载']) throw '目标区块未加载';
          var GR = Java.loadClass('net.minecraft.world.level.GameRules');
          world.getGameRules().getRule(GR.RULE_DOMOBSPAWNING).set(false,server);
          var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
          var Registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
          areas.forEach(p => {
            for (var x = -3; x <= 3; x++) for (var y = -1; y <= 7; y++) for (var z = -3; z <= 3; z++) {
              var wall = x === -3 || x === 3 || y === -1 || y === 7 || z === -3 || z === 3;
              world.setBlockAndUpdate(new Pos(p.x+x,p.y+y,p.z+z),(wall ? Blocks.STONE : Blocks.AIR).defaultBlockState());
            }
          });
          notes['暗室方块'] = areas.map(p => ({
            corner:String(Registry.BLOCK.getKey(world.getBlockState(new Pos(p.x-3,p.y,p.z-3)).getBlock())),
            floor:String(Registry.BLOCK.getKey(world.getBlockState(new Pos(p.x,p.y-1,p.z)).getBlock())),
            inside:String(Registry.BLOCK.getKey(world.getBlockState(new Pos(p.x,p.y,p.z)).getBlock()))
          }));
          checks['隔离暗室已准备'] = notes['暗室方块'].every(b => b.corner === 'minecraft:stone' && b.floor === 'minecraft:stone' && b.inside === 'minecraft:air');
        } else if (phase === 'spawn') {
          var fixture = String(server.getPackRepository().getSelectedIds()).indexOf('file/boss-test') >= 0;
          checks['隔离首领数据包已加载'] = fixture;
          if (!fixture) throw '未启用 boss-test 数据包';
          var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
          var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Tier = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
          var At = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Attachments');
          // 神化入侵者发送原生网络通知；不能给它借空通道玩家。
          var player = LDTest.online(server, {stayInWorld:true, tickConnection:true});
          checks['完整连接玩家在主世界'] = world.players.contains(player);
          notes['玩家夹具'] = '完整内存连接，GameTest 创造模式；仅用于附近玩家上下文，不证明生存或真人。';
          var create = function(p, playerTier, expectedRegion, expectedTier, expectedItem) {
            player.setData(At.WORLD_TIER,playerTier);
            player.setPos(p.x+2,p.y,p.z);
            var actualPlayerTier = String(Tier.getTier(player));
            P15Boss.recording = true;
            var cow = Type.COW.spawn(world,new Pos(p.x,p.y,p.z),Spawn.NATURAL);
            var cowSource = cow ? Rules.source(cow) : null;
            var cowItem = cow ? String(cow.getMainHandItem().id) : '';
            if (cow) { cow.setNoAi(true); cow.setPersistenceRequired(); cow.setPos(p.x-2,p.y,p.z); P15Boss.entities.push(cow); }
            // 调神化原生生成流程，不直接调用 createBoss 或 transformMiniboss。
            var original = Type.ZOMBIE.spawn(world,new Pos(p.x,p.y,p.z),Spawn.NATURAL);
            if (original) P15Boss.entities.push(original);
            P15Boss.recording = false;
            return {x:p.x,y:p.y,z:p.z,expectedRegion:expectedRegion,expectedTier:expectedTier,expectedItem:expectedItem,
              elite:!!cow && !!cowSource && String(cowSource.getString('region')) === expectedRegion && cowItem === expectedItem,
              eliteItem:cowItem, playerTier:actualPlayerTier, originalReturned:!!original, originalUuid:original ? String(original.uuid) : null};
          };
          P15Boss.samples = [create(areas[0],Tier.PINNACLE,'fixture_low','HAVEN','minecraft:stone_sword'),
                             create(areas[1],Tier.HAVEN,'fixture_high','PINNACLE','minecraft:iron_sword')];
          checks['生成时玩家档与区域档相反'] = P15Boss.samples[0].playerTier === 'PINNACLE' && P15Boss.samples[1].playerTier === 'HAVEN';
          notes['生成当刻'] = P15Boss.samples;
          notes['加入事件处理错误'] = P15Boss.listenerErrors;
          // 等待实体列表前，移除本场景注册的连接与玩家。
          var connectionCleanup = LDTest.cleanup(server);
          notes['等待前连接清理'] = connectionCleanup;
          checks['等待前连接清理无异常'] = connectionCleanup.length === 0;
          if (connectionCleanup.length) throw '完整连接清理失败';
        } else if (phase === 'verify') {
          var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
          var Box = Java.loadClass('net.minecraft.world.phys.AABB');
          var Zombie = Java.loadClass('net.minecraft.world.entity.monster.Zombie');
          var validUuid = function(s) { return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s); };
          var output = [];
          P15Boss.samples.forEach(s => {
            var mobs = [], bosses = [];
            world.getEntitiesOfClass(Mob,new Box(s.x-3,s.y-1,s.z-3,s.x+4,s.y+7,s.z+4)).forEach(m => {
              mobs.push(m);
              if (String(m.getName().getString()) === 'P15d Invader Fixture') bosses.push(m);
            });
            var boss = bosses.length === 1 ? bosses[0] : null;
            var bossSource = boss ? Rules.source(boss) : null;
            var passengers = null, child = null, passengerError = '';
            try {
              passengers = boss ? boss.getPassengers() : null;
              child = passengers && passengers.size() === 1 ? passengers.get(0) : null;
            } catch (err) { passengerError = String(err); }
            var childSource = child ? Rules.source(child) : null;
            var bossUuid = boss ? String(boss.uuid) : '', childUuid = child ? String(child.uuid) : '';
            var matchingJoin = P15Boss.joins.filter(j => validUuid(bossUuid) && j.uuid === bossUuid
              && j.region === s.expectedRegion && j.tier === s.expectedTier);
            var childJoin = P15Boss.joins.filter(j => validUuid(childUuid) && childUuid !== bossUuid && j.uuid === childUuid
              && j.region === s.expectedRegion && j.tier === s.expectedTier);
            output.push({region:s.expectedRegion, mobCount:mobs.length, zombieCount:mobs.filter(m => m instanceof Zombie).length, bossCount:bosses.length,
              originalReturned:s.originalReturned, originalPresent:!!s.originalUuid && mobs.some(m => String(m.uuid) === s.originalUuid),
              bossItem:boss ? String(boss.getMainHandItem().id) : '',
              bossSource:!!bossSource && String(bossSource.getString('region')) === s.expectedRegion && String(bossSource.getString('tier')) === s.expectedTier,
              childSource:!!childSource && String(childSource.getString('region')) === s.expectedRegion && String(childSource.getString('tier')) === s.expectedTier,
              joinSawSource:matchingJoin.length > 0, passengerJoinSawSource:childJoin.length > 0, passengerError:passengerError});
          });
          checks['异档玩家下精英延迟按出生区装备'] = P15Boss.samples.length === 2 && P15Boss.samples.every(s => s.elite);
          checks['加入事件处理无异常'] = P15Boss.listenerErrors.length === 0;
          checks['入侵者每区一个且已继承出生区'] = output.length === 2 && output.every(s => s.bossCount === 1 && s.bossSource);
          checks['入侵者乘客继承出生区'] = output.length === 2 && output.every(s => s.childSource);
          checks['替身与乘客加入事件前已写入来源'] = output.length === 2 && output.every(s => s.joinSawSource && s.passengerJoinSawSource);
          checks['入侵者装备按出生区'] = output.length === 2 && output[0].bossItem === 'minecraft:stone_sword' && output[1].bossItem === 'minecraft:iron_sword';
          checks['已加载区域只有替身僵尸'] = output.length === 2 && output.every(s => s.bossCount === 1 && s.zombieCount === 1 && !s.originalPresent);
          notes['隔tick原生结果'] = output;
          notes['加入事件最高优先级观察'] = P15Boss.joins.map(j => ({uuid:j.uuid,name:j.name,region:j.region,tier:j.tier,reason:j.reason}));
          notes['未覆盖'] = '强制入侵概率、精英概率、测试装备；不代表自然概率，不证明真人自然生成、冷却、实际区块重载或死亡掉落。';
        }
        if (phase !== 'verify' && Object.keys(checks).some(k => checks[k] === false)) throw '阶段检查失败';
      } catch (err) { error = String(err); console.error('[p15d_boss] '+error+' '+err.stack); }
      finally {
        if (phase === 'verify' || error) {
          P15Boss.recording = false;
          P15Boss.entities.forEach(m => { try { m.discard(); } catch (ignore) {} });
          P15Boss.players.forEach(p => { try { world.removePlayerImmediately(p,Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED); } catch (ignore) {} });
          var cleanup = LDTest.cleanup(server);
          checks['公用夹具清理无异常'] = cleanup.length === 0;
          if (P15Boss.config !== null) {
            try { JsonIO.write('config/xinhuo_region.json',P15Boss.config); Java.loadClass('cn.xinhuo.region.RegionRules').load(); checks['配置内容已恢复'] = true; }
            catch (restore) { checks['配置内容已恢复'] = false; error += ' 配置恢复失败：'+String(restore); }
          }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
      return 1;
    }))));
