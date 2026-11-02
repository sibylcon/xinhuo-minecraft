// PHASES: setup,wait:20,check
var g1player;
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
.then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
 var server=ctx.source.server, phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))), checks={}, notes={}, error='';
 try {
  var GP=Java.loadClass('com.mojang.authlib.GameProfile'), UUID=Java.loadClass('java.util.UUID'), IO=Java.loadClass('net.minecraft.nbt.NbtIo'), Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter'), R=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var id='liandong:ld_stage_1';
  {
   g1player=LDTest.player(server,'G1Fixed',new GP(UUID.fromString('f13a0a2c-3ce9-4b7a-891f-6c88922fa101'),'G1Fixed'));
   var path=String(server.getWorldPath(R.PLAYER_DATA_DIR))+'/'+g1player.uuid+'.dat';
   g1player.load(IO.readCompressed(path,Acc.unlimitedHeap()));
   if(phase==='setup') {
   checks['跨重启读取个人阶段']=g1player.stages.has(id);
   checks['跨重启读取持久标记']=g1player.persistentData.getInt('g1_stage_floor')===1;
   notes['身份与文件']={uuid:String(g1player.uuid),path:path};
   server.runCommandSilent('reload');
   server.runCommandSilent('progressivestages reload');
   } else {
   checks['重载后阶段仍在']=g1player.stages.has(id);
   var repeated=g1player.stages.add(id); checks['已有阶段重复授予无变化']=repeated===false;
   g1player.stages.remove(id); var removed=!g1player.stages.has(id);
   if(g1player.persistentData.getInt('g1_stage_floor')>=1) g1player.stages.add(id);
   checks['模拟登录补回阶段']=removed && g1player.stages.has(id);
   notes['范围']='手动执行登录逻辑，未触发真实登录事件；重载命令结果须查日志';
   }
  }
 } catch(err){error=String(err)}
 JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
}))));
