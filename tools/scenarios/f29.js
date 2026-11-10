// PHASES: run
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
.then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
.requires(s => s.hasPermission(2)).executes(ctx => {
 var server=ctx.source.server, checks={}, notes={}, error='';
 try {
 var EH=Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
 var M=Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
 var R=Java.loadClass('net.minecraft.core.registries.Registries');
 var K=Java.loadClass('net.minecraft.resources.ResourceKey');
 var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
 var p=LDTest.player(server,'F29');
 p.giveExperienceLevels(1000);
 var holder=function(id){return server.registryAccess().registryOrThrow(R.ENCHANTMENT).getHolderOrThrow(K.create(R.ENCHANTMENT,RL.parse(id)));};
 var weapon=holder('liandong:quench_weapon'), armor=holder('liandong:quench_armor');
 var make=function(id,h,n){var s=Item.of(id),m=new M(EH.getEnchantmentsForCrafting(s));m.set(h,n);EH.setEnchantments(s,m.toImmutable());return s;};
 var lv=function(s,h){return EH.getEnchantmentsForCrafting(s).getLevel(h);};
 var combine=function(a,b){
   console.info("[F29] 合并 "+a+" + "+b);
   var menu=new (Java.loadClass('net.minecraft.world.inventory.AnvilMenu'))(1,p.getInventory());
   menu.getSlot(0).set(a); menu.getSlot(1).set(b);menu.createResult();
   console.info("[F29] 已计算铁砧");
   var result=menu.getSlot(2).getItem().copy();
   if(!result.isEmpty()) menu.getSlot(2).onTake(p,result);
   return result;
 };
 [weapon,armor].forEach(function(h){
 var id=h===weapon?'minecraft:diamond_sword':'minecraft:diamond_chestplate';
 [1,3,7,10].forEach(function(n){
 [[id,id],[id,'minecraft:enchanted_book'],['minecraft:enchanted_book','minecraft:enchanted_book']].forEach(function(pair){
 var out=combine(make(pair[0],h,n),make(pair[1],h,n));
 checks[String(h.getKey().location())+n+pair.join('+')]=!out.isEmpty()&&lv(out,h)===n;
 });
 });
 var out=combine(Item.of(id),make('minecraft:enchanted_book',h,7));
 checks[id+'继承七级']=!out.isEmpty()&&lv(out,h)===7;
 });
 var sharp=holder('minecraft:sharpness');
 var a=make('minecraft:diamond_sword',weapon,3),b=a.copy();
 var m=new M(EH.getEnchantmentsForCrafting(a));m.set(sharp,2);EH.setEnchantments(a,m.toImmutable());
 EH.setEnchantments(b,m.toImmutable());
 var out=combine(a,b);
 checks['普通锋利仍升三级']=lv(out,sharp)===3&&lv(out,weapon)===3;
 ['scrap_tome','improved_scrap_tome','extraction_tome'].forEach(function(id){
 var out=combine(make('minecraft:diamond_sword',weapon,7),Item.of('apothic_enchanting:'+id));
 notes[id]=String(out);
 checks[id+'不升等级']=!out.isEmpty()&&lv(out,weapon)<=7&&lv(out,weapon)>0;
 });
 JsonIO.write("kubejs/exported/scenario.json",{checks:checks,notes:notes,error:"标签及后续未完成"});
 console.info("[F29] 卷册结束");
 var Tag=Java.loadClass('net.minecraft.tags.TagKey');
 var tagged=function(h,id){var set=server.registryAccess().registryOrThrow(R.ENCHANTMENT).getTag(Tag.create(R.ENCHANTMENT,RL.parse(id)));return set.isPresent()&&set.get().contains(h);};
 [weapon,armor].forEach(function(h){
 checks[String(h.getKey().location())+'打印禁用']=tagged(h,'create_enchantment_industry:printer/deny');
 checks[String(h.getKey().location())+'附魔台无来源']=!tagged(h,'minecraft:in_enchanting_table');
 });
 var grind=new (Java.loadClass('net.minecraft.world.inventory.GrindstoneMenu'))(2,p.getInventory());
 grind.getSlot(0).set(make('minecraft:diamond_sword',weapon,7));
 var clean=grind.getSlot(2).getItem();
 checks['砂轮清除淬炼']=!clean.isEmpty()&&lv(clean,weapon)===0;
 console.info("[F29] 砂轮结束");
 var Tile=Java.loadClass('dev.shadowsoffire.apothic_enchanting.library.EnchLibraryTile$BasicLibraryTile');
 var BP=Java.loadClass('net.minecraft.core.BlockPos');
 var block=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK.get(RL.parse('apothic_enchanting:library'));
 var lib=new Tile(new BP(0,200,0),block.defaultBlockState());
 lib.setLevel(server.overworld());
 [weapon,armor].forEach(function(h){
 for(var i=0;i<16;i++)lib.depositBook(make('minecraft:enchanted_book',h,1));
 checks[String(h.getKey().location())+'图书馆十六本一级不能取二级']=!lib.canExtract(h,2,0)&&lib.canExtract(h,1,0);
 lib.depositBook(make('minecraft:enchanted_book',h,7));
 checks[String(h.getKey().location())+'图书馆七级继承']=lib.canExtract(h,7,0)&&!lib.canExtract(h,8,0);
 });
 }catch(err){error=String(err);console.error('[F29] '+err);}
 finally{LDTest.cleanup(server);}
 JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
}))));
