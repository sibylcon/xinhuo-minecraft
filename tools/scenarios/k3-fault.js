// PHASES: run
// 配合 work/k3-fault-run.py：只在临时测试期间把体温类名改错，最终必恢复生产源。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server=ctx.source.server, checks={}, notes={}, error='', p=null;
    try {
      p=LDTest.player(server,'LDK3Fault');
      var API=Java.loadClass('net.puffish.skillsmod.api.SkillsAPI'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
      LDSkills.CATS.forEach(id=>API.getCategory(RL.parse('liandong:'+id)).get().unlock(p));
      p.getInventory().setItem(0,Item.of('minecraft:diamond',3));
      LDGui.open(p,'main');
      var g=p.containerMenu.data, C=Java.loadClass('net.minecraft.core.component.DataComponents');
      var lore=g.getSlot(4,0).getItem().get(C.LORE), lines=[], it=lore.lines().iterator();
      while(it.hasNext())lines.push(String(it.next().getString()));
      checks['外部类读取失败时主页仍打开']=String(g.getSlot(4,0).getItem().id)==='minecraft:player_head' && String(g.getSlot(4,5).getItem().id)==='minecraft:barrier';
      checks['体温明确显示暂时读不到']=lines.some(s=>s.indexOf('体温 暂时读不到')>=0);
      checks['饮食与统计仍正常']=lines.some(s=>s.indexOf('饮食多样 0.0')>=0) && lines.every(s=>s.indexOf('在线统计 暂时读不到')<0);
      checks['异常不影响背包']=String(p.getInventory().getItem(0).id)==='minecraft:diamond' && p.getInventory().getItem(0).getCount()===3;
      notes['故障档案说明']=lines;
    }catch(err){error=String(err);}
    finally{
      if(p && p.containerMenu!==p.inventoryMenu)p.doCloseContainer();
      LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
  }))));
