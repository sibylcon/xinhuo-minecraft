// PHASES: setup,wait:1,relogin,wait:1,travel,wait:40,route,wait:30,finish
// 长连接独立探针：模拟客户端回应服务器真实keepalive，超过35秒后真实动作；不供料或补级。
var XH12Front = {};
var XH12Heartbeat = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      function snapshot(p) {
        var inv = [];
        for (var i = 0; i < p.getInventory().getContainerSize(); i++) {
          var stack = p.getInventory().getItem(i);
          if (!stack.isEmpty()) inv.push({slot: i, id: String(stack.id), count: Number(stack.getCount())});
        }
        return {uuid: String(p.uuid), creative: !!p.isCreative(),
          spectator: !!p.isSpectator(), online: server.getPlayerList().getPlayers().contains(p),
          dimension: String(p.serverLevel().dimension), x: Number(p.getX()), y: Number(p.getY()), z: Number(p.getZ()),
          playerTick: Number(p.tickCount), serverTick: Number(server.tickCount), clock: Date.now(),
          health: Number(p.getHealth()), inventory: inv, level: Number(LDLevel.level(p)),
          stage: Number(LDLevel.stage(p)), balance: Number(LDShop.balance(LDShop.snapshot(p)))};
      }
      try {
        if (phase === 'setup') {
          XH12Front.p = LDTest.online(server, {tickConnection: true});
          XH12Front.conn = XH12Front.p.connection.getConnection();
          XH12Front.initial = snapshot(XH12Front.p);
          notes['初建记录'] = XH12Front.initial;
          checks['工厂玩家进入在线列表'] = XH12Front.initial.online;
          checks['显式连接注册一次'] = XH12Front.conn.isConnected() &&
            Java.loadClass('java.util.Collections').frequency(server.getConnection().getConnections(), XH12Front.conn) === 1;
        } else if (phase === 'relogin') {
          var before = snapshot(XH12Front.p);
          XH12Front.p = LDTest.relogin(server, XH12Front.p);
          XH12Front.p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          XH12Front.relogin = snapshot(XH12Front.p);
          notes['重登前'] = before; notes['重登后'] = XH12Front.relogin;
          checks['重登玩家在线且身份一致'] = XH12Front.relogin.online && before.uuid === XH12Front.relogin.uuid;
          checks['重登玩家实际生存'] = !XH12Front.relogin.creative && !XH12Front.relogin.spectator;
          checks['重登复用连接且仍只注册一次'] = Java.loadClass('java.util.Objects').equals(XH12Front.conn, XH12Front.p.connection.getConnection()) &&
            Java.loadClass('java.util.Collections').frequency(server.getConnection().getConnections(), XH12Front.conn) === 1;
          XH12Heartbeat.active=true; XH12Heartbeat.seen={}; XH12Heartbeat.received=0; XH12Heartbeat.replied=0;
          XH12Heartbeat.started=Date.now(); XH12Heartbeat.error=null; XH12Heartbeat.visits=0; XH12Heartbeat.positions={}; XH12Heartbeat.positionReplies=0;
          var KeepOut=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var KeepIn=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Heartbeat.scan=function() {
            if (!XH12Heartbeat.active) return;
            try {
              var latestPosition=null;
              var inspect=function(packet) {
                if (packet instanceof PositionOut) latestPosition=Number(packet.getId());
                else if (packet instanceof KeepOut) {
                  var challenge=String(packet.getId());
                  if (!XH12Heartbeat.seen[challenge]) {
                    XH12Heartbeat.seen[challenge]=true; XH12Heartbeat.received++;
                    XH12Front.p.connection.handleKeepAlive(new KeepIn(packet.getId())); XH12Heartbeat.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var parts=packet.subPackets().iterator(); while(parts.hasNext()) inspect(parts.next());
                }
              };
              var queue=XH12Front.conn.channel().outboundMessages(), it=queue.iterator();
              while(it.hasNext()) inspect(it.next());
              if (latestPosition !== null && !XH12Heartbeat.positions[String(latestPosition)]) {
                XH12Heartbeat.positions[String(latestPosition)]=true;
                XH12Front.p.connection.handleAcceptTeleportPacket(new PositionIn(latestPosition));
                XH12Heartbeat.positionReplies++;
              }
              XH12Heartbeat.visits++;
            } catch (err) { XH12Heartbeat.error=String(err); XH12Heartbeat.active=false; }
          };
          XH12Heartbeat.pulse=function() { if (XH12Heartbeat.active) { XH12Heartbeat.scan(); if (XH12Heartbeat.active) server.scheduleInTicks(20,XH12Heartbeat.pulse); } };
          server.scheduleInTicks(20,XH12Heartbeat.pulse);
        } else if (phase === 'travel') {
          var traveler = XH12Front.p;
          XH12Front.beforeTravel = snapshot(traveler);
          LDGui.open(traveler, 'travel');
          traveler.containerMenu.clicked(13, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, traveler);
          notes['真实菜单点击回野外后'] = snapshot(traveler);
          checks['零余额经真实菜单回野外'] = String(traveler.serverLevel().dimension) === 'minecraft:overworld' && Number(LDShop.balance(LDShop.snapshot(traveler))) === 0;
        } else if (phase === 'route') {
          XH12Heartbeat.scan();
          notes['长在线进入采集前'] = {elapsedMs:Date.now()-XH12Heartbeat.started, received:XH12Heartbeat.received,
            replied:XH12Heartbeat.replied, polls:XH12Heartbeat.visits, error:XH12Heartbeat.error,
            connected:XH12Front.conn.isConnected(), online:server.getPlayerList().getPlayers().contains(XH12Front.p)};
          checks['长在线超35秒且连接存活'] = Date.now()-XH12Heartbeat.started > 35000 && XH12Front.conn.isConnected() &&
            server.getPlayerList().getPlayers().contains(XH12Front.p) && !XH12Heartbeat.error;
          checks['至少两次真实保活包已逐一回应'] = XH12Heartbeat.received >= 2 && XH12Heartbeat.replied === XH12Heartbeat.received;
          if (!checks['长在线超35秒且连接存活'] || !checks['至少两次真实保活包已逐一回应']) throw Error('保活未成立，停止后续动作并清理');
          var p = XH12Front.p, w = p.serverLevel(), Pos = Java.loadClass('net.minecraft.core.BlockPos');
          var start = p.blockPosition(), sy = start.y, queue = [{x: start.x, z: start.z, path: []}], seen = {};
          var target = null, path = null, fallback = null, radius = 10, dirs = [[1,0],[-1,0],[0,1],[0,-1]];
          var state = function(x, y, z) { return w.getBlockState(new Pos(x,y,z)); };
          var passable = function(x,z) {
            var foot = new Pos(x,sy,z), head = new Pos(x,sy+1,z), below = new Pos(x,sy-1,z);
            var a = state(x,sy,z), b = state(x,sy+1,z), c = state(x,sy-1,z);
            return a.getCollisionShape(w,foot).isEmpty() && b.getCollisionShape(w,head).isEmpty() &&
              a.getFluidState().isEmpty() && b.getFluidState().isEmpty() && c.isCollisionShapeFullBlock(w,below);
          };
          while (queue.length && !fallback) {
            var cell = queue.shift(), key = cell.x + ',' + cell.z;
            if (seen[key]) continue; seen[key] = true;
            if (!fallback && cell.path.length >= 4) fallback = {path:cell.path, x:cell.x, z:cell.z};
            dirs.forEach(d => { var nx=cell.x+d[0], nz=cell.z+d[1];
              if (Math.abs(nx-start.x)<=radius && Math.abs(nz-start.z)<=radius && !seen[nx+','+nz] && passable(nx,nz))
                queue.push({x:nx,z:nz,path:cell.path.concat([[nx,nz]])});
            });
          }
          if (!target && fallback) {
            path = fallback.path;
            for (var fi=0; fi<dirs.length && !target; fi++) {
              var fx=fallback.x+dirs[fi][0], fz=fallback.z+dirs[fi][1], ground=String(w.getBlock(fx,sy-1,fz).id);
              if ((ground === 'minecraft:grass_block' || ground === 'minecraft:dirt') && passable(fx,fz))
                target={x:fx,y:sy-1,z:fz,id:ground,drop:'minecraft:dirt',说明:'探针天然地表，非木材及主线材料'};
            }
          }
          XH12Front.route = {origin:{x:start.x,y:sy,z:start.z}, visited:Object.keys(seen).length, target:target, path:path,
            initial:snapshot(p), ticks:0, movements:0, started:Date.now(), error:null, phase:'未找到同高度路径'};
          if (path) {
            XH12Heartbeat.scan();
            XH12Front.route.teleportReplies = XH12Heartbeat.positionReplies;
            var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
            var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
            var Direction = Java.loadClass('net.minecraft.core.Direction');
            var stepIndex=0, segmentTick=0, fromX=Number(p.getX()), fromZ=Number(p.getZ());
            var targetPos = target ? new Pos(target.x,target.y,target.z) : null, initialCount = 0;
            for (var ii=0; ii<p.getInventory().getContainerSize(); ii++) {
              var it=p.getInventory().getItem(ii); if (target && String(it.id)===(target.drop || target.id)) initialCount += Number(it.getCount());
            }
            var tick = function() {
              try {
                XH12Front.route.ticks++;
                if (stepIndex < path.length) {
                  var goal=path[stepIndex]; segmentTick++;
                  var fraction=Math.min(segmentTick/5,1), px=fromX+(goal[0]+0.5-fromX)*fraction, pz=fromZ+(goal[1]+0.5-fromZ)*fraction;
                  p.connection.handleMovePlayer(new Move(px, Number(p.getY()), pz, true));
                  XH12Front.route.movements++;
                  if (segmentTick===5) {
                    if (Math.abs(Number(p.getX())-(goal[0]+0.5))>0.08 || Math.abs(Number(p.getZ())-(goal[1]+0.5))>0.08)
                      throw Error('移动包未到达路径格，停止，实际 '+p.getX()+','+p.getZ());
                    stepIndex++; segmentTick=0; fromX=Number(p.getX()); fromZ=Number(p.getZ());
                  }
                  server.scheduleInTicks(1,tick); return;
                }
                XH12Front.route.pathComplete = true;
                if (!target) { XH12Front.route.final=snapshot(p); XH12Front.route.phase='完成'; XH12Front.route.completed=Date.now(); return; }
                if (!XH12Front.route.breakStartTick) {
                  p.getInventory().selected = 6;
                  if (!p.getMainHandItem().isEmpty() || p.isCreative() || p.isSpectator()) throw Error('徒手或生存条件不成立，停止采集');
                  XH12Front.route.breakStartTick=Number(server.tickCount); XH12Front.route.breakStartMs=Date.now();
                  XH12Front.route.phase='开始真实破坏';
                  p.gameMode.handleBlockBreakAction(targetPos,Action.START_DESTROY_BLOCK,Direction.UP,320,1);
                }
                if (Number(server.tickCount) - XH12Front.route.breakStartTick < 120) { server.scheduleInTicks(1,tick); return; }
                if (!XH12Front.route.breakStopTick) {
                  XH12Front.route.breakStopTick=Number(server.tickCount); XH12Front.route.breakStopMs=Date.now();
                  p.gameMode.handleBlockBreakAction(targetPos,Action.STOP_DESTROY_BLOCK,Direction.UP,320,2);
                  XH12Front.route.phase='已停止破坏并等待自然拾取';
                }
                var sinceStop=Number(server.tickCount)-XH12Front.route.breakStopTick;
                if (sinceStop < 20) { server.scheduleInTicks(1,tick); return; }
                if (!XH12Front.route.chase) {
                  var supportPos = new Pos(target.x,target.y-1,target.z);
                  var supportState = w.getBlockState(supportPos);
                  if (!supportState.isCollisionShapeFullBlock(w,supportPos)) throw Error('掉落坑底不是完整固体，不盲目下落');
                  XH12Front.route.chase={fromX:Number(p.getX()),fromY:Number(p.getY()),fromZ:Number(p.getZ()),
                    steps:0, rawIntersections:0, expandedIntersections:0, observations:[]};
                }
                var chase=XH12Front.route.chase;
                if (chase.steps < 20) {
                  chase.steps++;
                  var horizontal=Math.min(chase.steps/10,1), falling=Math.max(0,chase.steps-7), speed=0, drop=0;
                  for (var t=0; t<falling; t++) {speed=(speed+0.08)*0.98; drop+=speed;}
                  var nextY=Math.max(target.y,chase.fromY-drop);
                  var nextX=chase.fromX+(target.x+0.5-chase.fromX)*horizontal;
                  var nextZ=chase.fromZ+(target.z+0.5-chase.fromZ)*horizontal;
                  p.connection.handleMovePlayer(new Move(nextX,nextY,nextZ,nextY<=target.y));
                  var itemType=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
                  var boxType=Java.loadClass('net.minecraft.world.phys.AABB');
                  var itemArea=new boxType(target.x-3,target.y-3,target.z-3,target.x+4,target.y+4,target.z+4);
                  w.getEntitiesOfClass(itemType,itemArea).forEach(en => {
                    var playerBox=p.getBoundingBox(), itemBox=en.getBoundingBox();
                    var raw=playerBox.intersects(itemBox), expanded=playerBox.inflate(1,0.5,1).intersects(itemBox);
                    if (raw) chase.rawIntersections++; if (expanded) chase.expandedIntersections++;
                    if (chase.observations.length<20) chase.observations.push({step:chase.steps,player:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],
                      item:[Number(en.getX()),Number(en.getY()),Number(en.getZ())],raw:raw,expanded:expanded});
                  });
                  if (chase.steps === 20) {
                    chase.final=[Number(p.getX()),Number(p.getY()),Number(p.getZ())];
                    chase.entered=Math.floor(Number(p.getX()))===target.x && Math.floor(Number(p.getZ()))===target.z && Math.abs(Number(p.getY())-target.y)<0.1;
                  }
                  server.scheduleInTicks(1,tick); return;
                }
                if (sinceStop < 80) { server.scheduleInTicks(1,tick); return; }
                var finalCount=0;
                for (var k=0; k<p.getInventory().getContainerSize(); k++) {var st=p.getInventory().getItem(k); if (String(st.id)===(target.drop || target.id)) finalCount+=Number(st.getCount());}
                XH12Front.route.afterBlock=String(w.getBlock(target.x,target.y,target.z).id);
                XH12Front.route.beforeItems=initialCount; XH12Front.route.afterItems=finalCount;
                XH12Front.route.nearbyItems=[];
                var ItemEntity=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
                var AABB=Java.loadClass('net.minecraft.world.phys.AABB');
                var area=new AABB(target.x-3,target.y-3,target.z-3,target.x+4,target.y+4,target.z+4);
                w.getEntitiesOfClass(ItemEntity,area).forEach(en => {var stack=en.getItem(); XH12Front.route.nearbyItems.push({
                  id:String(stack.id), count:Number(stack.getCount()), x:Number(en.getX()), y:Number(en.getY()), z:Number(en.getZ())});});
                XH12Front.route.final=snapshot(p); XH12Front.route.phase='完成'; XH12Front.route.completed=Date.now();
              } catch (err) { XH12Front.route.error=String(err); XH12Front.route.phase='动作异常'; }
            };
            XH12Front.route.phase='开始移动'; server.scheduleInTicks(1,tick);
          }
          notes['规划过程'] = {origin:XH12Front.route.origin, visited:XH12Front.route.visited, target:target, path:path};
          checks['路径扫描完成'] = Object.keys(seen).length > 0;
        } else if (phase === 'finish') {
          var after = snapshot(XH12Front.p);
          XH12Heartbeat.active=false;
          notes['保活终态']={elapsedMs:Date.now()-XH12Heartbeat.started,received:XH12Heartbeat.received,replied:XH12Heartbeat.replied,
            polls:XH12Heartbeat.visits,positionReplies:XH12Heartbeat.positionReplies,error:XH12Heartbeat.error,connected:XH12Front.conn.isConnected()};
          checks['完成采集后连接持续存活'] = XH12Front.conn.isConnected() && !XH12Heartbeat.error && XH12Heartbeat.received === XH12Heartbeat.replied;
          notes['等待后'] = after;
          notes['行走及采集尝试'] = XH12Front.route;
          if (XH12Front.route && XH12Front.route.path && XH12Front.route.path.length)
            checks['正常移动包完成保守路径'] = !!XH12Front.route.pathComplete && XH12Front.route.movements > 0;
          if (XH12Front.route && XH12Front.route.target) {
            checks['沿路径到达并完成计时采集'] = XH12Front.route.phase === '完成' && !XH12Front.route.error && XH12Front.route.afterBlock !== XH12Front.route.target.id;
            checks['正常下降进入目标格'] = !!(XH12Front.route.chase && XH12Front.route.chase.entered);
            checks['采集产物自然进入背包'] = XH12Front.route.phase === '完成' && XH12Front.route.afterItems > XH12Front.route.beforeItems;
          }
          checks['玩家持续在线且生存'] = after.online && !after.creative && !after.spectator;
          checks['服务器和玩家自然tick增长'] = after.serverTick > XH12Front.relogin.serverTick && after.playerTick > XH12Front.relogin.playerTick;
          var level = XH12Front.p.serverLevel(), origin = XH12Front.p.blockPosition(), nearby = [];
          for (var dx = -3; dx <= 3; dx++) for (var dy = -2; dy <= 3; dy++) for (var dz = -3; dz <= 3; dz++) {
            var block = level.getBlock(origin.x + dx, origin.y + dy, origin.z + dz), id = String(block.id);
            if (id.endsWith('_log') || id.endsWith('_stem')) nearby.push({id: id, x: origin.x + dx, y: origin.y + dy, z: origin.z + dz});
          }
          notes['野外附近木材候选未判断视线与可达'] = nearby;
          notes['边界'] = '模拟客户端回应服务器挑战并长在线后，隔离世界生存动作探针；不摆方块、不补给，耗时非真人体验，未证明主线旅程。';
          notes['清理'] = LDTest.cleanup(server);
          checks['夹具清理移除连接注册'] = notes['清理'].length === 0 && !server.getConnection().getConnections().contains(XH12Front.conn);
        }
      } catch (err) {
        XH12Heartbeat.active=false;
        error = String(err); notes['堆栈'] = String(err.stack);
        try { notes['清理'] = LDTest.cleanup(server); } catch (ignored) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
