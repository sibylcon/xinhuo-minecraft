// 附魔台有限首证：事件发生在写成品后、消耗青金石前；下 tick 还需核原生成功统计。
var XHEnchantStudy = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Menu = Java.loadClass('net.minecraft.world.inventory.EnchantmentMenu');
  var Stats = Java.loadClass('net.minecraft.stats.Stats');
  var Enchantments = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
  var Objects = Java.loadClass('java.util.Objects');
  var types = {
    'minecraft:efficiency':'效率', 'minecraft:unbreaking':'耐久', 'minecraft:fortune':'时运',
    'minecraft:silk_touch':'精准采集', 'minecraft:sharpness':'锋利', 'minecraft:smite':'亡灵杀手',
    'minecraft:power':'力量', 'minecraft:punch':'冲击', 'minecraft:protection':'保护',
    'minecraft:fire_protection':'火焰保护', 'minecraft:feather_falling':'摔落保护', 'minecraft:respiration':'水下呼吸'
  };
  var xp = 120, queued = {};
  function eligible(p) { return p instanceof ServerPlayer && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function records(row) {
    if (row === undefined) return {};
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('附魔首证账本异常，保留待核');
    var v=row.xh_enchant_study_v1;
    if (v === undefined) return {};
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k=>!Object.prototype.hasOwnProperty.call(types,k) || v[k] !== true)) throw Error('附魔首证账本异常，保留待核');
    return v;
  }
  function done(p,id) {
    var ledger=LDShop.getLedger();
    if (!ledger) throw Error('账本尚未载入');
    var key=String(p.uuid);
    if (ledger.pending[key]) throw Error('本人事务待恢复，首证暂不可核');
    return records(ledger.players[key])[id] === true;
  }
  function progress(p) {
    var keys=Object.keys(types), missing=keys.filter(id=>!done(p,id));
    return {completed:keys.length-missing.length,total:keys.length,missing:missing.map(id=>types[id])};
  }
  function count(p) {
    var stats=p.getStats();
    // 原生 ServerStatsCounter 用 getValue；KubeJS 的 PlayerStatsJS 包装用 get。
    if (typeof stats.getValue === 'function') return Number(stats.getValue(Stats.CUSTOM,Stats.ENCHANT_ITEM));
    return Number(stats.get(Stats.ENCHANT_ITEM));
  }
  function commit(p,ids,actions) {
    var server=p.server, ledger=LDShop.getLedger();
    if (!ledger) { LDShop.load(server); ledger=LDShop.getLedger(); }
    var uuid=String(p.uuid);
    if (ledger.pending[uuid]) throw Error('已有待恢复事务');
    ids=ids.filter(id=>types[id] && !done(p,id));
    var prior=ledger.players[uuid];
    if (prior!==undefined && (!prior || typeof prior!=='object' || Array.isArray(prior))) throw Error('玩家账本异常，保留待核');
    var before=JSON.parse(JSON.stringify(prior===undefined ? {day:'',earned:0,orders:0,used:{},trained:{}} : prior));
    records(before);
    var tx=String(Java.loadClass('java.util.UUID').randomUUID());
    var next=JSON.parse(JSON.stringify(before)), marks=records(next);
    ids.forEach(id=>marks[id]=true);
    next.xh_enchant_study_v1=marks;
    var practice=LDSkills.masteryPractice(next,'enchanting',LDSkills.level(p,'enchanting') >= LDSkills.cfg.cats.enchanting.max_level ? 0 : actions,LDSkills.level(p,'enchanting'));
    LDSkills.migrate(p); if (ledger.pending[uuid]) throw Error('已有待恢复事务');
    var reward=LDShop.skillReward(p,'enchanting',xp*ids.length+practice);
    if (!reward) return;
    // 首证与 pending 同次持久化；原恢复在未提交时恢复 before，已提交时保留 next。
    ledger.players[uuid]=next;
    ledger.pending[uuid]={version:2,tx:tx,before:before,kind:'enchant_study',key:ids.join(','),skillReward:reward};
    LDShop.persist();
    p.persistentData.putString('liandong_shop_tx',tx);
    LDShop.savePlayer(server,p);
    LDShop.completeReward(p,ledger.pending[uuid]);
    LDSkillFeedback.later(p);
    p.tell('§a附魔首证 ' + ids.length + ' 项；技能经验 +' + (xp*ids.length+practice) + '（练习每日最多10次）。');
  }
  function enchanted(e) {
    var p=e.getEntity();
    if (!eligible(p) || !(p.containerMenu instanceof Menu)) return;
    var key=String(p.uuid), job=queued[key];
    if (job && !Objects.equals(job.player,p)) return;
    if (!job) {
      job={player:p,before:count(p),events:0,ids:{}}; queued[key]=job;
      p.server.scheduleInTicks(1,()=>{
        if (queued[key]!==job) return;
        delete queued[key];
        var current=p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
        if (!current || !Objects.equals(current,p) || !eligible(current)) return;
        // 一批中的每个事件都必须对应一次原生完成统计；不猜哪个事件成功。
        if (count(current)-job.before!==job.events) { current.tell('§e附魔结果未能确认，本次首证未记录。'); return; }
        try { commit(current,Object.keys(job.ids),job.events); }
        catch(err) { console.error('[附魔首证] 事务待恢复 '+key+': '+err); current.tell('§c附魔首证暂未确认；请重新连接恢复或重新完成。'); }
      });
    }
    job.events++;
    e.getEnchantments().forEach(row=>{
      var k=row.enchantment.unwrapKey();
      if (k.isPresent() && Enchantments.getEnchantmentsForCrafting(e.getEnchantedItem()).getLevel(row.enchantment) >= Number(row.level)) {
        var id=String(k.get().location()); if (types[id]) job.ids[id]=true;
      }
    });
  }
  function forget(p) { var key=String(p.uuid); if (queued[key] && Objects.equals(queued[key].player,p)) delete queued[key]; }
  return {xp:xp,progress:progress,enchanted:enchanted,forget:forget};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEnchantItemEvent'),e=>XHEnchantStudy.enchanted(e));
PlayerEvents.loggedOut(e=>XHEnchantStudy.forget(e.player));
