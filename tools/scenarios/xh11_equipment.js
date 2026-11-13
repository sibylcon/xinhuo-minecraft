// PHASES: setup,wait:1,ready,wait:25,low,wait:2,full,wait:2,held,wait:1,relogin,wait:2,release,wait:2,cloneprep,wait:2,clonehold,wait:2,clonecheck,wait:1,finish
// 资格和物品为测试准备；穿戴使用服务端真实槽点击，满包后真实重登并测一次归还。
var XH11Armor = {checks:{}, notes:{}, forced:false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s=>s.hasPermission(2)).executes(ctx=>{
      var server=ctx.source.server, world=server.overworld();
      var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))), p=XH11Armor.player;
      var checks={}, notes={}, error='';
      var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Slot=Java.loadClass('net.minecraft.world.entity.EquipmentSlot'), Attr=Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
      var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
      var Effects=Java.loadClass('net.minecraft.world.effect.MobEffects');
      var EH=Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
      var Mutable=Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
      var Registries=Java.loadClass('net.minecraft.core.registries.Registries');
      var Key=Java.loadClass('net.minecraft.resources.ResourceKey'), RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
      var sp=world.getSharedSpawnPos(), x=sp.x+32, y=220, z=sp.z+32;
      function holder() { return server.registryAccess().registryOrThrow(Registries.ENCHANTMENT).getHolderOrThrow(Key.create(Registries.ENCHANTMENT,RL.parse('minecraft:protection'))); }
      function stage(n) {
        p.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(10));
        p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
        var civ=new NBT(); civ.putInt('version',LDLevel.cfg.civilization.version); civ.putInt('stage',n); civ.putInt('verified_max',1);
        p.persistentData.put('ld_civilization',civ);
      }
      function makeChest(enchant) {
        var stack=Item.of('minecraft:diamond_chestplate');
        if (enchant) { var m=new Mutable(stack.getEnchantments()); m.set(holder(),4); EH.setEnchantments(stack,m.toImmutable()); }
        return stack;
      }
      function total() {
        var count=0,inv=p.getInventory();
        for(var i=0;i<inv.getContainerSize();i++) {var s=inv.getItem(i); if(String(s.id)==='minecraft:diamond_chestplate') count+=Number(s.getCount());}
        var cursor=Menus.carried(p); if(String(cursor.id)==='minecraft:diamond_chestplate') count+=Number(cursor.getCount());
        return count;
      }
      function chest() { return String(p.getItemBySlot(Slot.CHEST).id); }
      function setupItem(enchant) { p.getInventory().clearContent(); p.getInventory().setItem(0,makeChest(enchant)); }
      function click(slot,kind) { Menus.click(p,slot,0,kind); }
      function sample(label) {
        var attacker=Java.loadClass('net.minecraft.world.entity.EntityType').ZOMBIE.create(world);
        var source=world.damageSources().mobAttack(attacker), worn=p.getItemBySlot(Slot.CHEST);
        var armor=Number(p.getAttributeValue(Attr.ARMOR)), protection=Number(EH.getDamageProtection(world,p,source));
        var enchant=Number(EH.getItemEnchantmentLevel(holder(),worn));
        p.setHealth(p.getMaxHealth()); p.invulnerableTime=0;
        var stateBefore={tick:Number(p.tickCount),dimension:String(p.serverLevel().dimension),changing:p.isChangingDimension(),
          invulnerable:p.isInvulnerable(),abilityInvulnerable:p.getAbilities().invulnerable,sourceInvulnerable:p.isInvulnerableTo(source),connected:p.connection.getConnection().isConnected()};
        var before=Number(p.getHealth()), initialAccepted=!!p.attack(source,10.0), initialAfter=Number(p.getHealth());
        var accepted=initialAccepted,after=initialAfter;
        if(p.isChangingDimension()){
          p.hasChangedDimension();p.setHealth(p.getMaxHealth());p.invulnerableTime=0;
          accepted=!!p.attack(source,10.0);after=Number(p.getHealth());
        }
        var result={label:label,stage:Number(LDLevel.stage(p)), chest:chest(), total:total(), armor:armor, resistance:String(p.getEffect(Effects.DAMAGE_RESISTANCE)),
          enchantmentLevel:enchant, enchantmentProtection:protection, before:before, after:after, damage:before-after, accepted:accepted, sourceBypassesArmor:source.is(Java.loadClass('net.minecraft.tags.DamageTypeTags').BYPASSES_ARMOR),genericBypassesArmor:world.damageSources().generic().is(Java.loadClass('net.minecraft.tags.DamageTypeTags').BYPASSES_ARMOR),stateBefore:stateBefore, initialAccepted:initialAccepted, initialAfter:initialAfter, afterDimensionAck:p.isChangingDimension()};
        attacker.discard();XH11Armor.notes[label]=result; return result;
      }
      try {
        if(phase==='setup') {
          world.setChunkForced(x>>4,z>>4,true); XH11Armor.forced=true;
          world.getBlock(x,y-1,z).set('minecraft:stone');
          XH11Armor.player=LDTest.online(server,{stayInWorld:true,tickConnection:true});
          XH11Armor.keep={active:true,seen:{},positions:{}};
          XH11Armor.scan=function(){
            var current=XH11Armor.player,h=XH11Armor.keep;
            var KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
            var KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
            var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
            var PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
            var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
            var latest=null;
            var read=function(packet){
              if(packet instanceof KO){var id=String(packet.getId());if(!h.seen[id]){h.seen[id]=true;current.connection.handleKeepAlive(new KI(packet.getId()));}}
              else if(packet instanceof PO)latest=Number(packet.getId());
              else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())read(it.next());}
            };
            var it=current.connection.getConnection().channel().outboundMessages().iterator();while(it.hasNext())read(it.next());
            if(latest!==null&&!h.positions[String(latest)]){h.positions[String(latest)]=true;current.connection.handleAcceptTeleportPacket(new PI(latest));}
          };
          XH11Armor.pulse=function(){if(!XH11Armor.keep.active)return;try{XH11Armor.scan();server.scheduleInTicks(20,XH11Armor.pulse);}catch(err){XH11Armor.keep.error=String(err);XH11Armor.keep.active=false;}};
          server.scheduleInTicks(20,XH11Armor.pulse);
          checks['联网模拟玩家与场地准备'] = true;
        } else if(phase==='ready') {
          p=LDTest.relogin(server,p); XH11Armor.player=p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          p.connection.teleport(x+0.5,y,z+0.5,0,0); XH11Armor.scan(); stage(0); p.removeEffect(Effects.DAMAGE_RESISTANCE); setupItem(false);
          checks['生存玩家与未穿戴初态'] = String(p.gameMode.getGameModeForPlayer())==='SURVIVAL' && LDLevel.stage(p)===0 && chest()==='minecraft:air' && total()===1;
        } else if(phase==='low') {
          XH11Armor.baseline=sample('空甲');
          // 调真实原生 dispenseArmor；这里只核前置判断与持有数量，不模拟发射器方块掉落。
          var DB=Java.loadClass('net.minecraft.world.level.block.DispenserBlock'),Blocks=Java.loadClass('net.minecraft.world.level.block.Blocks');
          var Direction=Java.loadClass('net.minecraft.core.Direction'),Source=Java.loadClass('net.minecraft.core.dispenser.BlockSource');
          var ArmorItem=Java.loadClass('net.minecraft.world.item.ArmorItem');
          var sourcePos=new Pos(x-1,y,z),dispenserState=Blocks.DISPENSER.defaultBlockState().setValue(DB.FACING,Direction.EAST);
          var source=new Source(world,sourcePos,dispenserState,null),lowDispensed=Item.of('minecraft:diamond_chestplate');
          var AABB=Java.loadClass('net.minecraft.world.phys.AABB'),Living=Java.loadClass('net.minecraft.world.entity.LivingEntity');
          var targets=world.getEntitiesOfClass(Living,new AABB(new Pos(x,y,z))),targetUuids=[];
          for(var t=0;t<targets.size();t++)targetUuids.push(String(targets.get(t).uuid));
          var included=targetUuids.indexOf(String(p.uuid))>=0;
          var lowResult=ArmorItem.dispenseArmor(source,lowDispensed);
          checks['低阶原生发射入口拒绝穿入且未拆物']=included&&!lowResult&&Number(lowDispensed.getCount())===1&&chest()==='minecraft:air';
          stage(1);var allowedDispensed=Item.of('minecraft:diamond_chestplate');
          var nativeCanEquip=allowedDispensed.canEquip(Slot.CHEST,p),allowedStage=Number(LDLevel.stage(p));
          var allowedResult=ArmorItem.dispenseArmor(source,allowedDispensed);
          notes['发射入口诊断']={目标玩家在框内:included,目标实体UUID:targetUuids,玩家UUID:String(p.uuid),玩家位置:[Number(p.x),Number(p.y),Number(p.z)],目标方块:[x,y,z],原生可装备:!!nativeCanEquip,有效阶:allowedStage,资格允许:!!LDAccess.allowed(p,LDAccess.itemStage(allowedDispensed)),调用结果:!!allowedResult,剩余数量:Number(allowedDispensed.getCount()),胸甲:chest()};
          checks['合资格原生发射入口能实际穿入']=!!allowedResult&&allowedDispensed.isEmpty()&&chest()==='minecraft:diamond_chestplate';
          click(6,Click.QUICK_MOVE);p.getInventory().clearContent();stage(0);
          var cases=[['minecraft:diamond_helmet',5],['minecraft:diamond_chestplate',6],['minecraft:diamond_leggings',7],['minecraft:diamond_boots',8]];
          cases.forEach(row=>{
            p.getInventory().clearContent();p.getInventory().setItem(0,Item.of(row[0]));
            click(36,Click.QUICK_MOVE);
            var qcount=0;for(var q=0;q<p.getInventory().getContainerSize();q++){var qs=p.getInventory().getItem(q);if(String(qs.id)===row[0])qcount+=Number(qs.getCount());}
            var quick=String(p.getItemBySlot([Slot.HEAD,Slot.CHEST,Slot.LEGS,Slot.FEET][row[1]-5]).id)==='minecraft:air' && qcount===1;
            p.getInventory().clearContent();p.getInventory().setItem(0,Item.of(row[0]));click(36,Click.PICKUP);click(row[1],Click.PICKUP);
            var direct=String(p.getItemBySlot([Slot.HEAD,Slot.CHEST,Slot.LEGS,Slot.FEET][row[1]-5]).id)==='minecraft:air' && String(Menus.carried(p).id)===row[0];
            click(36,Click.PICKUP);checks['低阶拒绝槽位及快捷 '+row[0]]=quick&&direct&&String(p.getInventory().getItem(0).id)===row[0];
          });
          stage(1);setupItem(true);p.getInventory().getItem(0).setDamageValue(19);click(36,Click.PICKUP);click(6,Click.PICKUP);
          checks['合资格真实穿入保护四且耐久保留']=chest()==='minecraft:diamond_chestplate' && EH.getItemEnchantmentLevel(holder(),p.getItemBySlot(Slot.CHEST))===4 && Number(p.getItemBySlot(Slot.CHEST).getDamageValue())===19;
          XH11Armor.wear=Number(p.getItemBySlot(Slot.CHEST).getDamageValue());
        } else if(phase==='high') {
          XH11Armor.high=sample('合资格护甲');XH11Armor.wear=Number(p.getItemBySlot(Slot.CHEST).getDamageValue());stage(0);
          checks['合资格伤害与护甲有效']=XH11Armor.high.accepted&&XH11Armor.high.damage<XH11Armor.baseline.damage&&XH11Armor.high.armor>XH11Armor.baseline.armor;
          var directArmor=p.getItemBySlot(Slot.CHEST);p.setItemSlot(Slot.CHEST,Item.empty);p.setItemSlot(Slot.CHEST,directArmor);
          XH11Armor.immediate=sample('直接装备同tick受伤');
          notes['即时伤害诊断']={基准:XH11Armor.baseline,合资格:XH11Armor.high,即时:XH11Armor.immediate,伤后胸甲:chest(),伤后护甲:Number(p.getAttributeValue(Attr.ARMOR)),物品总数:total(),背包零号:String(p.getInventory().getItem(0).id),暂存:String(Java.loadClass('cn.xinhuo.compat.EquipmentAccess').snapshot(p)),有效阶:Number(LDLevel.stage(p))};
          checks['直接装备同tick受伤前真实退装']=XH11Armor.immediate.accepted&&chest()==='minecraft:air'&&total()===1&&Math.abs(XH11Armor.immediate.damage-XH11Armor.baseline.damage)<0.001&&Math.abs(Number(p.getAttributeValue(Attr.ARMOR))-XH11Armor.baseline.armor)<0.001;
        } else if(phase==='down') {
          XH11Armor.down=sample('降阶脱甲');var returned=p.getInventory().getItem(0);
          checks['降阶真实脱甲及减伤消失']=chest()==='minecraft:air' && XH11Armor.down.accepted && Math.abs(XH11Armor.down.armor-XH11Armor.baseline.armor)<0.001 && Math.abs(XH11Armor.down.damage-XH11Armor.baseline.damage)<0.001 && XH11Armor.down.enchantmentProtection===0;
          checks['原物保护四与耐久完整返回']=total()===1&&String(returned.id)==='minecraft:diamond_chestplate'&&EH.getItemEnchantmentLevel(holder(),returned)===4&&Number(returned.getDamageValue())===XH11Armor.wear;
          stage(1);click(36,Click.QUICK_MOVE);checks['恢复资格可真实重穿']=chest()==='minecraft:diamond_chestplate'&&total()===1;
        } else if(phase==='full') {
          for(var i=0;i<36;i++)p.getInventory().setItem(i,Item.of('minecraft:stone',64));stage(0);
          checks['满包降阶已准备']=p.getInventory().getFreeSlot()===-1&&chest()==='minecraft:diamond_chestplate';
        } else if(phase==='held') {
          var snap=Java.loadClass('cn.xinhuo.compat.EquipmentAccess').snapshot(p);
          checks['满包原生脱甲且暂存一件']=chest()==='minecraft:air'&&total()===0&&snap!==null&&Number(snap.getList('items',10).size())===1;
          XH11Armor.heldSnapshot=snap.copy();
          notes['满包暂存原生快照']=String(snap);
        } else if(phase==='relogin') {
          p=LDTest.relogin(server,p);XH11Armor.player=p;var snap=Java.loadClass('cn.xinhuo.compat.EquipmentAccess').snapshot(p);
          checks['满包暂存经真实磁盘重登仍为一件']=chest()==='minecraft:air'&&total()===0&&snap!==null&&Number(snap.getList('items',10).size())===1;
          p.getInventory().setItem(0,Item.empty);
        } else if(phase==='release') {
          var snap=Java.loadClass('cn.xinhuo.compat.EquipmentAccess').snapshot(p),item=p.getInventory().getItem(0);
          checks['腾位自动归还原物且暂存清空']=total()===1&&Number(snap.getList('items',10).size())===0&&EH.getItemEnchantmentLevel(holder(),item)===4&&Number(item.getDamageValue())===XH11Armor.wear;
        } else if(phase==='cloneprep') {
          stage(1);click(36,Click.QUICK_MOVE);
          checks['重生测试先真实穿回原物']=chest()==='minecraft:diamond_chestplate'&&total()===1;
          for(var j=0;j<36;j++)p.getInventory().setItem(j,Item.of('minecraft:stone',64));stage(0);
          checks['重生测试满包失权准备']=p.getInventory().getFreeSlot()===-1;
        } else if(phase==='clonehold') {
          var bridge=Java.loadClass('cn.xinhuo.compat.EquipmentAccess'),beforeClone=bridge.snapshot(p);
          checks['重生前安全暂存一件']=chest()==='minecraft:air'&&beforeClone!==null&&Number(beforeClone.getList('items',10).size())===1;
          XH11Armor.oldPlayer=p;XH11Armor.oldTick=Number(p.tickCount);
          p=LDTest.respawn(server,p);p.connection.player=p;XH11Armor.player=p;var afterClone=bridge.snapshot(p);
          checks['原生重生替身继承暂存']=server.getPlayerList().getPlayers().contains(p)&&afterClone!==null&&Number(afterClone.getList('items',10).size())===1;
          XH11Armor.cloneTick=Number(p.tickCount);
          p.getInventory().setItem(0,Item.empty);
          notes['重生边界']='调用原生 PlayerList.respawn 创建替身并触发Clone，按原生 handleClientCommand 补连接player引用；装备与资格为准备，并非自然死亡过程。';
        } else if(phase==='clonecheck') {
          var bridge=Java.loadClass('cn.xinhuo.compat.EquipmentAccess'),after=bridge.snapshot(p),cloned=p.getInventory().getItem(0),inventoryRows=[];
          for(var k=0;k<p.getInventory().getContainerSize();k++){var row=p.getInventory().getItem(k);if(!row.isEmpty())inventoryRows.push({槽:k,id:String(row.id),数量:Number(row.getCount()),耐久:Number(row.getDamageValue())});}
          notes['重生归还诊断']={旧开始tick:XH11Armor.oldTick,旧当前tick:Number(XH11Armor.oldPlayer.tickCount),新开始tick:XH11Armor.cloneTick,新当前tick:Number(p.tickCount),在线:server.getPlayerList().getPlayers().contains(p),连接:p.connection.getConnection().isConnected(),维度:String(p.serverLevel().dimension),存储:String(after),物品数:total(),空位:p.getInventory().getFreeSlot(),零号物品:String(cloned.id),零号耐久:Number(cloned.getDamageValue()),目标耐久:XH11Armor.wear,零号保护:Number(EH.getItemEnchantmentLevel(holder(),cloned)),非空槽:inventoryRows};
          checks['重生后新实体tick且旧实体停止']=Number(p.tickCount)>XH11Armor.cloneTick&&Number(XH11Armor.oldPlayer.tickCount)===XH11Armor.oldTick;
          checks['重生替身腾位归还一次且物品完整']=total()===1&&after!==null&&Number(after.getList('items',10).size())===0&&String(cloned.id)==='minecraft:diamond_chestplate'&&Number(cloned.getDamageValue())===XH11Armor.wear&&EH.getItemEnchantmentLevel(holder(),cloned)===4;
        } else if(phase==='finish') {
          var snap=Java.loadClass('cn.xinhuo.compat.EquipmentAccess').snapshot(p);
          checks['重复tick未复制']=total()===1&&Number(snap.getList('items',10).size())===0;
          var scratch=LDTest.player(server,'LDEquipUnknown'),raw=new NBT();scratch.saveWithoutId(raw);
          var bridge=Java.loadClass('cn.xinhuo.compat.EquipmentAccess');
          var loadStorage=function(storage){
            var neo=raw.getCompound('NeoForgeData');neo.put('xinhuo_equipment_hold',storage);raw.put('NeoForgeData',neo);scratch.load(raw);
          };
          var unknown=XH11Armor.heldSnapshot.copy();unknown.putInt('version',999);loadStorage(unknown);
          var beforeUnknown=String(bridge.snapshot(scratch));
          var unsupported=String(bridge.reconcile(scratch));
          checks['未知版本拒绝处理且原暂存不变']=unsupported==='unsupported_storage'&&beforeUnknown===String(bridge.snapshot(scratch))&&beforeUnknown.indexOf('999')>=0;
          var malformed=XH11Armor.heldSnapshot.copy(),entries=malformed.getList('items',10);
          entries.getCompound(0).putString('state','pending');entries.getCompound(0).putString('slot','CHEST');
          var bad=new NBT();bad.putString('state','held');entries.add(bad);loadStorage(malformed);
          var beforeMixed=String(bridge.snapshot(scratch)),mixedResult=String(bridge.reconcile(scratch));
          checks['有效pending在前坏条在后仍完整保留']=mixedResult==='ambiguous_storage'&&beforeMixed===String(bridge.snapshot(scratch))&&String(scratch.getItemBySlot(Slot.CHEST).id)==='minecraft:air';
          var other=LDTest.player(server,'LDEquipOther'),otherRaw=new NBT();other.saveWithoutId(otherRaw);
          var otherNeo=otherRaw.getCompound('NeoForgeData');otherNeo.put('xinhuo_equipment_hold',unknown.copy());otherRaw.put('NeoForgeData',otherNeo);other.load(otherRaw);
          var sourceBefore=String(bridge.snapshot(scratch)),targetBefore=String(bridge.snapshot(other));
          bridge.copyOnClone(scratch,other);var sealed=bridge.snapshot(other);
          checks['重生冲突封存两份原数据且拒绝自动发还']=Number(sealed.getInt('version'))===-1&&String(sealed.get('old_original'))===sourceBefore&&String(sealed.get('new_original'))===targetBefore&&String(bridge.reconcile(other))==='unsupported_storage';
          notes['异常反证边界']='独立新UUID的离线临时 ServerPlayer 从自身NBT注入测试暂存，不复用在线UUID；构造可能创建统计及进度缓存，限隔离测试世界，不声称只读。冲突用直接调用复制方法构造，不代表已测真实死亡重生。未知或损坏状态拒绝处理且不声称完成脱装。';
          notes['伤害详情']=XH11Armor.notes;
          notes['边界']='资格、盔甲与填包物品均为夹具准备；生存角色使用原生菜单槽、dispenseArmor入口、服务器伤害管线、原生玩家存档及重登。发射入口为直接调用，未测真实发射器方块和fallback；不是图形客户端或真人，也不证明自然晋升。';
        }
      } catch(err) { error=String(err); notes['堆栈']=String(err.stack); }
      finally {
        if(phase==='finish'||error||Object.keys(checks).some(k=>checks[k]!==true)) {
          if(XH11Armor.keep)XH11Armor.keep.active=false;
          var cleanup=[]; try {var c=LDTest.cleanup(server);if(c.length)cleanup.push(String(c));} catch(err){cleanup.push('玩家:'+err);}
          try {world.getBlock(x,y-1,z).set('minecraft:air');if(XH11Armor.forced)world.setChunkForced(x>>4,z>>4,false);} catch(err){cleanup.push('场地:'+err);}
          if(cleanup.length){checks['清理成功']=false;notes['清理异常']=cleanup;}
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
