// 首作凭证与 Pufferfish 同一笔事务；不扫描背包、不推断历史。
var LDCraftDiscovery = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_craft_discovery.json')));
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Objects = Java.loadClass('java.util.Objects');
  var byId = {}, queued = {}, allTargets = cfg.targets.slice();
  cfg.specializations.forEach(route => { allTargets = allTargets.concat(route.targets); });
  allTargets.forEach(r => {
    if (byId[r.id]) throw Error('重复工艺目标：' + r.id);
    byId[r.id] = r;
  });
  function done(p, id) { return p.persistentData.getCompound('ld_craft_discoveries_v1').getBoolean(id); }
  function count(p) { return cfg.targets.filter(r => done(p, r.id)).length; }
  function routeCount(p, route) { return route.targets.filter(r => done(p, r.id)).length; }
  function progress(p) {
    var completed = allTargets.filter(r => done(p, r.id)).length;
    return {discoveries:count(p), explorationComplete:count(p) === cfg.targets.length,
      specializations:cfg.specializations.filter(r => routeCount(p, r) === r.targets.length).length,
      completed:completed, total:allTargets.length, remainingXp:(allTargets.length - completed) * cfg.xp_each,
      complete:completed === allTargets.length};
  }
  function eligible(p) { return p && p.isPlayer() && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  // 玩家发现记录先提交，再凭技能同存收据前向发奖；不恢复整份旧技能快照。
  function commit(p, ids) {
    var server = p.server, ledger = LDShop.getLedger();
    if (!ledger) { LDShop.load(server); ledger = LDShop.getLedger(); }
    var uuid = String(p.uuid);
    if (ledger.pending[uuid]) throw Error('已有待恢复事务，请重新连接');
    ids = ids.filter(id => byId[id] && !done(p, id));
    if (!ids.length) return;
    var before = JSON.parse(JSON.stringify(ledger.players[uuid] || {day:'',earned:0,orders:0,used:{},trained:{}}));
    var tx = String(Java.loadClass('java.util.UUID').randomUUID());
    ledger.pending[uuid] = {version:2, tx:tx, before:before, kind:'craft_discovery', key:ids.join(','),
      skillReward:LDShop.skillReward(p, 'crafting', cfg.xp_each * ids.length)};
    // 写入结果不确定时保留内存锁；后续由真实玩家存档提交标记决定。
    LDShop.persist();
    var records = p.persistentData.getCompound('ld_craft_discoveries_v1');
    ids.forEach(id => records.putBoolean(id, true));
    p.persistentData.put('ld_craft_discoveries_v1', records);
    p.persistentData.putString('liandong_shop_tx', tx);
    // 保存失败不撤销内存提交态：它可能已经写盘，或随后由原生保存提交。
    LDShop.savePlayer(server, p);
    LDShop.completeReward(p, ledger.pending[uuid]);
    LDSkillFeedback.later(p);
    p.tell('§a工艺首作 +' + ids.length + '：制作经验 +' + (cfg.xp_each * ids.length) + '，技能页可查看探索与实用专修。');
    if (progress(p).complete) p.tell('§6本批工艺目标全部毕业！成品继续自用，重复制作不再发本项经验；已得经验和奖励保留。');
  }
  function crafted(e) {
    var p = e.player, id = String(e.item.id);
    if (!eligible(p) || !byId[id] || done(p, id)) return;
    var key = String(p.uuid), job = queued[key];
    if (job && Objects.equals(job.player, p)) { job.ids[id] = true; return; }
    job = {player:p, ids:{}}; job.ids[id] = true; queued[key] = job;
    // 等合成取物结束，避免在工作台中途保存玩家物品。
    p.server.scheduleInTicks(1, () => {
      if (queued[key] !== job) return;
      delete queued[key];
      var current = p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
      if (!current || !Objects.equals(current, p) || !eligible(current)) return;
      try { commit(current, Object.keys(job.ids)); }
      catch (err) { console.error('[工艺发现] 事务待恢复 ' + key + ': ' + err); current.tell('§c工艺记录暂未确认，请重新连接以恢复事务。'); }
    });
  }
  return {cfg:cfg, done:done, count:count, routeCount:routeCount, progress:progress, crafted:crafted};
})();
ItemEvents.crafted(e => LDCraftDiscovery.crafted(e));
