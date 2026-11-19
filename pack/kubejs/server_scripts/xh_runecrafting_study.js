// 铁魔法有限铭刻研究：完成与归还仅建立短期内存凭据，确认时才写首证。
var XHRunecraftingStudy=(()=>{
 var SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer'),Identity=Java.loadClass('java.util.IdentityHashMap'),Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus');
 var names={'irons_spellbooks:firebolt':'火矢 · 远程攻击','irons_spellbooks:heal':'治疗 · 自我恢复'}, pending={};
 function same(a,b){if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b);}
 function eligible(p){return p instanceof SP && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator() && same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p);}
 function records(row){if(row===undefined)return {};if(!row||typeof row!=='object'||Array.isArray(row))throw Error('玩家账本异常');var v=row.xh_runecrafting_study_v1;if(v===undefined)return {};if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!Object.prototype.hasOwnProperty.call(names,k)||v[k]!==true))throw Error('铭刻记录异常');return v;}
 function event(e){var p=e.getPlayer(),key=String(p.uuid), menu=e.getMenu(), job=pending[key];if(!eligible(p)){delete pending[key];return;}
  if(e.isReturned()){if(job&&same(job.player,p)&&same(job.menu,menu)&&Number(p.server.tickCount)<=job.until)job.ready=true;return;}
  var id=String(e.getSpell());if(!names[id]||!same(p.containerMenu,menu)||!LDAccess.allowed(p,1))return;
  if(!job||!same(job.player,p)||!same(job.menu,menu)||job.ready||Number(p.server.tickCount)>job.until)job={player:p,menu:menu,ids:{},actions:0,ready:false,until:Number(p.server.tickCount)+12000};
  job.ids[id]=true;job.actions=Math.min(10,job.actions+1);pending[key]=job;p.tell('§a铭刻完成：关闭铭刻台后输入 /rune_confirm 确认研究；购买卷轴也可，不代表亲自制卷。');
 }
 function progress(p){var l=LDShop.getLedger(),u=String(p.uuid);if(!l||l.pending[u])throw Error('账本或事务待恢复');var v=records(l.players[u]);return Object.keys(names).map(k=>({id:k,name:names[k],done:v[k]===true}));}
 function show(p){p.tell('§6铭刻研究：关台后输入 /rune_confirm 确认。仅本人消耗卷轴完成；首证各一次，练习每日最多10次；候选20分钟内有效，掉线或重启丢失。');progress(p).forEach(r=>p.tell((r.done?'§a已完成 ':'§e待完成 ')+r.name));p.tell('§7本研究从二阶开拓起记录；各需原生法术卷轴与书中槽位。火矢用于攻击，治疗用于恢复，槽位互相取舍；卷轴可交易；三阶精工可用卷轴锻造台，具体墨水和媒介看JEI。');p.tell('§7铭刻后仍按原规则施法与消耗；研究及练习提供符文经验；综合成长受池上限影响，不解锁法术或新增属性。');}
 function confirm(p){if(!eligible(p))throw Error('仅当前在线生存或冒险玩家可确认');var u=String(p.uuid), job=pending[u];if(!job||!same(job.player,p)||!job.ready||Number(p.server.tickCount)>job.until){delete pending[u];throw Error('没有可确认的完成凭据，请重新铭刻并关闭台');}
  if(!Menus.isInventoryMenuIdle(p))throw Error('请关闭其他菜单并放下鼠标携带物品后再确认');
  var l=LDShop.getLedger();if(!l||l.pending[u])throw Error('本人事务待恢复');
  var prior=l.players[u];if(prior!==undefined&&(!prior||typeof prior!=='object'||Array.isArray(prior)))throw Error('玩家账本异常');
  var before=JSON.parse(JSON.stringify(prior===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:prior)),next=JSON.parse(JSON.stringify(before)),marks=records(next);
  var ids=Object.keys(job.ids).filter(id=>names[id]&&!marks[id]);
  var actions=job.actions; delete pending[u]; // 本次实际消费凭据只能使用一次。
  ids.forEach(id=>marks[id]=true);next.xh_runecrafting_study_v1=marks;
  var practice=LDSkills.masteryPractice(next,'runecrafting',LDSkills.level(p,'runecrafting') >= LDSkills.cfg.cats.runecrafting.max_level ? 0 : actions,LDSkills.level(p,'runecrafting')), amount=120*ids.length+practice;
  LDSkills.migrate(p);if(l.pending[u])throw Error('本人事务待恢复');
  var reward=LDShop.skillReward(p,'runecrafting',amount);if(!reward){p.tell('§e今日铭刻练习额度已满。');return;}
  var tx=String(Java.loadClass('java.util.UUID').randomUUID());
  l.players[u]=next;l.pending[u]={version:2,tx:tx,before:before,kind:'runecrafting_study',key:ids.join(','),skillReward:reward};
  LDShop.persist();p.persistentData.putString('liandong_shop_tx',tx);LDShop.savePlayer(p.server,p);LDShop.completeReward(p,l.pending[u]);delete pending[u];LDSkillFeedback.later(p);p.tell('§a铭刻首证 '+ids.length+' 项，符文经验 +'+amount+'（练习每日最多10次）。');
 }
 function forget(p){var u=String(p.uuid),j=pending[u];if(j&&same(j.player,p))delete pending[u];}
 return {event:event,progress:progress,show:show,confirm:confirm,forget:forget};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('cn.xinhuo.region.InscriptionStudyEvent'),e=>XHRunecraftingStudy.event(e));
PlayerEvents.loggedOut(e=>XHRunecraftingStudy.forget(e.player));
ServerEvents.commandRegistry(e=>{e.register(e.commands.literal('rune_study').executes(c=>{var p=c.source.getPlayerOrException();try{XHRunecraftingStudy.show(p);return 1;}catch(err){p.tell('§c'+String(err));return 0;}}));e.register(e.commands.literal('rune_confirm').executes(c=>{var p=c.source.getPlayerOrException();try{XHRunecraftingStudy.confirm(p);return 1;}catch(err){p.tell('§c'+String(err));return 0;}}));});
