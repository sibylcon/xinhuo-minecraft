// PHASES: setup,wait:120,measure_begin,wait:5,measure_probe,wait:900,measure_end
// priority: -1000000
// STATUS_PROTOCOL: 1
// 隔离负载：预置物料、成熟作物、被动僵尸及资格只用于性能采样，不是自然旅程。
var QAM1 = {
  active:false,
  measuring:false,
  actors:[],
  samples:[],
  bins:[],
  errors:[],
  checks:{},
  notes:{},
  furnaces:[]
};
NativeEvents.onEvent(
  Java.loadClass('net.neoforged.bus.api.EventPriority').HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.tick.ServerTickEvent$Pre'),
  e => { if (QAM1.onPre) QAM1.onPre(e); }
);
ServerEvents.tick(e => { if (QAM1.pulse) QAM1.pulse(e); });
ServerEvents.commandRegistry(e => e.register(
  e.commands.literal('ld-scenario').then(
    e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
      .requires(src => src.hasPermission(2))
      .executes(ctx => {
  var s=QAM1,
    server=ctx.source.server,
    phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),
    error='';
  var Pos=Java.loadClass('net.minecraft.core.BlockPos'),
    GT=Java.loadClass('net.minecraft.world.level.GameType');
  var Profile=Java.loadClass('com.mojang.authlib.GameProfile'),
    UUID=Java.loadClass('java.util.UUID');
  var Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Ticker=Java.loadClass('com.google.common.base.Ticker').systemTicker(),
    Objects=Java.loadClass('java.util.Objects');
  var KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
  var KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
  var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
  var PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
  var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
  var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
  var Action=Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
  var Dir=Java.loadClass('net.minecraft.core.Direction');
  var EntityType=Java.loadClass('net.minecraft.world.entity.EntityType');
  var Spawn=Java.loadClass('net.minecraft.world.entity.MobSpawnType');
  var Region=Java.loadClass('cn.xinhuo.region.RegionRules');
  function nanos() {
    return Number(Ticker.read());
  }
  function bin() {
    var n=Math.floor((nanos()-s.startNs)/60000000000);
    return Math.max(0,Math.min(14,n));
  }
  function incr(a,key) {
    if (s.measuring) {
      var b=s.bins[bin()];
      b[a.name][key]++;
    }
  }
  function basic(a) {
    return {
      name:a.name,
      uuid:String(a.p.uuid),
      ordinary:a.p instanceof Java.loadClass('net.minecraft.server.level.ServerPlayer') && !(a.p instanceof Fake) && !a.p.isCreative()&&!a.p.isSpectator(),
      online:server.getPlayerList().getPlayers().contains(a.p),
      connected:a.conn.isConnected(),
      tick:Number(a.p.tickCount),
      dimension:String(a.p.serverLevel().dimension),
      health:Number(a.p.getHealth()),
      stage:Number(LDLevel.stage(a.p)),
      xp:Number(LDLevel.xp(a.p)),
      balance:Number(LDShop.balance(LDShop.snapshot(a.p)))
    };
  }
  function collection(p,id) {
    var rows=LDCollections.info(p);
    for (var i=0;i<rows.length;i++)if (String(rows[i].id)===id)return Number(rows[i].count);
    return null;
  }
  function visit(a,packet) {
    if (packet instanceof KO) {
      a.keepReceived++;
      a.p.connection.handleKeepAlive(new KI(packet.getId()));
      a.keepReplied++;
    } else if (packet instanceof PO) {
      a.latestPosition=Number(packet.getId());
    } else if (packet instanceof Bundle) {
      var it=packet.subPackets().iterator();
      while (it.hasNext())visit(a,it.next());
    }
    // Rhino 的缺失 Java 成员返回 NOT_FOUND；普通 Packet 的探测不抛异常。
    // 对出站 ByteBuf 或其他引用计数对象，只有实际归零才计为已释放。
    if (typeof packet.refCnt==='function' && typeof packet.release==='function') {
      if (packet.release()) a.buffersReleased++;
    }
  }
  function drain(a) {
    var ch=a.conn.channel();
    a.latestPosition=null;
    for (var i=0;i<20000;i++) {
      var packet=ch.readOutbound();
      if (packet===null||packet===undefined)break;
      visit(a,packet);
      a.drained++;
    }
    if (a.latestPosition!==null) {
      a.p.connection.handleAcceptTeleportPacket(new PI(a.latestPosition));
      a.teleportAck++;
    }
    var remaining=Number(ch.outboundMessages().size());
    a.maxQueue=Math.max(a.maxQueue,remaining);
    if (remaining>0)throw Error(a.name+' outbound未排空 '+remaining);
  }
  function measurementWindow() {
    if (s.failureWindow) return s.failureWindow;
    var started=typeof s.startNs==='number' && typeof s.startEpoch==='number';
    var end=started ? (s.completed ? s.endNs : nanos()) : null;
    return {
      startEpochMs:started?s.startEpoch:null,
      endEpochMs:started?s.startEpoch+(end-s.startNs)/1000000:null,
      durationSeconds:started?(end-s.startNs)/1000000000:null,
      requestedSeconds:s.diagnosticSegments ? LDScenarioRun.measurement_wait_seconds : 900, completed:!!s.completed,
      startTick:started?s.startTick:null,
      lastCompleteTick:started&&s.samples&&s.samples.length?s.lastTick:null,
      pendingPreTick:s.preTick===undefined?null:s.preTick
    };
  }
  function status(state, failure) {
    s.sequence=(s.sequence||0)+1;
    JsonIO.write('kubejs/exported/scenario-status.json', {
      version:1,run_id:LDScenarioRun.id,sequence:s.sequence,state:state,
      failure:failure||null,measurement_window:measurementWindow()
    });
  }
  function actorEvidence(a) {
    var row={name:a.name,drained:a.drained,keepReceived:a.keepReceived,
      keepReplied:a.keepReplied,teleportAck:a.teleportAck,
      buffersReleased:a.buffersReleased,maxQueue:a.maxQueue};
    try { row.state=basic(a); } catch (err) { row.state=null; row.stateError=String(err); }
    try { row.cobblestone=collection(a.p,'cobblestone'); } catch (err) { row.cobblestone=null; row.cobblestoneError=String(err); }
    try { row.wheat=collection(a.p,'wheat'); } catch (err) { row.wheat=null; row.wheatError=String(err); }
    return row;
  }
  function writeFailure() {
    try {
      JsonIO.write('kubejs/exported/scenario-failure.json',s.failureEvidence);
    } catch (err) {
      s.failureEvidence.writeErrors.push('失败证据写入:'+String(err));
    }
  }
  function fail(where,err) {
    if (s.failureEvidence) return;
    var cause={phase:where,message:String(err),stack:String(err.stack)};
    try { cause.tick=Number(server.getTickCount()); } catch (ignored) { cause.tick=null; }
    s.errors.push(cause);
    s.active=false;
    s.measuring=false;
    s.armed=false;
    var window=measurementWindow();
    s.failureWindow=window;
    s.failureEvidence={version:1,run_id:LDScenarioRun.id,failure:cause,
      measurement_window:window,minuteActions:s.bins||null,
      minuteSnapshots:s.minuteSnapshots||null,minuteProduction:s.production||null,
      actors:s.actors.map(actorEvidence),startActors:s.startActors||null,
      furnaces:s.furnaces.map(f=>({total:f.total,refilled:f.refilled})),
      sampleColumns:['tick','preNs','tailNs','nativeNs'],rawTickSamples:s.samples||[],
      pendingPreTick:window.pendingPreTick,cleanup:{attempted:false,errors:[]},writeErrors:[],
      uncovered:s.diagnosticSegments ? '短诊断不作候选判定；末尾未配对Pre不计完整tick。' :
        '未完成的900秒及未采集时段不计通过；末尾未配对Pre不计完整tick。'};
    if (s.diagnosticSegments) s.failureEvidence.diagnosticTiming=diagnosticTiming();
    writeFailure();
    cause.evidenceWriteErrors=s.failureEvidence.writeErrors.slice();
    try { status('failed',cause); } catch (writeErr) {
      s.failureEvidence.writeErrors.push('失败状态写入:'+String(writeErr));
    }
    var errorsBefore=s.errors.length;
    try { cleanup(); } catch (cleanupErr) { s.errors.push('清理异常:'+String(cleanupErr)); }
    s.failureEvidence.cleanup={attempted:true,errors:s.errors.slice(errorsBefore)};
    writeFailure();
    cause.evidenceWriteErrors=s.failureEvidence.writeErrors.slice();
    cause.cleanup=s.failureEvidence.cleanup;
    try { status('failed',cause); } catch (writeErr) {
      s.failureEvidence.writeErrors.push('最终失败状态写入:'+String(writeErr));
      writeFailure();
    }
  }
  function onPre(event) {
    if (!s.active || !Objects.equals(event.getServer(),server)) return;
    try {
      var tick=Number(server.getTickCount()), now=nanos();
      var heartbeatStart;
      if (s.diagnosticSegments) s.diagnosticHeartbeatNs=0;
      if (!s.lastHeartbeatNs || now-s.lastHeartbeatNs>=1000000000) {
        if (s.diagnosticSegments) heartbeatStart=nanos();
        status('running',null);
        if (s.diagnosticSegments) s.diagnosticHeartbeatNs=nanos()-heartbeatStart;
        s.lastHeartbeatNs=now;
      }
      if (s.armed) {
        s.armed=false;
        s.measuring=true;
        s.startNs=now;
        s.startEpoch=Date.now();
        s.startTick=tick;
        s.lastTick=tick-1;
      }
      if (!s.measuring) return;
      if (s.preTick!==null) throw Error('上一 tick 缺少尾回调: '+s.preTick);
      if (tick!==s.lastTick+1) throw Error('Pre tick 不连续或重复: '+tick+' / '+s.lastTick);
      s.preTick=tick;
      s.preNs=now;
    } catch (err) {
      fail('onPre',err);
    }
  }
  function diagnosticTiming() {
    return {
      segmentColumns:['tick','scenarioTailStartNs','preHeartbeatNs','drainNs','gatherNs','huntNs','furnaceNs','snapshotNs'],
      rawSegmentSamples:s.diagnosticSegments,
      uncovered:'busy = tailNs − preNs；本场景可见尾段 = tailNs − scenarioTailStartNs。分段含探针时钟成本，心跳与原生环重叠，动作段已计入 busy。原生环结束到场景尾段开始之间缺独立边界，不单列为生产 KJS。Pre 前、此采样点后、回调之间未单计的工作与 tick 外主线程任务未独立归因。'
    };
  }
  function captureTail(tick,timing) {
    if (!s.measuring) return;
    if (s.preTick!==tick || tick!==s.lastTick+1) {
      throw Error('Pre 与尾回调的 tick 不匹配: '+s.preTick+' / '+tick+' / '+s.lastTick);
    }
    var nativeNs=Number(server.getTickTimesNanos()[tick%100]);
    var endNs=nanos();
    if (nativeNs<=0 || endNs<s.preNs) throw Error('tick 时间样本无效: '+tick);
    // 顺序：同一 tick 的 Pre、生产回调及本场景负载、此处；原生环已在 Post 前写入。
    s.samples.push([tick,s.preNs,endNs,nativeNs]);
    if (timing) s.diagnosticSegments.push([tick,timing.tailStart,s.diagnosticHeartbeatNs,
      timing.drain,timing.gather,timing.hunt,timing.furnace,timing.snapshot]);
    s.lastTick=tick;
    s.preTick=null;
    if (endNs-s.startNs>=900000000000) {
      s.endNs=endNs;
      s.endEpoch=Date.now();
      s.endTick=tick;
      s.completed=true;
      s.measuring=false;
      // 以下收尾快照在计时边界之后，单独留存，不加入已结束的忙碌样本。
      s.endActors=s.actors.map(a=>({
        state:basic(a),
        cobblestone:collection(a.p,'cobblestone'),
        wheat:collection(a.p,'wheat')
      }));
    }
  }
  function chunks() {
    var out=[],
      it=server.getAllLevels().iterator();
    while (it.hasNext()) {
      var w=it.next(),
        n=0,
        ents=w.getAllEntities().iterator();
      while (ents.hasNext()) {
        ents.next();
        n++;
      }
      out.push({
        dimension:String(w.dimension),
        loadedChunks:Number(w.getChunkSource().getLoadedChunksCount()),
        loadedEntities:n
      });
    }
    return out;
  }
  function produce() {
    s.furnaces.forEach(f=>{
      var be=f.world.getBlockEntity(f.pos);
      if (!be)throw Error('熔炉不在');
      var out=be.getItem(2);
      if (!out.isEmpty()) {
        if (String(out.id)!=='minecraft:iron_ingot')throw Error('熔炉非预期产物 '+String(out.id));
        var n=Number(out.getCount());
        if (s.measuring)s.production[bin()]+=n;
        f.total+=n;
        be.setItem(2,Item.empty);
      }
      var input=be.getItem(0),
        left=input.isEmpty()?0:Number(input.getCount());
      if (left<=8) {
        var add=64-left;
        be.setItem(0,Item.of('minecraft:raw_iron',64));
        f.refilled+=add;
        be.setChanged();
      }
    });
  }
  function clearReservedSlot(a,slot) {
    var inv=a.p.getInventory(), stack=inv.getItem(slot);
    if (stack.isEmpty()) return;
    var target=-1;
    for (var i=0;i<36;i++) {
      if (i!==a.toolSlot && i!==a.emptySlot && inv.getItem(i).isEmpty()) {
        target=i;
        break;
      }
    }
    if (target<0) throw Error(a.name+' 背包无空位，不能保留槽位内物品');
    var record={from:slot,to:target,id:String(stack.id),count:Number(stack.getCount())};
    inv.setItem(target,stack);
    inv.setItem(slot,Item.empty);
    inv.setChanged();
    a.slotMoves.push(record);
  }
  function gather(a,tick) {
    var m=tick%80,
      w=a.p.serverLevel(),
      p=a.p,
      pos=a.target,
      inv=p.getInventory();
    if (m===1) {
      w.getBlock(pos.x,pos.y-1,pos.z).set('minecraft:farmland');
      w.getBlock(pos.x,pos.y,pos.z).set('minecraft:stone');
      var current=inv.getItem(a.toolSlot);
      if (!current.isEmpty() && String(current.id)!=='minecraft:iron_pickaxe') {
        clearReservedSlot(a,a.toolSlot);
      }
      if (inv.getItem(a.toolSlot).isEmpty()) {
        inv.setItem(a.toolSlot,Item.of('minecraft:iron_pickaxe'));
        a.toolResets++;
      }
      inv.selected=a.toolSlot;
      p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,Dir.WEST,320,tick*2);
    } else if (m===31) {
      p.gameMode.handleBlockBreakAction(pos,Action.STOP_DESTROY_BLOCK,Dir.WEST,320,tick*2+1);
    } else if (m===35) {
      if (String(w.getBlock(pos.x,pos.y,pos.z).id)==='minecraft:air')incr(a,'mine');
      else incr(a,'mineFailed');
    } else if (m===41) {
      w.getBlock(pos.x,pos.y,pos.z).set('minecraft:wheat',{
        age:'7'
      });
      clearReservedSlot(a,a.emptySlot);
      inv.selected=a.emptySlot;
      p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,Dir.WEST,320,tick*2+2);
    } else if (m===43) {
      if (String(w.getBlock(pos.x,pos.y,pos.z).id)!=='minecraft:air')p.gameMode.handleBlockBreakAction(pos,Action.STOP_DESTROY_BLOCK,Dir.WEST,320,tick*2+3);
      if (String(w.getBlock(pos.x,pos.y,pos.z).id)==='minecraft:air')incr(a,'harvest');
      else incr(a,'harvestFailed');
    }
  }
  function hunt(a,tick) {
    var p=a.p,
      w=p.serverLevel();
    if (tick%10===0) {
      var x=a.x+(Math.floor(tick/10)%2?0.7:0.3),
        before=Number(p.getX());
      p.connection.handleMovePlayer(new Move(x,a.y,a.z+0.5,true));
      if (Math.abs(Number(p.getX())-before)>0.1)incr(a,'move');
    }
    if (tick%20===0) {
      if (!a.mob||a.mob.isRemoved()||!a.mob.isAlive()) {
        a.mob=EntityType.ZOMBIE.spawn(w,new Pos(a.x+1,a.y,a.z),Spawn.COMMAND);
        if (a.mob) {
          a.mob.setNoAi(true);
          a.fixtureSpawns++;
          var tag=Region.source(a.mob);
          if (!tag||String(tag.getString('region'))!=='hunting_1')throw Error(a.name+'怪缺出生区');
        }
      }
      if (a.mob&&a.mob.isAlive()) {
        var hp=Number(a.mob.getHealth());
        p.attack(a.mob);
        if (Number(a.mob.getHealth())<hp) {
          incr(a,'hits');
          if (!a.mob.isAlive())incr(a,'kills');
        }
      }
    }
  }
  function pulse() {
    if (!s.active)return;
    try{
      var tick=Number(server.getTickCount());
      var timing=s.diagnosticSegments && s.measuring ?
        {tailStart:nanos(),drain:0,gather:0,hunt:0,furnace:0,snapshot:0} : null;
      s.actors.forEach(a=>{
        var started;
        if (timing) started=nanos();
        drain(a);
        if (timing) timing.drain+=nanos()-started;
        if (!a.conn.isConnected()||!a.p.isAlive()||!server.getPlayerList().getPlayers().contains(a.p))throw Error(a.name+'掉线或死亡');
        if (tick>=a.readyTick) {
          if (timing) started=nanos();
          if (a.role==='gather')gather(a,tick);
          else hunt(a,tick);
          if (timing) {
            if (a.role==='gather') timing.gather+=nanos()-started;
            else timing.hunt+=nanos()-started;
          }
        }
      });
      if (tick%20===0) {
        var furnaceStart=timing?nanos():null;
        produce();
        if (timing) timing.furnace=nanos()-furnaceStart;
      }
      if (s.measuring) {
        var index=bin(),
          b=s.bins[index];
        s.actors.forEach(a=>{
          b[a.name].onlineTicks++;
        });
        if (index!==s.lastBin) {
          var snapshotStart=timing?nanos():null;
          s.minuteSnapshots.push({
            bin:index,
            ns:nanos(),
            actors:s.actors.map(a=>({
              state:basic(a),
              cobblestone:collection(a.p,'cobblestone'),
              wheat:collection(a.p,'wheat')
            })),
            worlds:chunks()
          });
          if (timing) timing.snapshot=nanos()-snapshotStart;
          s.lastBin=index;
        }
      }
      captureTail(tick,timing);
    } catch (err) {
      fail('pulse',err);
      return;
    }
  }
  function cleanup() {
    if (s.cleaned) return;
    s.cleaned=true;
    s.active=false;
    s.measuring=false;
    s.armed=false;
    s.onPre=null;
    s.pulse=null;
    if (s.inflight) {
      try{
        if (server.getPlayerList().getPlayers().contains(s.inflight))server.getPlayerList().remove(s.inflight);
      } catch (err) {
        s.errors.push('未完成玩家清理:'+String(err));
      }
      s.inflight=null;
    }
    s.actors.forEach(a=>{
      try{
        if (a.mob&&!a.mob.isRemoved())a.mob.discard();
      } catch (err) {
        s.errors.push('mob清理:'+String(err));
      }
      try{
        if (server.getPlayerList().getPlayers().contains(a.p))server.getPlayerList().remove(a.p);
      } catch (err) {
        s.errors.push('玩家清理:'+String(err));
      }
    });
    try{
      var problems=LDTest.cleanup(server);
      problems.forEach(x=>s.errors.push('LDTest清理:'+String(x)));
    } catch (err) {
      s.errors.push('连接清理:'+String(err));
    }
  }
  try{
    if (phase==='setup') {
      status('running',null);
      s.notes['边界']='隔离世界，预制材料/成熟作物、命令原因无AI僵尸、普通玩家模拟连接；不代表自然旅程、自然怪分布、真实客户端或离线共有人持续压机。';
      var overworld=server.overworld(),
        hunting=null,
        it=server.getAllLevels().iterator();
      while (it.hasNext()) {
        var w=it.next();
        if (String(w.dimension)==='liandong:hunting')hunting=w;
      }
      if (!hunting)throw Error('猎场维度未加载');
      var sharedSpawn=overworld.getSharedSpawnPos(),
        baseX=Number(sharedSpawn.getX()),
        baseZ=Number(sharedSpawn.getZ());
      for (var i=0;i<5;i++) {
        var name='QAM1_'+i,
          carrier=LDTest.online(server,{
          stayInWorld:true,
          tickConnection:true
          }),
          conn=carrier.connection.getConnection();
        var profile=new Profile(UUID.randomUUID(),name),
          p=LDTest.player(server,name,profile);
        p.persistentData.putBoolean('ld_hub_seen',true);
        server.getPlayerList().remove(carrier);
        server.getPlayerList().placeNewPlayer(conn,p,Cookie.createInitial(profile,false));
        s.inflight=p;
        p.setGameMode(GT.SURVIVAL);
        var role=i<3?'gather':'hunt',
          level=role==='gather'?overworld:hunting;
        var inv=p.getInventory(), freeSlots=[], setupMoves=[], needSlots=role==='gather'?2:1;
        for (var hotbar=0;hotbar<9;hotbar++) {
          if (inv.getItem(hotbar).isEmpty()) freeSlots.push(hotbar);
        }
        if (freeSlots.length<needSlots) {
          for (var hotbar=0;hotbar<8 && freeSlots.length<needSlots;hotbar++) {
            var hs=inv.getItem(hotbar);
            if (hs.isEmpty()) continue;
            for (var bag=9;bag<36;bag++) {
              if (inv.getItem(bag).isEmpty()) {
                setupMoves.push({from:hotbar,to:bag,id:String(hs.id),count:Number(hs.getCount())});
                inv.setItem(bag,hs);
                inv.setItem(hotbar,Item.empty);
                inv.setChanged();
                freeSlots.push(hotbar);
                break;
              }
            }
          }
        }
        if (freeSlots.length<needSlots) {
          throw Error(name+' 热栏空位不足，不能安全准备工具与空手槽');
        }
        var toolSlot=freeSlots[0], emptySlot=role==='gather'?freeSlots[1]:-1;
        var x=role==='gather'?baseX+i*24:-180-(i-3)*6,
          z=role==='gather'?baseZ:0,
          y=role==='gather'?141:67;
        for (var dx=-2;dx<=3;dx++)for (var dz=-2;dz<=2;dz++) {
          level.getBlock(x+dx,y-1,z+dz).set('minecraft:stone');
          level.getBlock(x+dx,y,z+dz).set('minecraft:air');
          level.getBlock(x+dx,y+1,z+dz).set('minecraft:air');
        }
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](level,x+0.5,y,z+0.5,0,0);
        if (role==='hunt') {
          var Slot=Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
          inv.setItem(toolSlot,Item.of('minecraft:iron_sword'));
          inv.selected=toolSlot;
          p.setItemSlot(Slot.HEAD,Item.of('cold_sweat:goat_fur_helmet'));
          p.setItemSlot(Slot.CHEST,Item.of('cold_sweat:goat_fur_chestplate'));
          p.setItemSlot(Slot.LEGS,Item.of('cold_sweat:goat_fur_leggings'));
          p.setItemSlot(Slot.FEET,Item.of('cold_sweat:goat_fur_boots'));
        }
        s.actors.push({
          p:p,
          conn:conn,
          name:name,
          role:role,
          x:x,
          y:y,
          z:z,
          target:new Pos(x+1,y,z),
          mob:null,
          drained:0,
          keepReceived:0,
          keepReplied:0,
          teleportAck:0,
          buffersReleased:0,
          maxQueue:0,
          fixtureSpawns:0,
          toolSlot:toolSlot,
          emptySlot:emptySlot,
          slotMoves:setupMoves,
          balanceStart:Number(LDShop.balance(LDShop.snapshot(p))),
          toolResets:0,
          readyTick:Number(server.getTickCount())+3
        });
        s.inflight=null;
      }
      var names={},
        uuids={},
        connections=[];
      s.actors.forEach(a=>{
        names[String(a.p.getGameProfile().getName())]=true;
        uuids[String(a.p.uuid)]=true;
        connections.push(a.conn);
      });
      s.checks['五名不同姓名UUID和独立生存连接']=Object.keys(names).length===5 && Object.keys(uuids).length===5 &&
        connections.every((c,i)=>connections.indexOf(c)===i) &&
        s.actors.every(a=>basic(a).ordinary && basic(a).online && a.conn.isConnected());
      s.checks['两名猎场一区资格']=s.actors.filter(a=>a.role==='hunt').every(a=>{
        var v=Region.regionAt(a.p.serverLevel(),a.p.blockPosition());
        return !!v&&String(v.getString('region'))==='hunting_1'&&XHHunting.allowed(a.p,XHHunting.position(a.p));
      });
      var EqSlot=Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      s.checks['两名猎场角色防寒装备已穿戴']=s.actors.filter(a=>a.role==='hunt').every(a=>
        String(a.p.getItemBySlot(EqSlot.HEAD).id)==='cold_sweat:goat_fur_helmet' &&
        String(a.p.getItemBySlot(EqSlot.CHEST).id)==='cold_sweat:goat_fur_chestplate' &&
        String(a.p.getItemBySlot(EqSlot.LEGS).id)==='cold_sweat:goat_fur_leggings' &&
        String(a.p.getItemBySlot(EqSlot.FEET).id)==='cold_sweat:goat_fur_boots'
      );
      var fp=new Pos(baseX+2,140,baseZ);
      overworld.getBlock(fp.x,fp.y,fp.z).set('minecraft:furnace');
      var be=overworld.getBlockEntity(fp);
      if (!be)throw Error('炉未建立');
      be.setItem(0,Item.of('minecraft:raw_iron',64));
      be.setItem(1,Item.of('minecraft:coal',32));
      be.setChanged();
      s.furnaces.push({
        world:overworld,
        pos:fp,
        total:0,
        refilled:0
      });
      s.checks['首阶原生炉已准备']=!!be;
      s.notes['起始角色']=s.actors.map(basic);
      if (Object.keys(s.checks).some(k=>s.checks[k]!==true))throw Error('准备条件失败');
      s.onPre=onPre;
      s.pulse=pulse;
      s.active=true;
    } else if (phase==='measure_begin') {
      if (!s.active)throw Error('预热期间活动停止 '+JSON.stringify(s.errors));
      s.completed=false;
      s.preTick=null;
      s.samples=[];
      if (LDScenarioRun.kind==='qa_m1_diagnostic') s.diagnosticSegments=[];
      s.minuteSnapshots=[];
      s.lastBin=-1;
      s.bins=[];
      s.production=[];
      for (var j=0;j<15;j++) {
        var b={};
        s.actors.forEach(a=>{
          b[a.name]={
            onlineTicks:0,
            mine:0,
            mineFailed:0,
            harvest:0,
            harvestFailed:0,
            move:0,
            hits:0,
            kills:0
          };
        });
        s.bins.push(b);
        s.production.push(0);
      }
      s.startActors=s.actors.map(a=>({
        state:basic(a),
        cobblestone:collection(a.p,'cobblestone'),
        wheat:collection(a.p,'wheat')
      }));
      s.checks['预热后五人在线']=s.actors.every(a=>basic(a).online&&basic(a).ordinary&&a.conn.isConnected());
      if (!s.checks['预热后五人在线']) throw Error('预热后角色条件失败');
      s.armed=true;
    } else if (phase==='measure_probe') {
      var first=s.samples[0], second=s.samples[1], firstBin=s.bins[0];
      s.checks['探针无后台错误']=s.active&&s.errors.length===0;
      s.checks['探针至少两个连续完整样本']=s.samples.length>=2 &&
        first[0]===s.startTick && second[0]===first[0]+1 &&
        first[1]<=first[2] && second[1]<=second[2] && first[3]>0 && second[3]>0;
      s.checks['探针五人在线生存']=s.actors.length===5 && s.actors.every(a=>
        basic(a).online && basic(a).ordinary && a.conn.isConnected());
      s.checks['探针五人已开始活动']=s.actors.every(a=>
        a.role==='gather' ? firstBin[a.name].mine>0 && firstBin[a.name].harvest>0 :
          firstBin[a.name].move>0 && firstBin[a.name].hits>0);
      s.notes['探针']={
        sampleCount:s.samples.length,
        sampleColumns:['tick','preNs','tailNs','nativeNs'],
        firstTwoSamples:s.samples.slice(0,2)
      };
      if (!s.checks['探针无后台错误'] || !s.checks['探针至少两个连续完整样本'] ||
          !s.checks['探针五人在线生存'] || !s.checks['探针五人已开始活动']) {
        throw Error('5 秒探针未通过');
      }
    } else if (phase==='diagnostic_end') {
      if (LDScenarioRun.kind !== 'qa_m1_diagnostic') throw Error('短诊断只允许从单独的执行器入口调用');
      s.measuring=false;
      var lastSample=s.samples[s.samples.length-1];
      s.checks['诊断窗口连续采样']=!!lastSample && s.samples.length===lastSample[0]-s.startTick+1;
      s.checks['诊断分段与原始逐tick样本对齐']=!!s.diagnosticSegments && s.diagnosticSegments.length===s.samples.length &&
        s.diagnosticSegments.every((row,i)=>row[0]===s.samples[i][0] && row[1]>=s.samples[i][1] &&
          row[1]<=s.samples[i][2] && row.slice(2).every(value=>Number.isFinite(value) && value>=0));
      s.checks['诊断末五人在线生存']=s.actors.every(a=>basic(a).online&&basic(a).ordinary&&a.conn.isConnected());
      var activity=s.actors.map(a=>{
        var first=s.bins[0][a.name];
        return {name:a.name,role:a.role,actions:first,
          demonstrated:a.role==='gather' ? first.mine>0 && first.harvest>0 : first.move>0 && first.hits>0};
      });
      s.notes['短窗口']={sampleColumns:['tick','preNs','tailNs','nativeNs'],rawTickSamples:s.samples,
        startEpoch:s.startEpoch,startNs:s.startNs,endNs:lastSample?lastSample[2]:null,
        plannedWaitSeconds:LDScenarioRun.measurement_wait_seconds,activity:activity,diagnosticTiming:diagnosticTiming()};
      cleanup();
      s.checks['诊断清理无异常']=s.errors.length===0 && s.cleaned;
      if (Object.keys(s.checks).some(k=>s.checks[k]!==true)) throw Error('短诊断存在缺失或清理错误');
      status('completed',null);
    } else if (phase==='measure_end') {
      if (!s.completed) throw Error('完整 900 秒采样尚未完成: '+JSON.stringify(s.errors));
      var endNs=s.endNs,
        endEpoch=s.endEpoch,
        endTick=s.endTick,
        duration=(endNs-s.startNs)/1000000000;
      var busy=s.samples.map(x=>(x[2]-x[1])/1000000).sort((a,b)=>a-b),
        native=s.samples.map(x=>x[3]/1000000).sort((a,b)=>a-b);
      var pct=(rows,q)=>rows.length?rows[Math.ceil(rows.length*q)-1]:null;
      var windows=[];
      for (var wi=0;wi<15;wi++) {
        var from=s.startNs+wi*60000000000,
          to=wi===14?endNs:Math.min(endNs,from+60000000000);
        var n=0;
        for (var si=0;si<s.samples.length;si++) {
          var at=s.samples[si][2];
          if (at>=from && (at<to || (wi===14 && at===to)))n++;
        }
        windows.push({
          index:wi,
          seconds:Math.max(0,(to-from)/1000000000),
          ticks:n,
          tps:to>from?n/((to-from)/1000000000):null
        });
      }
      var bins=s.bins;
      s.checks['完整900秒']=duration>=900;
      s.checks['采样无丢失']=s.samples.length===endTick-s.startTick+1 &&
        s.samples.every((row,i)=>row[0]===s.startTick+i);
      s.checks['五人测量末在线生存']=s.actors.every(a=>basic(a).online&&basic(a).ordinary&&a.conn.isConnected());
      s.checks['准备后个人实体币不减少']=s.actors.every(a=>
        Number(LDShop.balance(LDShop.snapshot(a.p)))>=a.balanceStart);
      s.checks['十五分钟各角色持续活动']=bins.every((b,i)=>s.actors.every(a=>
        b[a.name].onlineTicks>=Math.max(1,windows[i].ticks-2) &&
        (a.role==='gather' ? b[a.name].mine>=10 && b[a.name].harvest>=10 :
          b[a.name].move>=20 && b[a.name].hits>=2)));
      s.checks['十五分钟持续原生炉产出']=s.production.every(v=>v>0);
      s.checks['无后台错误']=s.active&&s.errors.length===0;
      s.checks['候选TPS至少19点5']=(endTick-s.startTick+1)/duration>=19.5;
      s.checks['候选p95不高于45毫秒']=busy.length>0&&native.length>0&&
        pct(busy,0.95)<=45&&pct(native,0.95)<=45;
      s.checks['原生环p95不高于45毫秒']=native.length>0&&pct(native,0.95)<=45;
      s.checks['Pre至尾回调p95不高于45毫秒']=busy.length>0&&pct(busy,0.95)<=45;
      s.notes['结果']={
        startEpoch:s.startEpoch,
        endEpoch:endEpoch,
        startNs:s.startNs,
        endNs:endNs,
        startTick:s.startTick,
        endTick:endTick,
        durationSeconds:duration,
        tps:(endTick-s.startTick+1)/duration,
        sampleCount:s.samples.length,
        expectedSamples:endTick-s.startTick+1,
        missed:Math.max(0,endTick-s.startTick+1-s.samples.length),
        minuteTps:windows,
        busyMs:{p50:pct(busy,0.5),p95:pct(busy,0.95),p99:pct(busy,0.99),max:busy.length?busy[busy.length-1]:null},
        nativeMs:{p50:pct(native,0.5),p95:pct(native,0.95),p99:pct(native,0.99),max:native.length?native[native.length-1]:null},
        sampleColumns:['tick','preNs','tailNs','nativeNs'],
        rawTickSamples:s.samples,
        minuteActions:bins,
        minuteProduction:s.production,
        minuteSnapshots:s.minuteSnapshots,
        startActors:s.startActors,
        actorsAtMeasurementEnd:s.endActors,
        endActors:s.actors.map(a=>({
          state:basic(a),
          cobblestone:collection(a.p,'cobblestone'),
          wheat:collection(a.p,'wheat'),
          drained:a.drained,
          buffersReleased:a.buffersReleased,
          keepReceived:a.keepReceived,
          keepReplied:a.keepReplied,
          teleportAck:a.teleportAck,
          maxQueue:a.maxQueue,
          fixtureSpawns:a.fixtureSpawns,
          toolSlot:a.toolSlot,
          emptySlot:a.emptySlot,
          slotMoves:a.slotMoves,
          balanceStart:a.balanceStart,
          toolResets:a.toolResets
        })),
        furnaces:s.furnaces.map(f=>({
          total:f.total,
          refilled:f.refilled
        }))
      };
      s.notes['分项未证']='离线合法共有人压机未接入；真实客户端出口、长期与自然成长未证。每分钟行动下限：采矿/采收各10，猎场移动20次且有效命中2次。TPS为完整采样tick数/Pre至末尾的单调秒；分钟按尾回调时间分桶，最后窗口含不超过末tick的超时。忙碌耗时覆盖Pre监听器至本脚本尾部，包含生产KJS尾调度和本场景负载；不含Pre监听器前、此采样点之后、其他脚本包后续回调、事件分发收尾及tick外主线程任务，不能代表全线程耗时。原生环单列。';
      cleanup();
      s.checks['资源清理无异常']=s.errors.length===0;
      if (s.checks['资源清理无异常']) status('completed',null);
      else throw Error('资源清理异常');
    } else throw Error('未知阶段 '+phase);
  } catch (err) {
    error=String(err);
    fail(phase,err);
  }
  s.notes['错误']=s.errors;
  JsonIO.write('kubejs/exported/scenario.json',{
    checks:s.checks,
    notes:s.notes,
    error:error
  });
  return 1;
}))));
