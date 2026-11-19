// 纯规则基础：没有事件、存档、经济、资格或机器接线；不能自行开启维护。
var XHCivilizationMaintenanceRules = (() => {
  var PERIOD = 7 * 24 * 60 * 60 * 1000, MAX_PREPAID = 4;
  function safeInt(v) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; }
  function exactKeys(v, keys) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    var actual = Object.keys(v).sort(), expected = keys.slice().sort();
    return actual.length === expected.length && actual.every((k, i) => k === expected[i]);
  }
  // v1 是未来独立命名空间的拟定结构，绝不读取或修改 ld_civilization。
  function validRecord(r) {
    return exactKeys(r, ['version', 'anchor', 'paidThrough', 'observedAt']) && r.version === 1 &&
      safeInt(r.anchor) && safeInt(r.paidThrough) && safeInt(r.observedAt) &&
      r.anchor <= r.paidThrough && r.anchor <= r.observedAt &&
      (r.paidThrough - r.anchor) % PERIOD === 0 &&
      Number.isSafeInteger(r.paidThrough + PERIOD);
  }
  // 仅在调用方给出的窗口内评估；窗口可信性、重启锚和异常前跳判据尚未实现。
  function evaluate(r, now, maxAdvance) {
    if (!validRecord(r) || !safeInt(now) || !safeInt(maxAdvance) || maxAdvance === 0)
      return {status:'UNKNOWN'};
    if (now < r.observedAt || now - r.observedAt > maxAdvance) return {status:'CLOCK_UNCERTAIN'};
    if (now < r.paidThrough) return {status:'CURRENT', deadline:r.paidThrough};
    if (now < r.paidThrough + PERIOD) return {status:'GRACE', deadline:r.paidThrough + PERIOD};
    // 已超过宽限只报告状态，不累计债务，不在此函数计算或施加降阶。
    return {status:'OVERDUE', deadline:r.paidThrough + PERIOD};
  }
  // 四周上限按未过期的已缴周期数核；不创建锚点、不计算价格或扣物。
  function canPrepay(r, now, maxAdvance, periods) {
    var state = evaluate(r, now, maxAdvance);
    if (state.status !== 'CURRENT' && state.status !== 'GRACE') return false;
    if (!safeInt(periods) || periods < 1 || periods > MAX_PREPAID) return false;
    var future = r.paidThrough + periods * PERIOD;
    return Number.isSafeInteger(future) && future > now && future <= now + MAX_PREPAID * PERIOD &&
      Number.isSafeInteger(now + MAX_PREPAID * PERIOD);
  }
  // 必须由未来调用者先验证历史证据；本函数本身不发奖励、不改变晋升事务。
  function classify(current, historical, target, historyVerified) {
    // 当前 liandong_level.json 配置十阶（索引 0–9）；规则变化必须同步复核。
    if (!safeInt(current) || !safeInt(historical) || !safeInt(target) || current > historical ||
        historical > 9 || target > 9 || target !== current + 1 || historyVerified !== true) return 'UNKNOWN';
    if (target <= historical) return 'RECOVERY';
    return 'FIRST_PROMOTION';
  }
  // 仅比较维护字段值；不证明实际落盘、事务身份或跨账本一致性。
  function sameRecord(expected, actual) {
    return validRecord(expected) && validRecord(actual) && expected.version === actual.version &&
      expected.anchor === actual.anchor && expected.paidThrough === actual.paidThrough &&
      expected.observedAt === actual.observedAt;
  }
  // 在线与离线未来调用同一函数：关闭时原值直通；开启尚无完整策略，拒绝给出资格。
  function qualification(enabled, current, record, now, maxAdvance) {
    if (typeof enabled !== 'boolean' || !safeInt(current)) return {status:'UNKNOWN'};
    if (!enabled) return {status:'DISABLED', stage:current};
    var state = evaluate(record, now, maxAdvance);
    return {status:'NOT_IMPLEMENTED', maintenanceStatus:state.status};
  }
  return {periodMillis:PERIOD, maxPrepaid:MAX_PREPAID, validRecord:validRecord, evaluate:evaluate,
    canPrepay:canPrepay, classify:classify, sameRecord:sameRecord, qualification:qualification};
})();
