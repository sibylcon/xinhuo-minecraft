// PHASES: setup,wait:3,first_input,wait:40,first_stopped,wait:8,first_done,wait:3,second_input,wait:40,second_stopped,wait:8,finish
// 隔离资格/材料夹具，真实FTB队伍和生产权限；真实右键投料后仅原生tick加工。
var P15Cycle = {checks:{}, notes:{}, mode:'idle', errors:[], keep:[], active:false};
ServerEvents.tick(event => {
  var s=P15Cycle;
  if (!s.active || !s.tick) return;
  var started=s.now();
  try { s.tick(event.server); }
  catch (err) {
    s.errors.push({step:s.mode,message:String(err),stack:String(err.stack)});
    s.active=false;
  } finally { s.recordTime('tick_observer',s.now()-started); }
});
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(src=>src.hasPermission(2)).executes(ctx=>{
      var s=P15Cycle, server=ctx.source.server, world=server.overworld();
      var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))), error='';
      var Pos=Java.loadClass('net.minecraft.core.BlockPos');
      var Hand=Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir=Java.loadClass('net.minecraft.core.Direction');
      var GT=Java.loadClass('net.minecraft.world.level.GameType');
      var ServerPlayer=Java.loadClass('net.minecraft.server.level.ServerPlayer');
      var FakePlayer=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      var Objects=Java.loadClass('java.util.Objects');
      var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
      var ItemEntity=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
      var AABB=Java.loadClass('net.minecraft.world.phys.AABB');
      var Behaviour=Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour');
      var Scroll=Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');
      var Depot=Java.loadClass('com.simibubi.create.content.logistics.depot.DepotBehaviour');
      var IO=Java.loadClass('net.minecraft.nbt.NbtIo');
      var Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var Wait=Java.loadClass('net.neoforged.neoforge.common.IOUtilities');
      var Disk=Java.loadClass('cn.xinhuo.compat.OfflineStageData');
      var KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
      var KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
      var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
      var PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
      var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      function timed(name,fn) {
        var started=s.now();
        try { return fn(); }
        finally { s.recordTime(name,s.now()-started); }
      }
      function allowed(press) {
        return timed('allowed_observer',()=>XHMachineAccess.allowed(press));
      }
      function stageFor(uuid) {
        return timed('stageFor_observer',()=>XHMachineAccess.stageFor(server,uuid));
      }
      function level(player,value) {
        var needed=LDLevel.requiredXp(LDLevel.cfg.stages[1]);
        player.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
        player.persistentData.putInt('ld_migration_version',LDLevel.cfg.migration.version);
        player.persistentData.putLong('ld_growth_xp',needed);
        player.persistentData.putLong('ld_growth_retained_xp',needed);
        var civ=player.persistentData.getCompound('ld_civilization');
        civ.putInt('version',LDLevel.cfg.civilization.version);
        civ.putInt('stage',value);civ.putInt('verified_max',1);
        player.persistentData.put('ld_civilization',civ);
      }
      function selectEmpty(player) {
        var inv=player.getInventory(),slot=-1;
        for (var i=0;i<9;i++) if (inv.getItem(i).isEmpty()) {slot=i;break;}
        if (slot<0) {
          var bag=-1, move=-1;
          for (var j=9;j<36;j++) if (inv.getItem(j).isEmpty()) {bag=j;break;}
          if (bag>=0) {
            for (var k=0;k<9;k++) {
              var id=String(inv.getItem(k).id);
              if (id!=='minecraft:iron_ingot'&&id!=='create:iron_sheet'&&id!=='create:mechanical_press') {move=k;break;}
            }
          }
          if (bag>=0&&move>=0) {
            inv.setItem(bag,inv.getItem(move).copy());
            inv.setItem(move,Item.of('minecraft:air'));
            slot=move;
          }
        }
        if (slot<0) throw Error('热栏没有空槽，拒绝覆盖已有物品');
        inv.selected=slot;
        return slot;
      }
      function putFixture(player,id) {
        var inv=player.getInventory(),slot=selectEmpty(player);
        inv.setItem(slot,Item.of(id));inv.selected=slot;
        return slot;
      }
      function right(player,pos) {
        return String(player.gameMode.useItemOn(player,world,player.getMainHandItem(),Hand.MAIN_HAND,
          new Hit(new Vec(pos.x+0.5,pos.y+1,pos.z+0.5),Dir.UP,pos,false)));
      }
      function scanConnection(entry) {
        if (!server.getPlayerList().getPlayers().contains(entry.player)) return;
        var latest=null;
        function visit(packet) {
          if (packet instanceof KO) {
            var key=String(packet.getId());
            if (!entry.seen[key]) {
              entry.seen[key]=true;entry.received++;
              entry.player.connection.handleKeepAlive(new KI(packet.getId()));entry.replied++;
            }
          } else if (packet instanceof PO) latest=Number(packet.getId());
          else if (packet instanceof Bundle) {
            var it=packet.subPackets().iterator();while (it.hasNext()) visit(it.next());
          }
        }
        var it=entry.connection.channel().outboundMessages().iterator();
        while (it.hasNext()) visit(it.next());
        if (latest!==null && !entry.positions[String(latest)]) {
          entry.positions[String(latest)]=true;
          entry.player.connection.handleAcceptTeleportPacket(new PI(latest));entry.acks++;
        }
      }
      function amount() {
        return timed('amount',()=>{
        var out={iron:0,sheet:0,other:[],slots:[],entities:[],inventories:[]};
        function add(stack,where) {
          if (!stack || stack.isEmpty()) return;
          var id=String(stack.id),n=Number(stack.getCount());
          if (id==='minecraft:iron_ingot') out.iron+=n;
          else if (id==='create:iron_sheet') out.sheet+=n;
          else return;
          out[where].push({id:id,count:n});
        }
        var d=Behaviour.get(world,s.depotPos,Depot.TYPE);
        if (!d || !d.itemHandler) throw Error('置物台原生处理库存不可读取');
        var handler=d.itemHandler;
        for (var i=0;i<Number(handler.getSlots());i++) add(handler.getStackInSlot(i),'slots');
        var box=new AABB(s.x-3,s.y-4,s.z-3,s.x+4,s.y+3,s.z+4);
        var entities=world.getEntitiesOfClass(ItemEntity,box);
        for (var j=0;j<entities.size();j++) add(entities.get(j).getItem(),'entities');
        [s.owner,s.member].forEach(player=>{
          var inv=player.getInventory();
          for (var k=0;k<36;k++) add(inv.getItem(k),'inventories');
        });
        return out;
        });
      }
      function snapshot() {
        return timed('snapshot',()=>{
        var press=world.getBlockEntity(s.pressPos),depot=world.getBlockEntity(s.depotPos);
        if (!press || !depot) throw Error('压机或置物台缺失');
        var b=press.getPressingBehaviour();
        var memberStatus=stageFor(String(s.member.uuid));
        return {serverTick:Number(server.tickCount),running:!!b.running,runningTicks:Number(b.runningTicks),
          mode:String(b.mode),speed:Number(press.getSpeed()),held:String(depot.getHeldItem().id),
          heldCount:Number(depot.getHeldItem().getCount()),items:amount(),allowed:!!allowed(press),
          ownerStage:Number(LDLevel.stage(s.owner)),memberStatus:memberStatus};
        });
      }
      function light() {
        // 周期中只读原生压机/置物台的状态，避免每 tick 做分类、身份和库存全扫；
        // 临界点再取一次完整差额快照，所有业务断言仍用完整前后数据。
        var press=world.getBlockEntity(s.pressPos),depot=world.getBlockEntity(s.depotPos);
        if (!press||!depot) throw Error('压机或置物台缺失');
        var b=press.getPressingBehaviour();
        return {serverTick:Number(server.tickCount),running:!!b.running,runningTicks:Number(b.runningTicks),
          mode:String(b.mode),speed:Number(press.getSpeed()),held:String(depot.getHeldItem().id),
          heldCount:Number(depot.getHeldItem().getCount())};
      }
      function modifyOffline() {
        var before=Disk.readOffline(server,s.memberUuid);
        if (String(before.getString('status'))!=='READ_OK') throw Error('离线档读取失败');
        var path=String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+s.memberUuid+'.dat';
        var saved=IO.readCompressed(path,Acc.unlimitedHeap());
        var data=saved.getCompound('KubeJSPersistentData');
        data.putString('p15c_cycle_fixture','file_changed');saved.put('KubeJSPersistentData',data);
        IO.writeCompressed(saved,path);Wait.waitUntilIOWorkerComplete();
        var after=Disk.readOffline(server,s.memberUuid),status=stageFor(s.memberUuid);
        return {before:String(before.getString('sha256')),after:String(after.getString('sha256')),
          readStatus:String(after.getString('status')),stageStatus:status.status,stage:status.stage};
      }
      function tick() {
        if (Number(server.tickCount)%20===0) s.keep.forEach(scanConnection);
        if (s.mode==='first_watch') {
          var a=light();
          if (a.running && a.mode==='BELT' && a.runningTicks>=100 && a.runningTicks<120 &&
              a.speed!==0 && a.held==='minecraft:iron_ingot' && a.heldCount===1) {
            s.firstBefore=snapshot();level(s.member,0);s.firstImmediately=snapshot();s.mode='first_paused';
          }
        } else if (s.mode==='first_paused') {
          if (!s.firstReady && Number(server.tickCount)-s.firstBefore.serverTick>=20) s.firstReady=snapshot();
        } else if (s.mode==='await_offline') {
          var offline=stageFor(s.memberUuid);
          if (offline.status==='OFFLINE_VERIFIED' && offline.stage===1) {
            s.offlineAtStart={status:offline.status,stage:offline.stage,tick:Number(server.tickCount),
              ownerStage:Number(LDLevel.stage(s.owner)),allowed:!!allowed(world.getBlockEntity(s.pressPos))};
            s.mode='second_watch';
          }
        } else if (s.mode==='second_watch') {
          var c=light();
          if (c.running && c.mode==='BELT' && c.runningTicks>=100 && c.runningTicks<120 &&
              c.speed!==0 && c.held==='minecraft:iron_ingot' && c.heldCount===1) {
            s.secondBefore=snapshot();s.fileChange=modifyOffline();s.secondImmediately=snapshot();s.mode='second_paused';
          }
        } else if (s.mode==='second_paused') {
          if (!s.secondReady && Number(server.tickCount)-s.secondBefore.serverTick>=20) s.secondReady=snapshot();
        }
      }
      function cleanup() {
        s.active=false;
        var issues=[];
        try { var result=LDTest.cleanup(server);result.forEach(x=>issues.push(String(x))); }
        catch (err) { issues.push(String(err)); }
        if (s.forced) {
          try { world.setChunkForced(s.chunkX,s.chunkZ,false); }
          catch (err) { issues.push('区块:'+String(err)); }
        }
        s.notes['清理']=issues;
        s.checks['夹具清理无异常']=issues.length===0;
      }
      try {
        if (phase==='setup') {
          var ticker=Java.loadClass('com.google.common.base.Ticker').systemTicker();
          s.now=()=>Number(ticker.read());
          s.timings={};
          s.recordTime=(name,ns)=>{
            var row=s.timings[name]||(s.timings[name]={count:0,totalNs:0,maxNs:0,firstTenNs:[]});
            row.count++;row.totalNs+=ns;row.maxNs=Math.max(row.maxNs,ns);
            if (row.firstTenNs.length<10) row.firstTenNs.push(ns);
          };
          var origin=world.getSharedSpawnPos();
          s.chunkX=Number(origin.x)>>4;s.chunkZ=Number(origin.z)>>4;
          s.x=s.chunkX*16+4;s.y=220;s.z=s.chunkZ*16+4;
          s.pressPos=new Pos(s.x,s.y,s.z);s.depotPos=new Pos(s.x,s.y-2,s.z);
          s.forced=Boolean(world.setChunkForced(s.chunkX,s.chunkZ,true));
          for (var dx=-1;dx<=3;dx++) for (var dz=-1;dz<=3;dz++)
            world.getBlock(s.x+dx,s.y-3,s.z+dz).set('minecraft:stone');
          var owner=LDTest.relogin(server,LDTest.online(server,{stayInWorld:true,tickConnection:true}));
          var member=LDTest.relogin(server,LDTest.online(server,{stayInWorld:true,tickConnection:true}));
          owner.setGameMode(GT.SURVIVAL);member.setGameMode(GT.SURVIVAL);s.owner=owner;s.member=member;
          [owner,member].forEach(player=>s.keep.push({player:player,connection:player.connection.getConnection(),seen:{},positions:{},received:0,replied:0,acks:0}));
          level(owner,1);level(member,1);
          s.checks['不同UUID普通生存在线且预设开拓']=String(owner.uuid)!==String(member.uuid) &&
            owner instanceof ServerPlayer&&member instanceof ServerPlayer&&!(owner instanceof FakePlayer)&&!(member instanceof FakePlayer) &&
            !Objects.equals(owner.connection.getConnection(),member.connection.getConnection()) &&
            !owner.isCreative()&&!member.isCreative()&&!owner.isSpectator()&&!member.isSpectator() &&
            server.getPlayerList().getPlayers().contains(owner)&&server.getPlayerList().getPlayers().contains(member) &&
            Number(LDLevel.stage(owner))===1&&Number(LDLevel.stage(member))===1;
          var manager=Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager();
          var color=Java.loadClass('dev.ftb.mods.ftblibrary.icon.Color4I').WHITE;
          s.team=manager.createPartyTeam(owner,'P15C'+String(owner.uuid).substring(0,6),'',color);
          s.team.join(owner,member.getGameProfile());
          s.checks['真实FTB队伍同时包含两人']=s.team.isPartyTeam() &&
            s.team.getMembers().contains(owner.getGameProfile().getId()) && s.team.getMembers().contains(member.getGameProfile().getId());
          var support=new Pos(s.x+1,s.y,s.z);
          world.getBlock(support.x,support.y,support.z).set('minecraft:stone');
          world.getBlock(s.x,s.y,s.z).set('minecraft:air');
          owner.setPos(s.x+2.5,s.y,s.z+2.5);putFixture(owner,'create:mechanical_press');
          s.notes['原生放置动作']=String(owner.gameMode.useItemOn(owner,world,owner.getMainHandItem(),Hand.MAIN_HAND,
            new Hit(new Vec(s.x+1,s.y+0.5,s.z+0.5),Dir.WEST,support,false)));
          s.checks['普通生存玩家真实放置压机']=String(world.getBlock(s.x,s.y,s.z).id)==='create:mechanical_press' && owner.getMainHandItem().isEmpty();
          s.press=world.getBlockEntity(s.pressPos);
          if (!s.press) throw Error('压机实体不存在');
          world.getBlock(s.x+1,s.y,s.z).set('minecraft:air');
          world.getBlock(s.x,s.y-1,s.z).set('minecraft:air');
          world.getBlock(s.x,s.y-2,s.z).set('create:depot');
          var facing=String(world.getBlockState(s.pressPos));
          var eastWest=facing.indexOf('facing=east')>=0||facing.indexOf('facing=west')>=0;
          var northSouth=facing.indexOf('facing=north')>=0||facing.indexOf('facing=south')>=0;
          if (!eastWest && !northSouth) throw Error('无法确定实际压机旋转轴 '+facing);
          var motorPos=eastWest?new Pos(s.x+1,s.y,s.z):new Pos(s.x,s.y,s.z+1);
          world.getBlock(motorPos.x,motorPos.y,motorPos.z).set('create:creative_motor',{facing:eastWest?'west':'north'});
          Behaviour.get(world,motorPos,Scroll.TYPE).setValue(64);
          owner.setPos(s.x+0.5,s.y-2,s.z+2.5);
          s.tick=tick;s.active=true;
          s.notes['夹具准备边界']='真实普通玩家和FTB组队，阶位/材料/64 RPM动力/置物台为隔离准备；没有安装测试Predicate或主动start，产物必须由原生tick取得。';
          s.notes['动力布置']={press:facing,motor:[motorPos.x,motorPos.y,motorPos.z],depot:[s.x,s.y-2,s.z]};
        } else if (phase==='first_input') {
          var binding=XHMachineAccess.binding(world.getBlockEntity(s.pressPos));
          s.checks['真实放置持久绑定本人队伍']=binding.getInt('version')===1 && String(binding.getString('kind'))==='team' &&
            String(binding.getUUID('owner'))===String(s.team.getId()) && String(binding.getUUID('placed_by'))===String(s.owner.uuid);
          var pre=snapshot();
          s.checks['首次输入前无铁和产物']=pre.items.iron===0&&pre.items.sheet===0;
          s.checks['原生电机已驱动压机']=pre.speed!==0;
          putFixture(s.owner,'minecraft:iron_ingot');
          s.notes['第一次真实右键']=right(s.owner,s.depotPos);
          var loaded=snapshot();
          s.checks['第一次原生右键铁锭进入置物台']=loaded.held==='minecraft:iron_ingot'&&loaded.heldCount===1&&loaded.items.iron===1&&loaded.items.sheet===0&&s.owner.getMainHandItem().isEmpty();
          level(s.owner,0);level(s.member,1);
          s.checks['本人零阶唯一在线队员开拓且真实权限通过']=Number(LDLevel.stage(s.owner))===0&&Number(LDLevel.stage(s.member))===1&&allowed(s.press);
          s.mode='first_watch';
        } else if (phase==='first_stopped') {
          var stopped=snapshot();s.notes['第一轮中断']={before:s.firstBefore,immediately:s.firstImmediately,ready:s.firstReady||null,after:stopped};
          s.checks['第一轮自然BELT临界失权']=s.mode==='first_paused'&&!!s.firstBefore&&s.firstBefore.mode==='BELT'&&s.firstBefore.runningTicks>=100&&s.firstBefore.runningTicks<120&&s.firstBefore.allowed&&s.firstBefore.ownerStage===0&&s.firstBefore.memberStatus.status==='ONLINE'&&s.firstBefore.memberStatus.stage===1;
          s.checks['全部降阶后暂停且铁锭守恒']=s.mode==='first_paused'&&Number(LDLevel.stage(s.owner))===0&&Number(LDLevel.stage(s.member))===0&&!stopped.allowed&&stopped.running&&stopped.runningTicks===s.firstBefore.runningTicks&&stopped.serverTick-s.firstBefore.serverTick>=20&&stopped.items.iron===1&&stopped.items.sheet===0;
          s.checks['第一轮至少20实际tick已就绪']=!!s.firstReady&&s.firstReady.serverTick-s.firstBefore.serverTick>=20;
          if (!s.checks['第一轮自然BELT临界失权']||!s.checks['全部降阶后暂停且铁锭守恒']||!s.checks['第一轮至少20实际tick已就绪']) throw Error('第一轮实际tick就绪未满足或暂停断言失败');
          level(s.member,1);
          s.checks['仅在线队员恢复后真实权限通过']=Number(LDLevel.stage(s.owner))===0&&Number(LDLevel.stage(s.member))===1&&allowed(s.press);
          s.mode='first_resuming';
        } else if (phase==='first_done') {
          var done=snapshot();s.notes['第一轮自然产出']=done;
          s.checks['队员恢复后自然完成且恰一次']=done.items.iron===0&&done.items.sheet===1&&done.held==='create:iron_sheet'&&done.heldCount===1;
          s.checks['第一轮结束后压机已停止']=!done.running;
          selectEmpty(s.owner);
          s.notes['真实右键取第一铁片']=right(s.owner,s.depotPos);
          var taken=snapshot();
          s.checks['真实取片后置物台腾空且总数守恒']=taken.heldCount===0&&taken.items.iron===0&&taken.items.sheet===1;
          level(s.owner,1);
          s.checks['第二轮输入前仅为准备暂设本人开拓']=Number(LDLevel.stage(s.owner))===1&&Number(LDLevel.stage(s.member))===1;
        } else if (phase==='second_input') {
          var pre2=snapshot();
          s.checks['第二轮投料前恰保留第一片']=pre2.items.iron===0&&pre2.items.sheet===1&&pre2.heldCount===0;
          putFixture(s.owner,'minecraft:iron_ingot');
          s.notes['第二次真实右键']=right(s.owner,s.depotPos);
          var loaded2=snapshot();
          s.checks['第二次真实右键投铁且未产新片']=loaded2.held==='minecraft:iron_ingot'&&loaded2.heldCount===1&&loaded2.items.iron===1&&loaded2.items.sheet===1;
          s.memberUuid=String(s.member.uuid);s.memberProfile=s.member.getGameProfile();
          server.getPlayerList().remove(s.member);level(s.owner,0);
          s.checks['合法队员真实下线仍为共有人']=!server.getPlayerList().getPlayer(s.memberProfile.getId())&&s.team.getMembers().contains(s.memberProfile.getId())&&Number(LDLevel.stage(s.owner))===0;
          s.mode='await_offline';
        } else if (phase==='second_stopped') {
          var paused=snapshot(), status=stageFor(s.memberUuid);
          s.notes['第二轮离线与中断']={offline:s.offlineAtStart,before:s.secondBefore,file:s.fileChange,immediately:s.secondImmediately,ready:s.secondReady||null,after:paused,status:status};
          s.checks['自然周期开始时离线证书维持资格']=!!s.offlineAtStart&&s.offlineAtStart.status==='OFFLINE_VERIFIED'&&s.offlineAtStart.stage===1&&s.offlineAtStart.ownerStage===0&&s.offlineAtStart.allowed;
          s.checks['离线合法期间原生BELT达到临界']=s.mode==='second_paused'&&!!s.secondBefore&&s.secondBefore.mode==='BELT'&&s.secondBefore.runningTicks>=100&&s.secondBefore.runningTicks<120&&s.secondBefore.ownerStage===0&&s.secondBefore.memberStatus.status==='OFFLINE_VERIFIED'&&s.secondBefore.memberStatus.stage===1&&s.secondBefore.allowed;
          s.checks['实际文件变更导致离线凭证失效']=!!s.fileChange&&s.fileChange.before.length===64&&s.fileChange.after.length===64&&s.fileChange.before!==s.fileChange.after&&s.fileChange.readStatus==='READ_OK'&&s.fileChange.stageStatus==='FILE_CHANGED'&&status.status==='FILE_CHANGED';
          s.checks['文件失效后暂停且投入守恒']=s.mode==='second_paused'&&!paused.allowed&&paused.running&&paused.runningTicks===s.secondBefore.runningTicks&&paused.serverTick-s.secondBefore.serverTick>=20&&paused.items.iron===1&&paused.items.sheet===1;
          s.checks['第二轮至少20实际tick已就绪']=!!s.secondReady&&s.secondReady.serverTick-s.secondBefore.serverTick>=20;
          if (!s.checks['自然周期开始时离线证书维持资格']||!s.checks['离线合法期间原生BELT达到临界']||!s.checks['实际文件变更导致离线凭证失效']||!s.checks['文件失效后暂停且投入守恒']||!s.checks['第二轮至少20实际tick已就绪']) throw Error('第二轮实际tick就绪未满足或暂停断言失败');
          level(s.owner,1);
          s.checks['仅在线本人恢复使真实权限通过']=Number(LDLevel.stage(s.owner))===1&&status.status==='FILE_CHANGED'&&!server.getPlayerList().getPlayer(s.memberProfile.getId())&&allowed(s.press);
          s.mode='second_resuming';
        } else if (phase==='finish') {
          var last=snapshot(),finalStatus=stageFor(s.memberUuid);
          s.notes['第二轮自然产出']={snapshot:last,offlineStatus:finalStatus,keep:s.keep.map(k=>({received:k.received,replied:k.replied,acks:k.acks}))};
          s.checks['本人恢复后原生完成且第二次恰一次']=last.items.iron===0&&last.items.sheet===2&&last.held==='create:iron_sheet'&&last.heldCount===1;
          s.checks['离线队员未重登且原凭证仍失效']=finalStatus.status==='FILE_CHANGED'&&!server.getPlayerList().getPlayer(s.memberProfile.getId());
          s.checks['两次加工均结束']=!last.running;
          s.notes['未证']='两轮仅置物台BELT模式，资格/物料/动力为夹具，非自然晋升；真实Java重启、异常断电、皮带/盆/世界模式、多人客户端与长期另证。';
        } else throw Error('未知阶段 '+phase);
      } catch (err) {
        error=String(err);s.errors.push({phase:phase,message:error,stack:String(err.stack)});
      }
      if (s.errors.length && !error) error=JSON.stringify(s.errors);
      if (phase==='finish'||error||Object.keys(s.checks).some(k=>s.checks[k]!==true)) cleanup();
      s.notes['场景异常']=s.errors;
      s.notes['观察器耗时']=s.timings||{};
      s.notes['耗时口径']='单调纳秒；tick_observer仅本场景KJS tick回调，snapshot、amount、allowed_observer与stageFor_observer互相嵌套，不可相加。策略值为本场景主动调用，不等同于兼容模组内全部调用。runner末尾原生TPS环不含KJS尾回调，不能用它排除观察器或生产策略开销。';
      JsonIO.write('kubejs/exported/scenario.json',{checks:s.checks,notes:s.notes,error:error});return 1;
    }))));
