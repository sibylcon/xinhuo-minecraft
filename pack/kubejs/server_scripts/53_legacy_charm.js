// F39：已经做好的飞行/知识药水护符不再给效果。
// 黑名单 = data/apotheosis/tags/potion/potion_charm_blacklist.json 的 6 个药水（F38 已让新手做不出来）；
// 这些药水的护符把 potion_contents 换成 minecraft:water：物品、自定义名字、不毁都保留，不删物品、不发钱。
// 检查时机：登录时（背包、末影箱、Curios 功能槽）＋护符进玩家背包（inventoryChanged）；不逐 tick。
var LDF39 = (() => {
  var BLACKLIST = {
    'apothic_attributes:flying': true,
    'apothic_attributes:long_flying': true,
    'apothic_attributes:extra_long_flying': true,
    'apothic_attributes:knowledge': true,
    'apothic_attributes:long_knowledge': true,
    'apothic_attributes:strong_knowledge': true
  };
  var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
  var PotionContents = Java.loadClass('net.minecraft.world.item.alchemy.PotionContents');
  var Potions = Java.loadClass('net.minecraft.world.item.alchemy.Potions');
  var Curios = null;

  function potionId(stack) {
    var contents = stack.get(Components.POTION_CONTENTS);
    if (contents === null) return null;
    var potion = contents.potion();
    if (!potion.isPresent()) return null;
    // 黑名单全是注册表里的药水，unwrapKey 必在；不在就跳过，不拿玩家物品冒险。
    var key = potion.get().unwrapKey();
    return key.isPresent() ? String(key.get().location()) : null;
  }

  // 命中黑名单才改；返回原药水 id，未改返回 null。
  function convert(stack) {
    if (stack === null || stack.isEmpty() || String(stack.id) !== 'apotheosis:potion_charm') return null;
    var old = potionId(stack);
    if (old === null || !BLACKLIST[old]) return null;
    stack.set(Components.POTION_CONTENTS, new PotionContents(Potions.WATER));
    return old;
  }

  function log(player, where, old) {
    console.info('[F39] 护符改水 玩家=' + String(player.getGameProfile().getName()) + ' uuid=' + String(player.uuid)
      + ' 位置=' + where + ' 原药水=' + old);
  }

  function sweepCurios(p) {
    if (!Curios) Curios = Java.loadClass('top.theillusivec4.curios.api.CuriosApi');
    var optional = Curios.getCuriosInventory(p);
    if (!optional.isPresent()) return 0;
    var count = 0, handlers = optional.get().getCurios().values().iterator();
    while (handlers.hasNext()) {
      var handler = handlers.next(), stacks = handler.getStacks();
      for (var i = 0; i < stacks.getSlots(); i++) {
        var old = convert(stacks.getStackInSlot(i));
        if (old !== null) {
          count++;
          log(p, '饰品槽 ' + String(handler.getIdentifier()) + '/' + i, old);
        }
      }
    }
    return count;
  }

  // 登录和物品进背包都用这一套；返回改了几件。
  function sweep(p) {
    var count = 0, inv = p.getInventory();
    for (var i = 0; i < inv.getContainerSize(); i++) {
      var old = convert(inv.getItem(i));
      if (old !== null) { count++; log(p, '背包槽位 ' + i, old); }
    }
    var ender = p.getEnderChestInventory();
    for (var j = 0; j < ender.getContainerSize(); j++) {
      var oldEnder = convert(ender.getItem(j));
      if (oldEnder !== null) { count++; log(p, '末影箱槽位 ' + j, oldEnder); }
    }
    try {
      count += sweepCurios(p);
    } catch (err) {
      // 饰品栏读不到不影响背包和末影箱，下一次登录还会再查。
      console.warn('[F39] 饰品栏扫描失败：' + err);
    }
    return count;
  }

  return {convert: convert, sweep: sweep};
})();

PlayerEvents.loggedIn(e => {
  try { LDF39.sweep(e.player); } catch (err) { console.warn('[F39] 登录检查失败：' + err); }
});
PlayerEvents.inventoryChanged('apotheosis:potion_charm', e => {
  try {
    var old = LDF39.convert(e.item);
    if (old !== null) console.info('[F39] 护符改水 玩家=' + String(e.player.getGameProfile().getName())
      + ' uuid=' + String(e.player.uuid) + ' 位置=背包（物品变化） 原药水=' + old);
  } catch (err) {
    console.warn('[F39] 背包检查失败：' + err);
  }
});
