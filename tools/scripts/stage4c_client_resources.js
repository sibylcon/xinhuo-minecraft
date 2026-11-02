// 临时客户端资源探针，仅放tools/client-test，不进pack/分发；不驱动界面。
var ldClientTicks=0,ldClientDone=false;
ClientEvents.tick(e=>{
 if(ldClientDone || ++ldClientTicks<160)return;
 try {
  var ldCcResourceLocation=Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ldCcGeckoCache=Java.loadClass('software.bernie.geckolib.cache.GeckoLibCache');
  var ldCcLanguage=Java.loadClass('net.minecraft.locale.Language');
  var fixes=[['born_in_chaos_v1:animations/babyskeleton.animation.json','idle'],['born_in_chaos_v1:animations/babyskeletondeamon.animation.json','idle'],['born_in_chaos_v1:animations/boneimp.animation.json','idle'],['born_in_chaos_v1:animations/scarletpersecutor.animation.json','attack'],['mowziesmobs:animations/elokosa.animation.json','attack_single'],['mowziesmobs:animations/umvuthi.animation.json','supernova']];
  var checks={},animations={};
  fixes.forEach(x=>{var b=ldCcGeckoCache.getBakedAnimations().get(ldCcResourceLocation.parse(x[0]));animations[x[0]]=b?String(b.animations().keySet()):[];checks[x[0]+'/'+x[1]]=b!==null&&b.getAnimation(x[1])!==null;});
  var keys=['block.herbalbrews.stove','block.farmersdelight.stove','item.culturaldelights.beer','item.brewinandchewin.beer','item.culturaldelights.wine','key.puffish_skills.open','key.curios.open.desc','tooltip.relics.researching.research.tip','item.relics.magic_mirror'];
  var translations={};keys.forEach(k=>{var v=String(ldCcLanguage.getInstance().getOrDefault(k));translations[k]=v;checks['translated/'+k]=v!==k&&/[\u3400-\u9fff]/.test(v);});
  var sources={};fixes.forEach(x=>{var r=e.client.getResourceManager().getResource(ldCcResourceLocation.parse(x[0]));sources[x[0]]=r.isPresent()?String(r.get().sourcePackId()):null;});
  JsonIO.write('kubejs/exported/stage4c-client-resources.json',{checks:checks,failed:Object.keys(checks).filter(k=>!checks[k]),animations:animations,translations:translations,sources:sources,scope:'real client resource cache; no GUI or multiplayer claim'});
  console.info('[C客户端资源] '+Object.keys(checks).length+'项，失败 '+Object.keys(checks).filter(k=>!checks[k]).length);ldClientDone=true;
 }catch(err){console.error('[C客户端资源] '+err);ldClientDone=true;}
});
