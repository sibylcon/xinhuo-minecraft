// PHASES: run
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
.then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
 var server=ctx.source.server, checks={}, notes={}, error='';
 try {
  var IS=Java.loadClass('net.minecraft.world.item.ItemStack'), IO=Java.loadClass('net.minecraft.nbt.NbtIo'), Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter');
  var BW=Java.loadClass('net.p3pp3rf1y.sophisticatedbackpacks.backpack.wrapper.BackpackWrapper');
  var BP=Java.loadClass('net.minecraft.core.BlockPos'), world=server.overworld(), pos=new BP(-150,100,130);
  world.getChunkAt(pos);var be=world.getBlockEntity(pos);
  checks['仓储重启后仍存在']=be!==null;
  if(be){checks['仓储物品跨重启37钻石']=be.getStorageWrapper().getInventoryHandler().getStackInSlot(0).getCount()===37;
   checks['仓储升级跨重启保留']=String(be.getStorageWrapper().getUpgradeHandler().getStackInSlot(0).id)==='sophisticatedstorage:pickup_upgrade';}
  var bag=IS.parseOptional(server.registryAccess(),IO.readCompressed('scenario-tmp/k12-newbag.dat',Acc.unlimitedHeap())),wrap=BW.fromStack(bag);
  checks['背包物品跨重启23绿宝石']=wrap.getInventoryHandler().getStackInSlot(0).getCount()===23;
  checks['背包升级跨重启保留']=String(wrap.getUpgradeHandler().getStackInSlot(0).id)==='sophisticatedbackpacks:pickup_upgrade';
  var CT=Java.loadClass('net.minecraft.nbt.CompoundTag');
  var BS=Java.loadClass('net.p3pp3rf1y.sophisticatedbackpacks.backpack.BackpackStorage');
  var db=IO.readCompressed('kubejs/exported/k12-samples/sophisticatedbackpacks.dat',Acc.unlimitedHeap()).getCompound('data');
  var loaded=BS.load(db.copy(),server.registryAccess());
  var round=loaded['save(net.minecraft.nbt.CompoundTag,net.minecraft.core.HolderLookup$Provider)'](new CT(),server.registryAccess());
  checks['真实旧背包全库原生往返相同']=db.equals(round);
  notes['旧数据库背包数']=db.getList('backpackContents',10).size();
  var raw=IO.readCompressed('kubejs/exported/k12-samples/bf8d35e7-7736-40cc-9a19-ce5987980bae.dat',Acc.unlimitedHeap());
  var items=raw.getList('Inventory',10),count=0,nonempty=0;
  for(var i=0;i<items.size();i++) {
   var tag=items.getCompound(i);
   if(!String(tag.getString('id')).startsWith('sophisticatedbackpacks:'))continue;
   var old=IS.parseOptional(server.registryAccess(),tag),bw=BW.fromStack(old);
   var clone=IS.parseOptional(server.registryAccess(),old.save(server.registryAccess()));
   checks['真实旧玩家背包组件原生往返相同']=IS.isSameItemSameComponents(old,clone);
   var slots=bw.getInventoryHandler();
   for(var j=0;j<slots.getSlots();j++) if(!slots.getStackInSlot(j).isEmpty())nonempty++;
   checks['真实旧背包物品栏已读取']=slots.getSlots()>0 && nonempty>0;
   count++;
  }
  checks['真实旧玩家背包样本非空']=count>0;
  notes['旧背包样本数']=count;notes['旧背包非空槽']=nonempty;
 }catch(err){error=String(err)+' '+(err.stack||'');}
 JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
}))));
