// F39：已经做好的飞行/知识药水护符不再给效果。
// 黑名单 = data/apotheosis/tags/potion/potion_charm_blacklist.json（F38 已让新手做不出来）；运行时从标签读，不另维护一份。
// 这些药水的护符把 potion_contents 换成 minecraft:water：物品、自定义名字、不毁都保留，不删物品、不发钱。
// 检查时机：登录时（背包、末影箱、Curios 功能槽）＋护符进玩家背包（inventoryChanged）；不逐 tick。
var LDF39 = (() => {
  var BLACKLIST = null;
  // 标签在数据包加载后才有；登录/物品事件时才会第一次调用。
  function blacklist() {
    if (BLACKLIST !== null) return BLACKLIST;
    BLACKLIST = {};
    try {
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var key = TagKey.create(Registries.POTION, RL.fromNamespaceAndPath('apotheosis', 'potion_charm_blacklist'));
      var holders = Reg.POTION.getTagOrEmpty(key).iterator();
      while (holders.hasNext()) {
        var unwrapped = holders.next().unwrapKey();
        if (unwrapped.isPresent()) BLACKLIST[String(unwrapped.get().location())] = true;
      }
    } catch (err) {
      // 读不到就什么都不改，下一次事件再试；宁可不改，也不误改正常护符。
      console.warn('[F39] 黑名单标签读取失败：' + err);
    }
    return BLACKLIST;
  }
  var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
  var PotionContents = Java.loadClass('net.minecraft.world.item.alchemy.PotionContents');
  var Potions = Java.loadClass('net.minecraft.world.item.alchemy.Potions');
  var Curios = null;
  var converted = 0;

  function potionId(stack) {
    var contents = stack.get(Components.POTION_CONTENTS);
    if (contents === null) return null;
    var potion = contents.potion();
    if (!potion.isPresent()) return null;
    // 黑名单全是注册表里的药水，unwrapKey 必在；不在就跳过，不拿玩家物品冒险。
    var key = potion.get().unwrapKey();
    return key.isPresent() ? String(key.get().location()) : null;
  }

  // 护符给的效果不显示粒子、时长≤ceil(原时长/24)+临界续期（神化 PotionCharmItem.inventoryTick：夜视 210，其余 5，再生另加 ≤50）。
  // 改水后护符不再续，但身上那条要等自然到期（长效药水可到一分钟），这里顺手摘掉；
  // 带粒子或更长的是玩家自己喝的药水，不碰。
  function dropCharmEffect(player, contents) {
    if (!player) return;
    var effects = contents.getAllEffects().iterator();
    while (effects.hasNext()) {
      var src = effects.next(), holder = src.getEffect(), cur = player.getEffect(holder);
      if (cur === null || cur.isVisible()) continue;
      if (cur.getDuration() <= Math.ceil(src.getDuration() / 24) + 260) player.removeEffect(holder);
    }
  }

  // 命中黑名单才改；返回原药水 id，未改返回 null。player 给了就顺手摘掉这件护符留在身上的效果。
  function convert(stack, player) {
    if (stack === null || stack.isEmpty() || String(stack.id) !== 'apotheosis:potion_charm') return null;
    var old = potionId(stack);
    if (old === null || !blacklist()[old]) return null;
    var contents = stack.get(Components.POTION_CONTENTS);
    stack.set(Components.POTION_CONTENTS, new PotionContents(Potions.WATER));
    try { dropCharmEffect(player, contents); } catch (err) { console.warn('[F39] 摘除残留效果失败：' + err); }
    return old;
  }

  // 场景内读不了 latest.log（KubeJS 禁 java.nio.file），留下同一串文字给场景核对；只留最近 20 行。
  var recent = [];
  function log(player, where, old) {
    converted++;
    var line = '[F39] 护符改水 玩家=' + String(player.getGameProfile().getName()) + ' uuid=' + String(player.uuid)
      + ' 位置=' + where + ' 原药水=' + old;
    recent.push(line);
    if (recent.length > 20) recent.shift();
    console.info(line);
  }

  function sweepCurios(p) {
    if (!Curios) Curios = Java.loadClass('top.theillusivec4.curios.api.CuriosApi');
    var optional = Curios.getCuriosInventory(p);
    if (!optional.isPresent()) return 0;
    var count = 0, handlers = optional.get().getCurios().values().iterator();
    while (handlers.hasNext()) {
      var handler = handlers.next(), stacks = handler.getStacks();
      for (var i = 0; i < stacks.getSlots(); i++) {
        var old = convert(stacks.getStackInSlot(i), p);
        if (old !== null) {
          count++;
          log(p, '饰品槽 ' + String(handler.getIdentifier()) + '/' + i, old);
        }
      }
    }
    return count;
  }

  function sweepInventory(p) {
    var count = 0, inv = p.getInventory();
    for (var i = 0; i < inv.getContainerSize(); i++) {
      var old = convert(inv.getItem(i), p);
      if (old !== null) { count++; log(p, '背包槽位 ' + i, old); }
    }
    return count;
  }

  // 登录和物品进背包都用这一套；返回改了几件。
  function sweep(p) {
    var count = sweepInventory(p);
    var ender = p.getEnderChestInventory();
    for (var j = 0; j < ender.getContainerSize(); j++) {
      var oldEnder = convert(ender.getItem(j), p);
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

  return {convert: convert, sweep: sweep, sweepInventory: sweepInventory, count: function () { return converted; }, lines: function () { return recent.slice(); }};
})();

PlayerEvents.loggedIn(e => {
  try { LDF39.sweep(e.player); } catch (err) { console.warn('[F39] 登录检查失败：' + err); }
});
// 事件里的 e.item 是菜单广播给的副本，改它不落盘；扫玩家背包里的真实堆栈。
PlayerEvents.inventoryChanged('apotheosis:potion_charm', e => {
  try { LDF39.sweepInventory(e.player); } catch (err) { console.warn('[F39] 背包检查失败：' + err); }
});
