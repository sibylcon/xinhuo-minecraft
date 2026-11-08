// 首次提示：只在物品变化、进度和升级时触发，记录可在指南书里重看。冷却只拦标题和声音，聊天行每条都发。
var LDHints = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hints.json')));
  var items = {}, advancements = {}, levels = {}, lastAt = {};
  function index(table, key, hint) {
    if (!table[key]) table[key] = [];
    table[key].push(hint);
  }
  cfg.hints.forEach(function (hint) {
    var t = hint.trigger;
    if (t.item) index(items, t.item, hint);
    else if (t.advancement) index(advancements, t.advancement, hint);
    else if (t.level) index(levels, String(t.level), hint);
  });
  function safe(label, fn, fallback) {
    try { return fn(); }
    catch (err) { console.warn('[提示] ' + label + ' ' + err); return fallback; }
  }
  function shown(p) {
    return safe('读取记录', function () {
      var value = String(p.persistentData.getString('ld_hints'));
      return value ? value.split(',').filter(id => id.length > 0) : [];
    }, []);
  }
  function fire(p, hint) {
    return safe('触发提示', function () {
      var ids = shown(p), id = String(hint.id);
      if (ids.indexOf(id) >= 0) return false;
      ids.push(id);
      p.persistentData.putString('ld_hints', ids.join(','));
      var name = String(p.getGameProfile().getName()), uuid = String(p.uuid), now = Date.now();
      var loud = lastAt[uuid] === undefined || now - lastAt[uuid] >= Number(cfg.cooldown_seconds) * 1000;
      console.info('[ldtel] hint ' + name + ' ' + id + (loud ? '' : ' quiet'));
      if (loud) {
        lastAt[uuid] = now;
        p.server.runCommandSilent('title ' + name + ' times 10 70 20');
        p.server.runCommandSilent('title ' + name + ' subtitle ' + JSON.stringify({text: hint.lines[0], color: 'gold'}));
        p.server.runCommandSilent('title ' + name + ' title ' + JSON.stringify({text: hint.title, color: 'gold'}));
        p.server.runCommandSilent('playsound minecraft:block.note_block.bell player ' + name + ' ' + p.x + ' ' + p.y + ' ' + p.z);
      }
      p.tell(Text.gold('[提示] ' + hint.title + ' ').append(Text.gray(hint.lines.join(' ')))
        .append(Text.yellow(' [在菜单查看]').clickRunCommand('/ldhints')));
      return loud ? 'title' : 'chat';
    }, false);
  }
  function onItem(p, stack) {
    return safe('物品', function () {
      if (!p || !stack || stack.isEmpty()) return;
      (items[String(stack.id)] || []).forEach(hint => fire(p, hint));
    });
  }
  function onAdvancement(p, id) {
    return safe('进度', function () {
      (advancements[String(id)] || []).forEach(hint => fire(p, hint));
    });
  }
  function onLevel(p, old, lv) {
    return safe('升级', function () {
      Object.keys(levels).forEach(function (n) {
        if (Number(old) < Number(n) && Number(lv) >= Number(n)) levels[n].forEach(hint => fire(p, hint));
      });
    });
  }
  return {cfg: cfg, shown: shown, fire: fire, onItem: onItem, onAdvancement: onAdvancement, onLevel: onLevel};
})();
PlayerEvents.inventoryChanged(e => {
  try { LDHints.onItem(e.player, e.item); }
  catch (err) { console.warn('[提示] 物品事件 ' + err); }
});
PlayerEvents.advancement(e => {
  try { LDHints.onAdvancement(e.player, String(e.advancement.holder().id())); }
  catch (err) { console.warn('[提示] 进度事件 ' + err); }
});
ServerEvents.commandRegistry(e => {
  try {
    e.register(e.commands.literal('ldhints').executes(ctx => {
      try { LDGui.open(ctx.source.getPlayerOrException(), 'hints'); return 1; }
      catch (err) { console.warn('[提示] 打开记录 ' + err); return 0; }
    }));
  } catch (err) { console.warn('[提示] 注册命令 ' + err); }
});
