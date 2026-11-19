// 维护事务核心。生产适配器固定不可用；合成适配器仅在测试中提供。
var XHMaintenanceTransaction = (() => {
  var MAX = 1000000, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function integer(v) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; }
  function same(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
  function unavailable() { throw Error('文明维护及恢复交易尚未开放'); }
  function validActor(id) { return typeof id === 'string' && UUID.test(id); }
  function validPolicy(p) {
    return !!p && typeof p === 'object' && !Array.isArray(p) &&
      Object.keys(p).sort().join(',') === 'costs,id,recovery,version' && p.version === 1 &&
      typeof p.id === 'string' && /^[a-z0-9_.:-]{1,80}$/.test(p.id) &&
      p.costs && typeof p.costs === 'object' && !Array.isArray(p.costs) && Object.keys(p.costs).length <= 10 &&
      p.recovery && typeof p.recovery === 'object' && !Array.isArray(p.recovery) && Object.keys(p.recovery).length <= 10;
  }
  function bill(row, multiple) {
    if (!row || Object.keys(row).sort().join(',') !== 'coins,items' || !integer(row.coins) || row.coins > MAX || !Array.isArray(row.items) || row.items.length > 32) throw Error('维护账单不可核');
    var seen = {}, list = [];
    row.items.forEach(item => {
      if (!item || Object.keys(item).sort().join(',') !== 'count,id' || typeof item.id !== 'string' || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(item.id) ||
          item.id.indexOf('lightmanscurrency:coin_') === 0 || seen[item.id] || !integer(item.count) || item.count < 1 || item.count > MAX)
        throw Error('维护材料不可核');
      seen[item.id] = true;
      var count = item.count * multiple;
      if (!Number.isSafeInteger(count) || count > MAX) throw Error('维护材料数量过大');
      list.push({id:item.id,count:count});
    });
    var coins = row.coins * multiple;
    if (!Number.isSafeInteger(coins) || coins > MAX) throw Error('维护金额过大');
    if (coins === 0 && list.length === 0) throw Error('维护账单为空');
    list.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    return {coins:coins,items:list};
  }
  function active(adapter) {
    try { return !!adapter && adapter.enabled === true && adapter.atomicGuardedCommit === true &&
      typeof adapter.modeCurrent === 'function' && adapter.modeCurrent() === true; }
    catch (err) { return false; }
  }
  function state(adapter) {
    if (!active(adapter) || typeof XHCivilizationMaintenanceRules === 'undefined') unavailable();
    var s = adapter.readState();
    if (!s || !validActor(s.actor) || !integer(s.stage) || s.stage > 9 || !integer(s.historical) ||
        s.historical > 9 || s.stage > s.historical || s.historyVerified !== true || !validPolicy(s.policy) ||
        !s.clock || s.clock.status !== 'TRUSTED' || !integer(s.clock.now) || !integer(s.clock.maxAdvance) ||
        s.clock.maxAdvance < 1 || !XHCivilizationMaintenanceRules.validRecord(s.record)) throw Error('维护资格或策略不可核');
    var time = XHCivilizationMaintenanceRules.evaluate(s.record, s.clock.now, s.clock.maxAdvance);
    if (time.status !== 'CURRENT' && time.status !== 'GRACE') throw Error('维护时间不可结算');
    return copy(s);
  }
  function plan(adapter, request) {
    var s = state(adapter);
    if (!request || Object.keys(request).sort().join(',') !== 'cycles,kind,target' || (request.kind !== 'pay' && request.kind !== 'restore') || !integer(request.target) || !integer(request.cycles)) throw Error('维护请求不可核');
    var row, multiple, nextStage = s.stage, nextRecord = copy(s.record);
    if (request.kind === 'pay') {
      if (s.stage < 1 || request.target !== s.stage || request.cycles < 1 || request.cycles > 4 ||
          !XHCivilizationMaintenanceRules.canPrepay(s.record, s.clock.now, s.clock.maxAdvance, request.cycles)) throw Error('预缴请求不可核');
      row = s.policy.costs[String(s.stage)]; multiple = request.cycles;
      nextRecord.paidThrough += XHCivilizationMaintenanceRules.periodMillis * request.cycles;
      nextRecord.observedAt = s.clock.now;
    } else {
      if (request.cycles !== 1 || request.target !== s.stage + 1 || request.target > s.historical) throw Error('恢复资格不可核');
      row = s.policy.recovery[String(request.target)]; multiple = 1; nextStage = request.target;
      nextRecord.observedAt = s.clock.now;
    }
    if (!XHCivilizationMaintenanceRules.validRecord(nextRecord)) throw Error('维护结果不可核');
    return {version:1, actor:s.actor, request:{kind:request.kind,target:request.target,cycles:request.cycles},
      policy:s.policy.id, policyVersion:s.policy.version, policySnapshot:s.policy, before:{stage:s.stage,historical:s.historical,record:s.record},
      after:{stage:nextStage,historical:s.historical,record:nextRecord}, bill:bill(row,multiple), quotedAt:s.clock.now};
  }
  function create(adapter) {
    var quotes = {};
    function quote(request) {
      var p = plan(adapter, request), id = adapter.newId();
      if (!validActor(id) || quotes[id]) throw Error('维护报价不可用');
      var ids = Object.keys(quotes); if (ids.length >= 64) delete quotes[ids[0]];
      quotes[id] = p; return {id:id,plan:copy(p)};
    }
    function validPending(p) {
      try {
        if (!p || typeof p !== 'object' || Array.isArray(p) ||
            Object.keys(p).sort().join(',') !== 'actor,after,before,bill,inventory,kind,policy,protocol,quotedAt,request,tx,version' ||
            p.protocol !== 'xh_civilization_transaction_v1' || p.version !== 1 || !validActor(p.tx) || !validActor(p.actor) ||
            !p.inventory || Object.keys(p.inventory).sort().join(',') !== 'after,before' ||
            !/^[0-9a-f]{64}$/.test(p.inventory.before) || !/^[0-9a-f]{64}$/.test(p.inventory.after) ||
            !p.request || Object.keys(p.request).sort().join(',') !== 'cycles,kind,target' ||
            !integer(p.request.target) || !integer(p.request.cycles) || !integer(p.quotedAt) || !validPolicy(p.policy) ||
            !p.before || !p.after || Object.keys(p.before).sort().join(',') !== 'historical,record,stage' ||
            Object.keys(p.after).sort().join(',') !== 'historical,record,stage' || !integer(p.before.stage) ||
            !integer(p.before.historical) || !integer(p.after.stage) || p.before.stage > p.before.historical ||
            p.before.historical > 9 || p.before.historical !== p.after.historical ||
            !XHCivilizationMaintenanceRules.validRecord(p.before.record) || !XHCivilizationMaintenanceRules.validRecord(p.after.record) ||
            p.after.record.anchor !== p.before.record.anchor || p.after.record.observedAt !== p.quotedAt ||
            p.quotedAt < p.before.record.observedAt || p.quotedAt >= p.before.record.paidThrough + XHCivilizationMaintenanceRules.periodMillis) return false;
        var row, multiplier;
        if (p.kind === 'xh_civilization_maintenance_v1' && p.request.kind === 'pay') {
          if (p.before.stage < 1 || p.request.target !== p.before.stage || p.request.cycles < 1 || p.request.cycles > 4 ||
              p.after.stage !== p.before.stage || p.after.record.paidThrough > p.quotedAt + 4 * XHCivilizationMaintenanceRules.periodMillis ||
              p.after.record.paidThrough !== p.before.record.paidThrough + XHCivilizationMaintenanceRules.periodMillis * p.request.cycles) return false;
          row = p.policy.costs[String(p.before.stage)]; multiplier = p.request.cycles;
        } else if (p.kind === 'xh_civilization_recovery_v1' && p.request.kind === 'restore') {
          if (p.request.cycles !== 1 || p.request.target !== p.before.stage + 1 || p.request.target > p.before.historical ||
              p.after.stage !== p.request.target || p.after.record.paidThrough !== p.before.record.paidThrough) return false;
          row = p.policy.recovery[String(p.request.target)]; multiplier = 1;
        } else return false;
        return same(bill(row,multiplier),p.bill);
      } catch (err) { return false; }
    }
    function matches(receipt, pending) {
      return validPending(pending) && validPending(receipt) && same(receipt,pending);
    }
    function quoteStillValid(q) {
      var refreshed = plan(adapter,q.request);
      return same(refreshed.before,q.before) && same(refreshed.bill,q.bill) && same(refreshed.policySnapshot,q.policySnapshot) &&
        refreshed.actor === q.actor && refreshed.quotedAt >= q.quotedAt;
    }
    function submit(id) {
      var q = quotes[id]; if (!q) throw Error('维护报价已失效');
      if (!active(adapter)) unavailable();
      var completed = adapter.readReceipt(id);
      if (completed) {
        if (validPending(completed) && completed.tx === id && completed.actor === q.actor && completed.request.kind === q.request.kind &&
            same(completed.request,q.request) && same(completed.before,q.before) && same(completed.after,q.after) &&
            same(completed.bill,q.bill) && same(completed.policy,q.policySnapshot) && completed.quotedAt === q.quotedAt && adapter.verifyCommitted(copy(completed)) === true) return 'ALREADY_COMMITTED';
        throw Error('维护收据冲突，停止并核查');
      }
      if (adapter.readPending(q.actor)) throw Error('维护或其他事务待核');
      if (!quoteStillValid(q)) throw Error('维护报价已变化');
      // 适配器必须每次新取库存并在独立副本执行原 remove/money；失败不得复用副本。
      var preview = adapter.previewFresh(copy(q.bill));
      if (!preview || preview.fresh !== true || !preview.inventory ||
          !/^[0-9a-f]{64}$/.test(preview.inventory.before) || !/^[0-9a-f]{64}$/.test(preview.inventory.after)) throw Error('库存预演不可核');
      if (!quoteStillValid(q)) throw Error('维护报价已变化');
      var pending = {version:1,protocol:'xh_civilization_transaction_v1',tx:id,actor:q.actor,
        kind:q.request.kind === 'pay' ? 'xh_civilization_maintenance_v1' : 'xh_civilization_recovery_v1',
        request:copy(q.request),before:copy(q.before),after:copy(q.after),bill:copy(q.bill),inventory:copy(preview.inventory),
        policy:copy(q.policySnapshot),quotedAt:q.quotedAt};
      if (!validPending(pending)) throw Error('维护事务结构不可核');
      try {
        adapter.writePendingAtomic(copy(pending));
        if (!same(adapter.readPending(q.actor),pending)) throw Error('pending读回不一致');
      } catch (err) { throw Error('维护事务状态不明，停止并核查'); }
      try {
        // 仅具备已证玩家单文件提交/读回的适配器才能实现此操作；当前生产没有该适配器。
        if (!quoteStillValid(q)) throw Error('维护报价已变化');
        adapter.applyAndSave(preview,copy(pending),{before:copy(q.before),policy:copy(q.policySnapshot),quotedAt:q.quotedAt});
        if (!matches(adapter.readReceipt(id),pending) || adapter.verifyCommitted(copy(pending)) !== true) throw Error('玩家收据或存档不一致');
        adapter.clearPendingAtomic(copy(pending));
        if (adapter.readPending(q.actor)) throw Error('pending清理未确认');
      } catch (err) { throw Error('维护事务状态不明，停止并核查'); }
      return 'COMMITTED';
    }
    function recover(actor) {
      if (!validActor(actor)) unavailable();
      if (!active(adapter)) return 'HOLD';
      var pending = adapter.readPending(actor);
      if (!pending) return 'NONE';
      if (!validPending(pending) || pending.actor !== actor) return 'HOLD';
      var receipt = adapter.readReceipt(pending.tx);
      if (!matches(receipt,pending) || adapter.verifyCommitted(copy(pending)) !== true) return 'HOLD';
      try { adapter.clearPendingAtomic(copy(pending)); return adapter.readPending(actor) ? 'HOLD' : 'COMMITTED'; }
      catch (err) { return 'HOLD'; }
    }
    return {quote:quote,submit:submit,recover:recover,inspectPending:p=>validPending(p)};
  }
  // 唯一生产入口永远关闭；不从命令参数、配置或测试适配器接收策略。
  function production() { return create({enabled:false}).quote(null); }
  // 生产恢复仅审查字段与可选只读证据，一律保留 pending，不进行结算。
  function productionRecovery(pending, actor, readEvidence) {
    try {
      if (!validActor(actor) || !pending || pending.actor !== actor ||
          !create({enabled:false}).inspectPending(pending) || typeof readEvidence !== 'function') return 'HOLD_UNKNOWN';
      return readEvidence(copy(pending)) === true ? 'HOLD_MATCHED' : 'HOLD_UNKNOWN';
    } catch (err) { return 'HOLD_UNKNOWN'; }
  }
  return {create:create,production:production,productionRecovery:productionRecovery};
})();
