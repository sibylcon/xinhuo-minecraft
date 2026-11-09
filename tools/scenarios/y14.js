// PHASES: run
// Y14：真实菜单扣物、部分成交及原生锻造台交互；仅隔离世界。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
.then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
.requires(s => s.hasPermission(2)).executes(ctx => {
  var server=ctx.source.server, checks={}, notes={}, error='', p;
  var C=Java.loadClass('net.minecraft.core.component.DataComponents');
  var Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
  var Hand=Java.loadClass('net.minecraft.world.InteractionHand');
  function open(page) { if(p.containerMenu!==p.inventoryMenu)p.doCloseContainer(); LDGui.open(p,page); return p.containerMenu.data; }
  function lore(x,y) { var a=[], c=p.containerMenu.data.getSlot(x,y).getItem().get(C.LORE); if(c){var it=c.lines().iterator();while(it.hasNext())a.push(String(it.next().getString()));}return a.join(''); }
  function click(x,y,shift){p.containerMenu.clicked(y*9+x,0,shift?Click.QUICK_MOVE:Click.PICKUP,p);}
  function balance(){return LDShop.balance(LDShop.snapshot(p));}
  try {
    p=LDTest.online(server); p.getInventory().clearContent();
    var cfg=JSON.parse(String(JsonIO.readString('kubejs/config/liandong_collections.json')));
    var rows=cfg.collections.filter(function(r){return r.kind==='deposit';}).slice(0,2);
    rows.forEach(function(r,i){p.getInventory().setItem(i,Item.of(r.targets[0],i+2));});
    p.getInventory().setItem(3,Item.of('minecraft:bedrock',7));
    var offer=LDCollections.preview(p); open('collections');
    notes['上交预告']=lore(1,2);
    checks['预告只列名单内且数量准确']=offer.length===2 && offer.every(function(r){return lore(1,2).indexOf(r.name+'×'+r.count)>=0;}) && lore(1,2).indexOf('不可撤销')>=0;
    click(1,2,false);
    checks['实际只扣预告物品']=p.getInventory().getItem(0).isEmpty() && p.getInventory().getItem(1).isEmpty() && p.getInventory().getItem(3).getCount()===7;
    p.doCloseContainer();p.getInventory().clearContent();
    p.getInventory().setItem(0,Item.of(rows[0].targets[0],2));open('collections');
    p.getInventory().setItem(0,Item.of(rows[0].targets[0],3));click(1,2,false);
    checks['背包变动先刷新不扣']=p.getInventory().getItem(0).getCount()===3 && lore(1,2).indexOf(rows[0].name+'×3')>=0;
    p.doCloseContainer();p.getInventory().clearContent();
    var key=Object.keys(LDShop.cfg.system.buy)[0],g=LDShop.cfg.system.buy[key];
    var a=LDShop.snapshot(p);LDShop.money(a,2*g.cost);LDShop.apply(p,a);
    open('shop');checks['批买格写四份总价']=lore(1,1).indexOf('共 '+4*g.cost+' 铜')>=0;
    click(1,1,true);notes['部分成交回执']=lore(4,5);
    checks['只够两份准确回执']=lore(4,5).indexOf('买到 2/4 份，花 '+2*g.cost+' 铜')>=0 && balance()===0;
    p.doCloseContainer();p.getInventory().clearContent();
    var q=JSON.parse(String(JsonIO.readString('kubejs/config/liandong_quench.json')));
    p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:diamond_sword'));
    p.setItemInHand(Hand.OFF_HAND,Item.of(q.steps[0].material,2));p.setShiftKeyDown(true);
    var world=p.level, sp=world.getSharedSpawnPos(),x=sp.x+4,y=200,z=sp.z+4;
    world.getBlock(x,y,z).set('minecraft:smithing_table');p.setPos(x+0.5,y,z+2.5);
    var BP=Java.loadClass('net.minecraft.core.BlockPos'),V=Java.loadClass('net.minecraft.world.phys.Vec3'),H=Java.loadClass('net.minecraft.world.phys.BlockHitResult'),D=Java.loadClass('net.minecraft.core.Direction');
    var hit=new H(new V(x+0.5,y+1,z+0.5),D.UP,new BP(x,y,z),false);
    var CSer=Java.loadClass('net.minecraft.network.chat.Component$Serializer');
    var serialized=function(text){return String(CSer.toJson(text,server.registryAccess()));};
    var preview=LDQuench.preview(p).text, material=Item.of(q.steps[0].material);
    notes['淬炼预告']=serialized(preview);
    checks['预告保留可翻译物品组件']=notes['淬炼预告'].indexOf('"translate":"'+material.getDescriptionId()+'"')>=0 && notes['淬炼预告'].indexOf(material.getHoverName().getString())<0;
    checks['预告费用成功率且必成不报失败']=preview.getString().indexOf('手续费 '+q.steps[0].fee+' 铜')>=0 && preview.getString().indexOf('成功率 100%')>=0 && preview.getString().indexOf('失败')<0;
    notes['错料提示']=serialized(LDQuench.tellResult(p,p.getMainHandItem(),{result:'wrong',need:q.steps[0].material},0));
    checks['错料提示保留可翻译物品组件']=notes['错料提示'].indexOf('"translate":"'+material.getDescriptionId()+'"')>=0 && notes['错料提示'].indexOf(material.getHoverName().getString())<0;
    p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,hit);
    checks['首次只预告且已就绪']=LDQuench.ready(p)===true && p.getOffHandItem().getCount()===2;
    p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,hit);
    checks['第二次没钱不扣料不变装备不打开容器']=balance()===0 && p.getOffHandItem().getCount()===2 && LDQuench.level(server,p.getMainHandItem())===0 && p.containerMenu===p.inventoryMenu;
    checks['手续费确实不足']=LDQuench.charge(p).failed===true;
    world.getBlock(x,y,z).set('minecraft:air');
  } catch(err){error=String(err);console.error(err.stack);}
  finally {if(p){try{p.setShiftKeyDown(false);if(p.containerMenu!==p.inventoryMenu)p.doCloseContainer();p.getAdvancements().stopListening();}catch(err){notes['清理异常']=String(err);}}notes['清理']=LDTest.cleanup(server);}
  JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
}))));
