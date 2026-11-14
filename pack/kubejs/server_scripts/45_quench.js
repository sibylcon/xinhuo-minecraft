// T6 淬炼：主手武器或盔甲、副手淬炼料，蹲下右键锻造台。只在这里掷骰；数字在 kubejs/config/liandong_quench.json。
// 不逐 tick。失败只掉级、扣耐久，不会碎（耐久最多扣到剩 1）。
// T9：每冲一次先交手续费（steps[].fee）。钱不够就整个放弃：不扣料、不动装备、不改等级。
var LDQuench = (() => {
  var words14 = JsonIO.read('kubejs/config/liandong_y14_text.json');
  var seen = {};
  var cfg = JsonIO.read('kubejs/config/liandong_quench.json');
  var CombatRules = Java.loadClass('cn.xinhuo.compat.CombatRules');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
  var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
  var weapons = Ingredient.of(cfg.weapon_tag), armors = Ingredient.of(cfg.armor_tag);

  function holder(server, id) {
    return server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
      .getHolderOrThrow(ResourceKey.create(Registries.ENCHANTMENT, RL.parse(id)));
  }
  function enchantOf(stack) {
    if (weapons.test(stack)) return cfg.enchant.weapon;
    if (armors.test(stack)) return cfg.enchant.armor;
    return null;
  }
  function level(server, stack) {
    var id = enchantOf(stack);
    return id ? stack.getEnchantments().getLevel(holder(server, id)) : -1;
  }
  function setLevel(server, stack, lv) {
    var m = new Mutable(stack.getEnchantments());
    m.set(holder(server, enchantOf(stack)), lv);
    EH.setEnchantments(stack, m.toImmutable());
  }
  // F36：这件装备到过的最高级记在装备自己的 custom_data 上，跟着物品交易/转手走，不按玩家记。
  // 老装备没有记录时把当前等级当作已到过，所以只有冲上更高一级才值得全服播一次。
  // 键拼开写：datacheck 会把连写的 namespace:id 当注册表 ID 查，这里只是 custom_data 键。
  var PEAK_KEY = 'liandong' + ':quench_peak';
  function peakOf(stack) {
    var tag = stack.getCustomData();
    return tag.contains(PEAK_KEY) ? tag.getInt(PEAK_KEY) : -1;
  }
  // 已知到过的最高级：记录和当前等级取大（老装备没有记录时就是当前等级）。
  function reached(server, stack) {
    var peak = peakOf(stack), lv = level(server, stack);
    return peak > lv ? peak : lv;
  }
  function isNewPeak(server, stack, target) {
    return target > reached(server, stack);
  }
  function shouldBroadcast(server, stack, target) {
    return target >= cfg.broadcast_from && isNewPeak(server, stack, target);
  }
  function recordPeak(stack, target) {
    if (peakOf(stack) >= target) return;
    var tag = stack.getCustomData();
    tag.putInt(PEAK_KEY, target);
    stack.setCustomData(tag);
  }
  function preview(p) {
    var gear = p.getMainHandItem(), lv = level(p.server, gear);
    if (lv < 0 || lv >= cfg.max_level) return null;
    if (lv >= Number(CombatRules.quenchLimit(p))) return null;
    var step = cfg.steps[lv];
    var parts = String(words14.quench_preview_component).replace('{level}', lv + 1)
      .replace('{fee}', step.fee).replace('{chance}', Math.round(step.chance * 100)).split('{material}');
    var text = Text.gold(parts[0]).append(Item.of(step.material).getHoverName()).append(Text.gold(parts[1]));
    if (step.chance < 1) text.append(Text.gold(String(words14.quench_risk)
      .replace('{drop}', step.fail_drop || 0).replace('{wear}', Math.round((step.fail_wear || 0) * 100))));
    return {key: String(gear.id) + ':' + lv, text: text};
  }
  function announce(p, first) {
    var v = preview(p);
    if (!v) return false;
    var parts = String(words14.quench_next).split('{preview}');
    p.tell(first ? v.text : Text.gold(parts[0]).append(v.text).append(Text.gold(parts[1])));
    if (first) p.tell(Text.gray(words14.quench_first));
    seen[String(p.uuid)] = v.key;
    return true;
  }

  function ready(p) {
    var v = preview(p);
    if (!v || seen[String(p.uuid)] === v.key) return true;
    announce(p, true);
    return false;
  }
  PlayerEvents.loggedOut(function (e) { delete seen[String(e.player.uuid)]; });
  // roll 只给场景用来固定结果；平时不传。返回 {result, level, need}
  function attempt(server, gear, mat, roll) {
    if (!enchantOf(gear)) return {result: 'skip'};
    var lv = level(server, gear);
    if (lv >= cfg.max_level) return {result: 'max', level: lv};
    var step = cfg.steps[lv];
    if (mat.isEmpty() || String(mat.id) !== step.material) return {result: 'wrong', level: lv, need: step.material};
    mat.shrink(1);
    var r = (roll === undefined || roll === null) ? Math.random() : roll;
    if (r < step.chance) {
      var next = lv + 1, fresh = shouldBroadcast(server, gear, next);
      setLevel(server, gear, next);
      recordPeak(gear, next);
      return {result: 'up', level: next, fresh: fresh};
    }
    var next = lv - (step.fail_drop || 0), result = next < lv ? 'down' : 'keep';
    if (step.fail_wear && gear.isDamageableItem()) {
      var max = gear.getMaxDamage();
      gear.setDamageValue(Math.min(max - 1, gear.getDamageValue() + Math.floor(max * step.fail_wear)));
      result = 'crack';
    }
    if (next !== lv) setLevel(server, gear, next);
    return {result: result, level: next};
  }
  // T9：先扣手续费。返回 {fee, failed, msg}；材料不对或已满级不收钱，交回 attempt 自己报。
  // 钱不够时 msg 是给玩家看的原话；调用方负责 tell 红字并放弃这次淬炼。
  function charge(p) {
    var lv = level(p.server, p.getMainHandItem());
    if (lv < 0 || lv >= cfg.max_level) return {fee: 0};
    if (lv >= Number(CombatRules.quenchLimit(p)))
      return {fee: 0, failed: true, msg: '本阶淬炼上限 +' + Number(CombatRules.quenchLimit(p)) + '；已有等级保留，晋升后恢复生效。'};
    var step = cfg.steps[lv], mat = p.getOffHandItem();
    if (mat.isEmpty() || String(mat.id) !== step.material) return {fee: 0};
    var a = LDShop.snapshot(p);
    try {
      LDShop.money(a, -step.fee);
      LDShop.apply(p, a);
      console.info('[ldtel] trade ' + String(p.getGameProfile().getName()) + ' quenchfee quench ' + (-step.fee));
    } catch (err) {
      return {fee: 0, failed: true, msg: '淬炼 +' + (lv + 1) + ' 要 ' + step.fee + ' 铜：' + String(err && err.message ? err.message : err)};
    }
    return {fee: step.fee};
  }
  var words = {
    up: n => '火星溅开，这一下吃住了。淬炼 +' + n,
    keep: n => '铁没吃住火，料白费了。还是 +' + n,
    down: n => '淬过了头，退回 +' + n,
    crack: n => '崩了个口子，退回 +' + n + '。得修了',
    max: n => '已经淬到头了'
  };
  // 返回提示原文（含手续费尾注），场景用它核文字是否说清。
  function tellResult(p, gear, out, fee) {
    var name = String(p.getGameProfile().getName());
    var tail = fee ? '（手续费 ' + fee + ' 铜）' : '';
    if (out.result === 'wrong') {
      var message = Text.red(words14.quench_wrong).append(Item.of(out.need).getHoverName());
      p.setStatusMessage(message);
      return message;
    }
    p.setStatusMessage((out.result === 'up' ? Text.gold(words.up(out.level)) : Text.gray(words[out.result](out.level)))
      .append(Text.darkGray(tail)));
    var sound = {up: 'minecraft:block.smithing_table.use', keep: 'minecraft:block.anvil.land', down: 'minecraft:block.anvil.land', crack: 'minecraft:entity.item.break', max: 'minecraft:block.anvil.land'}[out.result];
    p.server.runCommandSilent('playsound ' + sound + ' block ' + name);
    if (out.result === 'up' && out.fresh === true && out.level >= cfg.broadcast_from) {
      p.server.tell(Text.gold(name + ' 把 ').append(gear.getHoverName()).append(Text.gold(' 淬到了 +' + out.level)));
    }
    return words[out.result](out.level) + tail;
  }
  return {preview: preview, ready: ready, announce: announce, attempt: attempt, level: level, charge: charge, tellResult: tellResult,
    peak: peakOf, isNewPeak: isNewPeak, shouldBroadcast: shouldBroadcast};
})();

