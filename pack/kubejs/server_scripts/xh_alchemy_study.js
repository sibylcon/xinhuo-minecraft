// 炼药研究（W2 无感自动首证版）：
// 无需提前手敲 /alchemy_study 挂号；只要生存玩家正在打开酿造台完成目录药水酿造，
// 或从酿造台取出尚未首证的目录药水，即自动记入炼药首证并触发声光研习反馈。
var XHAlchemyStudy = (() => {
  var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var Stand = Java.loadClass('net.minecraft.world.level.block.entity.BrewingStandBlockEntity');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var Items = Java.loadClass('net.minecraft.world.item.Items');
  var Potions = Java.loadClass('net.minecraft.world.item.alchemy.PotionContents');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/xh_alchemy_study.json')));
  var captures = new Identity();
  var openStands = {}; // uuid -> { player, level, pos, stand, menu, snapOutputs }

  function same(a, b) { if (!a || !b) return false; var m = new Identity(); m.put(a, true); return m.containsKey(b); }
  function lv(e) { return typeof e.level === 'function' ? e.level() : e.level; }
  function eligible(p) { return p instanceof SP && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function online(p) { return !!p && !!p.server && same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p); }
  function potion(id) {
    var h = Reg.POTION.getHolder(RL.parse('minecraft:' + id));
    if (!h.isPresent()) throw Error('药剂不可用');
    return Potions.createItemStack(Items.POTION, h.get());
  }
  function equals(a, b) { return Stack.isSameItemSameComponents(a, b) && Number(a.getCount()) === Number(b.getCount()); }

  function matchOutputFamily(stack) {
    if (!stack || stack.isEmpty()) return null;
    var keys = Object.keys(cfg.families);
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      try {
        if (Stack.isSameItemSameComponents(stack, potion(cfg.families[id].output))) return id;
      } catch (err) {}
    }
    return null;
  }

  function records(row) {
    if (row === undefined) return {};
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('炼药记录异常');
    var v = row.xh_alchemy_study_v1;
    if (v === undefined) return {};
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => !Object.prototype.hasOwnProperty.call(cfg.families, k) || v[k] !== true))
      throw Error('炼药记录异常');
    return v;
  }

  function progress(p) {
    var l = LDShop.getLedger(), id = String(p.uuid);
    if (!l || l.pending[id]) throw Error('账本待核');
    var marks = records(l.players[id]), keys = Object.keys(cfg.families), missing = keys.filter(k => marks[k] !== true);
    return { completed: keys.length - missing.length, total: keys.length, missing: missing.map(k => cfg.families[k].name) };
  }

  function commit(p, id) {
    var l = LDShop.getLedger(), uuid = String(p.uuid);
    if (!l || l.pending[uuid]) return false;
    var prior = l.players[uuid];
    if (prior !== undefined && (!prior || typeof prior !== 'object' || Array.isArray(prior))) return false;
    var before = JSON.parse(JSON.stringify(prior === undefined ? { day: '', earned: 0, orders: 0, used: {}, trained: {} } : prior));
    if (records(before)[id] === true) return false;
    var next = JSON.parse(JSON.stringify(before)), marks = records(next);
    var tx = String(Java.loadClass('java.util.UUID').randomUUID());
    marks[id] = true; next.xh_alchemy_study_v1 = marks;
    LDSkills.migrate(p);
    if (l.pending[uuid]) return false;
    var reward = LDShop.skillReward(p, 'alchemy', cfg.xp);
    l.players[uuid] = next;
    l.pending[uuid] = { version: 2, tx: tx, before: before, kind: 'alchemy_study', key: id, skillReward: reward };
    LDShop.persist();
    p.persistentData.putString('liandong_shop_tx', tx);
    LDShop.savePlayer(p.server, p);
    LDShop.completeReward(p, l.pending[uuid]);
    LDSkillFeedback.later(p);
    var famName = cfg.families[id].name;
    if (typeof XHFx !== 'undefined') {
      XHFx.play(p, 'research', { name: '炼药 · ' + famName, xp: cfg.xp });
    } else if (typeof XHUiBus !== 'undefined') {
      XHUiBus.chat(p, 'xinhuo', '§e炼药研习完成「' + famName + '」，炼药经验 §a+' + cfg.xp + '§e！');
    } else {
      p.tell('§a炼药研习：「' + famName + '」首证完成，炼药经验 +' + cfg.xp + '。');
    }
    return true;
  }

  // 自动查找当前唯一正在打开该酿造台的生存玩家（无需提前敲命令！）
  function findSoleViewer(level, stand) {
    if (!level || !level.getServer) return null;
    var server = level.getServer();
    if (!server) return null;
    var found = null;
    var list = server.getPlayerList().getPlayers();
    for (var i = 0; i < list.size(); i++) {
      var pl = list.get(i);
      if (!eligible(pl) || !online(pl)) continue;
      try {
        if (Menus.isSoleBrewingStandViewer(pl, stand)) {
          if (found) return null;
          found = pl;
        }
      } catch (err) {}
    }
    return found;
  }

  function opened(e) {
    var p = e.getEntity(), menu = Menus.fromEvent(e);
    if (!eligible(p) || !menu.isBrewingStand()) return;
    // 记录打开时玩家背包中已有的目录药水，用于关台兜底判断新取出的酿造产物
    var owned = {};
    for (var i = 0; i < 36; i++) {
      var f = matchOutputFamily(p.getInventory().getItem(i));
      if (f) owned[f] = (owned[f] || 0) + 1;
    }
    openStands[String(p.uuid)] = { player: p, menu: menu, beforeOwned: owned, brewedAtStand: {} };
  }

  function closed(e) {
    var p = e.getEntity(), key = String(p.uuid), rec = openStands[key];
    delete openStands[key];
    if (!rec || !eligible(p) || !online(p) || !same(rec.player, p)) return;
    // 通道②兜底：本次打开酿造台期间若有本台酿出的目录药水被玩家取走入包，自动结算首证
    var brewedKeys = Object.keys(rec.brewedAtStand || {});
    if (!brewedKeys.length) return;
    for (var i = 0; i < brewedKeys.length; i++) {
      var fam = brewedKeys[i];
      var countNow = 0;
      for (var slot = 0; slot < 36; slot++) {
        if (matchOutputFamily(p.getInventory().getItem(slot)) === fam) countNow++;
      }
      if (countNow > (rec.beforeOwned[fam] || 0)) {
        try { commit(p, fam); } catch (err) { console.error('[炼药研习] 关台兜底异常：' + err); }
      }
    }
  }

  // 通道①：酿造完成瞬间，自动扫描当前唯一查看该酿造台的生存玩家，直接无感记首证
  function observation(e) {
    if (e.getLength() !== 5) return;
    var level = e.getLevel(), stand = level.getBlockEntity(e.getPos());
    if (!(stand instanceof Stand)) return;
    if (!e.isComplete()) {
      if (captures.containsKey(stand)) { captures.put(stand, 'invalid'); return; }
      var viewer = findSoleViewer(level, stand);
      if (!viewer) return;
      var ingredient = e.getItem(3);
      if (ingredient.isEmpty()) return;
      var family = null, keys = Object.keys(cfg.families);
      for (var j = 0; j < keys.length; j++) {
        var row = cfg.families[keys[j]], item = Reg.ITEM.get(RL.parse(row.ingredient));
        if (Stack.isSameItemSameComponents(ingredient, new Stack(item))) { family = keys[j]; break; }
      }
      if (!family) return;
      var before = [], awkwardSlots = [];
      for (var i = 0; i < 3; i++) {
        var s = e.getItem(i);
        before.push(s.copy());
        if (!s.isEmpty() && equals(s, potion('awkward'))) awkwardSlots.push(i);
      }
      if (!awkwardSlots.length) return;
      var c = { viewer: viewer, level: level, ingredient: ingredient.copy(), before: before, awkwardSlots: awkwardSlots, family: family };
      captures.put(stand, c);
      viewer.server.scheduleInTicks(2, () => { if (captures.containsKey(stand)) captures.remove(stand); });
      return;
    }
    var c = captures.get(stand); captures.remove(stand);
    if (!c || c === 'invalid') return;
    var p = c.viewer;
    if (!eligible(p) || !online(p) || !same(lv(p), c.level)) return;
    var expected = potion(cfg.families[c.family].output);
    var produced = false;
    for (var sIdx = 0; sIdx < c.awkwardSlots.length; sIdx++) {
      var sl = c.awkwardSlots[sIdx];
      if (equals(e.getItem(sl), expected)) { produced = true; break; }
    }
    if (!produced) return;
    var rec = openStands[String(p.uuid)];
    if (rec && same(rec.player, p)) rec.brewedAtStand[c.family] = true;
    if (Menus.isSoleBrewingStandViewer(p, stand)) {
      try { commit(p, c.family); }
      catch (err) { console.error('[炼药研习] ' + err); }
    }
  }

  function show(p) {
    var pr = progress(p);
    var head = '§6炼药研习：已完成 §a' + pr.completed + '/' + pr.total + ' §7（在酿造台酿出目录药水会自动记入，无需提前挂号）';
    if (typeof XHUiBus !== 'undefined') XHUiBus.chat(p, 'xinhuo', head);
    else p.tell(head);
    if (pr.missing.length) {
      p.tell('§7待研习：§f' + pr.missing.join('、'));
    } else {
      p.tell('§a全部炼药目录已研习完成！');
    }
  }

  function forget(p) { delete openStands[String(p.uuid)]; }
  function clearAll() { openStands = {}; }
  return { arm: show, show: show, opened: opened, closed: closed, clearAll: clearAll, observation: observation, forget: forget, progress: progress, cfg: cfg };
})();

NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST, Java.loadClass('cn.xinhuo.region.AlchemyBrewCompleteEvent'), e => { try { XHAlchemyStudy.observation(e); } catch (err) { console.error('[炼药研习] ' + err); } });
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerContainerEvent$Open'), e => { try { XHAlchemyStudy.opened(e); } catch (err) { XHAlchemyStudy.clearAll(); } });
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerContainerEvent$Close'), e => { try { XHAlchemyStudy.closed(e); } catch (err) { XHAlchemyStudy.clearAll(); } });
PlayerEvents.loggedOut(e => XHAlchemyStudy.forget(e.player));
ServerEvents.commandRegistry(e => e.register(e.commands.literal('alchemy_study').executes(c => {
  var p = c.source.getPlayerOrException();
  try { XHAlchemyStudy.show(p); return 1; }
  catch (err) { p.tell('§c' + String(err.message || err)); return 0; }
})));
