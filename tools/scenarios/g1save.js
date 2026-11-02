// PHASES: run
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
.then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
 var server=ctx.source.server, checks={}, notes={}, error='';
 try {
  var GP=Java.loadClass('com.mojang.authlib.GameProfile'), UUID=Java.loadClass('java.util.UUID');
  var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'), IO=Java.loadClass('net.minecraft.nbt.NbtIo'), R=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var p=LDTest.player(server,'G1Fixed',new GP(UUID.fromString('f13a0a2c-3ce9-4b7a-891f-6c88922fa101'),'G1Fixed'));
  var id='liandong:ld_stage_1', before=p.stages.has(id), added=p.stages.add(id);
  p.persistentData.putInt('g1_stage_floor',1);
  var path=String(server.getWorldPath(R.PLAYER_DATA_DIR))+'/'+p.uuid+'.dat';
  IO.writeCompressed(p.saveWithoutId(new NBT()),path);
  checks['固定身份从无阶段授予']=!before && p.stages.has(id) && added;
  notes['身份与文件']={uuid:String(p.uuid),path:path};
 } catch(err){error=String(err)} finally {LDTest.cleanup(server)}
 JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
}))));
