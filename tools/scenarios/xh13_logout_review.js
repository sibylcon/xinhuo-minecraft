// PHASES: setup,wait:3,cut,wait:2,after,wait:2,respawn,wait:2,repeat_prepare,wait:2,boss_prepare,wait:2,boss,wait:2,finish
// Sol异模型独立复跑，保留原断言并补重生分量明细；共享夹具按原生监听器切换引用。
// 真实服务端生存玩家 START 收割成熟作物 / 攻击首领；接近门槛的历史数值、作物与首领为夹具。
var XH13Logout={checks:{},notes:{},forced:false,trace:[]};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(src=>src.hasPermission(2)).executes(ctx=>{
    var s=XH13Logout, checks=s.checks, notes=s.notes, server=ctx.source.server, world=server.overworld();
    var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))), p=s.player, error='';
    var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
    var GT=Java.loadClass('net.minecraft.world.level.GameType'), Action=Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
    var Dir=Java.loadClass('net.minecraft.core.Direction'), Objects=Java.loadClass('java.util.Objects');
    var IO=Java.loadClass('net.minecraft.nbt.NbtIo'), Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    function identical(first, second) {
      var references = new (Java.loadClass('java.util.IdentityHashMap'))();
      references.put(first, true);
      return references.containsKey(second);
    }
    function balance(who){return Number(LDShop.balance(LDShop.snapshot(who)));}
    function xp(who){return Number(LDSkills.experience('farming').getTotal(who));}
    function claimed(who){return Number(who.persistentData.getCompound('liandong_col_claimed').getInt('wheat'));}
    function harvested(who){return Number(who.persistentData.getCompound('liandong_col_harvest').getInt('wheat'));}
    function personal(who){return String(who.persistentData);}
    function disk(who){
      var path=String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+who.uuid+'.dat';
      return String(IO.readCompressed(path,Acc.unlimitedHeap()));
    }
    function prepare(who,n){
      var data=who.persistentData.getCompound('liandong_col_harvest');data.putInt('wheat',n);who.persistentData.put('liandong_col_harvest',data);
    }
    function harvest(who){
      var pos=s.pos;world.getBlock(pos.x,pos.y-1,pos.z).set('minecraft:farmland');
      world.getBlock(pos.x,pos.y,pos.z).set('minecraft:wheat',{age:'7'});
      who.setItemInHand(Hand.MAIN_HAND,Item.empty);
      who.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),1);
      return String(world.getBlock(pos.x,pos.y,pos.z).id)==='minecraft:air';
    }
    try{
      if(phase==='setup'){
        var spawn=world.getSharedSpawnPos(),x=Number(spawn.x)+64,z=Number(spawn.z)+64,y=220;
        s.pos=new Pos(x,y,z);s.cx=x>>4;s.cz=z>>4;world.setChunkForced(s.cx,s.cz,true);s.forced=true;
        for(var dx=-1;dx<=2;dx++)for(var dz=-1;dz<=2;dz++)world.getBlock(x+dx,y-1,z+dz).set('minecraft:stone');
        p=LDTest.online(server,{stayInWorld:true,tickConnection:true}); p=LDTest.relogin(server,p);
        p.setGameMode(GT.SURVIVAL);p.setPos(x+0.5,y,z+2.5);p.getInventory().clearContent();s.player=p;
        checks['在线生存玩家与场地就绪']=server.getPlayerList().getPlayers().contains(p)&&String(p.gameMode.getGameModeForPlayer())==='SURVIVAL'&&!p.isCreative()&&!p.isSpectator();
        // 旧夹具是真实 ServerPlayer 借空连接，不在在线列表；同步检查入口仍须可用。
        var isolated=LDTest.player(server,'LDXH13Sync');isolated.setGameMode(GT.SURVIVAL);isolated.initInventoryMenu();LDLevel.refresh(isolated);
        var deposit=isolated.persistentData.getCompound('liandong_col_deposit');deposit.putInt('source_gem',16);isolated.persistentData.put('liandong_col_deposit',deposit);
        var priorMoney=balance(isolated),priorXp=Number(LDSkills.experience('sorcery').getTotal(isolated));LDCollections.check(isolated);
        checks['未登记原生玩家同步收藏入口仍可用']=!server.getPlayerList().getPlayers().contains(isolated)&&isolated.persistentData.getCompound('liandong_col_claimed').getInt('source_gem')===1&&balance(isolated)===priorMoney+5&&Number(LDSkills.experience('sorcery').getTotal(isolated))===priorXp+10;
      }else if(phase==='cut'){
        prepare(p,49);var origXp=xp(p), origMoney=balance(p);
        checks['首档准备未领且种植计数49']=claimed(p)===0&&harvested(p)===49;
        var tick=Number(server.tickCount), broken=harvest(p);
        checks['真实START收割成熟小麦并达到50']=broken&&harvested(p)===50&&claimed(p)===0;
        var harvestedXp=xp(p),harvestedMoney=balance(p);
        checks['成熟麦真实采集即时增加3农耕经验']=harvestedXp===origXp+3;
        var old=p;p=LDTest.relogin(server,old);s.player=p;s.oldLogout=old;
        s.logoutOldNbt=personal(old);s.logoutOldMoney=balance(old);s.logoutDisk=disk(old);s.logoutMoney=balance(p);s.logoutXp=xp(p);
        checks['真实收割同tick退出并重登入服']=Number(server.tickCount)===tick&&server.getPlayerList().getPlayers().contains(p)&&!identical(old,p)&&harvested(p)===50;
        checks['重登后领取仍在等待tick']=claimed(p)===0&&s.logoutMoney===harvestedMoney&&s.logoutXp===harvestedXp;
        notes['首档动作前后']={moneyBefore:origMoney,moneyAfterHarvest:harvestedMoney,moneyAfterRelog:s.logoutMoney,xpBefore:origXp,xpAfterHarvest:harvestedXp,xpAfterRelog:s.logoutXp,claimedAfterRelog:claimed(p)};
        notes['首档夹具']='预设成熟作物计数49、随后真实 START 收割；未模拟49次自然收成。';
      }else if(phase==='after'){
        checks['当前玩家首档只收5铜及10农耕经验']=claimed(p)===1&&balance(p)===s.logoutMoney+5&&xp(p)===s.logoutXp+10;
        checks['旧退出对象未被延迟回调修改']=personal(s.oldLogout)===s.logoutOldNbt&&balance(s.oldLogout)===s.logoutOldMoney;
        checks['退出时真实玩家文件未被影子回调覆写']=disk(s.oldLogout)===s.logoutDisk;
        s.onceMoney=balance(p);s.onceXp=xp(p);LDCollections.later(p);LDCollections.later(p);
      }else if(phase==='respawn'){
        checks['重复排队不重复发放首档']=claimed(p)===1&&balance(p)===s.onceMoney&&xp(p)===s.onceXp;
        prepare(p,249);var tick2=Number(server.tickCount), broken2=harvest(p), old2=p;
        checks['第二档真实START收割达到250']=broken2&&harvested(p)===250&&claimed(p)===1;
        s.beforeRespawn={tick:Number(server.tickCount),playerTick:Number(old2.tickCount),harvested:harvested(old2),claimed:claimed(old2),data:personal(old2),dim:String(old2.serverLevel().dimension)};
        old2.setHealth(0);old2.die(world.damageSources().genericKill());
        p=LDTest.respawn(server,old2);s.player=p;p.setGameMode(GT.SURVIVAL);p.setPos(s.pos.x+0.5,s.pos.y,s.pos.z+2.5);
        s.oldRespawn=old2;s.respawnOldNbt=personal(old2);s.respawnOldMoney=balance(old2);
        s.respawnMoney=balance(p);s.respawnXp=xp(p);
        s.respawnDataShared=identical(p.persistentData,old2.persistentData);
        s.respawnTrace=[];s.originalRespawnRefresh=LDLevel.refresh;
        LDLevel.refresh=function(who){s.respawnTrace.push({old:identical(who,s.oldRespawn),current:identical(who,s.player),tick:Number(server.tickCount)});return s.originalRespawnRefresh(who);};
        s.respawnTick=Number(p.tickCount);s.oldRespawnTick=Number(old2.tickCount);
        notes['重生分量']={before:s.beforeRespawn,after:{tick:Number(server.tickCount),playerTick:Number(p.tickCount),sameObject:identical(old2,p),online:server.getPlayerList().getPlayers().contains(p),listenerCurrent:identical(p.connection.player,p),harvested:harvested(p),claimed:claimed(p),data:personal(p),dim:String(p.serverLevel().dimension)}};
        checks['收割同tick真实重生替换玩家']=Number(server.tickCount)===tick2&&!identical(old2,p)&&server.getPlayerList().getPlayers().contains(p)&&harvested(p)===250;
        notes['第二档夹具']='预设累计249后真实 START 收割；死亡由测试伤害准备，不模拟正常战斗致死。';
      }else if(phase==='repeat_prepare'){
        checks['重生连接推进新玩家且旧玩家不再tick']=identical(p.connection.player,p)&&Number(p.tickCount)>s.respawnTick&&Number(s.oldRespawn.tickCount)===s.oldRespawnTick;
        notes['重生等待后']={tick:Number(server.tickCount),playerTick:Number(p.tickCount),oldPlayerTick:Number(s.oldRespawn.tickCount),harvested:harvested(p),claimed:claimed(p),money:balance(p),xp:xp(p),dim:String(p.serverLevel().dimension)};
        checks['重生后当前玩家补领二档']=claimed(p)===2&&balance(p)===s.respawnMoney+15&&xp(p)===s.respawnXp+30;
        checks['重生回调仅用新实体且旧背包不发钱']=s.respawnTrace.some(v=>v.current)&&!s.respawnTrace.some(v=>v.old)&&balance(s.oldRespawn)===s.respawnOldMoney;
        notes['重生共享NBT与真实目标']={sharedRawData:s.respawnDataShared,trace:s.respawnTrace,oldMoneyBefore:s.respawnOldMoney,oldMoneyAfter:balance(s.oldRespawn),oldDataBefore:s.respawnOldNbt,oldDataAfter:personal(s.oldRespawn)};
        LDLevel.refresh=s.originalRespawnRefresh;
        s.afterRespawnMoney=balance(p);s.afterRespawnXp=xp(p);s.repeatStartTick=Number(server.tickCount);
        notes['二档重复检查基线']={tick:s.repeatStartTick,claimed:claimed(p),money:s.afterRespawnMoney,farmingXp:s.afterRespawnXp};
        LDCollections.later(p);LDCollections.later(p);
      }else if(phase==='boss_prepare'){
        notes['二档重复检查结果']={tick:Number(server.tickCount),elapsedTicks:Number(server.tickCount)-s.repeatStartTick,claimed:claimed(p),money:balance(p),farmingXp:xp(p)};
        checks['二档重复检查已跨tick']=Number(server.tickCount)>s.repeatStartTick;
        checks['二档重复检查不重复发放']=claimed(p)===2&&balance(p)===s.afterRespawnMoney&&xp(p)===s.afterRespawnXp;
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world,s.pos.x+0.5,s.pos.y,s.pos.z+2.5,0,0);
        if(p.isChangingDimension())p.hasChangedDimension();
      }else if(phase==='boss'){
        checks['首领攻击在同一主世界且近距']=String(p.serverLevel().dimension)==='minecraft:overworld'&&Math.abs(Number(p.getX())-(s.pos.x+0.5))<0.2&&Math.abs(Number(p.getY())-s.pos.y)<0.2&&Math.abs(Number(p.getZ())-(s.pos.z+2.5))<0.2;
        var b=world.createEntity('minecraft:elder_guardian');b.setPos(s.pos.x+1.5,s.pos.y,s.pos.z+1.5);b.setNoAi(true);b.setSilent(true);world.addFreshEntity(b);b.setHealth(1);s.boss=b;
        var inv=p.getInventory(),emptySlot=-1,hotbarBefore=[],preserved=[];
        var Stack=Java.loadClass('net.minecraft.world.item.ItemStack'),moneyBefore=balance(p),selectedBefore=Number(inv.selected);
        for(var slot=0;slot<36;slot++){var item=inv.getItem(slot);preserved.push(item.copy());if(slot<9){hotbarBefore.push({slot:slot,id:String(item.id),count:Number(item.getCount())});if(emptySlot<0&&item.isEmpty())emptySlot=slot;}}
        if(emptySlot<0)throw Error('首领武器准备失败：热栏没有空槽，拒绝覆盖现有物品');
        inv.selected=emptySlot;p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:stone_sword'));
        var hotbarAfter=[];for(var k=0;k<9;k++){var now=inv.getItem(k);hotbarAfter.push({slot:k,id:String(now.id),count:Number(now.getCount())});}
        var intact=true;for(var j=0;j<36;j++)if(j!==emptySlot&&!Stack.matches(preserved[j],inv.getItem(j)))intact=false;
        checks['首领武器占用真实空热栏且钱包物品无损']=preserved[emptySlot].isEmpty()&&Number(inv.selected)===emptySlot&&String(p.getMainHandItem().id)==='minecraft:stone_sword'&&balance(p)===moneyBefore&&intact;
        notes['首领武器准备前后']={selectedBefore:selectedBefore,selectedAfter:Number(inv.selected),emptySlot:emptySlot,moneyBefore:moneyBefore,moneyAfter:balance(p),hotbarBefore:hotbarBefore,hotbarAfter:hotbarAfter,otherSlotsUnchanged:intact};
        var oldBoss=p; s.bossOld=oldBoss;s.originalRefresh=LDLevel.refresh;
        LDLevel.refresh=function(who){s.trace.push({old:identical(who,oldBoss),current:identical(who,s.player),tick:Number(server.tickCount)});return s.originalRefresh(who);};
        var before=Number(LDLevel.xp(p)),tick3=Number(server.tickCount);p.attack(b);
        checks['生存玩家真实攻击击败首领']=b.isDeadOrDying();
        p=LDTest.relogin(server,oldBoss);s.player=p;s.bossOldNbt=personal(oldBoss);s.bossDisk=disk(oldBoss);
        s.bossTraceStart=s.trace.length;s.bossBefore=before;
        checks['击杀同tick退出重登入服']=Number(server.tickCount)===tick3&&!identical(p,oldBoss)&&server.getPlayerList().getPlayers().contains(p);
        notes['首领夹具']='远古守卫者由隔离世界生成并设为1生命，击杀使用实际生存玩家攻击。';
      }else if(phase==='finish'){
        var Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
        checks['首领延迟回调绑定重登玩家']=s.trace.slice(s.bossTraceStart).some(v=>v.current)&&!s.trace.slice(s.bossTraceStart).some(v=>v.old);
        checks['首领真实统计与成长有效']=Number(p.getStats().getKilled(Reg.ENTITY_TYPE.get(RL.parse('minecraft:elder_guardian'))))>=1&&Number(LDLevel.xp(p))>=s.bossBefore+80;
        checks['首领旧对象与磁盘不被回调改写']=personal(s.bossOld)===s.bossOldNbt&&disk(s.bossOld)===s.bossDisk;
        notes['首领刷新观测']=s.trace;notes['证据边界']='真实动作均为隔离夹具；未测自然路线、真人网络、断电或完整机器鉴权。';
      }else throw Error('未知阶段 '+phase);
    }catch(err){error=String(err);notes[phase+'异常']={message:error,stack:String(err.stack)};}
    if(phase==='finish'||error){
      if(s.originalRefresh)LDLevel.refresh=s.originalRefresh;
      else if(s.originalRespawnRefresh)LDLevel.refresh=s.originalRespawnRefresh;
      var cleanup=[];
      try{if(s.boss&&!s.boss.isRemoved())s.boss.discard();}catch(err){cleanup.push('首领:'+String(err));}
      try{var result=LDTest.cleanup(server);if(result.length)cleanup.push('玩家:'+String(result));}catch(err){cleanup.push('玩家:'+String(err));}
      try{if(s.forced)world.setChunkForced(s.cx,s.cz,false);}catch(err){cleanup.push('区块:'+String(err));}
      if(cleanup.length){checks['清理无异常']=false;notes['清理异常']=cleanup;}
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
  }))));
