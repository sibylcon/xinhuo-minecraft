// 晋升复用公会库存、钱币和玩家存档事务。
var XHPromotion = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var GameType = Java.loadClass('net.minecraft.world.level.GameType');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var quotes = {}, lastCelebration = {};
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
    var completedResearch = rule.research_any.filter(id => XHResearch.completed(p, id));
    var trial = typeof XHTrial !== 'undefined' && XHTrial.completed(p, target);
    function itemStatus(research) {
      var rows = rule.items.concat(rule.items_by_research && rule.items_by_research[research] || []);
      return rows.map(row => {
        var count = 0, remaining = Number(row.count), allocations = [];
        (row.alternatives || [row.id]).forEach(id => {
          var sample = Item.of(id), available = 0;
          inventory.forEach(stack => {
            if (!stack.isEmpty() && Stack.isSameItemSameComponents(stack, sample)) available += Number(stack.getCount());
          });
          count += available;
          var take = Math.min(remaining, available);
          if (take) allocations.push({id: id, count: take});
          remaining -= take;
        });
        return {id: row.id, required: Number(row.count), count: count, missing: Math.max(0, remaining), allocations: allocations};
      });
    }
    var research = completedResearch.filter(id => itemStatus(id).every(row => row.missing === 0))[0] || completedResearch[0] || null;
    var items = itemStatus(research || rule.research_any[0]);
    var balance = LDShop.balance(inventory), level = LDLevel.level(p);
    var missing = [];
    if (!eligible(p)) missing.push('请以生存旅人的身份点燃薪火');
    if (p.persistentData.getCompound('ld_civilization').getInt('version') !== LDLevel.cfg.civilization.version)
      missing.push('阶位存档版本尚未就绪，请重新连接后再办理');
    if (!rule.enabled) missing.push('前路尚在铺设，请稍后再来');
    if (level < rule.level) missing.push('等级尚未达到 Lv' + rule.level);
    if (!research) missing.push('先完成本阶工艺研习');
    if (!trial && (target === 8 || target === 9)) missing.push('先完成末影龙试炼');
    if (!trial && target === 7) missing.push('尚未完成末地本人步行探索');
    if (!trial && target === 6) missing.push('尚未完成暮色本人步行探索');
    if (!trial && target !== 6 && target !== 7 && target !== 8 && target !== 9) missing.push('先完成猎场' + (target === 1 ? '一区' : target === 2 ? '二区' : target === 3 ? '三区及下界' : target === 5 ? '四区骷髅' : '四区') + '试炼');
    if (items.some(row => row.missing > 0)) missing.push('再备齐下方所列晋升材料');
    if (balance < rule.coins) missing.push('余额还差 ' + (LDShop.formatCoins ? LDShop.formatCoins(rule.coins - balance) : ((rule.coins - balance) + ' 铜')) + '（已含钱包与主背包）');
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
      level: state.level, coins: state.rule.coins, starterGift: state.target === 1 && state.rule.id === 'xh1:promotion_2_v3_choice',
      items: state.items.reduce((out, row) => out.concat(row.allocations), [])};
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
      throw Error('薪火尚未点燃，钱料已退回');
  }
  // 声光与属性只在交易落盘后触发，不能在可能回滚的 paid 中播报。
  var ceremonies = [null,
    ['§6【二阶 · 开拓】已燃','§f铁砧与星火齐鸣，荒原任你纵横','§f点燃了 §6【二阶·开拓】§f，正式踏上工匠与冒险之路！'],
    ['§6【三阶 · 精工】已燃','§f机巧渐成，暮色与幽冥之门为你敞开','§f点燃了 §6【三阶·精工】§f，齿轮与暮色从此有了新的回响！'],
    ['§6【四阶 · 启灵】已燃','§f奥法苏醒，地底幽暗花园正待探索','§f点燃了 §6【四阶·启灵】§f，魔源与古老秘典随之苏醒！'],
    ['§6【五阶 · 远征】已燃','§f电光与蜂鸣交织，工业浪潮初起','§f点燃了 §6【五阶·远征】§f，将薪火之光推向更远的疆域！'],
    ['§6【六阶 · 御能】已燃','§f晶网收纳万物，心火炉为你长明','§f点燃了 §6【六阶·御能】§f，御使晶网与心火之力！'],
    ['§6【七阶 · 破界】已燃','§f冲破星穹，末地与全自动时代降临','§f点燃了 §6【七阶·破界】§f，星穹尽头已不再遥远！'],
    ['§6【八阶 · 化境】已燃','§f无线通达诸界，举手投足皆成法则','§f点燃了 §6【八阶·化境】§f，跨越维度束缚，迈入化境！'],
    ['§6【九阶 · 登极】已燃','§f斩龙证道，烬界禁地与聚变之光现世','§f斩龙登极，点燃 §6【九阶·登极】§f，威名响彻云海！'],
    ['§6【十阶 · 薪传】永燃','§f薪尽火传，你已成为这片世界的传奇','§f登临绝顶，点燃 §6【十阶·薪传】§f！薪火长明，岁岁相传！']
  ];
  function celebrate(p, request) {
    var row = ceremonies[request.target];
    if (!row) return;
    var uuid = String(p.uuid), now = Number(p.server.tickCount), prior = lastCelebration[uuid];
    if (prior && prior.target === request.target && now - prior.tick >= 0 && now - prior.tick <= 2) return;
    lastCelebration[uuid] = {target: request.target, tick: now};
    try { if (typeof LDSkills !== 'undefined') {
      var oldCap = Number(LDSkills.cfg.reward_level_caps[request.target - 1]);
      var newCap = Number(LDSkills.cfg.reward_level_caps[request.target]);
      LDSkills.releaseStage(p);
      LDSkills.CATS.forEach(cat => {
        var effective = Math.min(Number(LDSkills.level(p, cat)), newCap);
        if (effective > oldCap) p.tell('§6[薪火] §a阶位壁垒已破！你的 ' + LDSkills.cfg.cats[cat].name + ' 压抑之力尽数释放，现已生效至 Lv.' + effective + '！');
      });
      LDShop.savePlayer(p.server, p);
    } } catch (err) { console.warn('[薪火] 阶位技能更新未完成：' + err); }
    try { if (typeof XHResearch !== 'undefined') XHResearch.recover(p); }
    catch (err) { console.warn('[薪火] 研习进度更新未完成：' + err); }
    if (typeof XHFx !== 'undefined') {
      XHFx.sound(p, 'minecraft:ui.toast.challenge_complete', 0.9, 1.0);
      XHFx.sound(p, 'minecraft:block.bell.resonate', 0.8, 1.1);
      XHFx.spiral(p, 'flame', 36, 1.4, 2.5);
      XHFx.spiral(p, 'end_rod', 24, 1.4, 2.2);
      XHFx.title(p, row[0], row[1], 10, 60, 15);
    }
    var line = '§e' + String(p.getGameProfile().getName()) + ' ' + row[2];
    p.server.tell(Text.of('§6[薪火] ' + line));
  }
  // 菜单在交易返回后也会调用晋升预设；复用本表并合并同一笔交易的播报。
  if (typeof XHFx !== 'undefined') XHFx.register('promotion', (p) => celebrate(p, {target: LDLevel.stage(p)}));
  return {progress: progress, quote: quote, validate: validate, paid: paid, celebrate: celebrate, recoveryKind: recoveryKind,
    forget: p => { delete quotes[String(p.uuid)]; delete lastCelebration[String(p.uuid)]; }};
})();
PlayerEvents.loggedOut(e => XHPromotion.forget(e.player));
