// 薪火 · 模块化可扩展 6×9 菜单核心引擎（22_guild_ui.js）
// 架构特性（为未来持续扩容新玩法打牢底座）：
// 1. 插件式页面注册：全部页面经 XHCore.pages.register(pageId, def) 注册，告别 275KB 巨石文件；
// 2. 单次渲染防丢物：openChestGUI 回调内不二次 render，finally 立刻归还 36 格主背包后单次渲染；
// 3. 动态标题无缝切换 + 真实返回栈（st.stack，保留来源页 tab/pageIdx）；
// 4. 统一双态确认状态机（confirmGate）：5 秒内黄色附魔流光确认态，消灭 4 层冗余确认页；
// 5. 全站 6×9 框架硬规：外框自动灰玻璃，(0,5)返回 / (3,5)上页 / (4,5)状态与资产 / (5,5)下页 / (8,5)关闭 绝对统一；
// 6. K3 权限隔离：严格区分 runOwn（玩家自身权限）与 runElevated（白名单锁本人开窗命令）。

var LDGui = (function () {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ClosePacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundContainerClosePacket');
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var DataComponents = Java.loadClass('net.minecraft.core.component.DataComponents');
  var JBoolean = Java.loadClass('java.lang.Boolean');
  var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var FTBEData = Java.loadClass('dev.ftb.mods.ftbessentials.util.FTBEPlayerData');
  var TeleportPos = Java.loadClass('dev.ftb.mods.ftbessentials.util.TeleportPos');

  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
  var collectionCfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_collections.json')));
  var quenchCfg = JsonIO.read('kubejs/config/liandong_quench.json');
  var levelCfg = JsonIO.read('kubejs/config/liandong_level.json');

  var bossLevels = {};
  levelCfg.bosses.forEach(function (boss) {
    var lv = levelCfg.stages[Number(boss.source_stage)];
    if (lv !== null && lv !== undefined) bossLevels[String(boss.id)] = Number(lv);
  });

  var last = {};
  var inventoryRestoring = Object.create(null);
  var inventoryFaults = Object.create(null);

  var FILLER = Item.of('minecraft:gray_stained_glass_pane').withCustomName(Text.of(' '));
  var ORANGE_FILLER = Item.of('minecraft:orange_stained_glass_pane').withCustomName(Text.of(' '));

  var CAT_ICON = {
    combat: 'minecraft:iron_sword', mining: 'minecraft:iron_pickaxe', farming: 'minecraft:wheat',
    foraging: 'minecraft:oak_log', fishing: 'minecraft:fishing_rod', husbandry: 'minecraft:lead',
    engineering: 'create:cogwheel', sorcery: 'ars_nouveau:novice_spell_book',
    spellcraft: 'irons_spellbooks:scroll_forge', cuisine: 'farmersdelight:chicken_sandwich',
    crafting: 'minecraft:crafting_table', enchanting: 'minecraft:enchanting_table',
    alchemy: 'minecraft:brewing_stand', hunting: 'minecraft:bow',
    runecrafting: 'minecraft:book', dungeoneering: 'minecraft:compass'
  };
  var CAT_ORDER = [
    'mining', 'foraging', 'farming', 'fishing', 'husbandry', 'cuisine',
    'engineering', 'crafting', 'enchanting', 'sorcery', 'spellcraft',
    'combat', 'hunting', 'alchemy', 'runecrafting', 'dungeoneering'
  ];

  // K3 命令模板（严格隔离玩家自身权限与白名单提权开窗）
  var COMMANDS = {
    home: 'home {home}', sethome: 'sethome {home}', delhome: 'delhome {home}',
    back: 'back', rtp: 'rtp', tpa: 'tpa {target}', enderchest: 'enderchest',
    crafting: 'open crafting', trashcan: 'trashcan',
    stonecutter: 'open stonecutter', anvil: 'open anvil', smithing: 'open smithing',
    market: 'lcterminal', claim: 'ftbchunks claim', unclaim: 'ftbchunks unclaim',
    teamCreate: 'ftbteams party create {self}',
    teamInvite: 'ftbteams party invite {target}',
    teamLeave: 'ftbteams party leave'
  };
  var ELEVATED = { crafting: true, stonecutter: true, anvil: true, smithing: true };

  // -------------------- 文本 / 货币 / 物品组件辅助 --------------------
  function gray(s) { return typeof s === 'string' ? Text.gray(Text.of(s)) : s; }
  function gold(s) { return typeof s === 'string' ? Text.gold(Text.of(s)) : s; }
  function green(s) { return typeof s === 'string' ? Text.green(Text.of(s)) : s; }
  function red(s) { return typeof s === 'string' ? Text.red(Text.of(s)) : s; }
  function yellow(s) { return typeof s === 'string' ? Text.yellow(Text.of(s)) : s; }
  function aqua(s) { return typeof s === 'string' ? Text.aqua(Text.of(s)) : s; }
  function white(s) { return typeof s === 'string' ? Text.white(Text.of(s)) : s; }
  function itemName(id) {
    try { return Item.of(id).getHoverName(); } catch (err) { return Text.of(String(id)); }
  }
  function formatCoins(copper) {
    if (typeof LDShop !== 'undefined' && LDShop.formatCoins) return LDShop.formatCoins(copper);
    if (typeof XHCore !== 'undefined') return XHCore.text.formatCoins(copper);
    return Math.floor(Number(copper) || 0) + ' 铜';
  }
  function coins(p) {
    try {
      if (typeof LDShop !== 'undefined') {
        return typeof LDShop.totalBalance === 'function' ? LDShop.totalBalance(p) : LDShop.balance(LDShop.snapshot(p));
      }
    } catch (err) {}
    return 0;
  }
  function nameOf(p) {
    try { return String(p.getGameProfile().getName()); } catch (err) { return String(p.username || ''); }
  }
  function safe(label, fn, fallback) {
    try { return fn(); }
    catch (err) { console.warn('[薪火菜单] ' + label + '：' + err); return fallback; }
  }
  function failureMessage(err) {
    return String(err && err.message ? err.message : err);
  }
  function head(playerName) {
    try { return Item.of('minecraft:player_head[minecraft:profile="' + String(playerName).replace(/"/g, '') + '"]'); }
    catch (err) { return Item.of('minecraft:player_head'); }
  }
  function withGlint(stack, on) {
    var s = stack ? stack.copy() : Item.of('minecraft:paper');
    if (on) {
      try { s.set(DataComponents.ENCHANTMENT_GLINT_OVERRIDE, JBoolean.TRUE); } catch (err) {}
    }
    return s;
  }
  function toLoreComponents(lines) {
    var arr = [];
    var clamped = typeof XHCore !== 'undefined' ? XHCore.text.clampLore(lines || [], 6, 24) : (lines || []).slice(0, 6);
    for (var i = 0; i < clamped.length; i++) {
      var ln = clamped[i];
      if (ln === null || ln === undefined) continue;
      arr.push(typeof ln === 'string' ? Text.of(ln) : ln);
    }
    return arr;
  }

  // -------------------- K3 权限隔离命令执行 --------------------
  function validHomeName(name) {
    return !!String(name).length && !/[\s\u0000-\u001f\u007f"'\\;|&/]/.test(String(name));
  }
  function safeHomeName(name) {
    name = String(name);
    if (!validHomeName(name)) throw Error('此家名含特殊字符，请使用 /homes 管理');
    return name;
  }
  function command(p, key, target) {
    if (!COMMANDS[key]) throw Error('未知菜单命令');
    if (key === 'home' || key === 'sethome' || key === 'delhome') {
      return COMMANDS[key].replace('{home}', safeHomeName(target || 'home'));
    }
    return COMMANDS[key].replace('{self}', nameOf(p)).replace('{target}', target || nameOf(p));
  }
  function bookCommand(p, b) {
    if (b.patchouli) return 'open-patchouli-book ' + nameOf(p) + ' ' + b.patchouli;
    if (b.guideme) return 'guideme open ' + nameOf(p) + ' ' + b.guideme;
    return null;
  }
  function asPlayer(p, cmd) {
    var n = nameOf(p);
    return 'execute as ' + n + ' at ' + n + ' run ' + cmd;
  }
  function commandSource(p) { return p.server.createCommandSourceStack().withEntity(p).withSuppressedOutput(); }
  function runOwn(p, cmd) { return p.server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), cmd); }
  function runElevated(p, cmd) { return p.server.getCommands().performPrefixedCommand(commandSource(p), asPlayer(p, cmd)); }
  function run(p, key, target) { return ELEVATED[key] ? runElevated(p, command(p, key, target)) : runOwn(p, command(p, key, target)); }
  function openChronicle(p) {
    close(p);
    return runElevated(p, 'open-patchouli-book ' + nameOf(p) + ' patchouli:xinhuo_chronicle');
  }
  function commands(p, target, homeName) {
    var a = { own: [], elevated: [] };
    Object.keys(COMMANDS).forEach(function (k) {
      var c = command(p, k, (k === 'home' || k === 'sethome' || k === 'delhome') ? (homeName || 'home') : target);
      if (ELEVATED[k]) a.elevated.push(asPlayer(p, c));
      else a.own.push(c);
    });
    cfg.books.forEach(function (b) { var c = bookCommand(p, b); if (c) a.elevated.push(asPlayer(p, c)); });
    return a;
  }

  // -------------------- 6×9 槽位、防重入、双态确认与底栏框架 --------------------
  function close(p) {
    try { p.connection.send(new ClosePacket(ServerMenus.containerId(p))); } catch (err) {}
    try { p.doCloseContainer(); } catch (err) {}
  }

  function setLast(p, ok, msg) {
    last[String(p.uuid)] = { ok: !!ok, msg: String(msg || '') };
  }

  function clearFrame(gui) {
    for (var y = 0; y < 6; y++) {
      for (var x = 0; x < 9; x++) {
        var border = y === 0 || y === 5 || x === 0 || x === 8;
        var s = gui.getSlot(x, y);
        s.setItem(border ? FILLER.copy() : Item.of('minecraft:air'));
        s.resetClickHandlers();
      }
    }
  }

  function guardClick(st, p, label, fn) {
    if (!fn) return null;
    var sid = st.sessionId;
    var uid = String(p.uuid);
    return function () {
      if (st.sessionId !== sid || inventoryRestoring[uid]) return;
      try { fn(); }
      catch (err) {
        var msg = failureMessage(err);
        setLast(p, false, msg);
        console.warn('[薪火菜单] ' + label + '：' + err);
        if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + msg);
        else p.tell(red(msg));
        if (st._gui) refresh(st._gui, st, p);
      }
    };
  }

  // 系统白名单外框格判定（严格落盘 23a §3.1 业务禁区铁律）
  function isAllowedChromeSlot(page, x, y) {
    if (x >= 1 && x <= 7 && y >= 1 && y <= 4) return true; // 内区 28 格全部允许
    if (y === 0 && x === 4) return true; // 页头徽章
    if (page === 'main' && y === 0 && (x === 2 || x === 3 || x === 5 || x === 6)) return true;
    if (page === 'main' && x === 0 && y >= 1 && y <= 4) return true;
    if (y === 5 && (x === 0 || x === 3 || x === 4 || x === 5 || x === 8)) return true; // 锁死底栏 5 锚点
    return false;
  }

  function put(gui, st, p, x, y, stackOrId, name, lines, opts) {
    var page = st ? st.page : 'main';
    if (!isAllowedChromeSlot(page, x, y)) {
      console.warn('[薪火菜单] 拦截越界写入外框格 (' + x + ',' + y + ') @ ' + page);
      return null;
    }
    var o = opts || {};
    var item = typeof stackOrId === 'string' ? Item.of(stackOrId) : (stackOrId ? stackOrId.copy() : Item.of('minecraft:paper'));
    if (o.count && o.count > 1) item.setCount(Math.min(64, Math.floor(o.count)));
    if (o.glint) item = withGlint(item, true);
    var titleComp = typeof name === 'string' ? Text.of(name) : (name || Text.of(''));
    var loreComps = toLoreComponents(lines);
    var slot = gui.getSlot(x, y);
    slot.setItem(item.withCustomName(titleComp).withLore(loreComps));
    var label = titleComp.getString ? titleComp.getString() : String(name || 'btn');
    slot.setLeftClicked(o.onLeft ? guardClick(st, p, label, o.onLeft) : null);
    slot.setRightClicked(o.onRight ? guardClick(st, p, label, o.onRight) : null);
    slot.setShiftLeftClicked(o.onShiftLeft ? guardClick(st, p, label, o.onShiftLeft) : null);
    slot.setShiftRightClicked(o.onShiftRight ? guardClick(st, p, label, o.onShiftRight) : null);
    return slot;
  }

  // 双态确认状态机（23a §3.3）：首次点击变黄色流光确认态 + 叮响，5 秒内再点执行
  function isConfirmActive(st, key) {
    return !!(st.confirm && st.confirm.key === key && Date.now() <= st.confirm.expireAt);
  }

  function confirmThreshold(p) {
    if (typeof XHCore !== 'undefined') {
      var strict = XHCore.prefs.getBool(p, 'xh_confirm_strict', false);
      return strict ? 20 : XHCore.prefs.getInt(p, 'xh_confirm_threshold', 100);
    }
    return 100;
  }

  function confirmGate(gui, st, p, key, actionName, costWarn, onConfirmed) {
    if (isConfirmActive(st, key)) {
      st.confirm = null;
      onConfirmed();
      return true;
    }
    st.confirm = { key: key, actionName: actionName, costWarn: costWarn || '', expireAt: Date.now() + 5000 };
    if (typeof XHFx !== 'undefined') XHFx.play(p, 'ui_confirm_prompt');
    refresh(gui, st, p);
    return false;
  }

  // 便捷双态确认按钮渲染器：自动把首次点击的按钮变为黄色流光确认态
  function putConfirmable(gui, st, p, x, y, stackOrId, name, lines, confirmKey, actionName, costWarn, needConfirm, onExec, extraOpts) {
    var active = needConfirm && isConfirmActive(st, confirmKey);
    var dispName = active ? ('§e§l▶ 再次点击确认：' + actionName) : name;
    var dispLines = active
      ? ['§c' + (costWarn || ('即将执行：' + actionName)), '§e5 秒内再次点击立即生效', '§7点击其他格子可取消']
      : (lines || []);
    var opts = Object.assign({}, extraOpts || {});
    if (active) opts.glint = true;
    opts.onLeft = function () {
      if (needConfirm) {
        confirmGate(gui, st, p, confirmKey, actionName, costWarn, onExec);
      } else {
        st.confirm = null;
        onExec();
      }
    };
    return put(gui, st, p, x, y, stackOrId, dispName, dispLines, opts);
  }

  // 底栏 (4,5) 统一状态与资产总槽（全站 27 页严禁覆写）
  function renderStatusSlot(gui, st, p) {
    var r = last[String(p.uuid)];
    var total = coins(p);
    var bag = typeof LDShop !== 'undefined' && LDShop.bagBalance ? LDShop.bagBalance(p) : total;
    var wal = typeof LDShop !== 'undefined' && LDShop.walletBalance ? LDShop.walletBalance(p) : 0;
    var baseLines = [
      '§6总资产：' + formatCoins(total),
      '§7钱包 ' + formatCoins(wal) + ' §8| §7背包 ' + formatCoins(bag)
    ];
    if (r && r.msg) {
      var icon = r.ok ? 'minecraft:lime_dye' : 'minecraft:red_dye';
      var title = r.ok ? '§a✔ 操作完成' : '§c✘ 操作提示';
      var msgLines = (typeof XHCore !== 'undefined' ? XHCore.text.wrapLore((r.ok ? '§a' : '§c') + r.msg, 24) : [(r.ok ? '§a' : '§c') + r.msg]).slice(0, 3);
      put(gui, st, p, 4, 5, icon, title, msgLines.concat(baseLines));
    } else {
      put(gui, st, p, 4, 5, 'lightmanscurrency:coin_gold', '§6薪火资产总览', baseLines.concat(['§7交易与远征自动联算钱包与背包']));
    }
  }

  function renderChrome(gui, st, p, titleText, totalPages) {
    // 顶栏页头徽章（非 main 页）
    if (st.page !== 'main') {
      put(gui, st, p, 4, 0, st._headerIcon || 'minecraft:paper', '§6§l' + titleText, st._headerLines || []);
    }
    // (0,5) 返回键：读取真实返回栈
    var canBack = (st.stack && st.stack.length > 0) || (st.page !== 'main' && !st.noDefaultBack);
    if (canBack) {
      var prevLabel = (st.stack && st.stack.length > 0) ? '返回上一页' : '返回薪火总枢';
      put(gui, st, p, 0, 5, 'minecraft:arrow', '§6◀ ' + prevLabel, ['§e左键：返回来源页'], {
        onLeft: function () { goBack(gui, st, p); }
      });
    }
    // (3,5) 上一页 & (5,5) 下一页
    var pages = Math.max(1, Number(totalPages) || 1);
    var idx = Math.max(0, Math.min(pages - 1, Number(st.pageIdx) || 0));
    st.pageIdx = idx;
    if (pages > 1 && idx > 0) {
      put(gui, st, p, 3, 5, 'minecraft:spectral_arrow', '§e◁ 上一页 §7(' + (idx + 1) + '/' + pages + ')', ['§e左键：翻到第 ' + idx + ' 页'], {
        onLeft: function () { st.pageIdx = idx - 1; st.confirm = null; refresh(gui, st, p); }
      });
    }
    if (pages > 1 && idx + 1 < pages) {
      put(gui, st, p, 5, 5, 'minecraft:spectral_arrow', '§e▷ 下一页 §7(' + (idx + 1) + '/' + pages + ')', ['§e左键：翻到第 ' + (idx + 2) + ' 页'], {
        onLeft: function () { st.pageIdx = idx + 1; st.confirm = null; refresh(gui, st, p); }
      });
    }
    // (4,5) 资产与结果总槽
    renderStatusSlot(gui, st, p);
    // (8,5) 固定右下角关闭键
    var doClose = function () { close(p); };
    put(gui, st, p, 8, 5, 'minecraft:barrier', '§c✕ 关闭界面', ['§7左/右键：关闭窗口'], {
      onLeft: doClose, onRight: doClose, onShiftLeft: doClose, onShiftRight: doClose
    });
  }

  function resolvePageTitle(def, st, p) {
    if (!def) return '薪火总枢';
    try {
      if (typeof def.title === 'function') return String(def.title(st, p) || '薪火总枢');
      if (def.title) return String(def.title);
    } catch (err) {}
    return '薪火总枢';
  }

  // 渲染一帧（严格先清框架 -> 跑页面业务 -> 最后统一绘系统底栏确保 0 覆写）
  function renderFrame(gui, st, p) {
    st._gui = gui;
    st._headerIcon = null;
    st._headerLines = null;
    st._totalPages = 1;
    clearFrame(gui);
    var resolved = XHCore.pages.resolve(st.page, st.params);
    st.page = resolved.def ? resolved.page : 'main';
    var def = resolved.def || XHCore.pages.resolve('main').def;
    var titleText = resolvePageTitle(def, st, p);
    st._currentTitle = titleText;
    if (def && typeof def.render === 'function') {
      try {
        def.render(gui, st, p);
      } catch (err) {
        console.error('[薪火菜单] 页面渲染异常 (' + st.page + '): ' + err);
        put(gui, st, p, 4, 2, 'minecraft:barrier', '§c页面暂不可用', ['§7' + failureMessage(err)]);
      }
    }
    renderChrome(gui, st, p, titleText, st._totalPages);
  }

  function refresh(gui, st, p) {
    var resolved = XHCore.pages.resolve(st.page, st.params);
    var def = resolved.def || XHCore.pages.resolve('main').def;
    var nextTitle = resolvePageTitle(def, st, p);
    if (st._currentTitle && nextTitle !== st._currentTitle && !inventoryRestoring[String(p.uuid)]) {
      openWithState(p, st);
      return;
    }
    renderFrame(gui, st, p);
    safe('同页刷新', function () { gui.sync(); });
  }

  function navigate(gui, st, p, targetPage, params, skipPush) {
    var resolved = XHCore.pages.resolve(targetPage, params);
    var nextPage = resolved.def ? resolved.page : 'main';
    var nextParams = params !== undefined ? params : resolved.params;
    if (!skipPush && st.page && st.page !== nextPage) {
      if (!st.stack) st.stack = [];
      var top = st.stack.length ? st.stack[st.stack.length - 1] : null;
      if (!top || top.page !== st.page) {
        st.stack.push({ page: st.page, params: st.params || null, tab: st.tab || null, pageIdx: st.pageIdx || 0 });
        if (st.stack.length > 8) st.stack.shift();
      }
    }
    st.page = nextPage;
    st.params = nextParams || null;
    st.tab = (nextParams && nextParams.tab) || null;
    st.pageIdx = (nextParams && nextParams.pageIdx) || 0;
    st.confirm = null;
    if (nextPage === 'collections' || nextPage === 'collection_detail') {
      safe('收藏检查', function () { if (typeof LDCollections !== 'undefined') LDCollections.check(p); });
    }
    if (nextPage === 'workshop' && (!st.params || !st.params.selection)) {
      try {
        var sel = XHWorkshop.select(p);
        st.params = Object.assign({}, st.params || {}, { selection: sel });
      } catch (err) {}
    }
    var def = resolved.def || XHCore.pages.resolve('main').def;
    var nextTitle = resolvePageTitle(def, st, p);
    if (nextTitle !== st._currentTitle && !inventoryRestoring[String(p.uuid)]) {
      openWithState(p, st);
      return;
    }
    renderFrame(gui, st, p);
    safe('跨页刷新', function () { gui.sync(); });
  }

  function goBack(gui, st, p) {
    st.confirm = null;
    if (st.stack && st.stack.length > 0) {
      var prev = st.stack.pop();
      st.page = prev.page;
      st.params = prev.params;
      st.tab = prev.tab;
      st.pageIdx = prev.pageIdx || 0;
      openWithState(p, st);
      return;
    }
    navigate(gui, st, p, 'main', null, true);
  }

  function act(gui, st, p, fn) {
    var ok = true, msg = '操作完成';
    try {
      var res = fn();
      if (res !== undefined && res !== null && res !== '') msg = String(res);
    } catch (err) {
      ok = false;
      msg = failureMessage(err);
      console.warn('[薪火菜单] 动作失败：' + err);
    }
    st.confirm = null;
    setLast(p, ok, msg);
    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.action(p, ok ? 1 : 0, ok ? 30 : 40, (ok ? '§a' : '§c') + msg);
    }
    if (ok && typeof XHFx !== 'undefined') XHFx.play(p, 'ui_click_ok');
    refresh(gui, st, p);
    return ok;
  }

  // -------------------- 单次渲染防丢物开屏核心（23a §3.2） --------------------
  function restoreInv(p, gui) {
    var all = null, keys = null, saved = null, found = false, i, n = 0;
    try {
      all = p.server.restoreInventories();
      keys = all.keySet().toArray();
      for (i = 0; i < keys.length; i++) {
        if (String(keys[i]) === String(p.uuid)) {
          saved = all.get(keys[i]);
          all.remove(keys[i]);
          found = true;
          break;
        }
      }
    } catch (e) { console.warn('[薪火菜单] 归还背包异常：' + e); return false; }
    if (!found) return true;
    if (saved) {
      var it = saved.entrySet().iterator();
      while (it.hasNext()) {
        var e = it.next();
        p.getInventory().setStackInSlot(e.getKey().intValue(), e.getValue());
        n++;
      }
    }
    if (n === 0 && gui && gui.capturedInventory) {
      for (i = 0; i < 36; i++) {
        var c = gui.capturedInventory.getItem(i);
        if (c && !c.isEmpty()) { p.getInventory().setStackInSlot(i, c.copy()); n++; }
      }
    }
    return true;
  }

  function openWithState(p, st) {
    var uid = String(p.uuid);
    var resolved = XHCore.pages.resolve(st.page, st.params);
    st.page = resolved.def ? resolved.page : 'main';
    var def = resolved.def || XHCore.pages.resolve('main').def;
    var titleText = resolvePageTitle(def, st, p);
    st.sessionId = (Number(st.sessionId) || 0) + 1;
    st.inventoryRestored = false;
    var holder = {};
    inventoryRestoring[uid] = true;
    try {
      // 严守 23a §3.2：openChestGUI 回调内绝不跑 render()，避免空背包误判！
      p.openChestGUI(Text.of('§6' + titleText), 6, function (gui) {
        gui.playerSlots = false;
        holder.gui = gui;
      });
    } finally {
      try {
        st.inventoryRestored = restoreInv(p, holder.gui);
        if (!st.inventoryRestored) inventoryFaults[uid] = true;
      } catch (restoreErr) {
        inventoryFaults[uid] = true;
        throw restoreErr;
      } finally {
        delete inventoryRestoring[uid];
      }
    }
    if (holder.gui && st.inventoryRestored) {
      renderFrame(holder.gui, st, p);
      safe('首屏同步', function () { holder.gui.sync(); });
    }
  }

  function open(p, page, params) {
    if (typeof XHExpeditionPreparation !== 'undefined' && XHExpeditionPreparation.cancel) {
      safe('取消旧采样', function () { XHExpeditionPreparation.cancel(p); });
    }
    ensureMenu(p);
    var resolved = XHCore.pages.resolve(page || 'main', params);
    var realPage = resolved.def ? resolved.page : 'main';
    var realParams = params !== undefined ? params : resolved.params;
    // 若传入旧 24 个纯文字说明路由，直接打开《薪火录》
    if (BOOK_REDIRECT_ROUTES[String(page || '')]) {
      openChronicle(p);
      return;
    }
    if (realPage === 'collections' || realPage === 'collection_detail') {
      safe('收藏检查', function () { if (typeof LDCollections !== 'undefined') LDCollections.check(p); });
    }
    delete last[String(p.uuid)];
    var st = {
      page: realPage,
      params: realParams || null,
      tab: (realParams && realParams.tab) || null,
      pageIdx: (realParams && realParams.pageIdx) || 0,
      stack: [],
      confirm: null,
      sessionId: 0,
      inventoryRestored: false,
      noDefaultBack: realPage === 'hub_warp' || realPage === 'hub_plot' || realPage === 'isle_shop'
    };
    if (realPage === 'workshop' && (!st.params || !st.params.selection)) {
      try {
        var sel = XHWorkshop.select(p);
        st.params = Object.assign({}, st.params || {}, { selection: sel });
      } catch (err) {}
    }
    console.info('[ldtel] menu ' + nameOf(p) + ' ' + st.page);
    openWithState(p, st);
  }

  // -------------------- 公共数据桥接（供 4 大页面模块与历史测试复用） --------------------
  function dimName(key) { var id = String(key); return cfg.dim_names[id] || id; }

  function statsData(p) {
    return safe('玩家统计', function () {
      var s = p.getStats();
      return { hours: (Number(s.getPlayTime()) / 72000).toFixed(1), kills: Number(s.getMobKills()), deaths: Number(s.getDeaths()) };
    }, { hours: '0.0', kills: 0, deaths: 0 });
  }

  function temperature(p) {
    return safe('体温', function () {
      var T = Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature');
      var Trait = Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature$Trait');
      var n = Math.round(Number(T.get(p, Trait.BODY)));
      return (n <= -50 ? '发冷' : n >= 50 ? '发热' : '正常') + '（' + n + '）';
    }, '正常');
  }

  function diet(p) {
    return safe('饮食', function () {
      var API = Java.loadClass('team.creative.solonion.api.SOLOnionAPI');
      return Number(API.getFoodCapability(p).foodDiversity(p)).toFixed(1);
    }, '0.0');
  }

  function waystones(p) {
    return safe('传送石碑', function () {
      var WS = Java.loadClass('net.blay09.mods.waystones.api.WaystonesAPI'), a = [];
      var it = WS.getActivatedWaystones(p).iterator();
      while (it.hasNext()) { var w = it.next(); if (w.isValid()) a.push(w); }
      a.sort(function (a, b) { return String(a.getName().getString()).localeCompare(String(b.getName().getString())); });
      return a;
    }, []);
  }

  function teamData(p) {
    return safe('队伍', function () {
      var API = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
      var t = API.api().getManager().getTeamForPlayer(p);
      return { team: t.isPresent() && t.get().isPartyTeam() ? t.get() : null };
    }, { team: null });
  }

  function claimed(p) {
    return safe('领地', function () {
      var data = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI').api().getManager().getOrCreateData(p);
      return data ? data.getClaimedChunks().size() : 0;
    }, 0);
  }

  function seasonData(p) {
    return safe('季节', function () {
      var sub = String(Java.loadClass('sereneseasons.api.season.SeasonHelper').getSeasonState(p.level).getSubSeason().name());
      var parts = sub.split('_'), prefix = { EARLY: '早', MID: '仲', LATE: '晚' };
      var names = { SPRING: '春', SUMMER: '夏', AUTUMN: '秋', WINTER: '冬' };
      var icons = { SPRING: 'minecraft:oak_sapling', SUMMER: 'minecraft:sunflower', AUTUMN: 'minecraft:pumpkin', WINTER: 'minecraft:snowball' };
      return { name: (prefix[parts[0]] || '') + (names[parts[1]] || sub), icon: icons[parts[1]] || 'minecraft:paper' };
    }, { name: '春风和煦', icon: 'minecraft:oak_sapling' });
  }

  function currentMoon(p) {
    return safe('今晚月相', function () {
      var EC = Java.loadClass('dev.corgitaco.enhancedcelestials.EnhancedCelestials');
      var data = EC.lunarForecastWorldData(p.server.overworld());
      if (!data.isPresent()) return Text.of(cfg.moon_default);
      var path = String(data.get().currentLunarEventHolder().unwrapKey().get().location().getPath());
      return path === 'default' ? Text.of(cfg.moon_default) : Text.translate('enhancedcelestials.name.' + path);
    }, Text.of(cfg.moon_default));
  }

  function bossCount(p, id) {
    return safe('首领 ' + id, function () {
      var R = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      return Number(p.getStats().getKilled(R.ENTITY_TYPE.get(RL.parse(id))));
    }, 0);
  }

  function bossRows(p) {
    return cfg.bosses.map(function (id) { return { id: id, count: bossCount(p, id), level: bossLevels[id] || 0 }; });
  }

  function footprints(p) {
    return cfg.dims.map(function (d) {
      var done = safe('足迹 ' + d.name, function () {
        var adv = p.server.getAdvancements().get(RL.parse(d.advancement));
        return adv ? p.getAdvancements().getOrStartProgress(adv).isDone() : false;
      }, false);
      return d.name + (done ? '§a✔' : '§8✘');
    }).join(' §7');
  }

  // -------------------- 我的家数据桥接（保留完整安全校验） --------------------
  var HOME_NAMES = [
    { id: 'home', name: '主家' },
    { id: 'expedition', name: '远行点' },
    { id: 'outpost', name: '第二基地' },
    { id: 'camp4', name: '据点四' },
    { id: 'camp5', name: '据点五' },
    { id: 'camp6', name: '据点六' },
    { id: 'camp7', name: '据点七' }
  ];
  function homeLabel(name) {
    var row = HOME_NAMES.filter(function (r) { return r.id === name; })[0];
    return row ? (row.name + ' (' + name + ')') : name;
  }
  function pointData(tag) {
    return {
      dim: String(tag.getString('dim')),
      x: Number(tag.getInt('x')), y: Number(tag.getInt('y')), z: Number(tag.getInt('z')),
      xRot: Number(tag.getFloat('xRot')), yRot: Number(tag.getFloat('yRot'))
    };
  }
  function currentPoint(p) { return pointData(new TeleportPos(p).write()); }
  function pointLine(pos) { return dimName(pos.dim) + ' (' + pos.x + ', ' + pos.y + ', ' + pos.z + ')'; }

  function homeData(p) {
    var opt = FTBEData.getOrCreate(p);
    if (!opt.isPresent()) throw Error('暂时无法读取家记录，请用 /homes 查看');
    var manager = opt.get().homeManager(), names = manager.getNames().toArray(), points = [], stream = manager.destinations();
    try {
      var it = stream.iterator();
      while (it.hasNext()) {
        var e = it.next();
        points.push({ name: String(e.name()), point: pointData(e.destination().write()) });
      }
    } finally { stream.close(); }
    var rows = [];
    for (var i = 0; i < names.length; i++) {
      var n = String(names[i]);
      var pos = points.filter(function (r) { return r.name === n; })[0];
      if (pos) rows.push({ name: n, label: homeLabel(n), point: pos.point, safe: validHomeName(n), existing: true });
    }
    rows.sort(function (a, b) {
      if (a.name === 'home') return -1;
      if (b.name === 'home') return 1;
      return a.name.localeCompare(b.name);
    });
    return { rows: rows, used: rows.length, max: LDLevel.homeLimit(p) };
  }

  function prepareHomeSave(p, name) {
    name = safeHomeName(name);
    var dim = String(p.serverLevel().dimension);
    if (dim === 'liandong:hub' || dim === 'liandong:hunting' || dim === 'liandong:resource') {
      throw Error('主城、荒原猎场与资源世界不可设家');
    }
    var data = homeData(p), old = data.rows.filter(function (r) { return r.name === name; })[0];
    if (!old && data.used >= data.max) throw Error('家数量已达上限（' + data.max + ' 个），可右键覆盖已有家');
    return { name: name, old: old ? old.point : null, point: currentPoint(p), used: false };
  }

  function saveHome(p, request) {
    if (!request || request.used) throw Error('本次保存已处理，请重新操作');
    var check = prepareHomeSave(p, request.name);
    if (JSON.stringify(check.old) !== JSON.stringify(request.old) || JSON.stringify(check.point) !== JSON.stringify(request.point)) {
      throw Error('位置已变动，请重新确认');
    }
    request.used = true;
    return run(p, 'sethome', request.name);
  }

  function levelData(p) {
    var state = LDLevel.conveniences(p), next = LDLevel.nextConvenience(p), current = LDLevel.stage(p);
    var names = LDLevel.cfg.stage_names;
    return {
      level: state.level, homes: state.homes, next: next, stage: current,
      retainedStage: LDLevel.verifiedStage(p),
      stageName: names[current] || ('第' + (current + 1) + '阶'),
      lines: [
        '薪火等级 Lv.' + state.level + (state.level >= LDLevel.cfg.max_level ? '（已满级）' : '（距下级还差 ' + LDLevel.toNext(p) + ' 经验）'),
        '当前阶位：' + (names[current] || '') + ' · 我的家上限 ' + state.homes + ' 处'
      ]
    };
  }

  function recommendations(p) {
    return (cfg.recommendations || []).map(function (r) {
      return { name: r.name, page: r.fallback_page || 'skills', icon: r.fallback_icon || 'minecraft:paper', text: r.fallback_action || '' };
    });
  }

  function nextSteps(p) {
    var pv = typeof XHPromotion !== 'undefined' && XHPromotion.progress ? XHPromotion.progress(p) : null;
    var out = [];
    if (pv && pv.rule) {
      if (pv.ready) {
        out.push({ id: 'promote_now', title: '四项齐备 · 点燃下一阶', icon: 'minecraft:soul_campfire', page: 'promotion', lines: ['§a等级、研究、试炼、钱料全部达标！'] });
      } else {
        if (!pv.trial) out.push({ id: 'trial', title: '前往完成个人试炼', icon: 'minecraft:iron_sword', page: 'hunting', lines: ['§e完成当前阶位个人试炼后即可推进晋升'] });
        if (!pv.research) out.push({ id: 'research', title: '完成本阶工艺研习', icon: 'minecraft:enchanted_book', page: 'books', lines: ['§e翻阅《薪火录》了解双轨研习路线'] });
        if (pv.balance < pv.rule.coins) out.push({ id: 'coins', title: '交委托赚取晋升费用', icon: 'lightmanscurrency:coin_gold', page: 'orders', lines: ['§6还差 ' + formatCoins(pv.rule.coins - pv.balance)] });
      }
    }
    if (!out.length) {
      out.push({ id: 'orders', title: '完成每日委托与赏金', icon: 'minecraft:wheat', page: 'orders', lines: ['§7稳步积累铜钱与技能经验'] });
    }
    return out;
  }

  // -------------------- 100→27 旧路由兼容别名 + 24 个书本重定向 --------------------
  var BOOK_REDIRECT_ROUTES = {};
  [
    'civilization_source', 'handbook_source', 'handbook_tech', 'handbook_gems',
    'handbook_magic', 'handbook_magic_production', 'handbook_magic_farm',
    'handbook_magic_growth', 'handbook_magic_ink', 'handbook_magic_bow',
    'handbook_equipment', 'handbook_equipment_late', 'handbook_equipment_detail',
    'living_expedition', 'cuisine_routes', 'bee_production', 'bee_route',
    'bee_automation', 'salvage_production', 'expedition_utility_choices',
    'expedition_decisions', 'expedition_decision', 'expedition_consumables',
    'expedition_material_use'
  ].forEach(function (k) { BOOK_REDIRECT_ROUTES[k] = true; });

  function registerAliases() {
    var a = XHCore.pages.alias;
    a('next', 'main'); a('tools', 'main');
    a('build_compare', 'profile'); a('equipment_changes', 'profile');
    a('civilization_stage', 'promotion'); a('handbook_research', 'promotion');
    a('handbook_trial', 'promotion'); a('handbook_materials', 'promotion');
    a('civilization', 'promotion_overview');
    a('hints', 'books');
    a('craft_discovery', 'skills'); a('craft_specializations', 'skills');
    a('col_points', 'collections');
    ['mining', 'engineering', 'farming', 'combat', 'fishing', 'husbandry', 'sorcery'].forEach(function (sk) {
      a('col_' + sk, 'collection_detail', { tab: sk });
    });
    a('col_allocate', 'collections'); a('col_amount', 'collections'); a('col_confirm', 'collections');
    a('atlas', 'museum');
    ['food', 'fish', 'spell', 'relic', 'creature'].forEach(function (c) {
      a('museum_' + c, 'museum', { tab: c });
    });
    a('field_atlas', 'museum', { tab: 'atlas' });
    a('field_atlas_publication', 'museum', { tab: 'atlas' });
    a('services', 'hunting'); a('service_confirm', 'hunting');
    a('handbook_hunting', 'hunting'); a('expedition_preparation', 'hunting');
    a('challenge', 'gates'); a('epoch', 'gates', { tab: 'epoch' });
    a('legacy_project', 'orders');
    a('shop_sell', 'shop', { tab: 'sell' });
    a('workshop_handoff', 'workshop', { tab: 'handoff' });
    a('cooperative_project', 'coop'); a('cooperative_templates', 'coop');
    a('cooperative_escrow', 'coop'); a('cooperative_escrow_record', 'coop');
    a('cooperative_field_survey', 'coop');
    a('home_detail', 'homes'); a('home_confirm', 'homes');
    a('players', 'social', { tab: 'players' }); a('team', 'social', { tab: 'team' });
    a('claim', 'social', { tab: 'claim' }); a('top', 'social', { tab: 'top' });
    a('calendar', 'social', { tab: 'calendar' });
    ['fishing', 'farming', 'husbandry', 'mining', 'engineering', 'arcana', 'nw_project'].forEach(function (ik) {
      a('isle_' + ik, 'isle_shop', { island: ik });
    });
  }
  registerAliases();

  // -------------------- 随身入口「薪火仪」发物与旧物静默迁移 --------------------
  function isLegacyMenu(s) {
    return s && !s.isEmpty() && String(s.id) === 'minecraft:nether_star' && String(s.getHoverName().getString()) === '联动菜单';
  }
  function isMenu(s) {
    return s && !s.isEmpty() && (String(s.id) === 'kubejs:server_menu' || isLegacyMenu(s));
  }
  function menuStack(count) {
    return Item.of('kubejs:server_menu', count || 1)
      .withCustomName(Text.of('§6薪火仪'))
      .withLore([
        Text.of('§7掌心微暖的铜制星盘，映照十阶前路'),
        Text.of('§e右键：打开薪火总枢  §7|  §e潜行右键锻造台：淬火炉台')
      ]);
  }
  function migrateMenus(p) {
    var inv = p.getInventory(), has = false;
    for (var i = 0; i < inv.getContainerSize(); i++) {
      var s = inv.getItem(i);
      if (isLegacyMenu(s)) {
        inv.setStackInSlot(i, menuStack(s.getCount()));
        has = true;
      } else if (isMenu(s)) {
        // 同步刷新旧「联动菜单」名称的 kubejs:server_menu 为「薪火仪」
        if (String(s.getHoverName().getString()) === '联动菜单') {
          inv.setStackInSlot(i, menuStack(s.getCount()));
        }
        has = true;
      }
    }
    return has;
  }
  function giveMenu(p) {
    if (migrateMenus(p)) return;
    var menu = menuStack(1);
    if (p.getInventory().getItem(8).isEmpty()) p.getInventory().setStackInSlot(8, menu);
    else p.give(menu);
  }
  function ensureMenu(p) { giveMenu(p); }

  if (typeof XHCore !== 'undefined') {
    XHCore.modules.register('xh_gui_engine', { name: '模块化 6x9 菜单引擎', version: '2.0' });
  }

  // 供全部页面模块（22a~22d 及未来新增扩展页）调用的统一工具集
  var ui = {
    cfg: cfg, collectionCfg: collectionCfg, quenchCfg: quenchCfg, levelCfg: levelCfg,
    bossLevels: bossLevels, CAT_ICON: CAT_ICON, CAT_ORDER: CAT_ORDER,
    HOME_NAMES: HOME_NAMES, ORANGE_FILLER: ORANGE_FILLER, ES: ES,
    gray: gray, gold: gold, green: green, red: red, yellow: yellow, aqua: aqua, white: white,
    itemName: itemName, formatCoins: formatCoins, coins: coins, nameOf: nameOf,
    safe: safe, failureMessage: failureMessage, head: head, withGlint: withGlint,
    put: put, putConfirmable: putConfirmable, confirmGate: confirmGate,
    isConfirmActive: isConfirmActive, confirmThreshold: confirmThreshold,
    go: navigate, refresh: refresh, back: goBack, act: act, close: close, setLast: setLast,
    run: run, runOwn: runOwn, runElevated: runElevated, bookCommand: bookCommand, openChronicle: openChronicle,
    dimName: dimName, statsData: statsData, temperature: temperature, diet: diet,
    waystones: waystones, teamData: teamData, claimed: claimed, seasonData: seasonData,
    currentMoon: currentMoon, bossRows: bossRows, bossCount: bossCount, footprints: footprints,
    homeData: homeData, homeLabel: homeLabel, currentPoint: currentPoint, pointLine: pointLine,
    prepareHomeSave: prepareHomeSave, saveHome: saveHome, validHomeName: validHomeName, safeHomeName: safeHomeName,
    levelData: levelData, nextSteps: nextSteps, recommendations: recommendations
  };

  return {
    ui: ui,
    inventoryReady: function (p) { return !inventoryRestoring[String(p.uuid)] && !inventoryFaults[String(p.uuid)]; },
    open: open, render: renderFrame,
    giveMenu: giveMenu, ensureMenu: ensureMenu, migrateMenus: migrateMenus,
    isLegacyMenu: isLegacyMenu, isMenu: isMenu,
    commands: commands, commandSource: commandSource, run: run,
    levelData: levelData, recommendations: recommendations, nextSteps: nextSteps,
    homeData: homeData, validHomeName: validHomeName, prepareHomeSave: prepareHomeSave, saveHome: saveHome
  };
})();

