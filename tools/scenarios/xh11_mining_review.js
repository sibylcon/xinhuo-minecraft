// PHASES: setup,wait:3,run,wait:2,finish
// 独立反证：真实服务端生存玩家与原生破坏入口；阶位/物品/方块均由夹具准备。
var XH11MineReview={checks:{},notes:{},events:[],forced:false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s=>s.hasPermission(2)).executes(ctx=>{
      var server=ctx.source.server, world=server.overworld(), phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
      var checks={},notes={},error='',p=XH11MineReview.player;
      var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
      var GT=Java.loadClass('net.minecraft.world.level.GameType'), NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
      var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus'), ES=Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec=Java.loadClass('net.minecraft.world.phys.Vec3'), Dir=Java.loadClass('net.minecraft.core.Direction');
      var BreakEvent=Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent');
      var LeftEvent=Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$LeftClickBlock');
      var Action=Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
      var Priority=Java.loadClass('net.neoforged.bus.api.EventPriority'), Consumer=Java.loadClass('java.util.function.Consumer');
      var bus=Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var Items=Java.loadClass('net.minecraft.world.entity.item.ItemEntity'), Box=Java.loadClass('net.minecraft.world.phys.AABB');
      var origin=world.getSharedSpawnPos(), x=Number(origin.x)+48, y=220, z=Number(origin.z)+48, pos=new Pos(x+1,y,z);
      function stage(n) {
        p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
        p.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(10));
        var civ=new NBT(); civ.putInt('version',LDLevel.cfg.civilization.version); civ.putInt('stage',n); civ.putInt('verified_max',1);
        p.persistentData.put('ld_civilization',civ);
      }
      function itemCount(id) {
        var n=0; for(var i=0;i<36;i++){var s=p.getInventory().getItem(i); if(String(s.id)===id)n+=Number(s.getCount());}
        world.getEntitiesOfClass(Items,new Box(x-3,y-3,z-3,x+5,y+4,z+4)).forEach(en=>{var s=en.getItem();if(String(s.id)===id)n+=Number(s.getCount());});
        return n;
      }
      function direct(label,block,tool,off,grade,drop,permit) {
        stage(grade); p.setItemInHand(Hand.MAIN_HAND,Item.of(tool)); p.setItemInHand(Hand.OFF_HAND,off?Item.of(off):Item.empty);
        world.getBlock(pos.x,pos.y,pos.z).set(block);
        var before=itemCount(drop), damage=Number(p.getMainHandItem().getDamageValue()), start=XH11MineReview.events.length;
        var ret=Boolean(p.gameMode.destroyBlock(pos));
        var after=itemCount(drop), actual=String(world.getBlock(pos.x,pos.y,pos.z).id), held=p.getMainHandItem(), events=XH11MineReview.events.slice(start);
        var row={label:label,expected:permit,returned:ret,block:actual,dropBefore:before,dropAfter:after,main:String(held.id),
          mainDamageBefore:damage,mainDamageAfter:Number(held.getDamageValue()),off:String(p.getOffhandItem().id),stage:Number(LDLevel.stage(p)),events:events};
        checks[label+'方块破坏正确']=ret===permit && (actual==='minecraft:air')===permit;
        checks[label+'工具无损失及耐久语义正确']=String(held.id)===tool && Number(held.getCount())===1 && Number(held.getDamageValue())===damage+(permit?1:0) && (!off || String(p.getOffhandItem().id)===off);
        checks[label+'原生最终事件取消状态']=events.length===1 && events[0].canceled===!permit && events[0].main===tool;
        XH11MineReview.notes[label]=row;
      }
      function useBlock(target) {
        return String(p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,
          new Hit(new Vec(target.x+0.5,target.y+1,target.z+0.5),Dir.UP,target,false)));
      }
      try {
        if(phase==='setup') {
          world.setChunkForced(x>>4,z>>4,true); XH11MineReview.forced=true;
          for(var dx=-1;dx<=2;dx++)for(var dz=-1;dz<=1;dz++)world.getBlock(x+dx,y-1,z+dz).set('minecraft:stone');
          p=LDTest.online(server,{stayInWorld:true,tickConnection:true}); XH11MineReview.player=p;
          p=LDTest.relogin(server,p); XH11MineReview.player=p; p.setGameMode(GT.SURVIVAL);
          p.setPos(x+0.5,y,z+0.5); p.getInventory().clearContent();
          checks['在线生存玩家和隔离区已准备']=String(p.gameMode.getGameModeForPlayer())==='SURVIVAL' && server.getPlayerList().getPlayers().contains(p);
        } else if(phase==='run') {
          var who=String(p.uuid);
          XH11MineReview.observer=new Consumer({accept:function(ev){
            var player=ev.getPlayer(); if(String(player.uuid)!==who)return;
            XH11MineReview.events.push({canceled:Boolean(ev.isCanceled()),main:String(player.getMainHandItem().id),off:String(player.getOffhandItem().id),x:Number(ev.getPos().getX())});
          }});
          bus.addListener(Priority.LOWEST,true,BreakEvent,XH11MineReview.observer);
          XH11MineReview.left=[]; XH11MineReview.leftObserver=new Consumer({accept:function(ev){
            if(String(ev.getEntity().uuid)===who)XH11MineReview.left.push({action:String(ev.getAction()),canceled:Boolean(ev.isCanceled()),main:String(ev.getEntity().getMainHandItem().id)});
          }});
          bus.addListener(Priority.LOWEST,true,LeftEvent,XH11MineReview.leftObserver);
          XH11MineReview.initialDrops={stone:itemCount('minecraft:cobblestone'),deep:itemCount('minecraft:cobbled_deepslate'),wood:itemCount('minecraft:oak_log')};
          direct('低阶钻石斧伐原木','minecraft:oak_log','minecraft:diamond_axe',null,0,'minecraft:oak_log',false);
          direct('低阶钻石镐挖深板岩','minecraft:deepslate','minecraft:diamond_pickaxe',null,0,'minecraft:cobbled_deepslate',false);
          direct('低阶石镐主手副手钻石镐','minecraft:stone','minecraft:stone_pickaxe','minecraft:diamond_pickaxe',0,'minecraft:cobblestone',true);
          direct('低阶钻石镐主手副手石镐','minecraft:stone','minecraft:diamond_pickaxe','minecraft:stone_pickaxe',0,'minecraft:cobblestone',false);
          direct('开拓钻石镐挖深板岩','minecraft:deepslate','minecraft:diamond_pickaxe',null,1,'minecraft:cobbled_deepslate',true);
          direct('降阶后钻石镐重新受限','minecraft:deepslate','minecraft:diamond_pickaxe',null,0,'minecraft:cobbled_deepslate',false);
          direct('恢复后钻石斧可伐原木','minecraft:oak_log','minecraft:diamond_axe',null,1,'minecraft:oak_log',true);
          stage(0); p.doCloseContainer(); p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:diamond_pickaxe'));
          world.getBlock(pos.x,pos.y,pos.z).set('minecraft:chest'); var use=useBlock(pos);
          checks['低阶手持受限镐仍可打开普通箱子']=Number(Menus.containerId(p))>0 && String(p.getMainHandItem().id)==='minecraft:diamond_pickaxe';
          notes['普通箱子右键返回']=use; p.doCloseContainer();
          p.setItemSlot(ES.CHEST,Item.empty); p.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:diamond_chestplate'));
          p.gameMode.useItem(p,world,p.getOffhandItem(),Hand.OFF_HAND);
          checks['低阶副手钻石胸甲拒绝穿戴且无损']=p.getItemBySlot(ES.CHEST).isEmpty() && String(p.getOffhandItem().id)==='minecraft:diamond_chestplate';
          stage(1); p.gameMode.useItem(p,world,p.getOffhandItem(),Hand.OFF_HAND);
          checks['开拓副手钻石胸甲可正常穿戴']=String(p.getItemBySlot(ES.CHEST).id)==='minecraft:diamond_chestplate' && p.getOffhandItem().isEmpty();
          var zombie=world.createEntity('minecraft:zombie'); zombie.setPos(x+2,y,z); zombie.setNoAi(true); zombie.setNoGravity(true); world.addFreshEntity(zombie);
          XH11MineReview.zombie=zombie; p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:diamond_sword')); stage(0); var hp=Number(zombie.health);
          p.attack(zombie); checks['低阶钻石剑攻击仍受限']=Number(zombie.health)===hp;
          stage(1); p.attack(zombie); checks['开拓钻石剑攻击仍允许']=Number(zombie.health)<hp;
          // 低阶实际START须拒绝；已合法开始后失权，ABORT/STOP应回到原生清理并由最终事件兜底。
          p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:diamond_pickaxe')); stage(0);
          world.getBlock(pos.x,pos.y,pos.z).set('minecraft:stone'); XH11MineReview.left=[];
          p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),100);
          var deniedStart=XH11MineReview.left.slice();
          checks['低阶受限镐的原生START被拒']=deniedStart.length===1 && deniedStart[0].action==='START' && deniedStart[0].canceled && String(world.getBlock(pos.x,pos.y,pos.z).id)==='minecraft:stone';
          XH11MineReview.notes['低阶START事件']=deniedStart;
          stage(1);
          world.getBlock(pos.x,pos.y,pos.z).set('minecraft:obsidian'); XH11MineReview.left=[];
          p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),101);
          stage(0); p.gameMode.handleBlockBreakAction(pos,Action.ABORT_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),102);
          var abort=XH11MineReview.left.slice();
          checks['合法起挖后失权允许原生ABORT清理']=abort.length===2 && abort[0].action==='START' && !abort[0].canceled && abort[1].action==='ABORT' && !abort[1].canceled;
          stage(1); world.getBlock(pos.x,pos.y,pos.z).set('minecraft:stone'); XH11MineReview.left=[];
          p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),103);
          stage(0); XH11MineReview.stopEventStart=XH11MineReview.events.length;
          p.gameMode.handleBlockBreakAction(pos,Action.STOP_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),104);
          var stop=XH11MineReview.left.slice();
          checks['合法起挖后失权允许原生STOP并交最终事件']=stop.length===2 && stop[0].action==='START' && !stop[0].canceled && stop[1].action==='STOP' && !stop[1].canceled;
          notes['失权ABORT与STOP事件']={abort:abort,stop:stop}; XH11MineReview.notes['失权ABORT与STOP事件']={abort:abort,stop:stop};
          Object.keys(checks).forEach(k=>XH11MineReview.checks[k]=checks[k]);
          XH11MineReview.notes['边界']='生存玩家原生gameMode.destroyBlock直达最终破坏事件，另直接调用原生START/STOP/ABORT及等待tick；目标/装备/阶位由夹具准备，不等于自然晋升或客户端长按，机器与已穿护甲效果未覆盖。';
          notes['已执行详细结果']=XH11MineReview.notes;
        } else if(phase==='finish') {
          Object.keys(XH11MineReview.checks).forEach(k=>checks[k]=XH11MineReview.checks[k]);
          var Chat=Java.loadClass('net.minecraft.network.protocol.game.ClientboundSystemChatPacket'), Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var messages=[], ch=p.connection.getConnection().channel(), visit=function(packet){
            if(packet instanceof Chat) messages.push(String(packet.content().getString()));
            else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())visit(it.next());}
            else {try{if(Number(packet.readableBytes())>=0)packet.release();}catch(ignored){}}
          };
          for(var i=0;i<5000;i++){var packet=ch.readOutbound();if(packet===null||packet===undefined)break;visit(packet);}
          var base=XH11MineReview.initialDrops, finalDrops={stone:itemCount('minecraft:cobblestone'),deep:itemCount('minecraft:cobbled_deepslate'),wood:itemCount('minecraft:oak_log')};
          checks['隔自然tick三类合法掉落各一且受限操作无额外掉落']=finalDrops.stone===base.stone+1 && finalDrops.deep===base.deep+1 && finalDrops.wood===base.wood+1;
          checks['失权STOP后自然tick未破坏且镐无耐久消耗']=String(world.getBlock(pos.x,pos.y,pos.z).id)==='minecraft:stone' && Number(p.getMainHandItem().getDamageValue())===0;
          checks['失权STOP后的最终事件确实取消']=XH11MineReview.events.slice(XH11MineReview.stopEventStart).some(v=>v.canceled && v.main==='minecraft:diamond_pickaxe');
          XH11MineReview.notes['隔tick掉落基准与结果']={before:base,after:finalDrops};
          XH11MineReview.notes['STOP后最终事件']=XH11MineReview.events.slice(XH11MineReview.stopEventStart);
          checks['限制动作发出文明阶位提示']=messages.some(s=>s.indexOf('需要文明')>=0 && s.indexOf(String(LDLevel.cfg.stage_names[1]))>=0);
          notes=XH11MineReview.notes; notes['拒绝消息']=messages;
        }
      } catch(err){error=String(err);notes['堆栈']=String(err.stack);notes['已完成明细']=XH11MineReview.notes;notes['已观察事件']=XH11MineReview.events;}
      finally {
        if(phase==='finish'||error||Object.keys(checks).some(k=>checks[k]!==true)){
          var problems=[];
          try{if(XH11MineReview.leftObserver)bus.unregister(XH11MineReview.leftObserver);}catch(err){problems.push('注销左键监听:'+String(err));}
          try{if(XH11MineReview.observer)bus.unregister(XH11MineReview.observer);}catch(err){problems.push('注销监听:'+String(err));}
          try{if(XH11MineReview.zombie)XH11MineReview.zombie.discard();}catch(err){problems.push('移除怪物:'+String(err));}
          try{if(p)p.doCloseContainer();}catch(err){problems.push('关闭菜单:'+String(err));}
          try{var c=LDTest.cleanup(server);if(c.length)problems.push('玩家:'+String(c));}catch(err){problems.push('清理玩家:'+String(err));}
          try{world.getBlock(pos.x,pos.y,pos.z).set('minecraft:air');for(var cx=-1;cx<=2;cx++)for(var cz=-1;cz<=1;cz++)world.getBlock(x+cx,y-1,z+cz).set('minecraft:air');if(XH11MineReview.forced)world.setChunkForced(x>>4,z>>4,false);}catch(err){problems.push('清理场地:'+String(err));}
          if(problems.length){checks['清理无异常']=false;notes['清理异常']=problems;}
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
