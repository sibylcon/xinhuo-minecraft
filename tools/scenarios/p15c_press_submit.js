// PHASES: setup,wait:3,inputs,wait:8,stopped,wait:8,resumed,wait:2,belt120,wait:8,belt120stopped,wait:8,finish
// 隔离机械能力探针：predicate和阶位为夹具准备，不是身份账本或自然晋升。
var P15Submit = { policy: {}, secondary: {}, work: [], snapshots: {}, error: '', active: false };
var P15PressAccess = Java.loadClass('cn.xinhuo.compat.PressAccess');
var P15Predicate = Java.loadClass('java.util.function.Predicate');
var P15Pos = Java.loadClass('net.minecraft.core.BlockPos');
var P15TestPredicate = new P15Predicate({test: function(be) {
  var pos=be.getBlockPos(),key=String(pos.x)+','+String(pos.y)+','+String(pos.z);
  if(P15Submit.round120 && key===P15Submit.beltKey && !P15Submit.cut120) {
    var b=be.getPressingBehaviour();
    if(b && b.running && Number(b.runningTicks)===120){P15Submit.cut120=true;P15Submit.policy[key]=false;P15Submit.cut120Tick=Number(b.runningTicks);}
  }
  return P15Submit.policy[key] === true || P15Submit.secondary[key] === true;
}});
ServerEvents.tick(e => {
  if (!P15Submit.active || P15Submit.error) return;
  try {
    P15Submit.work.forEach(row => {
      if (row.stopped) return;
      var world=e.server.overworld(), be=world.getBlockEntity(new P15Pos(row.x,row.y,row.z));
      if (!be) return;
      var b=be.getPressingBehaviour(), ticks=Number(b.runningTicks);
      if (b.running && ticks>=100 && ticks<120 && Number(be.getSpeed())!==0) {
        row.before=ticks;row.stopTick=Number(e.server.tickCount);P15Submit.policy[row.key]=false;row.stopped=true;
      }
    });
  } catch(err) { P15Submit.error=String(err); }
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s=>s.hasPermission(2)).executes(ctx=>{
      var server=ctx.source.server,world=server.overworld(),s=P15Submit;
      var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),checks={},notes={},error='';
      var EntityItem=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
      var AABB=Java.loadClass('net.minecraft.world.phys.AABB');
      var Stack=Java.loadClass('com.simibubi.create.content.kinetics.belt.transport.TransportedItemStack');
      var List=Java.loadClass('java.util.ArrayList');
      var Behaviour=Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour');
      var Scroll=Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');
      var Hand=Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir=Java.loadClass('net.minecraft.core.Direction');
      var GT=Java.loadClass('net.minecraft.world.level.GameType');
      var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
      function key(x,y,z){return String(x)+','+String(y)+','+String(z);}
      function inputId(row){return row.name==='盆'?'minecraft:iron_ingot':'minecraft:iron_ingot';}
      function outputId(row){return row.name==='盆'?'minecraft:iron_block':'create:iron_sheet';}
      function count(row) {
        var counts={input:0,output:0,other:[]};
        var add=function(item){if(!item||item.isEmpty())return;var id=String(item.id),n=Number(item.getCount());if(id===inputId(row))counts.input+=n;else if(id===outputId(row))counts.output+=n;else counts.other.push(id+':'+n);};
        if(row.name==='盆'){
          var basin=world.getBlockEntity(new P15Pos(row.x,row.y-2,row.z));
          [basin.getInputInventory(),basin.getOutputInventory()].forEach(inv=>{for(var i=0;i<inv.getSlots();i++)add(inv.getStackInSlot(i));});
        }
        if(row.name==='皮带'){
          var segment=world.getBlockEntity(new P15Pos(row.x,row.y-2,row.z-2));
          var ctrl=segment&&segment.getControllerBE(),inv=ctrl&&ctrl.getInventory();
          if(inv){var list=inv.getTransportedItems();for(var j=0;j<list.size();j++)add(list.get(j).stack);}
        }
        var box=new AABB(row.x-3,row.y-3,row.z-4,row.x+4,row.y+2,row.z+5),entities=world.getEntitiesOfClass(EntityItem,box);
        for(var k=0;k<entities.size();k++)add(entities.get(k).getItem());
        return counts;
      }
      function placePress(p,row){
        var support=new P15Pos(row.x+1,row.y,row.z);world.getBlock(row.x+1,row.y,row.z).set('minecraft:stone');
        world.getBlock(row.x+2,row.y-1,row.z+2).set('minecraft:stone');
        p.setPos(row.x+2.5,row.y,row.z+2.5);p.setItemInHand(Hand.MAIN_HAND,Item.of('create:mechanical_press'));
        var action=p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,
          new Hit(new Vec(row.x+1,row.y+0.5,row.z+0.5),Dir.WEST,support,false));
        var valid=String(world.getBlock(row.x,row.y,row.z).id)==='create:mechanical_press'&&p.getMainHandItem().isEmpty();
        row.place=String(action);world.getBlock(row.x+1,row.y,row.z).set('minecraft:air');
        if(valid)world.getBlock(row.x,row.y,row.z).set('create:mechanical_press',{facing:'east'});
        return valid;
      }
      function motor(x,y,z){world.getBlock(x,y,z).set('create:creative_motor',{facing:'west'});Behaviour.get(world,new P15Pos(x,y,z),Scroll.TYPE).setValue(64);}
      try {
        if(phase==='setup'){
          P15PressAccess.install(P15TestPredicate);
          var spawn=world.getSharedSpawnPos(),base=(spawn.x>>4)*16+4,z=(spawn.z>>4)*16+4,y=222;
          s.work=[{name:'世界',x:base,y:y,z:z,expected:1},{name:'盆',x:base+16,y:y,z:z,expected:9},{name:'皮带',x:base+32,y:y,z:z,expected:1}];
          s.work.forEach(row=>{row.key=key(row.x,row.y,row.z);s.policy[row.key]=false;});
          var p=LDTest.online(server,{stayInWorld:true,tickConnection:true});p=LDTest.relogin(server,p);s.player=p;p.setGameMode(GT.SURVIVAL);
          s.keep={active:true,seen:{},positions:{}};
          s.scan=function(){var current=s.player,h=s.keep,KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket'),KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
            var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket'),PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket'),Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket'),latest=null;
            var read=function(packet){if(packet instanceof KO){var id=String(packet.getId());if(!h.seen[id]){h.seen[id]=true;current.connection.handleKeepAlive(new KI(packet.getId()));}}else if(packet instanceof PO)latest=Number(packet.getId());else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())read(it.next());}};
            var it=current.connection.getConnection().channel().outboundMessages().iterator();while(it.hasNext())read(it.next());if(latest!==null&&!h.positions[String(latest)]){h.positions[String(latest)]=true;current.connection.handleAcceptTeleportPacket(new PI(latest));}
          };
          s.pulse=function(){if(!s.keep.active)return;try{s.scan();server.scheduleInTicks(20,s.pulse);}catch(err){s.error=String(err);s.keep.active=false;}};server.scheduleInTicks(20,s.pulse);
          p.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(10));p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
          var civ=new NBT();civ.putInt('version',LDLevel.cfg.civilization.version);civ.putInt('stage',1);civ.putInt('verified_max',1);p.persistentData.put('ld_civilization',civ);
          s.work.forEach(row=>{checks[row.name+'玩家真实放置压机']=placePress(p,row);motor(row.x+1,row.y,row.z);});
          var w=s.work[0],bas=s.work[1],belt=s.work[2];
          world.getBlock(w.x,w.y-2,w.z).set('minecraft:stone');
          world.getBlock(bas.x,bas.y-2,bas.z).set('create:basin');
          world.getBlock(belt.x,belt.y-2,belt.z-2).set('create:shaft',{axis:'x'});
          world.getBlock(belt.x,belt.y-2,belt.z+2).set('create:shaft',{axis:'x'});
          var Connector=Java.loadClass('com.simibubi.create.content.kinetics.belt.item.BeltConnectorItem');
          Connector.createBelts(world,new P15Pos(belt.x,belt.y-2,belt.z-2),new P15Pos(belt.x,belt.y-2,belt.z+2));
          motor(belt.x+1,belt.y-2,belt.z-2);
          world.getBlock(belt.x,belt.y-2,belt.z-3).set('minecraft:stone');world.getBlock(belt.x,belt.y-2,belt.z+3).set('minecraft:stone');
          notes['准备边界']='玩家的有效阶与全部物料为夹具准备；压机由生存角色实际useItemOn放置，电机/盆/皮带为隔离布置；Predicate仅测试通道，不是实际授权账本。';
        } else if(phase==='inputs'){
          s.step='新建世界输入';var w=s.work[0],bas=s.work[1],belt=s.work[2];
          var item=new EntityItem(world,w.x+0.5,w.y-0.75,w.z+0.5,Item.of('minecraft:iron_ingot'));world.addFreshEntity(item);
          var wp=world.getBlockEntity(new P15Pos(w.x,w.y,w.z));
          s.step='世界模拟与提交';checks['失权世界模拟匹配且实际提交被拒']=wp.tryProcessInWorld(item,true)&&!wp.tryProcessInWorld(item,false)&&String(item.getItem().id)==='minecraft:iron_ingot'&&Number(item.getItem().getCount())===1;
          // 复制的隔离方块实体仅用于版本反证，不替换世界内原压机。
          s.step='复制未知版本NBT';var saved=wp.saveWithFullMetadata(world.registryAccess()),badState=new NBT();badState.putInt('version',999);badState.putString('marker','unchanged');saved.put('XinhuoPressGate',badState);
          var BlockEntity=Java.loadClass('net.minecraft.world.level.block.entity.BlockEntity'),wpos=new P15Pos(w.x,w.y,w.z);
          s.step='重建未知版本实体';var copy=BlockEntity.loadStatic(wpos,world.getBlockState(wpos),saved,world.registryAccess());copy.setLevel(world);
          s.step='保存未知版本前值';var beforeBad=String(copy.saveWithFullMetadata(world.registryAccess()).get('XinhuoPressGate'));
          s.step='未知版本拒绝';s.policy[w.key]=true;var badDenied=!copy.tryProcessInWorld(item,false);s.policy[w.key]=false;
          var afterBad=String(copy.saveWithFullMetadata(world.registryAccess()).get('XinhuoPressGate'));
          checks['未知周期存档原样保留并拒绝提交']=badDenied&&beforeBad===afterBad&&beforeBad.indexOf('999')>=0&&String(item.getItem().id)==='minecraft:iron_ingot';
          s.step='盆输入';var basin=world.getBlockEntity(new P15Pos(bas.x,bas.y-2,bas.z));basin.getInputInventory().insertItem(0,Item.of('minecraft:iron_ingot',9),false);
          var bp=world.getBlockEntity(new P15Pos(bas.x,bas.y,bas.z));checks['失权盆模拟标志也不能提交']=!bp.tryProcessInBasin(true)&&count(bas).input===9&&count(bas).output===0;
          s.step='皮带输入';var segment=world.getBlockEntity(new P15Pos(belt.x,belt.y-2,belt.z-2)),controller=segment&&segment.getControllerBE();
          if(!controller||!controller.getInventory())throw '皮带控制器未初始化';
          var move=Number(controller.getDirectionAwareBeltMovementSpeed());if(move===0)throw '皮带未获得动力';
          var transported=new Stack(Item.of('minecraft:iron_ingot'));transported.beltPosition=move>0?0.55:Number(controller.beltLength)-0.55;
          var pp=world.getBlockEntity(new P15Pos(belt.x,belt.y,belt.z)),out=new List();
          checks['失权皮带模拟匹配且实际提交被拒']=pp.tryProcessOnBelt(transported,null,true)&&!pp.tryProcessOnBelt(transported,out,false)&&Number(transported.stack.getCount())===1&&out.isEmpty();
          controller.getInventory().addItem(transported);
          s.work.forEach(row=>{s.policy[row.key]=true;});s.active=true;
          notes['皮带实际准备']={controller:String(controller.getBlockPos()),length:Number(controller.beltLength),movement:move};
        } else if(phase==='stopped'){
          s.active=false;
          s.work.forEach(row=>{
            var be=world.getBlockEntity(new P15Pos(row.x,row.y,row.z)),b=be.getPressingBehaviour(),now=count(row);
            checks[row.name+'临界失权已触发']=!!row.stopped&&row.before>=100&&row.before<120&&Number(be.getSpeed())!==0;
            checks[row.name+'失权不耗料不产物']=!!row.stopped&&now.input===row.expected&&now.output===0&&b.running&&Number(b.runningTicks)===row.before;
            notes[row.name+'失权快照']={before:row.before,stopTick:row.stopTick,after:Number(b.runningTicks),speed:Number(be.getSpeed()),contents:now};
          });
          s.work.forEach(row=>{if(row.name==='盆')s.secondary[row.key]=true;else s.policy[row.key]=true;});
          notes['资格边界']='盆恢复由测试Predicate第二个布尔值允许，其他工位由第一个允许；它不是实际成员、账号或持久共有人权限。';
        } else if(phase==='resumed'){
          s.work.forEach(row=>{
            var now=count(row);checks[row.name+'恢复自然加工且恰一次']=now.input===0&&now.output===1;
            if(row.name==='盆')checks['模拟第二布尔许可时盆完成']=s.policy[row.key]===false&&s.secondary[row.key]===true&&now.input===0&&now.output===1;
            notes[row.name+'恢复快照']=now;
          });
        } else if(phase==='belt120'){
          var row=s.work[2],segment=world.getBlockEntity(new P15Pos(row.x,row.y-2,row.z-2)),ctrl=segment.getControllerBE(),inv=ctrl.getInventory();
          inv.getTransportedItems().clear();ctrl.setChanged();
          var es=world.getEntitiesOfClass(EntityItem,new AABB(row.x-3,row.y-3,row.z-4,row.x+4,row.y+2,row.z+5));
          for(var i=0;i<es.size();i++)es.get(i).discard();
          var speed=Number(ctrl.getDirectionAwareBeltMovementSpeed()),next=new Stack(Item.of('minecraft:iron_ingot'));
          if(speed===0)throw '120反证皮带零速';
          next.beltPosition=speed>0?0.55:Number(ctrl.beltLength)-0.55;inv.addItem(next);
          s.beltKey=row.key;s.cut120=false;s.round120=true;s.policy[row.key]=true;
          checks['120反证重新投料']=true;
        } else if(phase==='belt120stopped'){
          var row=s.work[2],be=world.getBlockEntity(new P15Pos(row.x,row.y,row.z)),b=be.getPressingBehaviour(),now=count(row),tag=be.saveWithFullMetadata(world.registryAccess()).getCompound('XinhuoPressGate');
          checks['皮带恰在120失权且原料保留']=!!s.cut120&&Number(s.cut120Tick)===120&&Number(b.runningTicks)===120&&now.input===1&&now.output===0;
          checks['120暂停标记已写入']=tag.getBoolean('paused')&&!tag.getBoolean('submitted');
          notes['皮带120暂停']={trigger:s.cut120Tick,running:Number(b.runningTicks),tag:String(tag),contents:now};
          s.round120=false;s.policy[row.key]=true;
        } else if(phase==='finish'){
          var row=s.work[2],be=world.getBlockEntity(new P15Pos(row.x,row.y,row.z)),now=count(row),tag=be.saveWithFullMetadata(world.registryAccess()).getCompound('XinhuoPressGate');
          checks['120恢复恰消费并产一次']=now.input===0&&now.output===1;
          checks['120周期标记自然清除']=!tag.getBoolean('paused')&&!tag.getBoolean('submitted');
          notes['120恢复快照']={contents:now,tag:String(tag),running:Number(be.getPressingBehaviour().runningTicks)};
          notes['未证']='仅验证准备的Predicate机械门与自然tick，未接真实身份/离线账本或合法共有人；未覆盖真实重启、异常断电、载体移走及所有tick顺序。';
        } else throw '未知阶段 '+phase;
      }catch(err){error=String(err);notes['失败步骤']=String(s.step);notes['异常栈']=String(err.stack);console.error('[P15c场景] '+phase+' '+String(s.step)+' '+error+' '+String(err.stack));}
      finally {
        if(phase==='finish'||error||Object.keys(checks).some(k=>checks[k]!==true)){
          s.active=false;if(s.keep)s.keep.active=false;
          if(typeof XHMachineAccess!=='undefined' && XHMachineAccess && XHMachineAccess.allowed) P15PressAccess.install(new P15Predicate({test:function(be){return XHMachineAccess.allowed(be);}}));
          else {P15PressAccess.install(null);checks['恢复生产权限回调']=false;notes['恢复异常']='生产权限接口未加载，已拒绝后续加工。';}
          try{LDTest.cleanup(server);}catch(cleanup){notes['清理异常']=String(cleanup);checks['清理成功']=false;}
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error||s.error});return 1;
    })
)));
