// PHASES: run,wait:2,menu_check,wait:2,repeat_check,wait:2,full_check
var F34State = {};
// F34 原生玩家、事件、右键、命令和原生配方匹配；临时世界内执行。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p=F34State.p;
    var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
    var Login = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerLoggedInEvent');
    var Criteria = Java.loadClass('net.minecraft.advancements.CriteriaTriggers');
    function inv() { return p.getInventory(); }
    function count(id) { var n=0; for(var i=0;i<inv().getContainerSize();i++) { var s=inv().getItem(i); if(String(s.id)===id)n+=s.getCount(); } return n; }
    function close() { if(p.containerMenu!==p.inventoryMenu)p.doCloseContainer(); }
    function legacy(n) { return Item.of('minecraft:nether_star',n).withCustomName(Text.of('联动菜单')); }
    function login() { Bus.post(new Login(p)); }
    function clear() { close(); inv().clearContent(); }
    function run(label,fn) { try {fn();} catch(err) {checks[label]=false;notes[label]=String(err);} }
    try {
      if(phase==='run') {
      p=LDTest.online(server,{stayInWorld:true});
      F34State.p=p;
      checks['首登独立菜单且仅一份']=String(inv().getItem(8).id)==='kubejs:server_menu' && count('kubejs:server_menu')===1;
      run('登录迁移',function(){
        clear(); inv().setItem(2,legacy(17)); inv().setItem(40,legacy(3));
        inv().setItem(3,Item.of('minecraft:nether_star',5));
        inv().setItem(4,Item.of('minecraft:diamond',7).withCustomName(Text.of('联动菜单')));
        login();
        checks['登录同槽保留旧菜单整组及副手']=String(inv().getItem(2).id)==='kubejs:server_menu' && inv().getItem(2).getCount()===17 && String(inv().getItem(40).id)==='kubejs:server_menu' && inv().getItem(40).getCount()===3;
        checks['普通星及同名其他物品不变']=count('minecraft:nether_star')===5 && String(inv().getItem(4).id)==='minecraft:diamond' && inv().getItem(4).getCount()===7;
        login(); LDGui.ensureMenu(p);
        checks['重复登录和补发幂等']=count('kubejs:server_menu')===20;
      });
      run('取回事件',function(){
        clear(); var old=legacy(9); inv().setItem(12,old);
        p.inventoryMenu.broadcastChanges();
        checks['取回旧菜单原生库存事件迁移']=String(inv().getItem(12).id)==='kubejs:server_menu' && inv().getItem(12).getCount()===9 && count('kubejs:server_menu')===9;
        clear(); var normal=Item.of('minecraft:nether_star',4); inv().setItem(12,normal);
        p.inventoryMenu.broadcastChanges();
        checks['普通星库存事件不补发']=count('kubejs:server_menu')===0 && count('minecraft:nether_star')===4;
      });
      run('右键迁移',function(){
        clear(); p.setItemInHand(Hand.MAIN_HAND,legacy(6));
        notes['旧菜单右键结果']=String(p.gameMode.useItem(p,p.level,p.getMainHandItem(),Hand.MAIN_HAND));
        checks['旧菜单右键打开并换新']=p.containerMenu!==p.inventoryMenu && count('kubejs:server_menu')===6 && count('minecraft:nether_star')===0;
        close();
        p.gameMode.useItem(p,p.level,p.getMainHandItem(),Hand.MAIN_HAND);
        checks['新版菜单右键打开']=p.containerMenu!==p.inventoryMenu && count('kubejs:server_menu')===6;
      });
      run('原生配方',function(){
        var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
        var Input=Java.loadClass('net.minecraft.world.item.crafting.CraftingInput');
        var List=Java.loadClass('java.util.ArrayList');
        var recipe=server.getRecipeManager().byKey(RL.parse('minecraft:beacon')).get().value();
        function input(star) {var a=new List(); ['minecraft:glass','minecraft:glass','minecraft:glass','minecraft:glass',star,'minecraft:glass','minecraft:obsidian','minecraft:obsidian','minecraft:obsidian'].forEach(id=>a.add(Item.of(id)));return Input.of(3,3,a);}
        var normal=input('minecraft:nether_star'), menu=input('kubejs:server_menu');
        checks['原版信标配方接受普通星且产出信标']=recipe.matches(normal,p.level) && String(recipe.assemble(normal,server.registryAccess()).id)==='minecraft:beacon';
        checks['原版信标配方拒绝新版菜单']=!recipe.matches(menu,p.level);
        close();
        var Menu=Java.loadClass('net.minecraft.world.inventory.CraftingMenu');
        var Access=Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess');
        var Pos=Java.loadClass('net.minecraft.core.BlockPos');
        var m=new Menu(1,inv(),Access.create(p.level,new Pos(0,100,0))); p.containerMenu=m;
        function fill(star) {['minecraft:glass','minecraft:glass','minecraft:glass','minecraft:glass',star,'minecraft:glass','minecraft:obsidian','minecraft:obsidian','minecraft:obsidian'].forEach((id,i)=>m.getSlot(i+1).set(Item.of(id)));}
        fill('kubejs:server_menu');
        m.clicked(0,0,Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP,p);
        checks['工作台新版菜单不能合成且不消耗']=m.getCarried().isEmpty() && String(m.getSlot(5).getItem().id)==='kubejs:server_menu';
        fill('minecraft:nether_star');
        m.clicked(0,0,Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP,p);
        checks['工作台普通星合成信标并消耗']=String(m.getCarried().id)==='minecraft:beacon' && m.getSlot(5).getItem().isEmpty();
        m.setCarried(Item.of('minecraft:air')); close();
        var tags=Item.of('kubejs:server_menu').getTags(); notes['新版菜单标签']=String(tags);
        checks['新版菜单无下界之星材料标签']=String(tags).indexOf('nether_star')<0;
      });
      clear(); server.getCommands().performPrefixedCommand(p.createCommandSourceStack(),'menu');
      } else if(phase==='menu_check') {
        checks['非管理员menu打开并补回']=!p.createCommandSourceStack().hasPermission(2) && p.containerMenu!==p.inventoryMenu && count('kubejs:server_menu')===1;
        notes['命令后菜单数量']=count('kubejs:server_menu');
        close(); server.getCommands().performPrefixedCommand(p.createCommandSourceStack(),'menu');
      } else if(phase==='repeat_check') {
        checks['重复menu不复制']=count('kubejs:server_menu')===1;
        clear(); for(var i=0;i<36;i++)inv().setItem(i,Item.of('minecraft:cobblestone',64));
        server.getCommands().performPrefixedCommand(p.createCommandSourceStack(),'menu');
      } else if(phase==='full_check') {
        checks['满背包打开且每槽原物保留']=p.containerMenu!==p.inventoryMenu;
        for(var j=0;j<36;j++) checks['满背包打开且每槽原物保留']=checks['满背包打开且每槽原物保留'] && String(inv().getItem(j).id)==='minecraft:cobblestone' && inv().getItem(j).getCount()===64;
      }
    } catch(err) {error=String(err);}
    finally {if(phase==='full_check'||error) {if(p)close();notes['清理']=LDTest.cleanup(server);}}
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
    return 1;
  }))));
