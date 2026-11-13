// XH7：仅由真实玩家动作建立本人记录；只跟踪主动发起的灌注，不扫描世界。
var XHResearch = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var water = 'xh1:research_water_wheel', magic = 'xh1:research_source_gem';
  var wheel = 'create:water_wheel', chamber = 'ars_nouveau:imbuement_chamber';
  var waterReceipts = 'xh7_verified_water_v1';
  var pending = {}, byPosition = {}, placedNow = {}, retryRefresh = {}, Objects = Java.loadClass('java.util.Objects');
  function same(a, b) { return Objects.equals(a, b); }
  function eligible(p) { return p instanceof ServerPlayer && !(p instanceof FakePlayer) && !p.isCreative() && !p.isSpectator(); }
  function data(p) { return p.persistentData.getCompound('xh7_research_actions'); }
  function save(p, d) { p.persistentData.put('xh7_research_actions', d); }
  function mark(p, k) { var d = data(p); d.putBoolean(k, true); save(p, d); }
  function completed(p, id) {
    var proof = p.persistentData.getCompound('ld_research').getCompound(id);
    return proof.getBoolean('completed') && proof.getInt('version') === LDLevel.cfg.civilization.version &&
      String(proof.getString('player')) === String(p.uuid) && String(proof.getString('research')) === id &&
      String(proof.getString('kind')) === LDLevel.cfg.growth.evidence_kind && String(proof.getString('receipt')).indexOf('xh7:') === 0;
  }
  // 确认本人操作与设备后保留幂等收据：玩家离线时稍后登录仍可补录本人行为。
  function recordWater(server, uuid, version, kind) {
    var root = server.persistentData.getCompound(waterReceipts), receipt = root.getCompound(uuid);
    receipt.putInt('version', version); receipt.putString('kind', kind); receipt.putBoolean('power', true);
    root.put(uuid, receipt); server.persistentData.put(waterReceipts, root);
  }
  function recover(p) {
    if (!eligible(p)) return;
    var receipt = p.server.persistentData.getCompound(waterReceipts).getCompound(String(p.uuid));
    if (receipt.getBoolean('power') && receipt.getInt('version') === LDLevel.cfg.civilization.version &&
        String(receipt.getString('kind')) === String(LDLevel.cfg.growth.evidence_kind)) {
      if (!data(p).getBoolean('power')) mark(p, 'power');
      if (!completed(p, water)) checkWater(p);
    }
    var uuid = String(p.uuid), award = LDLevel.cfg.growth.research_award;
    [water, magic].forEach(id => {
      if (!completed(p, id)) return;
      var done = p.persistentData.getCompound('ld_level_awards').getBoolean(award);
      if (done && !retryRefresh[uuid]) return;
      try {
        var gained = LDLevel.research(p, id);
        // grantOnce 已写奖但 refresh 抛错时，同一运行期重试派生状态；重登也会由等级系统刷新。
        if (retryRefresh[uuid]) LDLevel.refresh(p);
        delete retryRefresh[uuid];
        if (gained > 0) p.tell('§a本人研究已完成：' + (id === water ? '水轮动力' : '基础灌注') + '，已获得首次研究经验。');
      } catch (err) {
        retryRefresh[uuid] = true;
        console.warn('[XH7] 本人研究经验待重试 玩家=' + uuid + ' 原因=' + err);
      }
    });
  }
  function issue(p, id) {
    if (!eligible(p)) return;
    if (completed(p, id)) { recover(p); return; }
    var root = p.persistentData.getCompound('ld_research'), proof = root.getCompound(id);
    proof.putInt('version', LDLevel.cfg.civilization.version); proof.putBoolean('completed', true);
    proof.putString('player', String(p.uuid)); proof.putString('research', id);
    proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
    proof.putString('receipt', 'xh7:' + (id === water ? 'water_wheel' : 'source_gem') + '/' + String(p.uuid));
    root.put(id, proof); p.persistentData.put('ld_research', root); recover(p);
  }
  function checkWater(p) { var d = data(p); if (d.getBoolean('alloy') && d.getBoolean('shaft') && d.getBoolean('power')) issue(p, water); }
  function crafted(e) {
    var p = e.player; if (!eligible(p)) return;
    var id = String(e.item.id); if (id !== 'create:andesite_alloy' && id !== 'create:shaft') return;
    recover(p);
    mark(p, id === 'create:shaft' ? 'shaft' : 'alloy'); checkWater(p);
  }
  function posKey(level, pos) { return String(level.dimension) + '/' + pos.x + '/' + pos.y + '/' + pos.z; }
  function cancel(key) { var job = byPosition[key]; if (!job) return; delete byPosition[key]; delete pending[job.uuid]; }
  function placed(e) {
    var p = e.entity, b = e.block, id = String(b.id); if (!eligible(p) || (id !== wheel && id !== chamber)) return;
    recover(p);
    var level = p.level, pos = b.pos, be = level.getBlockEntity(pos), uuid = String(p.uuid); if (!be) return;
    var key = posKey(level, pos), placed = {be: be, player: uuid}; placedNow[key] = placed;
    p.server.scheduleInTicks(1, () => {
      if (placedNow[key] !== placed) return;
      delete placedNow[key];
      if (!same(level.getBlockEntity(pos), be) || String(level.getBlock(pos).id) !== id) return;
      var tag = be.getPersistentData(); tag.putString('xh7_placed_by', uuid); be.setChanged();
    });
  }
  function timer(be, level) { return Number(be.saveWithFullMetadata(level.registryAccess()).getInt('craftTicks')); }
  function step(job) {
    var p = job.p, level = job.level, pos = job.pos, be = job.be;
    if (byPosition[job.key] !== job) return;
    if (!eligible(p) || !p.isAlive() || !level.hasChunkAt(pos) || !same(level.getBlockEntity(pos), be) ||
        Number(p.server.tickCount) - job.start > 24000) { cancel(job.key); return; }
    var stack = be.getItem(0), id = String(stack.id), source = Number(be.getSource());
    var ticks = timer(be, level);
    if (id === job.input && same(stack, job.stack)) { job.source = source; job.ticks = ticks; p.server.scheduleInTicks(1, () => step(job)); return; }
    // 原生完成：同一输入对象运行至计时结束，setItem 重置为100，同时扣配方魔源；同 tick 自充10或外部补200。
    var delta = job.cost - (job.source - source);
    if (id === 'ars_nouveau:source_gem' && job.ticks <= 1 && ticks === 100 && [0, 10, 200].indexOf(delta) >= 0) {
      mark(p, 'infusion'); cancel(job.key); issue(p, magic); return;
    }
    cancel(job.key);
  }
  function clicked(e) {
    if (String(e.hand) !== 'MAIN_HAND') return;
    var p = e.player, b = e.block, id = String(b.id); if (id !== wheel && id !== chamber) return;
    var level = b.level, pos = b.pos, key = posKey(level, pos), be = level.getBlockEntity(pos);
    if (id === chamber) cancel(key);
    if (!eligible(p)) return;
    recover(p);
    if (!be) return;
    var uuid = String(p.uuid), placed = placedNow[key];
    var provisional = !!placed && placed.player === uuid && same(placed.be, be);
    if (String(be.getPersistentData().getString('xh7_placed_by')) !== uuid && !provisional) return;
    if (id === wheel) {
      if (provisional && String(be.getPersistentData().getString('xh7_placed_by')) !== uuid) {
        var server = p.server, actor = p.getGameProfile().getId();
        var version = Number(LDLevel.cfg.civilization.version), kind = String(LDLevel.cfg.growth.evidence_kind);
        server.scheduleInTicks(2, () => {
          if (version === Number(LDLevel.cfg.civilization.version) && kind === String(LDLevel.cfg.growth.evidence_kind) &&
              same(level.getBlockEntity(pos), be) &&
              String(be.getPersistentData().getString('xh7_placed_by')) === uuid &&
              Number(be.getSpeed()) !== 0 && Number(be.flowScore) !== 0) {
            recordWater(server, uuid, version, kind);
            var current = server.getPlayerList().getPlayer(actor);
            if (current && eligible(current)) recover(current);
          }
        });
        return;
      }
      if (Number(be.getSpeed()) !== 0 && Number(be.flowScore) !== 0) { mark(p, 'power'); checkWater(p); }
      return;
    }
    var input = String(p.getMainHandItem().id);
    if ((input !== 'minecraft:lapis_lazuli' && input !== 'minecraft:amethyst_shard') || !be.getItem(0).isEmpty()) return;
    if (pending[uuid]) cancel(pending[uuid].key);
    // 先占位；同 tick 内他人交互会撤销，避免延迟确认时误归属。
    var job = {p: p, level: level, pos: pos, be: be, key: key, uuid: uuid, input: input};
    pending[uuid] = job; byPosition[key] = job;
    p.server.scheduleInTicks(provisional ? 2 : 1, () => {
      if (byPosition[key] !== job) return;
      if (!eligible(p) || !same(level.getBlockEntity(pos), be) ||
          String(be.getPersistentData().getString('xh7_placed_by')) !== uuid || String(be.getItem(0).id) !== input) { cancel(key); return; }
      var recipe = be.getRecipeNow();
      if (!recipe || String(recipe.value().getResultItem(level.registryAccess()).id) !== 'ars_nouveau:source_gem') { cancel(key); return; }
      var cost = Number(recipe.value().getSourceCost(be)); if (cost <= 200) { cancel(key); return; }
      job.stack = be.getItem(0); job.source = Number(be.getSource()); job.ticks = timer(be, level);
      job.cost = cost; job.start = Number(p.server.tickCount); p.server.scheduleInTicks(1, () => step(job));
    });
  }
  function lines(p) {
    var d = data(p), ok = s => d.getBoolean(s) ? '已完成' : '未完成';
    var promotion = LDLevel.cfg.civilization.promotions['1'], items = promotion.items, criteria = promotion.trial_criteria;
    var need = id => { var r = items.filter(x => x.id === id)[0]; return r ? Number(r.count) : 0; };
    return ['本人研究（两路任选） · 水轮' + (completed(p, water) ? '已完成' : '未完成') + ' / 灌注' + (completed(p, magic) ? '已完成' : '未完成'),
      '科技：亲制安山合金' + ok('alloy') + '、传动杆' + ok('shaft') + '；本人放置水轮通水后右键检查：' + ok('power'),
      '魔法：本人放置灌注室，右键投入青金石或紫水晶碎片并等待成品；' + ok('infusion'),
      '收藏上交会消耗材料，晋升请另留安山合金×' + need('create:andesite_alloy') + '、魔源宝石×' + need('ars_nouveau:source_gem') + '；猎场 I 本人探索并击败' + Number(criteria.kills) + '只自然僵尸（本人有效伤害至少' + (Number(criteria.minimum_damage_fraction) * 100) + '%）'];
  }
  function logout(p) { var uuid = String(p.uuid), job = pending[uuid]; if (job) cancel(job.key); delete retryRefresh[uuid]; }
  return {placed: placed, crafted: crafted, clicked: clicked, lines: lines, completed: completed, logout: logout, recover: recover};
})();
BlockEvents.placed(e => XHResearch.placed(e));
ItemEvents.crafted(e => XHResearch.crafted(e));
BlockEvents.rightClicked(e => XHResearch.clicked(e));
PlayerEvents.loggedOut(e => XHResearch.logout(e.player));
PlayerEvents.loggedIn(e => XHResearch.recover(e.player));
