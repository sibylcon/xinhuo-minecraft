// 晋升复用公会库存、钱币和玩家存档事务。
var XHPromotion = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var GameType = Java.loadClass('net.minecraft.world.level.GameType');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var quotes = {};
  function eligible(p) {
    return p instanceof ServerPlayer && !(p instanceof FakePlayer) && p.gameMode.getGameModeForPlayer() === GameType.SURVIVAL;
  }
  // 只读恢复分类；没有接入晋升交易，未知证据不推定为首晋。
  function recoveryKind(p, target) {
    try {
      if (!eligible(p) || typeof XHCivilizationMaintenanceRules === 'undefined' || !LDLevel.snapshot.ready) return 'UNKNOWN';
      var civ = p.persistentData.getCompound('ld_civilization');
      if (!civ.contains('version', 3) || civ.getInt('version') !== LDLevel.cfg.civilization.version ||
          !civ.contains('stage', 3) || !civ.contains('verified_max', 3)) return 'UNKNOWN';
      var historical = Number(civ.getInt('verified_max')), current = Number(LDLevel.stage(p));
      if (!Number.isSafeInteger(historical) || historical < 0 || historical >= LDLevel.cfg.stages.length ||
          !Number.isSafeInteger(current) || current < 0 || current > historical) return 'UNKNOWN';
      for (var i = 1; i <= historical; i++) if (!LDLevel.validStageEvidence(p, i)) return 'UNKNOWN';
      return XHCivilizationMaintenanceRules.classify(current, historical, target, true);
    } catch (err) { return 'UNKNOWN'; }
  }
  function guardFirstPromotion(p, target) {
    // 维护只允许共同模块明确的关闭态；未知状态不可按首晋处理。
    if (typeof XHMaintenance !== 'undefined' && XHMaintenance.isDisabled(XHMaintenance.token())) return;
    throw Error('维护模式不可核，不能办理晋升');
  }
  function progress(p) {
    var current = LDLevel.stage(p), target = current + 1, rule = LDLevel.cfg.civilization.promotions[String(target)];
    if (!rule) return {current: current, target: target, rule: null, available: false, closed: true,
      level: LDLevel.level(p), research: null, trial: false, items: [], balance: LDShop.balance(LDShop.snapshot(p)),
      missing: ['后续晋升尚未开放'], ready: false};
    var inventory = LDShop.snapshot(p);
    var research = rule.research_any.filter(id => XHResearch.completed(p, id))[0] || null;
    var trial = typeof XHTrial !== 'undefined' && XHTrial.completed(p, target);
    var items = rule.items.map(row => {
      var count = 0, sample = Item.of(row.id);
      inventory.forEach(stack => {
        if (!stack.isEmpty() && Stack.isSameItemSameComponents(stack, sample)) count += Number(stack.getCount());
      });
      return {id: row.id, required: Number(row.count), count: count, missing: Math.max(0, row.count - count)};
    });
    var balance = LDShop.balance(inventory), level = LDLevel.level(p);
    var missing = [];
    if (!eligible(p)) missing.push('请用本人生存角色办理晋升');
    if (p.persistentData.getCompound('ld_civilization').getInt('version') !== LDLevel.cfg.civilization.version)
      missing.push('阶位存档版本尚未就绪，请重新连接后再办理');
    if (!rule.enabled) missing.push('本段晋升暂未开放');
    if (level < rule.level) missing.push('等级尚未达到 Lv' + rule.level);
    if (!research) missing.push('尚未完成本人研究');
    if (!trial && (target === 8 || target === 9)) missing.push('尚未完成末地龙本人生存战斗试炼');
    if (!trial && target === 7) missing.push('尚未完成末地本人步行探索');
    if (!trial && target === 6) missing.push('尚未完成暮色本人步行探索');
    if (!trial && target !== 6 && target !== 7 && target !== 8 && target !== 9) missing.push('尚未完成猎场' + (target === 1 ? 'Ⅰ' : target === 2 ? 'Ⅱ' : target === 3 ? 'Ⅲ及下界' : target === 5 ? 'Ⅳ自然骷髅' : 'Ⅳ') + '本人试炼');
    if (items.some(row => row.missing > 0)) missing.push('晋升材料不足，请按下方缺口留料');
    if (balance < rule.coins) missing.push('主背包硬币还差 ' + (rule.coins - balance) + ' 铜');
    return {current: current, target: target, rule: rule, available: true, closed: false, level: level, research: research, trial: trial,
      items: items, balance: balance, missing: missing, ready: missing.length === 0};
  }
  function signature(current, target) {
    return JSON.stringify({version: LDLevel.cfg.civilization.version, current: current, target: target, rule: LDLevel.cfg.civilization.promotions[String(target)]});
  }
  function quote(p) {
    var current = LDLevel.stage(p), target = current + 1;
    guardFirstPromotion(p, target);
    var value = {id: String(Java.loadClass('java.util.UUID').randomUUID()), current: current, target: target, signature: signature(current, target)};
    quotes[String(p.uuid)] = value;
    return {id: value.id};
  }
  function validate(p, token) {
    var offered = quotes[String(p.uuid)];
    if (!offered || offered.id !== token || offered.current !== LDLevel.stage(p) || offered.target !== offered.current + 1 ||
        offered.signature !== signature(offered.current, offered.target))
      throw Error('晋升条件已变化，请重新查看并确认');
    guardFirstPromotion(p, offered.target);
    var state = progress(p);
    if (!state.ready) throw Error(state.missing.join('，'));
    return {target: state.target, rule: state.rule.id, research: state.research, trial: state.rule.trial,
      level: state.level, coins: state.rule.coins,
      items: state.rule.items.map(row => ({id: row.id, count: row.count}))};
  }
  function paid(p, request, tx) {
    var proof = new Compound(), payment = new Compound(), items = new Compound();
    proof.putInt('version', LDLevel.cfg.civilization.version);
    proof.putString('player', String(p.uuid)); proof.putString('rule', request.rule);
    proof.putInt('level', request.level); proof.putString('research', request.research); proof.putString('trial', request.trial);
    payment.putBoolean('committed', true); payment.putString('receipt', tx); payment.putLong('coins', request.coins);
    request.items.forEach(row => items.putInt(row.id, row.count));
    payment.put('items', items); proof.put('payment', payment);
    var evidence = p.persistentData.getCompound('ld_civilization_evidence');
    evidence.put(String(request.target), proof); p.persistentData.put('ld_civilization_evidence', evidence);
    var civ = p.persistentData.getCompound('ld_civilization');
    civ.putInt('version', LDLevel.cfg.civilization.version); civ.putInt('stage', request.target);
    civ.putInt('verified_max', Math.max(civ.getInt('verified_max'), request.target));
    p.persistentData.put('ld_civilization', civ);
    if (!LDLevel.validStageEvidence(p, request.target) || LDLevel.stage(p) !== request.target)
      throw Error('晋升凭证核验失败，交付已回退');
  }
  return {progress: progress, quote: quote, validate: validate, paid: paid, recoveryKind: recoveryKind,
    forget: p => { delete quotes[String(p.uuid)]; }};
})();
PlayerEvents.loggedOut(e => XHPromotion.forget(e.player));
