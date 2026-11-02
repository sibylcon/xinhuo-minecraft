// 仅本地独立测试身份，日期参数模拟8个自然日；不计入真人游玩证明。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4b-growth').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,checks={},metrics={};var check=(k,v)=>{checks[k]=!!v;if(!v)throw Error(k);};
 var UUID=Java.loadClass('java.util.UUID'),Profile=Java.loadClass('com.mojang.authlib.GameProfile'),Factory=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation'),Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
 var p=Factory.get(s.overworld(),new Profile(UUID.fromString('b699a398-9e31-4189-a77a-000000004b11'),'LD4BGrowth'));
 try{
  LDShop.load(s);var ledger=LDShop.getLedger(),id=String(p.uuid);delete ledger.players[id];delete ledger.pending[id];LDShop.persist();p.inventory.clearContent();
  LDShop.cats.forEach(k=>LDShop.category(k).erase(p));
  var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'),IO=Java.loadClass('net.minecraft.nbt.NbtIo'),LR=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var save=pl=>IO.writeCompressed(pl.saveWithoutId(new NBT()),String(s.getWorldPath(LR.PLAYER_DATA_DIR))+'/'+id+'.dat');
  var tx=(kind,key,date)=>LDShop.transact(s,p,kind,key,date,save),c=LDShop.category('farming');
  check('starting_2',c.getPointsLeft(p)===2);
  for(var i=1;i<=8;i++){
   p.inventory.add(Item.of('minecraft:wheat',32));tx('sell','grain','2026-11-0'+i);
   check('practice_day/'+i,c.getPoints(p,RL.parse('liandong:practice'))===i);
  }
  check('eight_orders_160',LDShop.balance(LDShop.snapshot(p))===160);
  tx('study','farming','2026-11-08');tx('study','farming','2026-11-08');
  check('two_studies_no_grant',LDShop.balance(LDShop.snapshot(p))===0&&c.getPointsLeft(p)===12);
  for(var i=1;i<=6;i++)c.getSkill('node_'+i).get().unlock(p);
  check('full_tree_without_quests',c.getSpentPoints(p)===12);
  p.inventory.add(Item.of('minecraft:wheat',32));tx('sell','grain','2026-11-09');
  check('practice_stays_8',c.getPoints(p,RL.parse('liandong:practice'))===8);
  tx('reset','farming','2026-11-09');check('reset_20_preserves_points',LDShop.balance(LDShop.snapshot(p))===0&&c.getSpentPoints(p)===0&&c.getPointsLeft(p)===12);
  var a=LDShop.snapshot(p);LDShop.money(a,100);LDShop.apply(p,a);
  var refused=false;try{tx('reset','farming','2026-11-09');}catch(err){refused=true;}
  check('empty_reset_no_charge',refused&&LDShop.balance(LDShop.snapshot(p))===100);
  LDShop.cats.forEach(k=>{
   var cat=LDShop.category(k);cat.addPoints(p,RL.parse('liandong:test'),20);
   var defs=JsonIO.read('kubejs/data/liandong/puffish_skills/categories/'+k+'/definitions.json'),expect={},base={};
   Object.keys(defs).forEach(n=>defs[n].rewards.forEach(r=>{var d=r.data;expect[d.attribute]=(expect[d.attribute]||0)+Number(d.value);if(base[d.attribute]===undefined)base[d.attribute]=p.getAttributeValue(Reg.ATTRIBUTE.getHolder(RL.parse(d.attribute)).get());}));
   for(var n=1;n<=6;n++)cat.getSkill('node_'+n).get().unlock(p);
   Object.keys(expect).forEach(attr=>{var actual=p.getAttributeValue(Reg.ATTRIBUTE.getHolder(RL.parse(attr)).get()),want=base[attr]+expect[attr]*(attr==='minecraft:generic.movement_speed'?0.1:1);metrics[k+'/'+attr]={before:base[attr],after:actual,expected:want};check('attribute/'+k+'/'+attr,Math.abs(actual-want)<0.000001);});
   cat.resetSkills(p);Object.keys(base).forEach(attr=>check('reset/'+k+'/'+attr,Math.abs(p.getAttributeValue(Reg.ATTRIBUTE.getHolder(RL.parse(attr)).get())-base[attr])<0.000001));
  });
 }catch(err){metrics.error=String(err);console.error('[B成长] '+err);}
 JsonIO.write('kubejs/exported/stage4b-growth.json',{checks:checks,metrics:metrics,failed:Object.keys(checks).filter(k=>!checks[k])});return 1;
})));