BlockEvents.rightClicked('minecraft:smithing_table', e => {
  if (String(e.hand) !== 'MAIN_HAND' || !e.player.isShiftKeyDown()) return;
  var p = e.player;
  try {
    if (!LDQuench.ready(p)) {
      // 首次只预告；取消事件仍在 try 外。
    } else {
      var pay = LDQuench.charge(p);
      if (pay.failed) {
        p.tell(Text.red(pay.msg));
      } else {
        // 收费重排过主背包，主手和副手都重新取，避免拿着过期物品栈掷骰。
        var gear = p.getMainHandItem(), mat = p.getOffHandItem();
        var out = LDQuench.attempt(p.server, gear, mat);
        if (out.result === 'skip') return;
        LDQuench.tellResult(p, gear, out, pay.fee);
        LDQuench.announce(p, false);
      }
    }
  } catch (err) {
    console.error('[淬炼] ' + err);
    return;
  }
  // cancel靠抛EventExit退出，必须在try/catch外，手续费不足也走到这里。
  e.cancel();
});

// F29：数据附魔没有“同级不合升”的开关。仅在两个淬炼等级相等时，
// 让原生铁砧算完修理、改名和普通附魔，再把淬炼限回输入最大值。
// NativeEvents 随 server_scripts 重载清理；重入标记只包住同步原生计算。
(() => {
  var busy = false;
  var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
  var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
  var Menu = Java.loadClass('net.minecraft.world.inventory.AnvilMenu');
  var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
  NativeEvents.onEvent(Priority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.AnvilUpdateEvent'), e => {
    if (busy || !e.getPlayer() || e.getPlayer().level.isClientSide()) return;
    var left = EH.getEnchantmentsForCrafting(e.getLeft());
    var right = EH.getEnchantmentsForCrafting(e.getRight());
    var caps = [], same = false;
    left.entrySet().forEach(entry => {
      var h = entry.getKey(), id = String(h.getKey().location());
      if (id !== 'liandong:quench_weapon' && id !== 'liandong:quench_armor') return;
      var a = entry.getIntValue(), b = right.getLevel(h);
      caps.push({holder: h, max: Math.max(a, b)});
      if (a > 0 && a === b) same = true;
    });
    if (!same) return;
    var out = e.getOutput(), cost = e.getCost(), material = e.getMaterialCost();
    if (out.isEmpty()) {
      busy = true;
      try {
        var menu = new Menu(-1, e.getPlayer().getInventory());
        menu.getSlot(0).set(e.getLeft().copy());
        menu.getSlot(1).set(e.getRight().copy());
        if (e.getName() !== null) menu.setItemName(e.getName());
        menu.createResult();
        out = menu.getSlot(2).getItem().copy();
        cost = menu.getCost();
        // 只处理附魔合并（非修理材料），原生消耗整个右槽。
        material = 0;
      } finally { busy = false; }
    } else out = out.copy();
    if (out.isEmpty()) return;
    var m = new Mutable(EH.getEnchantmentsForCrafting(out));
    caps.forEach(c => { if (m.getLevel(c.holder) > c.max) m.set(c.holder, c.max); });
    EH.setEnchantments(out, m.toImmutable());
    e.setOutput(out);
    e.setCost(cost);
    e.setMaterialCost(material);
  });
})();
