// PHASES: setup,wait:2,ready,wait:2,chest,wait:2,chestcheck,wait:2,craftcheck,wait:2,placecheck,wait:2,mainclick,wait:2,control,finish
// 冷启动分阶段检查：最后控制前不读取 inventoryMenu；主菜单打开后才读取其自定义容器以实际点击。
var XH11FB = {checks:{}, notes:{}, forced:false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
      var server=ctx.source.server, world=server.overworld(), checks={}, notes={}, error='', p=XH11FB.player;
      var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir=Java.loadClass('net.minecraft.core.Direction'), MenuType=Java.loadClass('net.minecraft.world.inventory.MenuType');
      var Open=Java.loadClass('net.minecraft.network.protocol.game.ClientboundOpenScreenPacket');
      var Chat=Java.loadClass('net.minecraft.network.protocol.game.ClientboundSystemChatPacket');
      var Close=Java.loadClass('net.minecraft.network.protocol.game.ClientboundContainerClosePacket');
      var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      var sp=world.getSharedSpawnPos(), x=sp.x+24, y=220, z=sp.z+24, pos=new Pos(x,y,z);
      function mark(label) { console.info('[XH11_FB_MARK] '+label); }
      function take() {
        var data={opens:[],closes:[],chats:[],rawBytes:0,other:0}, ch=p.connection.getConnection().channel();
        var visit=function(packet) {
          if (packet instanceof Open) {
            data.opens.push({type:String(packet.getType()), id:Number(packet.getContainerId()), title:String(packet.getTitle().getString())});
          } else if (packet instanceof Close) {
            data.closes.push({id:Number(packet.getContainerId())});
          } else if (packet instanceof Chat) {
            data.chats.push({text:String(packet.content().getString()), overlay:!!packet.overlay()});
          } else if (packet instanceof Bundle) {
            var it=packet.subPackets().iterator(); while(it.hasNext()) visit(it.next());
          } else {
            var buf=false; try { buf=Number(packet.readableBytes())>=0; } catch (ignored) {}
            if (buf) { data.rawBytes++; try { packet.release(); } catch (ignored) {} }
            else data.other++;
          }
        };
        for (var i=0;i<5000;i++) { var packet=ch.readOutbound(); if (packet===null || packet===undefined) break; visit(packet); }
        return data;
      }
      function use(target) {
        return String(p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,
          new Hit(new Vec(target.x+0.5,target.y+1,target.z+0.5),Dir.UP,target,false)));
      }
      function hasHint(packetList) { return packetList.chats.some(row => row.text.indexOf('手持物品需要文明')>=0); }
      try {
        if (phase==='setup') {
          mark('01_before_create');
          world.setChunkForced(x>>4,z>>4,true); XH11FB.forced=true;
          world.getBlock(x+2,y-1,z).set('minecraft:stone');
          XH11FB.player=LDTest.online(server,{stayInWorld:true,tickConnection:true});
          mark('02_after_create'); checks['模拟连接与测试区准备'] = true;
        } else if (phase==='ready') {
          mark('03_before_relogin');
          p=LDTest.relogin(server,p); XH11FB.player=p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          p.setPos(x+2.5,y,z+0.5); p.setShiftKeyDown(false);
          p.setItemInHand(Hand.MAIN_HAND,Item.of('create:mechanical_press',2));
          XH11FB.checks['测试玩家实际生存且安身'] = String(p.gameMode.getGameModeForPlayer())==='SURVIVAL' && LDLevel.stage(p)===0;
          take(); mark('04_after_relogin_before_calibration');
          p.displayClientMessage(Text.of('XH11_FB_CALIBRATION'),true);
          mark('05_after_calibration'); checks['玩家与出站校准已安排'] = true;
        } else if (phase==='chest') {
          XH11FB.calibration=take();
          XH11FB.checks['可抓取真实聊天包'] = XH11FB.calibration.chats.some(row=>row.text==='XH11_FB_CALIBRATION');
          world.getBlock(x,y,z).set('minecraft:chest');
          mark('06_before_chest_use');
          XH11FB.chestResult=use(pos);
          mark('07_after_chest_use'); checks['箱子原生动作已执行'] = true;
        } else if (phase==='chestcheck') {
          XH11FB.chest=take();
          XH11FB.checks['箱子发送原生开屏包'] = XH11FB.chest.opens.some(row=>row.type===String(MenuType.GENERIC_9x3));
          XH11FB.checks['箱子等待后无受限物拒绝提示'] = !hasHint(XH11FB.chest);
          XH11FB.checks['箱子右键未消耗受限物'] = Number(p.getMainHandItem().getCount())===2;
          mark('08_after_chest_packets'); p.doCloseContainer();
          world.getBlock(x,y,z).set('minecraft:crafting_table'); take();
          mark('09_before_crafting_use');
          XH11FB.craftingResult=use(pos);
          mark('10_after_crafting_use'); checks['工作台原生动作已执行'] = true;
        } else if (phase==='craftcheck') {
          XH11FB.crafting=take();
          XH11FB.checks['工作台发送原生开屏包'] = XH11FB.crafting.opens.some(row=>row.type===String(MenuType.CRAFTING));
          XH11FB.checks['工作台等待后无受限物拒绝提示'] = !hasHint(XH11FB.crafting);
          XH11FB.checks['工作台右键未消耗受限物'] = Number(p.getMainHandItem().getCount())===2;
          mark('11_after_crafting_packets'); p.doCloseContainer();
          world.getBlock(x,y,z).set('minecraft:air'); world.getBlock(x,y-1,z).set('minecraft:stone');
          p.setShiftKeyDown(true); take();
          mark('12_before_sneak_place');
          XH11FB.placeResult=use(pos.below());
          mark('13_after_sneak_place'); checks['潜行放置原生动作已执行'] = true;
        } else if (phase==='placecheck') {
          XH11FB.place=take();
          XH11FB.checks['潜行放置拒绝且物品不消耗'] = String(world.getBlock(x,y,z).id)==='minecraft:air' && Number(p.getMainHandItem().getCount())===2;
          XH11FB.checks['潜行拒绝产生具体阶位提示包'] = XH11FB.place.chats.some(row=>row.text.indexOf('手持物品需要文明')>=0 && row.text.indexOf(String(LDLevel.cfg.stage_names[1]))>=0 && row.overlay);
          XH11FB.checks['潜行放置没有开菜单包'] = XH11FB.place.opens.length===0;
          p.setShiftKeyDown(false); take();
          mark('13a_before_main_open');
          LDGui.open(p,'main');
          mark('13b_after_main_open'); checks['主菜单打开动作已执行'] = true;
        } else if (phase==='mainclick') {
          XH11FB.mainOpen=take(); XH11FB.menuId=Number(Menus.containerId(p));
          XH11FB.checks['主菜单发送原生开屏包且标量ID匹配'] = XH11FB.menuId>0 && XH11FB.mainOpen.opens.some(row=>row.id===XH11FB.menuId);
          mark('13c_before_main_close_click');
          p.containerMenu.clicked(49,0,Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP,p);
          mark('13d_after_main_close_click'); checks['主菜单关闭点击已执行'] = true;
        } else if (phase==='control') {
          XH11FB.mainClose=take();
          XH11FB.checks['实际主菜单关闭包与打开ID一致'] = XH11FB.mainClose.closes.some(row=>row.id===XH11FB.menuId);
          XH11FB.checks['主菜单关闭后标量容器ID归零'] = Number(Menus.containerId(p))===0;
          mark('14_before_explicit_inventorymenu');
          var control=p.inventoryMenu;
          mark('15_after_explicit_inventorymenu');
          XH11FB.checks['显式读取背包菜单控制已执行'] = control!==null && control!==undefined;
          checks['控制步骤已执行'] = true;
        } else if (phase==='finish') {
          Object.keys(XH11FB.checks).forEach(k=>checks[k]=XH11FB.checks[k]);
          notes['校准出站']=XH11FB.calibration; notes['箱子出站']=XH11FB.chest; notes['工作台出站']=XH11FB.crafting;
          notes['潜行出站']=XH11FB.place; notes['主菜单开屏出站']=XH11FB.mainOpen; notes['主菜单关屏出站']=XH11FB.mainClose;
          notes['服务端交互返回']={chest:XH11FB.chestResult, crafting:XH11FB.craftingResult, place:XH11FB.placeResult};
          notes['标记']= '原始日志中检索 [XH11_FB_MARK]，对照 RecipeBookCategories ERROR 首次出现与前后步骤。';
          notes['边界']='公开模拟连接重登的服务端生存对象和原生useItemOn，按出站packet核菜单和提示；不等于实际图形客户端或真实网络。场景最后控制前不读取p.inventoryMenu；主菜单已打开且标量ID非零后读取其自定义p.containerMenu以点击关闭。';
        }
      } catch(err) { error=String(err); notes['堆栈']=String(err.stack); }
      finally {
        if (phase==='finish' || error || Object.keys(checks).some(k=>checks[k]!==true)) {
          var cleanup=[];
          try { if (p) { p.setShiftKeyDown(false); p.doCloseContainer(); } } catch(err) { cleanup.push('玩家关闭:'+err); }
          try { var c=LDTest.cleanup(server); if (c.length) cleanup.push('夹具:'+String(c)); } catch(err) { cleanup.push('夹具:'+err); }
          try { world.getBlock(x,y,z).set('minecraft:air'); world.getBlock(x,y-1,z).set('minecraft:air'); world.getBlock(x+2,y-1,z).set('minecraft:air'); } catch(err) { cleanup.push('场地:'+err); }
          try { if (XH11FB.forced) world.setChunkForced(x>>4,z>>4,false); } catch(err) { cleanup.push('强加载:'+err); }
          if(cleanup.length) { checks['清理无异常']=false; notes['清理异常']=cleanup; }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
