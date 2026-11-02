// E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
// F1 最终源真实 ServerPlayer / CustomChestMenu.clicked 回归；只复制到本地测试服。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('f1-repair-test').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server, checks={}, steps=[],p=null, originalTransact=LDShop.transact;
 var check=(k,v)=>{checks[k]=!!v;if(!v)throw Error(k);};
 var UUID=Java.loadClass('java.util.UUID'), Profile=Java.loadClass('com.mojang.authlib.GameProfile');
 var RL=Java.loadClass('net.minecraft.resources.ResourceLocation'),CT=Java.loadClass('net.minecraft.world.inventory.ClickType');
 var Comp=Java.loadClass('net.minecraft.core.component.DataComponents');
 var report={checks:checks,steps:steps,scope:'对级：真实ServerPlayer，原生clicked；无真实网络客户端'};
 function inv(){return LDShop.snapshot(p).map(x=>x.isEmpty()?'empty':String(x.save(s.registryAccess())));}
 function bal(){return LDShop.balance(LDShop.snapshot(p));}
 function count(id){var n=0;LDShop.snapshot(p).forEach(x=>{if(String(x.id)===id)n+=x.count;});return n;}
 function result(){var x=p.containerMenu.data.slots[49].item;return String(x);}
 function click(slot,button,shift){p.containerMenu.clicked(slot,button||0,shift?CT.QUICK_MOVE:CT.PICKUP,p);}
 function log(name){steps.push({name:name,balance:bal(),wheat:count('minecraft:wheat'),ledger:JSON.parse(JSON.stringify(LDShop.getLedger().players[String(p.uuid)]||{})),inventory:inv()});}
 function open(page){LDGui.open(p,page);check('menu/'+steps.length,String(p.containerMenu).indexOf('CustomChestMenu')>=0);}
 try{
  var SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),CI=Java.loadClass('net.minecraft.server.level.ClientInformation');
  var fp=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(s.overworld(),new Profile(UUID.randomUUID(),'F1Connection'));
  p=new SP(s,s.overworld(),new Profile(UUID.randomUUID(),'F1Repair'),CI.createDefault());p.connection=fp.connection;
  LDShop.load(s);report.player=String(p.uuid);
  // 非联网测试对象不在在线玩家列表；只替换事务已有的保存适配器，保留真实NBT落盘和事务核验。
  var NbtIo=Java.loadClass('net.minecraft.nbt.NbtIo'),NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'),LR=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  LDShop.transact=function(server,pl,kind,key){return originalTransact(server,pl,kind,key,undefined,function(pp){NbtIo.writeCompressed(pp.saveWithoutId(new NBT()),String(s.getWorldPath(LR.PLAYER_DATA_DIR))+'/'+String(pp.uuid)+'.dat');});};
  report.save_adapter='原生NbtIo.writeCompressed；未测在线PlayerList.saveAll默认分支';
  p.getInventory().setStackInSlot(0,Item.of('minecraft:clock').withCustomName(Text.gold('F1背包守恒时钟')));
  p.getInventory().setStackInSlot(1,Item.of('minecraft:wheat',64));
  p.getInventory().setStackInSlot(2,Item.of('minecraft:wheat',32));
  log('baseline');var original=JSON.stringify(inv());
  open('main');check('open_preserves_inventory',JSON.stringify(inv())===original);
  click(10);check('orders_navigation',String(p.containerMenu.data.slots[9].item.id)==='minecraft:wheat');
  click(9);log('grain_first');check('grain_first',count('minecraft:wheat')===64&&bal()===20&&LDShop.getLedger().players[String(p.uuid)].orders===1);
  click(9);log('grain_second');check('grain_second',count('minecraft:wheat')===32&&bal()===40&&LDShop.getLedger().players[String(p.uuid)].orders===2);
  var before=JSON.stringify(inv());click(9);log('grain_third_rejected');check('grain_third_no_mutation',JSON.stringify(inv())===before&&LDShop.getLedger().players[String(p.uuid)].orders===2);
  // 结果条的自定义名/说明从真实ItemStack组件读取。
  var rr=String(p.containerMenu.data.slots[49].item.get(Comp.LORE));report.quota_failure=rr;check('quota_failure_visible',rr.indexOf('今日订单额度已用完')>=0);
  click(45);check('return_main',String(p.containerMenu.data.slots[40].item.id)==='minecraft:barrier');
  click(40);check('mouse_close',p.containerMenu===p.inventoryMenu);check('close_keeps_inventory',JSON.stringify(inv())===before);
  for(var i=0;i<3;i++){open('main');click(40,i===1?1:0,i===2);check('close_variant/'+i,p.containerMenu===p.inventoryMenu&&JSON.stringify(inv())===before);}
  // 只给新生成的测试玩家加钱；不操作任何已有玩家。
  var a=LDShop.snapshot(p);LDShop.money(a,5000);LDShop.apply(p,a);log('funded');
  open('shop');var goods=Object.keys(LDShop.cfg.goods),slots=[20,22,24];
  goods.forEach((k,i)=>{var g=LDShop.cfg.goods[k],b=bal(),n=count(g.item);click(slots[i]);log('buy/'+k);check('buy/'+k,bal()===b-g.cost&&count(g.item)===n+g.count);});
  click(53);check('shop_close',p.containerMenu===p.inventoryMenu);
  open('skills');var ss=[10,12,14,19,21,23];
  LDShop.cats.forEach((cat,i)=>{
   var c=LDShop.category(cat),b=bal();click(ss[i]);check('study/'+cat,c.getPoints(p,RL.parse('liandong:study'))===1&&bal()===b-80);
   c.getSkill('node_1').get().unlock(p);check('spent/'+cat,c.getSpentPoints(p)>0);
   b=bal();click(ss[i],1);check('reset/'+cat,c.getSpentPoints(p)===0&&bal()===b-20&&c.getPoints(p,RL.parse('liandong:study'))===1);
   b=bal();click(ss[i],1);check('empty_reset_rejected/'+cat,bal()===b&&String(p.containerMenu.data.slots[49].item.get(Comp.LORE)).indexOf('无需重置')>=0);
   log('skills/'+cat);
  });
  click(45);click(16);check('info_navigation',String(p.containerMenu.data.slots[19].item.id)==='minecraft:paper');click(45);click(14);
  var keep=JSON.stringify(inv());click(34);check('tree_button_inventory',JSON.stringify(inv())===keep);click(10,0,true);check('tree_shift_inventory',JSON.stringify(inv())===keep);
  click(53);open('main');check('reopen_keeps_transactions',JSON.stringify(inv())===keep);click(40);
  // 原生命令入口用真实玩家命令源，仍走相同事务。
  var command=p.createCommandSourceStack().withPermission(4);
  s.getCommands().getDispatcher().execute('guild',command);check('guild_command',String(p.containerMenu).indexOf('CustomChestMenu')>=0);click(40);
  var oldInv=JSON.stringify(inv());s.getCommands().getDispatcher().execute('guild sell grain',command);check('legacy_sell_quota_rejection',JSON.stringify(inv())===oldInv);
  var oldBalance=bal();s.getCommands().getDispatcher().execute('guild study farming',command);check('legacy_study',bal()===oldBalance-80&&LDShop.category('farming').getPoints(p,RL.parse('liandong:study'))===2);
  // 读回真实保存的玩家NBT，模拟退出后载入；不冒充联网断线测试。
  var keepInv=JSON.stringify(inv()),saved= NbtIo.readCompressed(String(s.getWorldPath(LR.PLAYER_DATA_DIR))+'/'+String(p.uuid)+'.dat',Java.loadClass('net.minecraft.nbt.NbtAccounter').unlimitedHeap());
  var restored=new SP(s,s.overworld(),p.getGameProfile(),CI.createDefault());restored.connection=fp.connection;restored.load(saved);var previous=p;p=restored;
  check('native_nbt_reload_preserves_inventory',JSON.stringify(inv())===keepInv);open('main');check('reloaded_reopen_keeps_inventory',JSON.stringify(inv())===keepInv);click(40);
  check('no_pending_transaction',!LDShop.getLedger().pending[String(p.uuid)]);log('complete');
 }catch(err){report.error=String(err);console.error('F1REPAIR '+err);}
 finally{
  LDShop.transact=originalTransact;
  report.failed=Object.keys(checks).filter(k=>!checks[k]);
  JsonIO.write('kubejs/exported/f1-repair.json',report);console.info('F1REPAIR '+JSON.stringify({error:report.error,failed:report.failed,checks:Object.keys(checks).length}));
 }
 return 1;
})));
