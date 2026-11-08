// PHASES: load,wait:8,check
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
.then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
.requires(s => s.hasPermission(2)).executes(ctx => {
  var server=ctx.source.server, phase=String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
  var checks={},notes={},error='', p=null;
  try {
    var hub=null; server.getAllLevels().forEach(l => {if(String(l.dimension)==='liandong:hub') hub=l;});
    var cfg=LDHubTreasure.cfg, BP=Java.loadClass('net.minecraft.core.BlockPos');
    if(phase==='load') cfg.points.forEach(t => server.runCommandSilent('execute in liandong:hub run forceload add '+t.x+' '+t.z));
    else {
      cfg.points.forEach(t => {
        var ground=new BP(t.x,t.y-1,t.z), feet=new BP(t.x,t.y,t.z), head=new BP(t.x,t.y+1,t.z);
        checks['站位_'+t.id]=!hub.getBlockState(ground).getCollisionShape(hub,ground).isEmpty() && hub.getBlockState(feet).getCollisionShape(hub,feet).isEmpty() && hub.getBlockState(head).getCollisionShape(hub,head).isEmpty();
        if(!checks['站位_'+t.id]) notes['站位_'+t.id]=[String(hub.getBlock(t.x,t.y-1,t.z).id),String(hub.getBlock(t.x,t.y,t.z).id),String(hub.getBlock(t.x,t.y+1,t.z).id)];
      });
      p=LDTest.online(server);
      var move=function(l,t,offset){p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](l,t.x+0.5+(offset||0),t.y,t.z+0.5,0,0);};
      var t=cfg.points[0]; move(server.overworld(),t);
      LDHubTreasure.tick(p,true); checks['主世界同坐标不拾取']=LDHubTreasure.progress(p).done===0;
      move(hub,t,cfg.radius+1);
      var command='execute in liandong:hub run particle minecraft:end_rod '+(t.x+0.5)+' '+(t.y+0.5)+' '+(t.z+0.5)+' 0.12 0.18 0.12 0.01 3 force '+p.getGameProfile().getName();
      notes['定向粒子命令结果']=server.getCommands().getDispatcher().execute(command,server.createCommandSourceStack());
      checks['定向粒子命令可执行']=notes['定向粒子命令结果']===1;
      LDHubTreasure.tick(p,true);
      checks['范围外不拾取']=LDHubTreasure.progress(p).done===0;
      var xp=LDLevel.xp(p); move(hub,t); LDHubTreasure.tick(p,false);
      var gain=LDLevel.xp(p)-xp;
      checks['到点自动拾取']=LDHubTreasure.progress(p).done===1;
      checks['经验按配置发放']=gain===LDLevel.cfg.awards[LDHubTreasure.awardId(t)].xp;
      LDHubTreasure.tick(p,true); checks['重复不发奖励']=LDLevel.xp(p)===xp+gain && LDHubTreasure.progress(p).done===1;
      var attr=p.getAttribute(Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ATTRIBUTE.getHolder(Java.loadClass('net.minecraft.resources.ResourceLocation').parse('minecraft:generic.max_health')).get());
      var id=Java.loadClass('net.minecraft.resources.ResourceLocation').parse('liandong:hub_treasure');
      for(var i=1;i<cfg.points.length;i++) {
        move(hub,cfg.points[i]); LDHubTreasure.tick(p,false);
        if(cfg.milestones.indexOf(i+1)>=0) {
          var expected=cfg.milestones.filter(n=>n<=i+1).length*cfg.health_per;
          checks['生命里程碑_'+(i+1)]=attr.getModifier(id).amount()===expected;
          var health=p.getMaxHealth(); LDHubTreasure.apply(p);LDHubTreasure.apply(p);
          checks['生命不叠加_'+(i+1)]=p.getMaxHealth()===health;
        }
      }
      checks['全点拾取']=LDHubTreasure.progress(p).done===cfg.points.length;
      LDHub.cfg.warps.forEach(w=>{var pr=LDHubTreasure.progress(p,w.id);checks['分岛进度_'+w.id]=pr.done===pr.total && pr.total>0;});
      checks['拾取遥测']=LDHub.telLog.some(line=>String(line).indexOf('treasure ')===0);
      move(server.overworld(),cfg.points[0]);
      p.setHealth(0);p.die(server.overworld().damageSources().genericKill());
      p=LDTest.respawn(server,p);
      var restored=p.getAttribute(Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ATTRIBUTE.getHolder(Java.loadClass('net.minecraft.resources.ResourceLocation').parse('minecraft:generic.max_health')).get()).getModifier(id);
      checks['重生保留全进度']=LDHubTreasure.progress(p).done===cfg.points.length;
      checks['重生自动恢复生命']=restored!==null && restored.amount()===cfg.milestones.length*cfg.health_per;
    }
  } catch(err) {error=String(err);console.error('[h7] '+err+' '+err.stack);}
  if(phase==='check'||error) {
    if(p) p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](server.overworld(),0.5,100,0.5,0,0);
    notes['清理']=LDTest.cleanup(server);
    LDHubTreasure.cfg.points.forEach(t=>server.runCommandSilent('execute in liandong:hub run forceload remove '+t.x+' '+t.z));
  }
  JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
}))));
