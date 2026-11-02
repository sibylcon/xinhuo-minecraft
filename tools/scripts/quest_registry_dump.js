// E2b 本地运行时注册表导出；仅复制到测试服。
ServerEvents.loaded(e=>{
 var s=e.server, B=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries'),R=Java.loadClass('net.minecraft.core.registries.Registries');
 var out={registries:{},tags:{},origin:{server:'local test-server',time:String(new Date())}};
 function dump(kind,reg){
  var ids=[];reg.keySet().forEach(x=>ids.push(String(x)));out.registries[kind]=ids.sort();
  var tags={};reg.getTags().forEach(pair=>{var a=[];pair.getSecond().forEach(h=>a.push(String(reg.getKey(h.value()))));tags[String(pair.getFirst().location())]=a.sort();});out.tags[kind]=tags;
 }
 dump('items',B.ITEM);dump('fluids',B.FLUID);dump('entities',B.ENTITY_TYPE);dump('stats',B.CUSTOM_STAT);
 dump('biomes',s.registryAccess().registryOrThrow(R.BIOME));dump('structures',s.registryAccess().registryOrThrow(R.STRUCTURE));dump('dimensions',s.registryAccess().registryOrThrow(R.LEVEL_STEM));
 var adv=[];s.getAdvancements().getAllAdvancements().forEach(x=>adv.push(String(x.id())));out.registries.advancements=adv.sort();out.tags.advancements={};
 JsonIO.write('kubejs/exported/e2b-registry-raw.json',out);console.info('E2B registry exported');
});
