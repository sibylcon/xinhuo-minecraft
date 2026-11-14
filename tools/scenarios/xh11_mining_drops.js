// PHASES: setup,wait:3,run,wait:15,finish
// Sol对独立失败的定向定位，先direct再START并反序各一次，事件只读。
// 隔离能力测试。工具、阶位和目标石块为准备，破坏使用原生 START/STOP 管线。
var XHMining = {cases: [], active: false, sequence: 0, players: [], errors: [], trace: [], listeners: []};

var XHMiningPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
function XHMiningListen(priority, eventClass, callback) {
  var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
  var Consumer = Java.loadClass('java.util.function.Consumer');
  var listener = new Consumer({accept: callback});
  bus.addListener(priority, true, eventClass, listener);
  XHMining.listeners.push(listener);
}

function XHMiningObserve(priority, label) {
  XHMiningListen(priority, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$HarvestCheck'), event => {
    if (!XHMining.currentCase || !XHMining.player || String(event.getEntity().uuid) !== String(XHMining.player.uuid)) return;
    XHMining.trace.push({event: 'HarvestCheck', priority: label, row: XHMining.currentCase, canHarvest: event.canHarvest(),
      position: String(event.getPos()), block: String(event.getTargetBlock())});
  });
  XHMiningListen(priority, Java.loadClass('net.neoforged.neoforge.event.level.BlockDropsEvent'), event => {
    var breaker = event.getBreaker();
    if (!XHMining.currentCase || !breaker || String(breaker.uuid) !== String(XHMining.player.uuid)) return;
    var items = []; event.getDrops().forEach(entity => items.push({id: String(entity.getItem().id), count: Number(entity.getItem().getCount())}));
    XHMining.trace.push({event: 'BlockDrops', priority: label, row: XHMining.currentCase, cancelled: event.isCanceled(),
      position: String(event.getPos()), tool: String(event.getTool().id), items: items});
  });
  XHMiningListen(priority, Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent'), event => {
    if (!XHMining.currentCase || !(event.getEntity() instanceof Java.loadClass('net.minecraft.world.entity.item.ItemEntity'))) return;
    var entity = event.getEntity();
    XHMining.trace.push({event: 'ItemJoin', priority: label, row: XHMining.currentCase, cancelled: event.isCanceled(),
      id: String(entity.getItem().id), count: Number(entity.getItem().getCount()), position: [Number(entity.getX()), Number(entity.getY()), Number(entity.getZ())]});
  });
}
XHMiningObserve(XHMiningPriority.HIGHEST, 'HIGHEST');
XHMiningObserve(XHMiningPriority.LOWEST, 'LOWEST');

ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(context => {
      var server = context.source.server;
      var phase = String(context.getArgument('phase', Java.loadClass('java.lang.String')));
      var world = server.overworld();
      var checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var origin = world.getSharedSpawnPos();
      var x = Number(origin.x) + 32, y = 220, z = Number(origin.z) + 32;

      function setStage(player, value) {
        player.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(10));
        player.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        var civ = new Compound();
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', value);
        civ.putInt('verified_max', 1);
        player.persistentData.put('ld_civilization', civ);
      }

      function stoneCount(player) {
        var total = 0;
        var inventory = player.getInventory();
        for (var index = 0; index < 36; index++) {
          var stack = inventory.getItem(index);
          if (String(stack.id) === 'minecraft:cobblestone') total += Number(stack.getCount());
        }
        var Items = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
        var Box = Java.loadClass('net.minecraft.world.phys.AABB');
        world.getEntitiesOfClass(Items, new Box(x - 4, y - 2, z - 4, x + 5, y + 4, z + 5)).forEach(entity => {
          if (String(entity.getItem().id) === 'minecraft:cobblestone') total += Number(entity.getItem().getCount());
        });
        return total;
      }

      try {
        if (phase === 'setup') {
          world.setChunkForced(x >> 4, z >> 4, true);
          for (var dx = -3; dx <= 3; dx++) for (var dz = -3; dz <= 3; dz++)
            world.getBlock(x + dx, y - 1, z + dz).set('minecraft:stone');
          XHMining.player = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XHMining.player = LDTest.relogin(server, XHMining.player);
          XHMining.player.setGameMode(GameType.SURVIVAL);
          XHMining.player.getInventory().clearContent();
          XHMining.player.connection.teleport(x + 0.5, y, z + 0.5, 0, 0);
          XHMining.heartbeat = {active: true, seen: {}, positions: {}};
          XHMining.scan = function () {
            var player = XHMining.player, heartbeat = XHMining.heartbeat;
            var KO = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
            var KI = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
            var PO = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
            var PI = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
            var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
            var latest = null;
            var inspect = function (packet) {
              if (packet instanceof KO) {
                var id = String(packet.getId());
                if (!heartbeat.seen[id]) {
                  heartbeat.seen[id] = true;
                  player.connection.handleKeepAlive(new KI(packet.getId()));
                }
              } else if (packet instanceof PO) latest = Number(packet.getId());
              else if (packet instanceof Bundle) {
                var iterator = packet.subPackets().iterator();
                while (iterator.hasNext()) inspect(iterator.next());
              }
            };
            var packets = player.connection.getConnection().channel().outboundMessages().iterator();
            while (packets.hasNext()) inspect(packets.next());
            if (latest !== null && !heartbeat.positions[String(latest)]) {
              heartbeat.positions[String(latest)] = true;
              player.connection.handleAcceptTeleportPacket(new PI(latest));
            }
          };
          XHMining.pulse = function () {
            if (!XHMining.heartbeat.active) return;
            try {
              XHMining.scan();
              server.scheduleInTicks(20, XHMining.pulse);
            } catch (err) {
              XHMining.errors.push('连接回包 ' + err);
              XHMining.heartbeat.active = false;
            }
          };
          server.scheduleInTicks(1, XHMining.pulse);
          checks['普通生存角色和原生连接已准备'] = true;
        } else if (phase === 'run') {
          var cases = [
            {name: '合法直接破坏先行', stage: 1, main: 'minecraft:diamond_pickaxe', direct: true, allow: true},
            {name: '合法START随后', stage: 1, main: 'minecraft:diamond_pickaxe', allow: true},
            {name: '合法START先行', stage: 1, main: 'minecraft:diamond_pickaxe', allow: true},
            {name: '合法直接破坏随后', stage: 1, main: 'minecraft:diamond_pickaxe', direct: true, allow: true}
          ];
          XHMining.active = true;
          XHMining.index = 0;
          XHMining.trace = [];
          XHMining.next = function () {
            if (!XHMining.active) return;
            if (XHMining.index >= cases.length) {XHMining.active = false; XHMining.done = true; return;}
            try {
              var row = cases[XHMining.index++];
              var player = XHMining.player;
              setStage(player, row.stage);
              if (row.relogin) {
                player = LDTest.relogin(server, player);
                XHMining.player = player;
                XHMining.scan();
              }
              player.setItemInHand(Hand.MAIN_HAND, Item.of(row.main));
              player.setItemInHand(Hand.OFF_HAND, row.off ? Item.of(row.off) : Item.empty);
              var target = new Pos(x + 1, y, z);
              world.getBlock(target.x, target.y, target.z).set('minecraft:stone');
              XHMining.currentCase = row.name;
              var eventStart = XHMining.trace.length;
              var before = stoneCount(player);
              var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
              var Dir = Java.loadClass('net.minecraft.core.Direction');
              var result = {name: row.name, stage: Number(LDLevel.stage(player)), allow: row.allow, startTick: Number(server.tickCount), direct: !!row.direct};
              result.preflight = {creative: player.isCreative(), spectator: player.isSpectator(),
                mode: String(player.gameMode.getGameModeForPlayer()),
                position: [Number(player.getX()), Number(player.getY()), Number(player.getZ())],
                correctTool: player.hasCorrectToolForDrops(world.getBlockState(target)),
                canHarvest: world.getBlockState(target).canHarvestBlock(world, target, player),
                doTileDrops: world.getGameRules().getBoolean(Java.loadClass('net.minecraft.world.level.GameRules').RULE_DOBLOCKDROPS),
                restoringSnapshots: Boolean(world.restoringBlockSnapshots)};
              if (row.direct) result.directReturn = player.gameMode.destroyBlock(target);
              else player.gameMode.handleBlockBreakAction(target, Action.START_DESTROY_BLOCK, Dir.UP, world.getMaxBuildHeight(), XHMining.sequence++);
              server.scheduleInTicks(30, () => {
                try {
                  if (!row.direct) player.gameMode.handleBlockBreakAction(target, Action.STOP_DESTROY_BLOCK, Dir.UP, world.getMaxBuildHeight(), XHMining.sequence++);
                  server.scheduleInTicks(2, () => {
                    try {
                      result.endTick = Number(server.tickCount);
                      result.broken = world.getBlockState(target).isAir();
                      result.drops = stoneCount(player) - before;
                      result.main = String(player.getMainHandItem().id);
                      result.mainCount = Number(player.getMainHandItem().getCount());
                      result.off = String(player.getOffhandItem().id);
                      result.events = XHMining.trace.slice(eventStart);
                      result.passed = result.broken === row.allow && result.drops === (row.allow ? 1 : 0)
                        && result.main === row.main && result.mainCount === 1;
                      XHMining.cases.push(result);
                      XHMining.next();
                    } catch (err) {XHMining.errors.push(String(err)); XHMining.active = false;}
                  });
                } catch (err) {XHMining.errors.push(String(err)); XHMining.active = false;}
              });
            } catch (err) {XHMining.errors.push(String(err)); XHMining.active = false;}
          };
          XHMining.next();
          checks['四组原生破坏序列已启动'] = true;
        } else if (phase === 'finish') {
          checks['四组序列完整且无夹具异常'] = XHMining.done && XHMining.cases.length === 4 && XHMining.errors.length === 0;
          XHMining.cases.forEach(row => {checks[row.name] = row.passed;});
          notes['真实破坏与掉落'] = XHMining.cases;
          notes['夹具异常'] = XHMining.errors;
          notes['事件观察'] = 'HIGHEST与LOWEST均显式receiveCanceled=true，取消后的事件仍参与只读观察。';
          notes['边界'] = '工具、阶位、目标石与支撑面是隔离准备。原生生存游戏模式执行START/STOP，直接destroyBlock仅反证最终事件，非自然晋升或资源获取路线。';
        }
      } catch (err) {error = String(err); notes['堆栈'] = String(err.stack);}
      finally {
        if (phase === 'finish' || error) {
          XHMining.active = false;
          var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
          XHMining.listeners.forEach(listener => bus.unregister(listener));
          XHMining.listeners = [];
          if (XHMining.heartbeat) XHMining.heartbeat.active = false;
          var cleanup = LDTest.cleanup(server);
          world.getBlock(x + 1, y, z).set('minecraft:air');
          for (var cx = -3; cx <= 3; cx++) for (var cz = -3; cz <= 3; cz++)
            world.getBlock(x + cx, y - 1, z + cz).set('minecraft:air');
          world.setChunkForced(x >> 4, z >> 4, false);
          checks['夹具清理无异常'] = cleanup.length === 0;
          if (cleanup.length) notes['清理'] = cleanup;
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
