// PHASES: setup,wait:1,ready,wait:25,baseline,wait:2,low,wait:2,high,wait:2,downgrade,wait:2,restore,wait:1,relogin,wait:25,finish
// 只读生产源的缺口探针；物品由夹具放入普通背包，穿脱只使用服务端原生菜单槽点击。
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
          p.setPos(x+0.5,y,z+0.5); stage(0); p.removeEffect(Effects.DAMAGE_RESISTANCE); setupItem(false);
          checks['生存玩家与未穿戴初态'] = String(p.gameMode.getGameModeForPlayer())==='SURVIVAL' && LDLevel.stage(p)===0 && chest()==='minecraft:air' && total()===1;
        } else if(phase==='baseline') {
          XH11Armor.baseline=sample('未穿胸甲');
          var before=total(); click(36,Click.QUICK_MOVE);
          XH11Armor.checks['安身shift快捷穿上受限胸甲且物品无损'] = LDLevel.stage(p)===0 && before===1 && total()===1 && chest()==='minecraft:diamond_chestplate';
          notes['基准伤害详情']=XH11Armor.baseline; notes['快捷装备即时状态']={stage:Number(LDLevel.stage(p)),chest:chest(),total:total()};
          checks['基准伤害和快捷操作已执行'] = XH11Armor.baseline.accepted && XH11Armor.baseline.damage>0;
        } else if(phase==='low') {
          XH11Armor.low=sample('安身快捷穿戴');
          var before=total(); click(6,Click.QUICK_MOVE);
          XH11Armor.checks['快捷脱下物品无损'] = before===1 && total()===1 && chest()==='minecraft:air';
          setupItem(false); before=total(); click(36,Click.PICKUP); click(6,Click.PICKUP);
          XH11Armor.checks['安身鼠标槽位操作可穿受限胸甲且无损'] = before===1 && total()===1 && chest()==='minecraft:diamond_chestplate';
          click(6,Click.QUICK_MOVE);
          XH11Armor.checks['鼠标穿戴后脱下无损'] = total()===1 && chest()==='minecraft:air';
          setupItem(true); stage(1); before=total(); click(36,Click.PICKUP); click(6,Click.PICKUP);
          XH11Armor.checks['开拓槽位操作可穿保护四胸甲且无损'] = LDLevel.stage(p)===1 && before===1 && total()===1 && chest()==='minecraft:diamond_chestplate' && EH.getItemEnchantmentLevel(holder(),p.getItemBySlot(Slot.CHEST))===4;
          notes['低阶伤害详情']=XH11Armor.low;
          checks['安身快捷穿戴后实际伤害已测'] = XH11Armor.low.accepted && XH11Armor.low.damage>0;
        } else if(phase==='high') {
          XH11Armor.high=sample('开拓已穿保护四'); stage(0); checks['开拓附魔胸甲伤害已测'] = XH11Armor.high.accepted && XH11Armor.high.damage>0;
        } else if(phase==='downgrade') {
          XH11Armor.down=sample('降阶仍穿保护四'); stage(1); checks['降阶已穿伤害已测'] = XH11Armor.down.accepted && XH11Armor.down.damage>0;
        } else if(phase==='restore') {
          XH11Armor.restored=sample('恢复开拓仍穿保护四'); stage(0); checks['恢复后伤害已测'] = XH11Armor.restored.accepted && XH11Armor.restored.damage>0;
        } else if(phase==='relogin') {
          p=LDTest.relogin(server,p); XH11Armor.player=p;
          checks['带已穿胸甲真实重登'] = server.getPlayerList().getPlayers().contains(p) && LDLevel.stage(p)===0 && chest()==='minecraft:diamond_chestplate' && total()===1;
        } else if(phase==='finish') {
          XH11Armor.relogged=sample('降阶重登仍穿保护四');
          var base=XH11Armor.baseline,low=XH11Armor.low,high=XH11Armor.high,down=XH11Armor.down,restore=XH11Armor.restored,relogged=XH11Armor.relogged;
          XH11Armor.checks['安身通过背包穿戴后确有护甲及实际减伤'] = low.armor>base.armor && low.damage<base.damage;
          XH11Armor.checks['降阶后受限胸甲仍贡献护甲与附魔防护'] = down.stage===0 && down.chest==='minecraft:diamond_chestplate' && down.armor>base.armor && down.enchantmentLevel===4 && down.enchantmentProtection>0 && down.damage<base.damage;
          XH11Armor.checks['开拓与降阶实际护甲和附魔保护保持'] = high.stage===1 && high.enchantmentProtection>0 && Math.abs(high.armor-down.armor)<0.001 && Math.abs(high.enchantmentProtection-down.enchantmentProtection)<0.001 && Math.abs(high.damage-down.damage)<0.001;
          XH11Armor.checks['恢复后物品属性伤害未丢'] = restore.stage===1 && restore.total===1 && Math.abs(restore.armor-high.armor)<0.001 && Math.abs(restore.damage-high.damage)<0.001;
          XH11Armor.checks['降阶重登物品与防护仍在'] = relogged.stage===0 && relogged.total===1 && relogged.enchantmentLevel===4 && relogged.enchantmentProtection>0 && relogged.armor>base.armor && relogged.damage<base.damage;
          XH11Armor.checks['所有四次实际伤害有效'] = [low,high,down,restore,relogged].every(a=>a.accepted && a.damage>0);
          Object.keys(XH11Armor.checks).forEach(k=>checks[k]=XH11Armor.checks[k]);
          notes['实测']=XH11Armor.notes;
          notes['边界']='生存角色通过InventoryMenu.clicked进行快捷与鼠标槽动作，物品和资格预设；伤害由准备的僵尸来源原生mobAttack伤害管线注入并测量生命变化。重登为模拟连接的原生PlayerList流程，不是图形客户端或真人操作。预设阶位不是自然晋升。';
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