ItemEvents.rightClicked(function (e) {
  if (!e.item || e.item.isEmpty()) return;
  var legacyClock = String(e.item.id) === 'minecraft:clock' && String(e.item.getHoverName().getString()) === '账房时钟';
  if (!legacyClock && !LDGui.isMenu(e.item)) return;
  if (e.player.isShiftKeyDown()) return;
  try { LDGui.open(e.player, 'main'); }
  catch (err) { console.error('[薪火菜单] 右键打开失败：' + err); return; }
  e.cancel();
});

PlayerEvents.loggedIn(function (e) {
  try { LDGui.ensureMenu(e.player); }
  catch (err) { console.error('[薪火菜单] 登录发放薪火仪失败：' + err); }
});

PlayerEvents.inventoryChanged(function (e) {
  if (!LDGui.isLegacyMenu(e.item)) return;
  try { LDGui.migrateMenus(e.player); }
  catch (err) { console.error('[薪火菜单] 旧菜单迁移失败：' + err); }
});

NativeEvents.onEvent(Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$Opened'), function LDHighStageGateName(e) {
  var gate = e.getEntity();
  var registry = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry').INSTANCE;
  if (!gate.isValid()) return;
  var id = String(registry['holder(dev.shadowsoffire.placebo.codec.CodecProvider)'](gate.getGateway()).getId());
  if (id === 'liandong:expedition_high_pressure') gate.setCustomName(Text.of('书页与重枪'));
});
