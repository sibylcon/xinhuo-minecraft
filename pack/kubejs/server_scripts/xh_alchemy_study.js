// 炼药研究：玩家明确指向台并发起限时研究；仅确认原生生产后的有限配方首证。
var XHAlchemyStudy = (() => {
  var SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'), Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Menu=Java.loadClass('net.minecraft.world.inventory.BrewingStandMenu'), Stand=Java.loadClass('net.minecraft.world.level.block.entity.BrewingStandBlockEntity');
  var Stack=Java.loadClass('net.minecraft.world.item.ItemStack'), Items=Java.loadClass('net.minecraft.world.item.Items');
  var Potions=Java.loadClass('net.minecraft.world.item.alchemy.PotionContents'), Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var RL=Java.loadClass('net.minecraft.resources.ResourceLocation'), Identity=Java.loadClass('java.util.IdentityHashMap');
  var cfg=JSON.parse(String(JsonIO.readString('kubejs/config/xh_alchemy_study.json'))), arms={}, captures=new Identity();
  function same(a,b) { if (!a || !b) return false; var m=new Identity();m.put(a,true);return m.containsKey(b); }
  function lv(e) { return typeof e.level==='function'?e.level():e.level; }
  function eligible(p) { return p instanceof SP && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function potion(id) { var h=Reg.POTION.getHolder(RL.parse('minecraft:'+id)); if(!h.isPresent())throw Error('药剂不可用'); return Potions.createItemStack(Items.POTION,h.get()); }
  function equals(a,b) { return Stack.isSameItemSameComponents(a,b) && Number(a.getCount())===Number(b.getCount()); }
  function online(p) { return same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p); }
  function viewers(p,stand) {
    var out=[], list=p.server.getPlayerList().getPlayers();
    for(var i=0;i<list.size();i++){var q=list.get(i),m=q.containerMenu;if(m instanceof Menu && same(m.getSlot(0).container,stand))out.push(q);}
    return out;
  }
  function arm(p) {
    if(!eligible(p))throw Error('只有生存或冒险玩家可以研究');
    var hit=p.pick(5,0,false), pos=hit.getBlockPos(), level=lv(p), stand=level.getBlockEntity(pos);
    if(!(stand instanceof Stand))throw Error('请面向五格内的酿造台');
    arms[String(p.uuid)]={player:p,level:level,pos:pos.immutable(),stand:stand,until:Number(p.server.tickCount)+1200};
    p.tell('§a研究已开始：请打开该酿造台，等待目录药剂酿造完成（60秒内）。');
  }
  function valid(a) {
    var p=a.player,m=p.containerMenu;
    if(!eligible(p)||!online(p)||Number(p.server.tickCount)>a.until||!same(lv(p),a.level)||!a.level.hasChunkAt(a.pos)||!same(a.level.getBlockEntity(a.pos),a.stand))return false;
    if(!a.menu||!same(m,a.menu)||!(m instanceof Menu)||!same(m.getSlot(0).container,a.stand)||!m.stillValid(p))return false;
    var v=viewers(p,a.stand);return v.length===1&&same(v[0],p);
  }
  function opened(e) {
    var p=e.getEntity(), menu=e.getContainer(), key=String(p.uuid), own=arms[key];
    // 任何人打开该台都使其他研究者的令牌失效，包括短暂开窗。
    if(menu instanceof Menu) {
      var stand=menu.getSlot(0).container;
      Object.keys(arms).forEach(k=>{if(k!==key&&same(arms[k].stand,stand))delete arms[k];});
    }
    if(!own)return;
    if(!eligible(p)||!same(p,own.player)||own.menu||!(menu instanceof Menu)||!same(menu.getSlot(0).container,own.stand)) { delete arms[key];return; }
    own.menu=menu;
    if(!valid(own))delete arms[key];
  }
  function closed(e) {
    var p=e.getEntity(),key=String(p.uuid),a=arms[key];
    if(a&&same(a.player,p)&&a.menu&&same(a.menu,e.getContainer()))delete arms[key];
  }
  function tick(server) {
    Object.keys(arms).forEach(k=>{try{var a=arms[k];if(!online(a.player)||Number(server.tickCount)>a.until||!a.level.hasChunkAt(a.pos)||!same(a.level.getBlockEntity(a.pos),a.stand)||(a.menu&&!valid(a)))delete arms[k];}catch(err){delete arms[k];}});
  }
  function records(row) {
    if(row===undefined)return {};
    if(!row||typeof row!=='object'||Array.isArray(row))throw Error('炼药记录异常');
    var v=row.xh_alchemy_study_v1;if(v===undefined)return {};
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!Object.prototype.hasOwnProperty.call(cfg.families,k)||v[k]!==true))throw Error('炼药记录异常');
    return v;
  }
  function progress(p) {
    var l=LDShop.getLedger(),id=String(p.uuid);if(!l||l.pending[id])throw Error('账本待核');
    var marks=records(l.players[id]),keys=Object.keys(cfg.families),missing=keys.filter(k=>marks[k]!==true);
    return {completed:keys.length-missing.length,total:keys.length,missing:missing.map(k=>cfg.families[k].name)};
  }
  function commit(p,id) {
    var l=LDShop.getLedger(),uuid=String(p.uuid);if(!l||l.pending[uuid])throw Error('账本待核');
    var prior=l.players[uuid];if(prior!==undefined&&(!prior||typeof prior!=='object'||Array.isArray(prior)))throw Error('玩家账本异常，保留待核');
    var before=JSON.parse(JSON.stringify(prior===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:prior));
    if(records(before)[id]===true)return;
    var next=JSON.parse(JSON.stringify(before)),marks=records(next),tx=String(Java.loadClass('java.util.UUID').randomUUID());
    marks[id]=true;next.xh_alchemy_study_v1=marks;
    LDSkills.migrate(p);if(l.pending[uuid])throw Error('账本待核');
    var reward=LDShop.skillReward(p,'alchemy',cfg.xp);
    l.players[uuid]=next;l.pending[uuid]={version:2,tx:tx,before:before,kind:'alchemy_study',key:id,skillReward:reward};
    LDShop.persist();p.persistentData.putString('liandong_shop_tx',tx);LDShop.savePlayer(p.server,p);LDShop.completeReward(p,l.pending[uuid]);
    LDSkillFeedback.later(p);p.tell('§a炼药研究：'+cfg.families[id].name+'首证，炼药经验 +'+cfg.xp+'。');
  }
  // 每个实体最多一个在途快照；递归或重复开始使整次研究失效。
  function observation(e) {
    if(e.getLength()!==5)return;
    var level=e.getLevel(),stand=level.getBlockEntity(e.getPos());if(!(stand instanceof Stand))return;
    if(!e.isComplete()) {
      if(captures.containsKey(stand)){captures.put(stand,'invalid');return;}
      var candidates=[];
      Object.keys(arms).forEach(k=>{var a=arms[k];if(same(a.stand,stand)&&same(a.level,level)&&valid(a))candidates.push(a);});
      if(candidates.length!==1)return;
      var a=candidates[0],ingredient=e.getItem(3);if(ingredient.isEmpty())return;
      var family=null,keys=Object.keys(cfg.families);
      for(var j=0;j<keys.length;j++) {
        var row=cfg.families[keys[j]], item=Reg.ITEM.get(RL.parse(row.ingredient));
        if(Stack.isSameItemSameComponents(ingredient,new Stack(item))){family=keys[j];break;}
      }
      if(!family)return;
      var before=[],slot=-1;
      for(var i=0;i<3;i++){var s=e.getItem(i);before.push(s.copy());if(!s.isEmpty()){if(slot!==-1)return;slot=i;}}
      if(slot<0||!equals(before[slot],potion('awkward')))return;
      var c={arm:a,menu:a.player.containerMenu,ingredient:ingredient.copy(),before:before,slot:slot,family:family};
      captures.put(stand,c);
      a.player.server.scheduleInTicks(1,()=>{if(captures.containsKey(stand))captures.remove(stand);});
      return;
    }
    var c=captures.get(stand);captures.remove(stand);
    if(!c||c==='invalid')return;
    var a=c.arm,p=a.player,id=String(p.uuid);
    if(arms[id]!==a||!same(a.level,level)||!same(p.containerMenu,c.menu)||!valid(a))return;
    var now=e.getItem(3),n=Number(c.ingredient.getCount())-1;
    if(n===0 ? !now.isEmpty() : !(Stack.isSameItemSameComponents(now,c.ingredient)&&Number(now.getCount())===n))return;
    var expected=potion(cfg.families[c.family].output);
    for(var i=0;i<3;i++)if(!equals(e.getItem(i),i===c.slot?expected:c.before[i]))return;
    delete arms[id];
    try{commit(p,c.family);}catch(err){console.error('[炼药研究] '+err);p.tell('§c炼药首证暂未确认；重新连接后可再研究。');}
  }
  function forget(p){delete arms[String(p.uuid)];}
  function clearAll(){arms={};}
  return {arm:arm,opened:opened,closed:closed,tick:tick,clearAll:clearAll,observation:observation,forget:forget,progress:progress,cfg:cfg};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('cn.xinhuo.region.AlchemyBrewCompleteEvent'),e=>{try{XHAlchemyStudy.observation(e);}catch(err){console.error('[炼药研究] 证据未确认 '+err);}});
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerContainerEvent$Open'),e=>{try{XHAlchemyStudy.opened(e);}catch(err){XHAlchemyStudy.clearAll();}});
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerContainerEvent$Close'),e=>{try{XHAlchemyStudy.closed(e);}catch(err){XHAlchemyStudy.clearAll();}});
ServerEvents.tick(e=>{try{XHAlchemyStudy.tick(e.server);}catch(err){XHAlchemyStudy.clearAll();console.error('[炼药研究] 令牌检查失败 '+err);}});
PlayerEvents.loggedOut(e=>XHAlchemyStudy.forget(e.player));
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('alchemy_study').executes(c=>{try{XHAlchemyStudy.arm(c.source.getPlayerOrException());return 1;}catch(err){c.source.getPlayerOrException().tell('§c'+String(err.message||err));return 0;}})));
