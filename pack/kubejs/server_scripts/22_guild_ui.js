// 联动菜单：只汇总现成模组的数据和入口，交易仍走 LDShop 的完整事务。
var LDGui = (() => {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ClosePacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundContainerClosePacket');
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var MekaDefenseAccess = Java.loadClass('cn.xinhuo.compat.MekaDefenseAccess');
  var BuildWeakMap = Java.loadClass('java.util.WeakHashMap');
  function BuildWeakReference(v) { var m = new BuildWeakMap(); m.put(v, true); this.get = function () { var it = m.keySet().iterator(); return it.hasNext() ? it.next() : null; }; }
  var BuildIdentity = Java.loadClass('java.util.IdentityHashMap');
  var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var FTBEData = Java.loadClass('dev.ftb.mods.ftbessentials.util.FTBEPlayerData');
  var TeleportPos = Java.loadClass('dev.ftb.mods.ftbessentials.util.TeleportPos');
  // 原生 JSON 数组保留 forEach/map 的索引；Java List.forEach 只传元素。
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
  var handbookCfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_handbook.json')));
  var collectionCfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_collections.json')));
  var y14 = JsonIO.read('kubejs/config/liandong_y14_text.json');
  var quench = JsonIO.read('kubejs/config/liandong_quench.json');
  // 首领建议等级只在模块加载时读盘，打开首领录时直接查映射。
  var bossLevels = {};
  var levelCfg = JsonIO.read('kubejs/config/liandong_level.json');
  levelCfg.bosses.forEach(function (boss) {
    var level = levelCfg.stages[Number(boss.source_stage)];
    if (level !== null && level !== undefined) bossLevels[String(boss.id)] = Number(level);
  });
  var last = {};
  var inventoryRestoring = Object.create(null), inventoryFaults = Object.create(null);
  var who = '';
  var FILLER = Item.of('minecraft:gray_stained_glass_pane').withCustomName(Text.of(' '));
  var CAT_ICON = {
    combat: 'minecraft:iron_sword', mining: 'minecraft:iron_pickaxe', farming: 'minecraft:wheat',
    foraging: 'minecraft:oak_log', fishing: 'minecraft:fishing_rod', husbandry: 'minecraft:lead', engineering: 'minecraft:iron_axe',
    sorcery: 'ars_nouveau:novice_spell_book', spellcraft: 'irons_spellbooks:scroll_forge', cuisine: 'farmersdelight:chicken_sandwich', crafting: 'minecraft:crafting_table', enchanting: 'minecraft:enchanting_table', alchemy: 'minecraft:brewing_stand', hunting: 'minecraft:bow', runecrafting: 'minecraft:book'
  };
  CAT_ICON.dungeoneering = 'minecraft:compass';
  var CAT_ORDER = ['combat', 'mining', 'farming', 'fishing', 'husbandry', 'engineering', 'sorcery', 'spellcraft', 'cuisine', 'crafting', 'enchanting', 'alchemy', 'hunting', 'runecrafting', 'foraging', 'dungeoneering'];
  // 按钮与场景共用这些模板，场景不得另抄一份命令。
  var COMMANDS = {
    home: 'home {home}', sethome: 'sethome {home}', back: 'back', rtp: 'rtp',
    tpa: 'tpa {target}', enderchest: 'enderchest', crafting: 'open crafting', trashcan: 'trashcan',
    stonecutter: 'open stonecutter', anvil: 'open anvil', smithing: 'open smithing',
    market: 'lcterminal', claim: 'ftbchunks claim', unclaim: 'ftbchunks unclaim',
    teamCreate: 'ftbteams party create {self}', teamInvite: 'ftbteams party invite {target}',
    teamLeave: 'ftbteams party leave'
  };
  var ELEVATED = {crafting: true, stonecutter: true, anvil: true, smithing: true};
  var TITLES = {civilization: '文明手册', civilization_stage: '文明阶位与缺项', civilization_source: '材料来路', field_atlas_publication: '编纂探险图册', field_atlas: '实地遗迹图志', expedition_utility_choices: '远征 · 扩距与拾取', expedition_decisions: '先定用途 · 再选远征', expedition_decision: '远征 · 用途与分流', equipment_changes: '旧装与旧证 · 实际影响', expedition_consumables: '远征 · 酿造与恢复', expedition_preparation: '远征 · 本人补给整备', build_compare: '配装 · 有效贡献对照', handbook_hunting: '猎场 V · 目标与补给', craft_specializations: '制作 · 实用专修', hub_warp: '城内摆渡',
    hub_plot: '房管 · 十二栋楼',
    living_expedition: '生活 · 口粮与蜂场', cuisine_routes: '料理 · 本人首作路线', bee_production: '蜂场 · 选择路线', bee_route: '蜂场 · 获取与用途', bee_automation: '蜂场 · 自动化与成本', salvage_production: '装备 · 保留与拆解',
    workshop: '共享工坊', workshop_handoff: '选择交接队员', handbook_equipment: '装备与工坊', handbook_equipment_late: '中高阶配装', handbook_equipment_detail: '制作路线', handbook_research: '本人研究', handbook_tech: '水轮动力', handbook_gems: '神化强化', handbook_magic: '基础灌注', handbook_magic_production: '仪式与远征生产', handbook_magic_farm: '农艺魔法育土', handbook_magic_growth: '魔法生产成长', handbook_magic_ink: '墨水与卷轴工坊', expedition_material_use: '远征壳材 · 装载与生产', handbook_trial: '猎场试炼', handbook_materials: '晋升材料', handbook_source: '材料来路',
    craft_discovery: '工艺发现', main: '联动菜单', atlas: '图鉴', challenge: '挑战', social: '伙伴与领地', next: '下一步', profile: '我的档案', promotion: '文明晋升', skills: '技能', orders: '委托', cooperative_project: '合作 · 自愿筹备清单', cooperative_templates: '选择共同用途', cooperative_escrow: '旧托管 · 本人权益', cooperative_escrow_record: '旧托管冻结合同', legacy_project: '薪传 · 项目筹备', shop: '系统商店 · 买', shop_sell: '系统商店 · 卖',
    travel: '传送', services: '旅行服务', service_confirm: '确认行程', homes: '我的家', home_detail: '家与远行点', home_confirm: '确认覆盖', tools: '随身工具',
    players: '在线玩家', team: '队伍', claim: '领地',
    bosses: '首领录', gates: '讨伐门', books: '指南书', hints: '提示记录', calendar: '日历', top: '排行榜',
    collections: '收藏', col_allocate: '选择收藏材料', col_amount: '设置交付数量', col_confirm: '确认收藏上交', col_mining: '收藏 · 采矿', col_engineering: '收藏 · 工程',
    col_farming: '收藏 · 农耕', col_combat: '收藏 · 战斗', col_fishing: '收藏 · 垂钓',
    col_husbandry: '收藏 · 畜牧', col_sorcery: '收藏 · 魔艺', col_points: '收藏点', museum: '典藏',
    museum_food: '典藏 · 料理', museum_fish: '典藏 · 鱼', museum_spell: '典藏 · 法术',
    museum_relic: '典藏 · 遗物', museum_creature: '典藏 · 生物', epoch: '纪元 · 终极门', hearth: '心火炉',
    isle_fishing: '渔夫 · 渔港专卖',
    isle_farming: '农夫 · 农庄专卖',
    isle_husbandry: '牧人 · 牧场专卖',
    isle_mining: '矿工 · 矿崖专卖',
    isle_engineering: '匠师 · 工坊专卖',
    isle_arcana: '术士 · 灵亭专卖'
  };
  function gray(s) { return Text.gray(Text.of(String(s))); }
  function cellNotes(group, key) {
    var rows = cfg.cell_notes[group];
    if (key !== undefined) rows = rows[key] || (key.indexOf('col_') === 0 ? rows['col_*'] : []);
    return (rows || []).map(gray);
  }
  function gold(s) { return Text.gold(Text.of(String(s))); }
  function green(s) { return Text.green(Text.of(String(s))); }
  function red(s) { return Text.red(Text.of(String(s))); }
  function yellow(s) { return Text.yellow(Text.of(String(s))); }
  // 物品名要原样下发组件：服务端语言表只有 en_us，getString() 会把英文写死进提示（踩坑 198）。
  function itemName(id) { return Item.of(id).getHoverName(); }
  function itemsText(items) {
    var out = Text.of('');
    (items || []).forEach(function (it, i) {
      if (i) out.append(Text.of('、'));
      out.append(itemName(it.id)).append(Text.of('×' + it.count));
    });
    return out;
  }
  function wrap(s, n) {
    var out = []; s = String(s);
    for (var i = 0; i < s.length; i += n) out.push(s.substring(i, i + n));
    return out.length ? out : [s];
  }
  function safe(label, fn, fallback) {
    try { return fn(); }
    catch (err) { console.warn('[菜单] ' + label + ' ' + err); return fallback; }
  }
  function nameOf(p) { return String(p.getGameProfile().getName()); }
  function head(name) {
    return Item.of('minecraft:player_head[minecraft:profile={name:"' + name + '"}]');
  }
  function rec(p) {
    var l = LDShop.getLedger(), r = l ? l.players[String(p.uuid)] : null;
    return !r || r.day !== LDShop.today() ? {orders: 0, earned: 0, used: {}} : r;
  }
  function coins(p) { return LDShop.balance(LDShop.snapshot(p)); }
  function projectHistory(p) {
    var state = LDShop.projectView(p), completed = state.completed || {};
    var total = Object.keys(completed).reduce(function(n, id) { return n + Number(completed[id] || 0); }, 0);
    return '个人已完成 ' + total + ' 项' + (state.active ? ' · 正在筹备 ' + (state.active.definition ? state.active.definition.name : '项目') : ' · 可选择四类专精');
  }
  function setLast(p, ok, msg) { last[String(p.uuid)] = {ok: ok, msg: String(msg)}; }
  // 只有脚本显式抛出的中文 Error 是玩家提示；运行时/Java 异常完整留日志。
  function failureMessage(err) {
    if (err && String(err.name) === 'Error' && /[\u4e00-\u9fff]/.test(String(err.message))) return String(err.message);
    return '这次操作没完成，请稍后再试';
  }
  function clear(gui) {
    for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) {
      var border = x === 0 || x === 8 || y === 0 || y === 5;
      gui.slot(x, y, function (s) {
        s.resetClickHandlers();
        s.setItem(border ? FILLER.copy() : Item.of('minecraft:air'));
      });
    }
  }
  // 所有可点击槽位在进入回调时统一记录玩家名与点击名称。
  function clicked(name, fn, owner) {
    return function (e) { console.info('[ldtel] click ' + (owner || '?') + ' ' + name.getString()); fn(e); };
  }
  function put(gui, x, y, stack, name, lines, onLeft, onRight, onShift) {
    var owner = who;
    gui.slot(x, y, function (s) {
      s.resetClickHandlers();
      var it = stack.copy();
      if (name) it = it.withCustomName(name);
      if (lines && lines.length) it = it.withLore(lines);
      s.setItem(it);
      if (onLeft) s.setLeftClicked(clicked(name, onLeft, owner));
      if (onRight) s.setRightClicked(clicked(name, onRight, owner));
      if (onShift) s.setShiftLeftClicked(clicked(name, onShift, owner));
    });
  }
  function go(gui, st, p, page) {
    console.info('[ldtel] menu ' + nameOf(p) + ' ' + page);
    if (st.page !== page) delete last[String(p.uuid)];
    if (st.page.indexOf('civilization') === 0 && page.indexOf('civilization') !== 0) st.civilizationReturn = {target: page, page: st.page};
    else if (st.civilizationReturn && st.page === st.civilizationReturn.target && page !== st.page) delete st.civilizationReturn;
    if (page === 'col_confirm' && st.page !== page) st.collectionConfirmPage = 0;
    if (['col_allocate', 'col_amount', 'col_confirm'].indexOf(page) < 0 && st.pendingCollection) {
      st.pendingCollection.cancel(); delete st.pendingCollection;
    }
    if (page === 'workshop' && st.page !== 'workshop' && st.page !== 'workshop_handoff') {
      st.workshopSelection = null; st.workshopError = '';
      try { st.workshopSelection = XHWorkshop.select(p); }
      catch (err) { st.workshopError = failureMessage(err); }
    }
    st.page = page; render(gui, st, p);
    safe('刷新', function () { gui.sync(); });
  }
  function act(gui, st, p, fn) {
    var ok = true, msg;
    try { msg = String(fn()); }
    catch (err) { ok = false; msg = failureMessage(err); console.warn('[菜单] 操作失败 ' + err); }
    setLast(p, ok, msg); go(gui, st, p, st.page);
    safe('结果提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
  }
  function statusItem(gui, p) {
    var v = last[String(p.uuid)];
    if (!v) return;
    put(gui, 4, 5, Item.of('minecraft:paper'), v.ok ? green('最近结果') : red('未完成'),
      wrap(v.msg, 26).map(function (s) { return v.ok ? gray(s) : red(s); }));
  }
  function quotaItem(gui, p, x, y) {
    var r = rec(p);
    put(gui, x, y, Item.of('minecraft:paper'), gold('今日额度'), [
      gray('已交：' + r.orders + ' / ' + LDShop.quota(p).daily_orders + ' 单'),
      gray('收入：' + r.earned + ' / ' + LDShop.quota(p).daily_copper + ' 铜'),
      gray('主背包硬币：' + coins(p) + ' 铜'), gray('零点刷新（北京时间）'), gray('10 铜 = 1 铁币，10 铁 = 1 金币')
    ]);
  }
  // 收藏请求存在时，导航也绑定本次渲染；旧回调不能取消或改动后续选择。
  function collectionContextLive(st, p, request, page, token) {
    return st.pendingCollection === request && st.page === page && st.collectionRender === token &&
      ServerMenus.containerId(p) === st.collectionMenu;
  }
  function workshopPage(page) { return page === 'workshop' || page === 'workshop_handoff'; }
  function workshopContextLive(st, p, page, token, menu, selection) {
    return st.page === page && st.workshopRender === token && st.workshopSelection === selection &&
      ServerMenus.containerId(p) === menu;
  }
  function nav(gui, st, p, page, x, y, icon, name, lines) {
    var request = st.pendingCollection, origin = st.page, token = st.collectionRender;
    var wt = st.workshopRender, wm = ServerMenus.containerId(p), ws = st.workshopSelection;
    var pt = st.preparationRender;
    var civToken = st.civilizationRender, civMenu = ServerMenus.capture(p), civId = ServerMenus.containerId(p);
    put(gui, x, y, typeof icon === 'string' ? Item.of(icon) : icon, gold(name),
      (lines || []).concat([yellow('点击打开')]), function () {
        if (page === 'civilization' && !civilizationLive(st, p, origin, civToken, civId, civMenu)) return;
        if ((request || st.pendingCollection) && !collectionContextLive(st, p, request, origin, token)) return;
        if (workshopPage(origin) && !workshopContextLive(st, p, origin, wt, wm, ws)) return;
      if (origin === 'expedition_preparation' && !preparationLive(st, p, pt, wm)) return;
        go(gui, st, p, page);
      });
  }
  // 等同原版 ServerPlayer.closeContainer；保留已验收的关屏/背包恢复路径。
  function close(p) {
    p.connection.send(new ClosePacket(ServerMenus.containerId(p)));
    p.doCloseContainer();
  }
  function closeButton(gui, p, x, y, st) {
    var request = st && st.pendingCollection, page = st && st.page, token = st && st.collectionRender;
    var wt = st && st.workshopRender, wm = ServerMenus.containerId(p), ws = st && st.workshopSelection;
    var pt = st && st.preparationRender;
    var ct = st && st.civilizationRender, cm = ServerMenus.capture(p), cr = st && st.civilizationReturn;
    var done = function () {
      if (page && (page.indexOf('civilization') === 0 || (cr && cr.target === page)) &&
          (st.civilizationReturn !== cr || !civilizationLive(st, p, page, ct, wm, cm))) return;
      if (st && (request || st.pendingCollection) && !collectionContextLive(st, p, request, page, token)) return;
      if (st && workshopPage(page) && !workshopContextLive(st, p, page, wt, wm, ws)) return;
      if (page === 'expedition_preparation' && !preparationLive(st, p, pt, wm)) return;
      if (st && st.pendingCollection) { st.pendingCollection.cancel(); delete st.pendingCollection; }
      close(p);
    };
    put(gui, x, y, Item.of('minecraft:barrier'), gold('关闭'), [yellow('点击执行')], done, done, done);
  }
  function chrome(gui, st, p, backTo) {
    var request = st.pendingCollection, origin = st.page, token = st.collectionRender;
    var wt = st.workshopRender, wm = ServerMenus.containerId(p), ws = st.workshopSelection;
    var pt = st.preparationRender;
    var ct = st.civilizationRender, cm = ServerMenus.capture(p), cr = st.civilizationReturn;
    statusItem(gui, p); closeButton(gui, p, 8, 5, st);
    var title = TITLES[st.page] || TITLES.main;
    if (LDLevel.stage(p) > 0 && st.page === 'handbook_tech') title = '科技 · 本阶生产';
    if (LDLevel.stage(p) > 0 && st.page === 'handbook_magic') title = '魔法 · 本阶入门';
    put(gui, 4, 0, Item.of('minecraft:paper'), gold(title), []);
    put(gui, 0, 5, Item.of('minecraft:arrow'), gold('返回'), [yellow(st.page.indexOf('col_') === 0 && st.pendingCollection ? '返回不消耗物品' : '点击打开')], function () {
      if ((origin.indexOf('civilization') === 0 || (cr && cr.target === origin)) &&
          (st.civilizationReturn !== cr || !civilizationLive(st, p, origin, ct, wm, cm))) return;
      if ((request || st.pendingCollection) && !collectionContextLive(st, p, request, origin, token)) return;
      if (workshopPage(origin) && !workshopContextLive(st, p, origin, wt, wm, ws)) return;
      if (origin === 'expedition_preparation' && !preparationLive(st, p, pt, wm)) return;
      go(gui, st, p, backTo || 'main');
    });
  }
  function command(p, key, target) {
    if (!COMMANDS[key]) throw Error('未知菜单命令');
    if (key === 'home' || key === 'sethome') return COMMANDS[key].replace('{home}', safeHomeName(target || 'home'));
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
  // 玩家能用的命令走玩家自身来源；仅四种工具与开书提权且目标固定为本人。
  function commandSource(p) { return p.server.createCommandSourceStack().withEntity(p).withSuppressedOutput(); }
  function runOwn(p, cmd) { return p.server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), cmd); }
  function runElevated(p, cmd) { return p.server.getCommands().performPrefixedCommand(commandSource(p), asPlayer(p, cmd)); }
  function run(p, key, target) { return ELEVATED[key] ? runElevated(p, command(p, key, target)) : runOwn(p, command(p, key, target)); }
  function commandButton(gui, st, p, x, y, icon, name, key, lines, redraw) {
    put(gui, x, y, Item.of(icon), gold(name), (lines || []).concat([yellow('点击执行')]), function () {
      if (redraw) act(gui, st, p, function () { run(p, key); return key === 'claim' || key === 'unclaim' ? '现在一共认领 ' + claimed(p) + ' 块' : '已执行'; });
      else safe(name, function () { close(p); run(p, key); });
    });
  }
  // 场景共用按钮模板和分流；家名与传送请求的目标玩家分开传参。
  function commands(p, target, homeName) {
    var a = {own: [], elevated: []};
    Object.keys(COMMANDS).forEach(function (k) {
      var c = command(p, k, k === 'home' || k === 'sethome' ? homeName || 'home' : target);
      if (ELEVATED[k]) a.elevated.push(asPlayer(p, c));
      else a.own.push(c);
    });
    cfg.books.forEach(function (b) { var c = bookCommand(p, b); if (c) a.elevated.push(asPlayer(p, c)); });
    return a;
  }

  function skillsData(p) {
    return CAT_ORDER.map(function (cat) { return safe('技能 ' + cat, function () { return LDSkills.info(p, cat); }, null); });
  }
  function skillAverage(rows) {
    var established = rows.filter(function (_, i) { return CAT_ORDER[i] !== 'dungeoneering'; });
    if (!established.length || established.some(function (r) { return !r; })) return '暂时读不到';
    return (established.reduce(function (n, r) { return n + Number(r.level); }, 0) / established.length).toFixed(1);
  }
  function statsData(p) {
    return safe('玩家统计', function () {
      var s = p.getStats(); // KubeJS 暴露 PlayerStatsJS，而非原版 StatsCounter。
      return {hours: (Number(s.getPlayTime()) / 72000).toFixed(1),
        kills: Number(s.getMobKills()), deaths: Number(s.getDeaths())};
    }, null);
  }
  function temperature(p) {
    return safe('体温', function () {
      var T = Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature');
      var Trait = Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature$Trait');
      var n = Math.round(Number(T.get(p, Trait.BODY)));
      return (n <= -50 ? '发冷' : n >= 50 ? '发热' : '正常') + '（' + n + '）';
    }, '暂时读不到');
  }
  function diet(p) {
    return safe('饮食', function () {
      var API = Java.loadClass('team.creative.solonion.api.SOLOnionAPI');
      return Number(API.getFoodCapability(p).foodDiversity(p)).toFixed(1);
    }, '暂时读不到');
  }
  function profileLines(p, rows) {
    var s = statsData(p), directions = LDLevel.directions(p), progress = levelData(p);
    return progress.lines.map(gray).concat([
      gray(Object.keys(directions).map(k => { var d = directions[k];
        return d.name + ' ' + d.level + (d.useLevel > d.level ? '（保留使用权' + d.useLevel + '）' : ''); }).join(' · ')),
      gray(s ? '在线 ' + s.hours + ' 小时 · 击杀 ' + s.kills + ' · 死亡 ' + s.deaths : '在线统计 暂时读不到'),
      gray('生命 ' + p.getMaxHealth() + ' · 护甲 ' + p.getArmorValue() + ' · 体温 ' + temperature(p)),
      gray('饮食多样 ' + diet(p))]);
  }
  // ER1：仅展示真实已配置冒险范围，不改等级定义、准入或研究。
  function adventureLine(stage) {
    return (handbookCfg.adventure_status || {})[String(stage)] || '可前往地点以已配置交通为准';
  }
  function levelData(p) {
    var state = LDLevel.conveniences(p), next = LDLevel.nextConvenience(p), current = LDLevel.stage(p);
    var names = LDLevel.cfg.stage_names, detail = LDLevel.cfg.civilization.details[current];
    var lines = ['火候 ' + state.level + (state.level >= LDLevel.cfg.max_level ? ' · 已满级' : ' · 下一级还差 ' + LDLevel.toNext(p) + ' 经验'),
      '当前阶位 ' + (current + 1) + '阶 · ' + names[current] + ' · 可保存 ' + state.homes + ' 个家',
      '本阶能力 · ' + detail.technology + ' · ' + detail.magic + ' · ' + adventureLine(current)];
    if (LDLevel.cfg.civilization.promotions[String(current + 1)]) {
      var target = current + 1, ability = LDLevel.cfg.civilization.details[target];
      lines.push('下一阶 ' + names[target] + ' · Lv' + LDLevel.cfg.stages[target] +
        (state.level >= LDLevel.cfg.stages[target] ? ' 等级资格已满足' : ' 还差 ' + (LDLevel.cfg.stages[target] - state.level) + ' 级'));
      lines.push('下一阶能力 · ' + ability.technology + ' · ' + ability.magic + ' · ' + adventureLine(target));
      lines.push('晋升还须完成新版研究、个人试炼、材料与金币交付');
      lines = lines.concat(XHResearch.lines(p));
    } else lines.push('下一次晋升暂未配置；继续本阶生产与冒险');
    if (next) lines.push('下一便利：Lv' + next.level + ' 可保存' + next.homes + '个家 · 还差 ' + next.xp + ' 经验');
    else lines.push(state.level >= LDLevel.cfg.max_level ? '等级奖励已全部解锁' : '首批家数量便利已覆盖；后续等级继续给材料和属性');
    if (state.level < LDLevel.cfg.max_level) lines.push('当前升级需 ' + (LDLevel.requiredXp(state.level + 1) - LDLevel.requiredXp(state.level)) + ' 经验（逐级增加）');
    lines.push('综合经验 ' + LDLevel.xp(p) + ' / ' + LDLevel.maxXp());
    lines.push('里程碑经验池上限' + LDLevel.cfg.growth.milestone_cap + '，行为与交付池上限' + LDLevel.cfg.growth.activity_cap);
    lines.push('本阶研究方向 · ' + detail.research_direction);
    var trialDirection = String(detail.trial_direction);
    if (current === 6) trialDirection = trialDirection.replace('猎场VI/VII尚未配置', '猎场VI六阶起可选探索，VII尚未配置');
    lines.push('本阶个人试炼方向 · ' + trialDirection);
    return {level: state.level, homes: state.homes, next: next, stage: current, retainedStage: LDLevel.verifiedStage(p), lines: lines};
  }
  function recommendations(p) {
    var rows = LDCollections.info(p);
    return cfg.recommendations.map(function (group) {
      var best = null;
      group.ids.forEach(function (id) {
        var row = rows.filter(function (r) { return r.id === id; })[0];
        if (!row) throw Error('推荐收藏未登记：' + id);
        if (row.next !== null && (!best || Number(row.count) / Number(row.next) > Number(best.count) / Number(best.next))) best = row;
      });
      if (!best) return {name: group.name, title: group.fallback_action, icon: group.fallback_icon, page: group.fallback_page,
        full: true, lines: ['这一组收藏已满档', group.fallback_action]};
      var missing = Math.max(0, Number(best.next) - Number(best.count));
      var roleXp = Number(LDLevel.cfg.sources.collections.tiers[best.tier]);
      var action = group.actions[best.id];
      if (best.id === 'andesite_alloy' && (!LDAccess.allowed(p, LDAccess.itemStage(Item.of('create:water_wheel'))) || !LDAccess.allowed(p, LDAccess.itemStage(Item.of('create:millstone')))))
        action = '手工制作安山合金；收藏选量交付，设备用料原地保留';
      var lines = [action, best.count + '/' + best.next + ' · 还差 ' + missing,
        '本档收藏计入 +' + roleXp + ' 角色经验'];
      if (best.kind === 'deposit') lines.push('上交会消耗物品；造机器和书的材料先移出主背包');
      else lines.push('按实际采集累计，无需上交物品');
      lines.push('三条任选一条；点击查看收藏进度');
      return {name: group.name, title: group.name + ' · ' + best.name, id: best.id, icon: best.icon,
        page: best.kind === 'deposit' ? 'collections' : 'col_' + best.skill,
        full: false, count: Number(best.count), next: Number(best.next), missing: missing, roleXp: roleXp, lines: lines};
    });
  }
  function inventoryCount(p, id) {
    var n = 0, inv = p.getInventory();
    for (var i = 0; i < 36; i++) {
      var s = inv.getItem(i);
      if (!s.isEmpty() && String(s.id) === String(id)) n += Number(s.getCount());
    }
    return n;
  }
  // 背包能立刻办到的条目优先，其次才是该档的常驻目标，避免两条常驻条目长期占满。
  function configSteps(p, lv) {
    var rows = [];
    (cfg.next_steps || []).forEach(function (r, i) {
      if (lv < Number(r.min_level) || lv > Number(r.max_level)) return;
      if (r.item && inventoryCount(p, r.item) < Number(r.count || 1)) return;
      if (r.under && inventoryCount(p, r.item) >= Number(r.under)) return;
      if (r.lack && inventoryCount(p, r.lack) > 0) return;
      if (r.coins && coins(p) < Number(r.coins)) return;
      rows.push({row: r, index: i, conditional: !!(r.item || r.lack || r.coins)});
    });
    rows.sort(function (a, b) {
      if (a.conditional !== b.conditional) return a.conditional ? -1 : 1;
      var pa = a.row.priority == null ? 50 : Number(a.row.priority);
      var pb = b.row.priority == null ? 50 : Number(b.row.priority);
      if (pa !== pb) return pa - pb;
      return a.index - b.index;
    });
    return rows.map(function (x) {
      return {id: x.row.id, title: x.row.text, icon: x.row.icon, page: x.row.page, lines: []};
    });
  }
  var STEP_FALLBACK = [
    {id: 'more_books', title: '去指南书挑一本先读', icon: 'minecraft:book', page: 'books', lines: []},
    {id: 'more_skills', title: '技能页看怎么继续涨', icon: 'minecraft:iron_sword', page: 'skills', lines: []},
    {id: 'more_top', title: '排行榜找个追赶目标', icon: 'minecraft:golden_helmet', page: 'top', lines: []}
  ];
  function collectionStep(p) {
    try {
      var rows = recommendations(p).filter(function (r) { return !r.full; });
      rows.sort(function (a, b) { return Number(a.missing) - Number(b.missing); });
      var pick = rows[0];
      if (pick) return {id: 'collection:' + pick.id, title: pick.title, icon: pick.icon,
        page: pick.page || 'collections', lines: pick.lines.slice(0, 4)};
      return {id: 'collection_full', title: '收藏满档，去图鉴看典藏', icon: 'minecraft:nether_star',
        page: 'atlas', lines: [gray('推荐收藏都已满档'), gray('点开图鉴看典藏和收藏点')]};
    } catch (err) {
      console.warn('[菜单] 下一步收藏 ' + err);
      return {id: 'collection_unread', title: '去图鉴看看收藏进度', icon: 'minecraft:item_frame',
        page: 'collections', lines: [gray('收藏数据暂时读不到')]};
    }
  }
  function nextSteps(p) {
    var state = XHPromotion.progress(p), side = collectionStep(p);
    side.title = '收藏 · ' + side.title;
    if (!state.rule && state.current >= 9) return [
      {id:'legacy', title:'薪传 · 项目筹备', icon:'minecraft:lantern', page:'legacy_project', lines:[gray('选四类专精与本次成果，再按对应账单分段筹备'), gray(projectHistory(p))]},
      {id:'building', title:'建设 · 采购与布局', icon:'minecraft:stone_bricks', page:'shop', lines:[gray('用供货收入购买建材与补给；自行建设')]},
      {id:'collection', title:'收藏 · 继续积累', icon:'minecraft:item_frame', page:'collections', lines:[gray('保留素材或交收藏，自己选择')]}, side];
    if (!state.rule && state.current >= 7) return [
      {id:'production', title:'工坊 · 通量供电与储能', icon:'fluxnetworks:flux_plug', page:'handbook_tech', lines:[gray('原生通量粉连接已有发电与工厂；运行待验证')]},
      {id:'storage', title:'存储 · AE2 自动合成', icon:'ae2:molecular_assembler', page:'handbook_tech', lines:[gray('样板、供应器与装配室；共享和运行未验证')]},
      {id:'adventure', title:'冒险 · 暮色黑暗高塔', icon:'twilightforest:magic_map', page:'handbook_trial', lines:[gray('远征准备、恶魂陷阱与战利品用途；推荐八阶')]},
      {id:'income', title:'收入 · 委托与回收', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('先留设备和冒险用料')]}, side,
      {id:'growth', title:'成长 · 技能与收藏', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('继续积累等级；下次晋升尚未配置')]}];
    if (!state.rule && state.current >= 6) return [
      {id:'production', title:'工坊 · 净化室与高级矿物', icon:'mekanism:purification_chamber', page:'handbook_tech', lines:[gray('强化合金与进阶电路投入设备；运行待验证')]},
      {id:'storage', title:'存储 · AE2 自动合成', icon:'ae2:molecular_assembler', page:'handbook_tech', lines:[gray('样板、供应器、装配室与合成单元；共享和运行未验证')]},
      {id:'adventure', title:'冒险 · 末地与暮色', icon:'minecraft:ender_pearl', page:'travel', lines:[gray('入口目前无新增阶位硬门；先留好返程')]},
      {id:'income', title:'收入 · 委托与回收', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('先留设备和冒险用料')]}, side,
      {id:'growth', title:'成长 · 技能与收藏', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('继续积累等级；下次晋升尚未配置')]}];
    if (!state.rule && state.current >= 5) return [
      {id:'production', title:'工坊 · 富集工厂与储能', icon:'mekanism:basic_enriching_factory', page:'handbook_tech', lines:[gray('富集工厂、储能与农产柴油机转电；运行待验证')]},
      {id:'storage', title:'存储 · AE2 基础网络', icon:'ae2:drive', page:'handbook_tech', lines:[gray('存储元件、驱动器、终端与供电；实际运行待验证')]},
      {id:'adventure', title:'冒险 · 地下花园', icon:'undergarden:catalyst', page:'handbook_trial', lines:[gray('Cloggrum 可制作能量板，原生装备路线保留')]},
      {id:'income', title:'收入 · 委托与回收', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('先留设备、冒险与生产补给')]}, side,
      {id:'growth', title:'成长 · 技能与收藏', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('继续积累等级；下次晋升尚未配置')]}];
    if (!state.rule && state.current >= 4) return [
      {id:'production', title:'工坊 · 基础工业', icon:'mekanism:enrichment_chamber', page:'handbook_tech', lines:[gray('冶金灌注、富集与熔炼；运行待验证')]},
      {id:'adventure', title:'冒险 · 地下花园', icon:'undergarden:catalyst', page:'handbook_trial', lines:[gray('原生催化剂、矿物与装备；实际旅行待验证')]},
      {id:'income', title:'收入 · 委托与回收', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('先留生产与冒险补给')]}, side,
      {id:'growth', title:'成长 · 技能与收藏', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('继续积累等级；下次晋升尚未配置')]}];
    if (!state.rule) return [
      {id:'production', title:'工坊 · 动能转电', icon:'createaddition:alternator', page:'handbook_tech', lines:[gray('纤维与铜板压铜线，组装交流发电机')]},
      {id:'magic', title:'魔法 · 自动魔源', icon:'ars_nouveau:agronomic_sourcelink', page:'handbook_magic', lines:[gray('农艺链接、魔源罐与作物接续原生魔源生产')]},
      {id:'adventure', title:'冒险 · 猎场 IV 与暮色', icon:'minecraft:spectral_arrow', page:'handbook_trial', lines:[gray('猎场遗迹、混合敌人与暮色采集；出发前留好返程')]},
      {id:'income', title:'收入 · 交付生产成果', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('委托与系统回收都有实际用途')]}, side,
      {id:'growth', title:'成长 · 继续技能与收藏', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('四阶继续积累等级与技能；下一次晋升尚未配置')]}];
    var rule = state.rule, trialName = state.target >= 8 ? '末地龙本人战斗' : state.target === 7 ? '末地步行' : state.target === 6 ? '暮色步行' : state.target === 1 ? '猎场 I' : state.target === 2 ? '猎场 II' : state.target === 3 ? '猎场 III 与下界' : '猎场 IV';
    var offer = state.target >= 6 ? null : LDServices.preview(p, rule.trial_criteria.region);
    var rows = [
      {id:'research', title:'研究 · ' + (state.research ? '已完成' : state.target === 1 ? '科技魔法任选' : state.target === 2 ? '制造加工设备' : state.target === 3 ? '制造搅拌器与鼓风机' : state.target === 9 ? '制造末影箱与书架' : state.target === 8 ? '制造化工设备' : state.target === 7 ? '工业或墨水卷轴研究任选' : state.target === 6 ? 'AE2或魔法制造任选' : state.target === 5 ? '工业魔法制造任选' : '制造魔源链接与罐'), icon:'minecraft:book', page:'handbook_research', lines:[gray(state.target === 1 ? '本人研究现在就能准备，不必等等级' : state.target === 2 ? '二阶亲手制造压机与磨石，完成设备研究' : state.target === 3 ? '三阶亲手制造动力搅拌器与鼓风机' : state.target === 9 ? '九阶本人亲手制造末影箱与书架' : state.target === 8 ? '八阶亲手制造加压反应室与太阳能中子活化器' : state.target === 7 ? '七阶本人造净化室+合成单元，或原料造坩埚+卷轴台；只证明制造' : state.target === 6 ? '六阶亲制驱动器+终端，或原料制造基础法术炮塔；只证明制造' : state.target === 5 ? '工业两机或魔法两设备任选；本人工作台制造' : '四阶亲手制造农艺魔源链接器与魔源罐；只证明制造')]},
      {id:'materials', title:'材料 · ' + (state.items.some(function(r) { return r.missing > 0; }) ? '查看加工与留料' : '已备齐'), icon:'minecraft:iron_ingot', page:'handbook_materials', lines:[gray('实时交付缺口；点击每种材料查看来路')]},
      {id:'coins', title:'收入 · ' + (state.balance < rule.coins ? '晋升还差 ' + (rule.coins - state.balance) + ' 铜' : '晋升费用已齐'), icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('委托、系统回收和收藏奖励可并行'), gray('旅行路费另计，晋升需 ' + rule.coins + ' 铜')]},
      {id:'trial', title:'冒险 · ' + trialName + (state.trial ? '试炼已齐' : '本人试炼'), icon:'minecraft:iron_sword', page:'handbook_trial', lines:[gray(state.target === 9 ? '复用本人此前有效末地龙战收据' : state.target === 8 ? '本人近战、原版弓弩或法术书参与末地龙战斗' : state.target >= 6 ? '本人步行探索；先留好返程点' : '探索与本人击败记录；不必等到晋升级别'), state.target >= 8 ? gray('认证本人近战、原版箭或指定法术有效贡献') : state.target === 7 ? gray('末地入口现无新增阶位硬门') : state.target === 6 ? gray('暮色入口现无新增阶位硬门') : offer.available ? gray('当前路费 ' + offer.cost + ' 铜，先留好返程点') : yellow(offer.reason)]}, side,
      {id:state.ready ? 'ready' : 'level', title:state.ready ? '条件已齐 · 办理晋升' : '成长 · Lv' + state.level + ' / ' + rule.level, icon:'minecraft:nether_star', page:'promotion', lines:[gray(state.ready ? '核对材料和金币后确认交付' : '技能、采集与收藏积累火候，其他准备同时进行')]}];
    if (state.ready) rows.unshift(rows.pop());
    return rows;
  }
  function footprints(p) {
    return '足迹 ' + cfg.dims.map(function (d) {
      return safe('足迹 ' + d.name, function () {
        var adv = p.server.getAdvancements().get(RL.parse(d.advancement));
        if (!adv) throw Error('缺进度 ' + d.advancement);
        return d.name + (p.getAdvancements().getOrStartProgress(adv).isDone() ? '✔' : '✘');
      }, d.name + ' 暂时读不到');
    }).join(' ');
  }
  function bossCount(p, id) {
    return safe('首领 ' + id, function () {
      var R = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      return Number(p.getStats().getKilled(R.ENTITY_TYPE.get(RL.parse(id))));
    }, null);
  }
  function bossRows(p) { return cfg.bosses.map(function (id) { return {id: id, count: bossCount(p, id)}; }); }
  function waystones(p) {
    return safe('传送石碑', function () {
      var WS = Java.loadClass('net.blay09.mods.waystones.api.WaystonesAPI'), a = [];
      var it = WS.getActivatedWaystones(p).iterator();
      while (it.hasNext()) { var w = it.next(); if (w.isValid()) a.push(w); }
      a.sort(function (a, b) { return String(a.getName().getString()).localeCompare(String(b.getName().getString())); });
      return a;
    }, null);
  }
  function teamData(p) {
    return safe('队伍', function () {
      var API = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
      var t = API.api().getManager().getTeamForPlayer(p);
      return {team: t.isPresent() && t.get().isPartyTeam() ? t.get() : null};
    }, null);
  }
  function teamLine(t) {
    return safe('队伍概况', function () {
      return !t ? '暂时读不到' : t.team ? String(t.team.getName().getString()) + ' · ' + t.team.getMembers().size() + ' 人' : '还没组队';
    }, '暂时读不到');
  }
  function claimed(p) {
    return safe('领地', function () {
      var data = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI').api().getManager().getOrCreateData(p);
      return data ? data.getClaimedChunks().size() : 0;
    }, '暂时读不到');
  }
  function gearLines(p, s) {
    if (!Ingredient.of(quench.weapon_tag).test(s) && !Ingredient.of(quench.armor_tag).test(s)) return [gray('不能淬炼')];
    var n = LDQuench.level(p.server, s), summary = XHCombat.summary(p);
    var lines = [yellow('淬炼存储 +' + n + ' · 当前有效 +' + Math.min(n, summary.quenchLimit)),
      gray('本阶有效及提交上限 +' + summary.quenchLimit + '；超出部分保留，开放后恢复')];
    if (n >= quench.max_level) lines.push(gray('已满 +' + quench.max_level));
    else if (n >= summary.quenchLimit) lines.push(gray('本阶不能继续淬炼'));
    else {
      var step = quench.steps[n];
      var kind = LDQuench.branch(p.server, s, null);
      lines.push(Text.gray(Text.of('下一级要 ').append(itemName(LDQuench.materialId(kind, n + 1))).append(Text.of(' 或同级通用石 ×1'))));
      lines.push(gray('专精：' + kind + '；魔法仅主手铁魔法法强，不涵盖 Ars'));
      lines.push(gray('每次手续费 ' + Number(step.fee || 0) + ' 铜'));
      var failures = LDQuench.pity(s, n);
      lines.push(gray('失败只耗钱料，不降级、不损耐久；已失败 ' + failures + ' 次'));
      lines.push(gray('本级最迟再 ' + (Number(step.guarantee_attempts) - failures) + ' 次必成；逐次预览确认'));
    }
    return lines;
  }
  function seasonData(p) {
    return safe('季节', function () {
      var sub = String(Java.loadClass('sereneseasons.api.season.SeasonHelper').getSeasonState(p.level).getSubSeason().name());
      var parts = sub.split('_'), prefix = {EARLY: '早', MID: '仲', LATE: '晚'};
      var names = {SPRING: '春', SUMMER: '夏', AUTUMN: '秋', WINTER: '冬'};
      var icons = {SPRING: 'minecraft:oak_sapling', SUMMER: 'minecraft:sunflower', AUTUMN: 'minecraft:pumpkin', WINTER: 'minecraft:snowball'};
      if (!prefix[parts[0]] || !names[parts[1]]) throw Error('未知季节 ' + sub);
      return {name: prefix[parts[0]] + names[parts[1]], icon: icons[parts[1]]};
    }, {name: '暂时读不到', icon: 'minecraft:paper'});
  }
  function moon(p, day) {
    return safe('月相', function () {
      var EC = Java.loadClass('dev.corgitaco.enhancedcelestials.EnhancedCelestials');
      var data = EC.lunarForecastWorldData(p.server.overworld());
      if (!data.isPresent()) return Text.of('看不清月亮');
      var h = data.get().getLunarEventForDay(day);
      var path = String(h.unwrapKey().get().location().getPath());
      return path === 'default' ? Text.of(cfg.moon_default) : Text.translate('enhancedcelestials.name.' + path);
    }, Text.of('看不清月亮'));
  }
  function currentMoon(p) {
    return safe('今晚月相', function () {
      var EC = Java.loadClass('dev.corgitaco.enhancedcelestials.EnhancedCelestials');
      var data = EC.lunarForecastWorldData(p.server.overworld());
      if (!data.isPresent()) return Text.of('看不清月亮');
      var path = String(data.get().currentLunarEventHolder().unwrapKey().get().location().getPath());
      return path === 'default' ? Text.of(cfg.moon_default) : Text.translate('enhancedcelestials.name.' + path);
    }, Text.of('看不清月亮'));
  }
  function dayIndex(p) { return Math.floor(Number(p.server.overworld().getDayTime()) / 24000); }
  function dimName(key) { var id = String(key); return cfg.dim_names[id] || id; }
  function grid(i) { return [1 + i % 7, 1 + Math.floor(i / 7)]; }

  // 一格显示：最新在前，放不下的旧版本不显示，提示框别超出屏幕。
  function changelogLines() {
    var out = [];
    cfg.changelog.some(function (c) {
      var lines = [yellow(c.version + ' ' + c.title + ' · ' + c.date)];
      c.lines.forEach(function (s) { lines = lines.concat(wrap('· ' + s, 24).map(gray)); });
      if (out.length && out.length + lines.length > 20) return true;
      out = out.concat(lines);
    });
    return out;
  }
  function main(gui, st, p) {
    var r = rec(p), rows = skillsData(p), bosses = bossRows(p), ws = waystones(p), t = teamData(p);
    nav(gui, st, p, 'profile', 4, 0, head(nameOf(p)), '我的档案', profileLines(p, rows).concat([yellow('点击看经验来源与装备')]));
    put(gui, 0, 1, Item.of('minecraft:lime_stained_glass_pane'), gold('成长'), []);
    var steps = safe('下一步', function () { return nextSteps(p); }, []);
    nav(gui, st, p, 'next', 2, 1, 'minecraft:compass', '下一步',
      [gray(steps.length ? steps[0].title : '点开看看最近能做什么'), gray('研究、收入、收藏、材料与冒险可并行')]);
    nav(gui, st, p, 'skills', 3, 1, 'minecraft:iron_sword', '技能', rows.map(function (r, i) {
      return gray(r ? r.name + ' Lv.' + r.level : LDSkills.cfg.cats[CAT_ORDER[i]].name + ' 暂时读不到');
    }));
    var museumRows = LDMuseum.status(p), museumCount = museumRows.reduce((n, r) => n + r.registered, 0);
    nav(gui, st, p, 'atlas', 4, 1, 'minecraft:item_frame', '图鉴',
      [gray('收藏点 ' + LDCollections.points(p) + '/' + LDCollections.maxPoints),
        gray('典藏已登记 ' + museumCount + '/' + museumRows.reduce((n, r) => n + r.total, 0))]);
    var ep = LDEpoch.progress(p);
    nav(gui, st, p, 'challenge', 5, 1, 'minecraft:wither_skeleton_skull', '挑战',
      [gray(bosses.some(function (b) { return b.count === null; }) ? '首领暂时读不到' :
        '首领已击败 ' + bosses.filter(function (b) { return b.count > 0; }).length + '/' + cfg.bosses.length),
        gray('终极门已备 ' + ep.ready + '/' + ep.total + ' 样')]);
    var min = Number(LDHearth.cfg.min_level), missing = Math.max(0, min - Number(LDLevel.level(p)));
    nav(gui, st, p, 'hearth', 6, 1, 'kubejs:hearth', '心火炉',
      [gray(missing > 0 ? '火候 ' + min + ' 开炉，还差 ' + missing + ' 级' : '背包火种 ' + LDHearth.tinder(p))]);

    put(gui, 0, 2, Item.of('minecraft:light_blue_stained_glass_pane'), gold('随身'), []);
    commandButton(gui, st, p, 2, 2, 'minecraft:ender_chest', '末影箱', 'enderchest');
    put(gui, 3, 2, Item.of('minecraft:crafting_table'), gold('随身工作台'),
      [gray('左键：工作台'), gray('右键：切石机 · 铁砧 · 锻造台')],
      function () { safe('随身工作台', function () { close(p); run(p, 'crafting'); }); },
      function () { go(gui, st, p, 'tools'); });
    nav(gui, st, p, 'travel', 4, 2, 'minecraft:ender_pearl', '传送',
      [gray('家 · 出生点 · 上一个位置 · 远行'), gray(ws ? '已点亮 ' + ws.length + ' 座传送石碑' : '暂时读不到')]);
    commandButton(gui, st, p, 5, 2, 'minecraft:lava_bucket', '垃圾桶', 'trashcan', [gray('扔进去就没了')]);

    put(gui, 0, 3, Item.of('minecraft:yellow_stained_glass_pane'), gold('交易'), []);
    nav(gui, st, p, 'orders', 2, 3, 'minecraft:wheat', '委托', [gray('今日 ' + r.orders + '/' + LDShop.cfg.daily_orders + ' 单')]);
    nav(gui, st, p, 'shop', 3, 3, 'minecraft:emerald', '系统商店',
      [gray('买基础材料 · 卖杂物'), gray(featuredLine())]);
    commandButton(gui, st, p, 4, 3, 'lightmanscurrency:terminal', '玩家市场', 'market',
      [gray('玩家开的店和拍卖行，只有玩家在卖'), gray('自己合成联网交易机开店，或在拍卖行挂单')]);

    put(gui, 0, 4, Item.of('minecraft:pink_stained_glass_pane'), gold('伙伴与指南'), []);
    nav(gui, st, p, 'social', 2, 4, 'minecraft:white_banner', '伙伴与领地',
      [gray('在线 ' + p.server.getPlayerList().getPlayerCount() + ' 人'), gray(teamLine(t)), gray('已认领 ' + claimed(p) + ' 块')]);
    nav(gui, st, p, 'books', 3, 4, 'minecraft:book', '指南书', [gray(cfg.books.length + ' 本')]);
    nav(gui, st, p, 'civilization', 6, 4, 'minecraft:knowledge_book', '文明手册', [gray('分类浏览、本人缺项与材料来路'), gray('章节可并行查看，不代表解锁')]);
    nav(gui, st, p, 'living_expedition', 5, 4, 'farmersdelight:chicken_sandwich', '生活 · 口粮与蜂场', [gray('牧场与渔港备粮；培育蜜蜂供线、蜂蜡与铁料')]);
    put(gui, 4, 4, Item.of('minecraft:writable_book'), gold('更新记录'), changelogLines());
    closeButton(gui, p, 4, 5, st);
  }
  function atlas(gui, st, p) {
    nav(gui, st, p, 'field_atlas', 4, 2, 'minecraft:book', '实地遗迹图志', [gray('本人到现场调查并记录，稍后标记回访计划'), gray('不传送、不证明击杀或取箱')]);
    var cl = safe('收藏概览', function () {
      var pts = LDCollections.points(p), ms = LDCollections.milestones(), next = null;
      for (var i = 0; i < ms.length; i++) if (pts < Number(ms[i].points)) { next = Number(ms[i].points); break; }
      return [gray('上交物品换收藏点，交了就没了'),
        gray('收藏点 ' + pts + '/' + LDCollections.maxPoints + ' · ' + (next ? '下个奖励在 ' + next + ' 点' : '里程碑已全领')),
        gray('模组矿石、Boss、作物、机器产物都算')];
    }, [gray('上交物品换收藏点，交了就没了'), gray('暂时读不到')]);
    put(gui, 2, 2, Item.of('minecraft:item_frame'), gold('收藏'), cl.concat(cellNotes('atlas_empty', 'collect'), [yellow('点击打开')]),
      function () { safe('收藏检查', function () { LDCollections.check(p); }); go(gui, st, p, 'collections'); });
    var museumRows = LDMuseum.status(p), museumCount = museumRows.reduce((n, r) => n + r.registered, 0);
    nav(gui, st, p, 'museum', 6, 2, 'minecraft:glow_item_frame', '典藏',
      [gray('登记一下就行，物品留在你手里'),
        gray('已登记 ' + museumCount + '/' + museumRows.reduce((n, r) => n + r.total, 0)),
        gray(LDMuseum.unlocked(p) ? '一键登记背包新品，物品保留' : LDMuseum.unlockText(p)),
        gray('点击查看缺少的料理、鱼、法术、遗物和生物物品')].concat(cellNotes('atlas_empty', 'museum')));
  }
  // 每次渲染换 token，旧菜单回调不能执行写操作。
  function fieldAtlas(gui, st, p) {
    var token = st.fieldAtlasRender, menu = ServerMenus.containerId(p), menuObject = ServerMenus.capture(p);
    var selected = st.fieldAtlasKind;
    function live() {
      return st.page === 'field_atlas' && st.fieldAtlasRender === token &&
        st.fieldAtlasKind === selected && ServerMenus.containerId(p) === menu &&
        menuObject.matches(p) && XHFieldAtlas.real(p);
    }
    function action(x,y,icon,title,lines,fn,shift) {
      put(gui,x,y,Item.of(icon),gold(title),lines,function() { if (live()) fn(); },null,
        shift ? function() { if (live()) shift(); } : null);
    }
    XHFieldAtlas.kinds.forEach(function(k,i) {
      action(1+i*2,1,k.icon,(selected === k.id ? '当前 · ' : '选择 · ')+k.name,
        [gray('查看本人已到访地点'), yellow('点击选择')],function() {
          st.fieldAtlasKind=k.id; go(gui,st,p,'field_atlas');
        });
    });
    action(7,1,'minecraft:spyglass','调查当前遗迹',[
      gray('本人在所选遗迹的有效包围盒内时记录'),
      gray('只查附近已加载结构起点；不找未发现遗迹'),
      gray('到访不表示清理、击杀或取箱')],function() {
        act(gui,st,p,function() { return XHFieldAtlas.investigate(p,selected); });
      });
    action(8,1,'minecraft:written_book','编纂探险图册',[
      gray('已选 '+st.fieldAtlasDraft.length+'/3；可选普通图册或跨遗迹主题'),
      gray('一册主手空白书与笔；成书不公开坐标')],function() {
        go(gui,st,p,'field_atlas_publication');
      });
    var rows, overview;
    try { rows=XHFieldAtlas.list(p,selected); overview=XHFieldAtlas.overview(p); }
    catch (err) {
      put(gui,4,3,Item.of('minecraft:barrier'),red('图志暂不可读'),[gray(failureMessage(err)),gray('原数据保留，不自动清空')]); return;
    }
    put(gui,4,0,Item.of('minecraft:book'),gold('本人实地遗迹图志'),[
      gray('暮色到访 '+overview.filter(function(v) { return v.count > 0; }).length+'/3 类；本类 '+rows.length+'/20'),
      gray(overview.map(function(v) { return v.name+' '+v.count; }).join(' · ')),
      gray('地点只记录本人现场位置和时间；不传送'),
      gray('轻装踏查或深入取材，自述标记随时可改')]);
    rows.forEach(function(row,i) {
      var date;
      try { date=new Date(row.time).toISOString().replace('T',' ').replace('Z',' UTC'); }
      catch (err) { date='时间不可显示'; }
      var included=st.fieldAtlasDraft.some(function(v) { return v.key === row.key; });
      action(1+i%7,2+Math.floor(i/7),'minecraft:paper','到访 '+(i+1)+' · '+row.mark+(included ? ' · 已选录' : ''),
        [gray('暮色森林 '+row.x+' / '+row.y+' / '+row.z),gray(date),
          gray('本人自述：'+row.mark),yellow('左键循环标记；Shift左键选择/移除本条')],function() {
          act(gui,st,p,function() { return XHFieldAtlas.mark(p,selected,row.key,row.mark); });
        },function() {
          var draft=st.fieldAtlasDraft, index=-1;
          for (var j=0;j<draft.length;j++) if (draft[j].key === row.key) index=j;
          if (index >= 0) draft.splice(index,1);
          else if (draft.length < 3) draft.push({id:selected,key:row.key,mark:row.mark,time:row.time});
          else { setLast(p,false,'最多选三条，请先移除一条'); }
          go(gui,st,p,'field_atlas');
        });
    });
  }
  function fieldAtlasPublication(gui,st,p) {
    var token=st.fieldAtlasRender, menu=ServerMenus.containerId(p), menuObject=ServerMenus.capture(p);
    var draft=st.fieldAtlasDraft || [];
    var theme=st.fieldAtlasTheme || '';
    function live() {
      return st.page === 'field_atlas_publication' && st.fieldAtlasRender === token &&
        st.fieldAtlasDraft === draft && (st.fieldAtlasTheme || '') === theme && ServerMenus.containerId(p) === menu &&
        menuObject.matches(p) && XHFieldAtlas.real(p);
    }
    function action(x,y,icon,title,lines,fn) {
      put(gui,x,y,Item.of(icon),gold(title),lines,function() { if (live()) fn(); });
    }
    function selectTheme(id) { st.fieldAtlasTheme=id; go(gui,st,p,'field_atlas_publication'); }
    action(1,0,'minecraft:book',(theme === '' ? '当前 · ' : '选择 · ')+'普通图册',
      [gray('任选一至三条到访记录')],function() { selectTheme(''); });
    ['court_tower','twin_towers'].forEach(function(id,i) {
      var t=XHAtlasPublication.themes[id], lines=[gray('选录下列两类各一条；不能多选')];
      t.ids.forEach(function(kind) {
        var picked=draft.some(function(row) { return row && row.id === kind; });
        var k=XHFieldAtlas.kinds.filter(function(row) { return row.id === kind; })[0];
        var count;
        try { count=XHFieldAtlas.list(p,kind).length; }
        catch (err) { count=null; }
        lines.push(gray(k.name+'：'+(count === null ? '记录不可读取' : (count ? '已有到访' : '尚未到访'))+' / '+(picked ? '已选录' : '未选录')));
      });
      lines.push(gray('封面与比较章节固定；可放讲台供人阅读'));
      action(4+i*3,0,'minecraft:written_book',(theme === id ? '当前 · ' : '选择 · ')+t.name,lines,function() { selectTheme(id); });
    });
    var chapters;
    try { chapters=XHAtlasPublication.compile(p,draft,theme); }
    catch (err) {
      put(gui,4,2,Item.of('minecraft:barrier'),red('选录尚不可出版'),[gray(failureMessage(err)),gray('主题须对应两种各一条；普通图册可选一至三条')]);
      action(2,4,'minecraft:book','返回继续选录',[gray('保留当前选录，选择或移除记录')],function() { go(gui,st,p,'field_atlas'); });
      action(6,4,'minecraft:barrier','取消选录',[gray('清除本次临时选录；原图志不变')],function() { st.fieldAtlasDraft=[]; go(gui,st,p,'field_atlas'); });
      return;
    }
    var themeInfo=theme ? XHAtlasPublication.themes[theme] : null;
    put(gui,4,1,Item.of('minecraft:written_book'),gold('预览 · '+(themeInfo ? themeInfo.title : '薪火·暮色考察')),[
      gray('封面说明仅为本人到访与计划'),gray('不证明击杀、清理或取得战利品'),
      gray('内容不包含精确坐标；不会自动分享')].concat(themeInfo ? [gray('主题比较：'+themeInfo.comparison)] : []));
    chapters.forEach(function(c,i) {
      put(gui,2+i*2,2,Item.of('minecraft:paper'),gold('第'+(i+1)+'章 · '+c.name),[
        gray('到访：'+c.date+' UTC · 计划：'+c.mark),gray(c.text),gray('章节还包含上述到访凭证限制')]);
    });
    action(3,4,'minecraft:writable_book','确认出版',[
      gray('主手必须持一册默认组件的空白书与笔'),
      gray('原位转换为成书，满包也无需空格'),
      gray('已有内容或额外组件的书不会被使用'),
      gray('出版后可自行携带、放讲台或交给同伴')],function() {
      if (st.fieldAtlasPublishing) return;
      st.fieldAtlasPublishing=true;
      var msg='',ok=false;
      try {
        msg=XHAtlasPublication.publish(p,draft,live,theme); ok=true;
      } catch (err) {
        msg=failureMessage(err); console.warn('[实地图册] 出版未确认：'+err);
      } finally { st.fieldAtlasPublishing=false; }
      // 本次点击结束即作废选录；未知状态不自动重试，需先检查主手。
      st.fieldAtlasDraft=[];
      try { setLast(p,ok,msg); go(gui,st,p,'field_atlas'); }
      catch (err) { console.error('[实地图册] 菜单刷新失败：'+err); }
      try { p.setStatusMessage(ok ? green(msg) : red(msg)); }
      catch (err) { console.error('[实地图册] 结果提示发送失败：'+err); }
    });
    action(5,4,'minecraft:barrier','取消选录',[gray('清除本次临时选录，不消费书与笔')],function() {
      st.fieldAtlasDraft=[]; go(gui,st,p,'field_atlas');
    });
  }
  function challenge(gui, st, p) {
    put(gui, 7, 4, Item.of('minecraft:target'), gold('实地弓术 · 本人路线'), [
      gray('本人领地设起点和两靶；标靶背面紧贴石头，仍须自己建设安全背板'),
      gray('关菜单在起点聊天输入 !射术 起点；再输入 !射术 靶1 或 靶2'),
      gray('到靶前手持木棍潜行右键目标正面；两靶登记后回起点'),
      gray('!射术 开始 近：5–12格且每靶至少10分；开始 远：12–24格每靶至少5分'),
      gray('120秒内站在起点附近，依次用原版弓或弩射普通箭；无限箭及改组件箭不计'),
      gray('!射术 记录 近 或 记录 远 查本场地最佳；!射术 取消 清临时场地')]);
    nav(gui, st, p, 'expedition_decisions', 4, 1, 'minecraft:map', '先定用途 · 再选远征', [gray('按配装、存储或原子工具需求选现有路线'), gray('带回后保留、原生拆解或加工；不发物或记完成')]);
    nav(gui, st, p, 'expedition_preparation', 4, 4, 'minecraft:bundle', '本次远征 · 本人补给整备', [gray('选猎场V/迷阵/书页重枪，调整数量并读取本人携带'), gray('建议不是门槛；菜单关闭后一次采样，未知不填0')]);
    var bosses = bossRows(p), ep = LDEpoch.progress(p);
    nav(gui, st, p, 'bosses', 3, 2, 'minecraft:wither_skeleton_skull', '首领录',
      [gray(bosses.some(function (b) { return b.count === null; }) ? '暂时读不到' :
        '已击败 ' + bosses.filter(function (b) { return b.count > 0; }).length + '/' + cfg.bosses.length)]);
    nav(gui, st, p, 'gates', 2, 2, cfg.gates.length ? Item.of('gateways:gate_pearl[gateways:gateway="' + cfg.gates[0] + '"]') : Item.of('gateways:gate_pearl'),
      '讨伐门', [gray('原有讨伐与混合挑战；先看开门地点和共享奖励')]);
    nav(gui, st, p, 'epoch', 5, 2, LDEpoch.cfg.relic, LDEpoch.cfg.name + '·终极门',
      [gray('已备 ' + ep.ready + '/' + ep.total + ' 样'), gray('查看四料缺口与首获名单')]);
    var day = dayIndex(p), season = seasonData(p), tick = Number(p.server.overworld().getDayTime()) % 24000;
    nav(gui, st, p, 'calendar', 6, 2, 'minecraft:clock', '日历',
      [gray('第 ' + (day + 1) + ' 天 · ' + season.name + ' · ' + (tick < 13000 || tick >= 23000 ? '白天' : '夜晚')), Text.gray(Text.of('今晚 ').append(currentMoon(p)))]);
  }
  function social(gui, st, p) {
    var t = teamData(p);
    nav(gui, st, p, 'players', 2, 2, head(nameOf(p)), '在线玩家', [gray('在线 ' + p.server.getPlayerList().getPlayerCount() + ' 人')].concat(cellNotes('social', 'players')));
    nav(gui, st, p, 'team', 3, 2, 'minecraft:white_banner', '队伍', [gray(teamLine(t))].concat(cellNotes('social', 'team')));
    nav(gui, st, p, 'claim', 5, 2, 'minecraft:filled_map', '领地', [gray('已认领 ' + claimed(p) + ' 块')].concat(cellNotes('social', 'claim')));
    nav(gui, st, p, 'top', 6, 2, 'minecraft:golden_helmet', '排行榜', [gray('在线时长 / 击杀 / 死亡')]);
    put(gui, 4, 4, Item.of('minecraft:wheat'), gold('面对面原料易物'), [
      gray('关闭菜单；双方同维度6格内，各自主手持一整堆普通原料'),
      gray('聊天输入 !易物 身份 查看自己的UUID；向对方说明'),
      gray('发起：!易物 请求 对方完整UUID；对方持整堆后输入 !易物 接受'),
      gray('看清双方物品和数量后各自输入 !易物 确认；!易物 取消 放弃'),
      gray('只收普通小麦、胡萝卜、皮革、铁锭、铜锭、黄铜锭、魔源宝石'),
      gray('整堆交换；其他数量请先拆堆。移动超距、改物、换槽、开菜单或90秒超时取消')]);
  }
  function epoch(gui, st, p) {
    var ep = LDEpoch.progress(p), owners = LDEpoch.owners(p.server);
    put(gui, 4, 1, Item.of(LDEpoch.cfg.relic), gold(LDEpoch.cfg.name + '·终极门'),
      [gray('已备 ' + ep.ready + '/' + ep.total + ' 样'), gray('材料按背包现有数量统计')]);
    ep.materials.forEach(function (r, i) {
      var line = Text.of(r.line + ' ').append(itemName(r.id)).append(Text.of(' ' + r.held + '/' + r.need));
      put(gui, 1 + i * 2, 2, Item.of(r.id), null,
        [r.enough ? Text.green(line) : Text.gray(line), r.enough ? green('材料已备齐') : gray('还差 ' + (r.need - r.held))]);
    });
    var lines = owners.slice(0, 10).map(function (r, i) { return gray((i + 1) + '. ' + r.name + ' · ' + r.date); });
    put(gui, 4, 4, Item.of('minecraft:gold_ingot'), gold('首获榜 · 前十位'),
      lines.length ? lines : [gray('还没有人获得这件遗物')]);
    put(gui, 7, 4, Item.of(LDEpoch.cfg.relic), gold('遗物怎么用'),
      [gray('打完终极门三首领掉' + LDEpoch.cfg.name + '遗物'),
       gray('打开背包的饰品栏，放进「纪元遗物」槽'),
       gray('一次只生效一件：更脆，也更狠')]);
    put(gui, 1, 3, Item.of('kubejs:resonant_mechanism'), gold('共鸣构件怎么用'),
      [gray('不在上面四料里，别混在一起'), gray('拿去合 Mek 终极电路'), gray('攒够2块再动')]);
  }
  function stageActions(gui, st, p, y) {
    var current = LDLevel.stage(p);
    if (current < 1) return;
    var detail = LDLevel.cfg.civilization.details[current];
    nav(gui, st, p, 'handbook_tech', 1, y, 'create:mechanical_press', '科技 · 本阶生产',
      [gray(detail.technology), gray('查看具体加工、研究与收益用途')]);
    nav(gui, st, p, 'handbook_magic', 4, y, 'ars_nouveau:worn_notebook', '魔法 · 本阶入门',
      [gray(detail.magic), gray('查看法术书、学习材料与组合路线')]);
    var key = current >= 4 ? 'hunting_5' : current >= 3 ? 'hunting_4' : current >= 2 ? 'hunting_3' : 'hunting_2', offer = LDServices.preview(p, key);
    put(gui, 7, y, Item.of(offer.icon), gold(offer.name + ' · 查看报价'),
      [gray(adventureLine(current)), offer.available ? gray('当前路费 ' + offer.cost + ' 铜，确认前不扣费') : yellow(offer.reason)],
      offer.available ? function () { quoteService(gui, st, p, key); } : null);
    nav(gui, st, p, 'services', 7, 4, 'minecraft:map', '全部路线与已付行程', [gray('继续已付款行程、退款或查看其他路线')]);
  }
  // BI1：延后只读采样。此处不刷新/应用任何战力，也不触碰捕获背包机制。
  function buildSame(a, b) { var ids = new BuildIdentity(); ids.put(a, true); return ids.containsKey(b); }
  function buildLive(st, p, token, menu) {
    return p && XHCombat.real(p) && p.isAlive() &&
      buildSame(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p) &&
      st.page === 'build_compare' && st.buildRules === XHCombat && st.buildRender === token && ServerMenus.containerId(p) === menu;
  }
  function buildRead(gui, st, p, record) {
    // 先重画为未读，再绑定最终页面令牌；重复点击至多留下最后一次有效回调。
    st.buildCurrent = null; st.buildMessage = '等待原生结算后读取（单次2 tick）';
    go(gui, st, p, 'build_compare');
    var token = st.buildRender, menu = ServerMenus.containerId(p), ref = new BuildWeakReference(p);
    var server = p.server, id = p.getGameProfile().getId(), request = {};
    st.buildRequest = request;
    server.scheduleInTicks(2, function () {
      var current = server.getPlayerList().getPlayer(id), original = ref.get();
      if (!original || !buildSame(current, original) || st.buildRequest !== request || !buildLive(st, current, token, menu)) return;
      try {
        var data = XHCombat.sample(current);
        if (st.buildRequest !== request || !buildLive(st, current, token, menu)) return;
        if (record) XHCombat.remember(current, data);
        st.buildCurrent = data;
        st.buildMessage = record ? '已记录A；关闭菜单，自行换B后重开读取比较' : '已读取当前B；以下变化可能同时来自换装与上下文';
      } catch (err) {
        st.buildCurrent = null;
        st.buildMessage = '本次未读，原有效A保留；' + failureMessage(err);
        console.warn('[配装对照] 读取未完成 ' + err);
      }
      go(gui, st, current, 'build_compare');
    });
  }
  // EP1：关闭当前菜单后才读取；旧按钮/旧菜单/重载代际都不能发起新采样。
  function preparationLive(st, p, token, menu) {
    return XHExpeditionPreparation.online(p) && st.page === 'expedition_preparation' &&
      st.preparationRules === XHExpeditionPreparation && st.preparationRender === token &&
      XHExpeditionPreparation.contextLive(p, token) && ServerMenus.containerId(p) === menu;
  }
  function preparationRead(st, p) {
    var rules = XHExpeditionPreparation, request = rules.begin(p), ref = new BuildWeakReference(p);
    var server = p.server, id = p.getGameProfile().getId(), token = st.preparationRender;
    st.preparationRequest = request;
    close(p); // 复用原关屏路径，不自行capture/restore或强制搬物。
    server.scheduleInTicks(2, function () {
      var current = server.getPlayerList().getPlayer(id), original = ref.get();
      if (rules !== XHExpeditionPreparation || !original || !buildSame(current, original) ||
          st.page !== 'expedition_preparation' || st.preparationRequest !== request || st.preparationRender !== token || !rules.contextLive(current, token) || !rules.pending(current, request)) return;
      try {
        var snapshot = rules.sample(current);
        if (rules !== XHExpeditionPreparation || st.page !== 'expedition_preparation' || st.preparationRequest !== request || st.preparationRender !== token || !rules.contextLive(current, token) || !rules.pending(current, request)) return;
        rules.accept(current, request, snapshot);
      } catch (err) {
        rules.fail(current, request);
        console.warn('[远征整备] 本次未完整读取 ' + err);
      }
      st.preparationRequest = null;
      var view = rules.view(current);
      if (view) current.setStatusMessage(yellow(view.message + '；重开挑战→本人整备查看'));
      // 不重开/刷新已关闭的GUI，避免旧回调复活菜单。
    });
  }
  function expeditionPreparation(gui, st, p) {
    var token = st.preparationRender, menu = ServerMenus.containerId(p), v = XHExpeditionPreparation.view(p);
    function action(x, y, icon, title, lines, left, right, shift) {
      function guard(fn) { return fn ? function () {
        if (!preparationLive(st, p, token, menu)) return;
        try { fn(); }
        catch (err) { setLast(p, false, failureMessage(err)); go(gui, st, p, 'expedition_preparation'); }
      } : null; }
      put(gui, x, y, typeof icon === 'string' ? Item.of(icon) : icon, gold(title), lines,
        guard(left), guard(right), guard(shift));
    }
    XHExpeditionPreparation.targets.forEach(function(t, i) {
      action(1 + i * 3, 1, t.icon, (v && v.target.id === t.id ? '当前 · ' : '选择 · ') + t.name,
        [gray(t.use), gray(t.note), yellow('点击替换为本次唯一目标，并重置建议和快照'), gray('持珠后不再把制珠原料算携带缺口；数量不是门槛')], function () {
          XHExpeditionPreparation.select(p, t.id); go(gui, st, p, 'expedition_preparation');
        });
    });
    if (!v) {
      put(gui, 4, 2, Item.of('minecraft:compass'), gold('先选一个本次目标'), [
        gray('上方三目标来自已有挑战和猎场，不新增奖励/门槛'),
        gray('选目标→调数量→关闭菜单刷新→自行补给→重开查看'),
        gray('本人36格主背包＋副手，未读不填0；不翻箱或容器'),
        gray('计划保留5分钟、清点结果保留2分钟；下线或重生后清空'),
        gray('只做随身清点，不自动搬东西、扣材料或发奖'),
        gray('实体整备：关菜单，主手持普通样品看准本人领地木桶'),
        gray('输入 !整备 64 16：随身补至64、桶内留16（仅计普通原样物品）')]);
      return;
    }
    v.rows.forEach(function(row, i) {
      var g = row.good, reading = row.count === null ? '已带未知 · 缺口未知' : '已带 ' + row.count + ' · 缺 ' + row.missing;
      var icon = row.key.indexOf('gate_') === 0 ? Item.of('gateways:gate_pearl[gateways:gateway="' + g.component + '"]') : Item.of(g.id);
      action(1 + (i % 4) * 2, 2 + Math.floor(i / 4), icon, g.name + ' · 建议 ' + row.need,
        [row.count === null ? yellow(reading) : gray(reading), gray(g.source),
          gray(g.component ? '精确组件计数；同ID其它目标/法术/等级不计' : '仅精确物品ID；其它材质、药箭不合并'),
          yellow('左键 +' + g.step + ' · 右键 -' + g.step + ' · Shift 看原用途'),
          gray('范围0–' + g.max + '，0为不准备；只是数量，不证明可用或安全')],
        function () { XHExpeditionPreparation.change(p, 'amount', row.key, 1); go(gui, st, p, 'expedition_preparation'); },
        function () { XHExpeditionPreparation.change(p, 'amount', row.key, -1); go(gui, st, p, 'expedition_preparation'); },
        function () { go(gui, st, p, g.page); });
    });
    action(1, 4, v.meal === 'chicken' ? 'farmersdelight:cod_roll' : 'farmersdelight:chicken_sandwich', '切换本次口粮',
      [gray('三明治/鳕鱼卷二选一，保持自定数量；不双算必需'), gray('不直接补给；实际料理/营养/制作仍按原生')], function () {
        XHExpeditionPreparation.change(p, 'meal'); go(gui, st, p, 'expedition_preparation');
      });
    action(3, 4, 'minecraft:bow', '侧重 · ' + (v.focus === 'ranged' ? '远射' : '工具'),
      [yellow('切换为另一组建议量，会重置本人手调数量'), gray('远射多备普通箭；工具多备铁镐，均可再调至0')], function () {
        XHExpeditionPreparation.change(p, 'focus'); go(gui, st, p, 'expedition_preparation');
      });
    action(5, 4, 'minecraft:spyglass', '关闭菜单并刷新本人携带', [
      gray('关闭后2 tick单次读取；保持其它菜单关闭'), gray('自行正常补给后再刷新，不搬物也不翻容器'),
      gray('清点完整后才更新记录；重开本页查看最新结果'),
      gray('关菜单持普通样品看本人领地木桶，聊天输入 !整备 64 16'),
      gray('示例补至64并留16；支持箭、面包、熟牛肉、熟鳕鱼、烤马铃薯、胡萝卜')], function () { preparationRead(st, p); });
    action(7, 4, 'minecraft:barrier', '清除本次目标与清点记录', [gray('只清当前临时计划，不影响背包物品、研究与奖励')], function () {
      XHExpeditionPreparation.clear(p); go(gui, st, p, 'expedition_preparation');
    });
    put(gui, 4, 5, Item.of('minecraft:paper'), gold('读数与未知能力'), [
      gray(v.message), gray(v.at === null ? '未清点或已过期' : '约' + Math.max(0, Math.floor((Date.now() - v.at) / 1000)) + '秒前清点，背包变动请手动刷新'),
      gray('清点结果约 ' + Math.max(0, Math.ceil((v.expiresAt - Date.now()) / 1000)) + ' 秒后过期'),
      gray('范围仅主背包36格＋副手；不含护甲/饰品/箱子/容器内部'),
      gray('耐久、已学法术、法力/电量、药剂效果与回程绑定不在此统计'),
      gray('物资备齐不代表绝对安全，请量力而行')]);
    action(0, 2, 'minecraft:book', '原挑战与制造用途', [gray(v.target.use), gray(v.target.note)], function () { go(gui, st, p, v.target.page); });
    action(0, 3, 'ars_nouveau:warp_scroll', '原生回程生产 · 绑定未知', [gray('查看羊皮纸/魔源和卷轴用途，不按ID承诺能返程')], function () { go(gui, st, p, 'handbook_magic_production'); });
    action(8, 2, 'minecraft:diamond_chestplate', '配装路线 · 资格另判', [], function () { go(gui, st, p, 'handbook_equipment_late'); });
    action(8, 3, 'minecraft:book', '本人有效贡献对照', [gray('当前已穿A/B诊断不能替代补给或能源验证')], function () { go(gui, st, p, 'build_compare'); });
  }
  function buildNumber(n) { return n === null || n === undefined || !isFinite(Number(n)) ? '未知/未读' : Number(n).toFixed(3); }
  function buildDelta(a, b, unit) {
    if (a === null || a === undefined || b === null || b === undefined) return '差值未知';
    var d = Number(b) - Number(a);
    return Math.abs(d) < 0.0000001 ? '无变化' : (d > 0 ? '+' : '') + d.toFixed(3) + (unit || '');
  }
  function buildPair(label, a, b, unit) {
    return gray(label + ' A ' + buildNumber(a) + ' → B ' + buildNumber(b) + (unit || '') + ' · ' + buildDelta(a, b, unit));
  }
  function buildValue(row, key) { return row ? row[key] : null; }
  function buildEquipmentName(row) {
    return row ? Text.of(row.customName || '').append(row.customName ? Text.of(' · ') : Text.of('')).append(Text.translate(row.description)) : Text.of('未读');
  }
  function buildCompare(gui, st, p) {
    var token = st.buildRender, menu = ServerMenus.containerId(p), a = XHCombat.recorded(p), b = st.buildCurrent;
    if (b && (Date.now() >= b.expiresAt || Date.now() < b.sampledAt || b.stage !== Number(LDLevel.stage(p)) || b.ruleKey !== 'BI1/1/summary/10')) b = st.buildCurrent = null;
    var section = st.buildSection || 'apothic', page = Number(st.buildPage || 0), rows = [];
    function action(x, y, icon, title, lines, fn) {
      put(gui, x, y, Item.of(icon), gold(title), lines, function () {
        if (buildLive(st, p, token, menu)) fn();
      });
    }
    action(2, 0, 'minecraft:lime_dye', '记录这套为A', [gray('2 tick后只读本人当前整套，完整读取才替换A'),
      gray('对照主手：持武器/书，用 /guild skills 打开档案'),
      gray('A最长保留5分钟；重登/重生/跨阶/重载须重记'), gray(a ? '已有A，点击会以新采样替换' : '尚无有效A')], function () { buildRead(gui, st, p, true); });
    action(4, 0, 'minecraft:spyglass', '读取B · 与A比较', [gray(st.buildMessage || '先记录A，关闭菜单换装后重开点这里'),
      gray('每次点击单次延后读取；翻页保留本次读数'),
      gray(a ? 'A还可保留约' + Math.max(0, Math.ceil((a.expiresAt - Date.now()) / 1000)) + '秒' : '无有效A：过期/重登/重生/跨阶/规则变化须重记'),
      gray(b ? 'B为约' + Math.max(0, Math.floor((Date.now() - b.sampledAt) / 1000)) + '秒前采样，请按需重读' : '当前B未读，空白不代表零')], function () { buildRead(gui, st, p, false); });
    action(6, 0, 'minecraft:barrier', '清除A与当前读数', [gray('只清临时对照，不改物品或成长')], function () {
      XHCombat.clearBuild(p); st.buildCurrent = null; st.buildMessage = '已清除临时对照'; go(gui, st, p, 'build_compare');
    });
    var tabs = [['apothic','神化属性','apotheosis:gem_dust'],['iron','火球诊断','minecraft:fire_charge'],
      ['ars','魔艺与防护边界','ars_nouveau:worn_notebook'],['equipment','装备与淬炼','minecraft:anvil'],
      ['skills','成长与技能','minecraft:experience_bottle'],['hearth','有效心火','kubejs:tinder'],['context','上下文变化','minecraft:clock']];
    tabs.forEach(function(t, i) {
      action(1 + i, 4, t[2], (section === t[0] ? '当前 · ' : '') + t[1], [gray('读取后按页对照A/B；单位保持各自原值')], function () {
        st.buildSection = t[0]; st.buildPage = 0; go(gui, st, p, 'build_compare');
      });
    });
    // 复用现成三类用途入口，不另造攻略树。
    action(0, 1, 'minecraft:iron_sword', '短程混战 · 挑战', [], function () { go(gui, st, p, 'gates'); });
    action(0, 2, 'minecraft:shulker_shell', '材料远征 · 装载', [], function () { go(gui, st, p, 'expedition_material_use'); });
    action(0, 3, 'minecraft:bow', '高处/对空 · 装备路线', [], function () { go(gui, st, p, 'handbook_equipment_late'); });
    function row(title, lines, icon) { rows.push({title:title, lines:lines, icon:icon || 'minecraft:paper'}); }
    if (!b) {
      row('当前B未读', [gray(st.buildMessage || '点上方记录A或读取B，单次延后采样'),
        gray('关闭菜单正常换装后，再重新打开比较'), gray('未知不会填零；本页不写装备、存档、战力或奖励')]);
    } else if (section === 'apothic') {
      var ap = a ? a.apothic : null, bp = b.apothic;
      row('神化 · 共享空间与生存U', [
        buildPair('共享前占用', buildValue(ap,'usedBefore'), bp.usedBefore, '份'),
        buildPair('压缩除数', buildValue(ap,'share'), bp.share),
        buildPair('共享后占用', buildValue(ap,'usedAfter'), bp.usedAfter, '份'),
        gray('总容量 ' + bp.sharedCapacity + '份；这是已识别来源预算，不是战力分'),
        buildPair('生存U', ap ? ap.damageReduction.survivalUnits : null, bp.damageReduction.survivalUnits),
        buildPair('匹配独立减伤上限', ap ? ap.damageReduction.cap : null, bp.damageReduction.cap),
        gray('减伤上限用0–1比例；不代表本套已有或最终减伤'),
        gray('基线包含其它来源与负项；正贡献先单项限额再共享'),
        gray('资格后共享前值不是物品原面板，不能逐物件归因')], 'apotheosis:gem_dust');
      bp.attributes.forEach(function(v, i) {
        var old = ap ? ap.attributes.filter(function(q) { return q.attribute === v.attribute; })[0] : null;
        row(Text.translate(v.translation), [gray(v.attribute),
          gray('额度类型：' + (v.unit === 'relative' ? '基线比例额度（cap已换成属性数值）' : '固定属性数值额度')),
          buildPair('资格后共享前', buildValue(old,'raw'), v.raw),
          buildPair('含其它/负项基线', buildValue(old,'baseline'), v.baseline),
          buildPair('单项cap', buildValue(old,'cap'), v.cap),
          buildPair('视图有效值', buildValue(old,'effective'), v.effective),
          buildPair('当前属性读取', buildValue(old,'actual'), v.actual),
          buildPair('共享前占用', buildValue(old,'beforeShare'), v.beforeShare, '份'),
          buildPair('共享后占用', buildValue(old,'afterShare'), v.afterShare, '份'),
          gray(v.present ? '各行用各自原生属性数值；读时更低值另列，不抬高回填' : '本人未读到此属性，未知不计零贡献'),
          gray('显示全部规则属性，含零值；无cap不做除法')]);
      });
    } else if (section === 'iron') {
      var ai = a ? a.iron : null, bi = b.iron;
      row('固定火球例 · 非当前施法选择', [gray('只读本人的火系诊断；不推测书/卷轴中的真实法术级'),
        buildPair('资格后通用×火系法强', buildValue(ai,'rawPower'), bi.rawPower),
        buildPair('预算有效法强', buildValue(ai,'effectivePower'), bi.effectivePower),
        buildPair('原冷却因子', buildValue(ai,'rawCooldownFactor'), bi.rawCooldownFactor),
        buildPair('预算允许冷却因子', buildValue(ai,'cooldownFactor'), bi.cooldownFactor),
        buildPair('书路径冷却下界', buildValue(ai,'bookCooldownFloorSeconds'), bi.bookCooldownFloorSeconds, '秒'),
        gray('下界不是实际剩余冷却；更严原生/事件与剑/卷轴另判'), gray('不计算每击伤害、DPS或自动最佳装')], 'minecraft:fire_charge');
      row('Iron · 一份空间的取舍', [
        buildPair('法强共享前', buildValue(ai,'powerSpaceBefore'), bi.powerSpaceBefore, '份'),
        buildPair('冷却共享前', buildValue(ai,'cooldownSpaceBefore'), bi.cooldownSpaceBefore, '份'),
        buildPair('压缩除数', buildValue(ai,'share'), bi.share),
        buildPair('法强共享后', buildValue(ai,'powerSpaceAfter'), bi.powerSpaceAfter, '份'),
        buildPair('冷却共享后', buildValue(ai,'cooldownSpaceAfter'), bi.cooldownSpaceAfter, '份'),
        gray('负法强/更慢冷却保留；继续堆满额项可能挤占另一项')]);
      row('火球 · 当前资格与成本边界', [
        buildPair('本阶有效级上限', a ? a.fireball.effectiveLevelMax : null, b.fireball.effectiveLevelMax),
        gray(b.fireball.effectiveLevelMax > 0 ? '已有文明资格，仍需原生学习/资源与实际等级' : '需第四阶启灵；不是本次实际法术级'),
        gray('降有效级仍按原书/卷轴支付费用；不读取事件增级'),
        gray('焰术四阶/下界合金法师七阶基础防护及正法强资格；容量/附魔另判')]);
    } else if (section === 'ars') {
      row('魔艺 · 四个已识别效果', [buildPair('当前魔艺法伤属性', a ? a.ars.currentSpellDamage : null, b.ars.currentSpellDamage),
        buildPair('本阶正项预算倍率', a ? a.ars.positiveMultiplierMax : null, b.ars.positiveMultiplierMax),
        gray('精确伤害、治疗、寒流、爆炎单例（Harm/Heal/ColdSnap/Flare）'),
        gray(b.ars.healAvailable ? '治疗/亡灵反转具备文明资格，仍须原生条件' : '治疗/亡灵反转需二阶'),
        gray('只含在线同对象PlayerCaster的已识别消费；不代认机器归属'),
        gray('本次净增幅/负项/随机/拟值未知，不造本次实际伤害'),
        gray('魔心火直接作用Iron；不自动乘入Ars；魔艺技能自身另计')], 'ars_nouveau:worn_notebook');
      row('防护 · 已识别上限', [buildPair('当前护甲', a ? a.armor : null, b.armor),
        buildPair('当前韧性', a ? a.toughness : null, b.toughness),
        buildPair('狂怒直接增量上限', a ? a.relics.rageGlove.cap : null, b.relics.rageGlove.cap),
        buildPair('帷幕最高有效级', a ? a.protection.effectiveLevelMax : null, b.protection.effectiveLevelMax),
        buildPair('圣坠最长新增授予秒数', a ? a.relics.holyLocket.durationSecondsMax : null, b.relics.holyLocket.durationSecondsMax),
        gray('原生技能生效/击杀/研究另判；现有他源保护不归因'),
        gray('普通附魔、盾、免疫、狂怒实时层及受伤代价未知'),
        gray('毒/自动化/隐藏能力/后续监听及最终承伤未知')], 'minecraft:shield');
    } else if (section === 'equipment') {
      b.equipment.forEach(function(v, i) {
        var old = a ? a.equipment[i] : null;
        row(v.label, [Text.gray(Text.of('A：').append(buildEquipmentName(old))), gray(old ? old.id : '未读'),
          Text.gray(Text.of('B：').append(buildEquipmentName(v))), gray(v.id),
          buildPair('淬炼存储', buildValue(old,'quenchStored'), v.quenchStored),
          buildPair('当前有效淬炼', buildValue(old,'quenchEffective'), v.quenchEffective),
          gray('无对应淬炼类型显示未知/不适用；不写物品组件'),
          gray('比较主手请持武器/书，用 /guild skills 打开档案'),
          gray('A/B主手为实际持物；其它附魔/饰品效果未知'),
          gray(v.slot === 'MAINHAND' || v.slot === 'OFFHAND' ? '手持槽不作Meka护甲判断' : '本人此甲槽Meka：A ' + (old ? (old.meka ? '有' : '无') : '未读') + ' → B ' + (v.meka ? '有' : '无'))], 'minecraft:anvil');
      });
      row('本人能源吸收层 · 资格', [
        buildPair('本人吸收层比例上限', a ? a.meka.absorptionMax : null, b.meka.absorptionMax),
        buildPair('普通伤害成本下界', a ? a.meka.costFloor : null, b.meka.costFloor, ' J/吸收1点'),
        gray('成本是实际运行配置；更高原生成本仍生效'),
        gray('四甲槽有/无见各件；有装备不等于足电或匹配伤害'),
        gray('各件真实能源未读，模块/匹配类型/实际吸收与续航未知'),
        gray('无安全能量getter，不猜能源或机器所有权；不等于最终总减伤')], 'mekanism:basic_energy_cube');
    } else if (section === 'skills') {
      row('成长 · 有效等级', [buildPair('存储等级', a ? a.storedLevel : null, b.storedLevel),
        buildPair('属性有效等级', a ? a.growthLevel : null, b.growthLevel),
        buildPair('技能收益上限', a ? a.skillLimit : null, b.skillLimit),
        gray('成长与技能变化会影响读数，不能全部归因换装')], 'minecraft:experience_bottle');
      b.skills.forEach(function(v, i) {
        var old = a ? a.skills[i] : null, lines = [buildPair('存储级', buildValue(old,'stored'), v.stored), buildPair('有效级', buildValue(old,'effective'), v.effective)];
        v.bonuses.forEach(function(bonus, j) {
          var before = old ? old.bonuses[j] : null, scale = bonus.pct ? 100 : 1;
          lines.push(buildPair(bonus.label, before ? before.value * scale : null, bonus.value * scale, bonus.pct ? '%' : ''));
        });
        row(v.name, lines);
      });
    } else if (section === 'hearth') {
      b.hearth.forEach(function(v, i) {
        var old = a ? a.hearth[i] : null, lines = [buildPair('存储级', buildValue(old,'stored'), v.stored), buildPair('有效级', buildValue(old,'effective'), v.effective),
          buildPair(v.label, old ? old.value * 100 : null, v.value * 100, '%'),
          gray('当前投资条件：存储等级至少' + b.hearthInvestLevel + '；已有投资仍按有效级'),
          gray('投资资源与本阶更高有效级另判；本页不投料')];
        v.nodes.forEach(function(n, j) { lines.push(gray(n.label + ' A ' + (old ? (old.nodes[j].active ? '生效' : '未达') : '未读') + ' → B ' + (n.active ? '生效' : '未达'))); });
        if (v.key === 'magic') lines.push(gray('法术强度与固定节点写Iron；不自动成为Ars法伤'));
        row(v.name + ' · 心火', lines, 'kubejs:tinder');
      });
    } else {
      row('上下文 · 不将所有变化归因换装', [gray('阶位：A ' + (a ? a.stageName : '未读') + ' → B ' + b.stageName),
        gray('维度：A ' + (a ? a.context.dimension : '未读') + ' → B ' + b.context.dimension),
        gray('模式：A ' + (a ? a.context.mode : '未读') + ' → B ' + b.context.mode),
        buildPair('存储等级', a ? a.storedLevel : null, b.storedLevel),
        buildPair('属性有效等级', a ? a.growthLevel : null, b.growthLevel),
        gray('技能/心火各自分页列出存储与有效差；药效等级见下'),
        gray('效果剩余时间自然流逝、隐藏状态/环境/目标与后续事件未知'),
        gray('快照不是换装因果证明；未识别效果不填零')], 'minecraft:clock');
      row('药效等级变化', [gray('只列ID/等级，不将自然倒计时当装备变化'),
        gray('已展开：A ' + (a ? a.context.effects.length : '未读') + '项 → B ' + b.context.effects.length + '项'),
        gray('超出64条未展开：A ' + (a ? a.context.effectsOverflow : '未读') + ' → B ' + b.context.effectsOverflow),
        gray(a && !a.context.effectsOverflow && !b.context.effectsOverflow && JSON.stringify(a.context.effects) === JSON.stringify(b.context.effects) ? '已读药效ID/等级无变化；其它动态效果仍未知' : '药效有变化、未全展开或A未读，不能只归因换装')]);
      var effects = b.context.effects.slice();
      if (a) a.context.effects.forEach(function(effect) { if (effects.indexOf(effect) < 0) effects.push(effect); });
      effects.sort().forEach(function(effect) {
        row('药效 · 已读ID/等级', wrap(effect, 26).map(gray).concat([
          gray('A：' + (a ? (a.context.effects.indexOf(effect) >= 0 ? '有此项' : (a.context.effectsOverflow ? '未知（未全展开）' : '无此项')) : '未读')),
          gray('B：' + (b.context.effects.indexOf(effect) >= 0 ? '有此项' : (b.context.effectsOverflow ? '未知（未全展开）' : '无此项')))
        ]));
      });
    }
    var pages = Math.max(1, Math.ceil(rows.length / 7)); page = Math.max(0, Math.min(page, pages - 1));
    rows.slice(page * 7, page * 7 + 7).forEach(function(r, i) {
      put(gui, 1 + i, 2, Item.of(r.icon), Text.gold(Text.of(r.title)), r.lines);
    });
    if (page > 0) action(2, 5, 'minecraft:arrow', '上一页', [], function () { st.buildPage = page - 1; go(gui, st, p, 'build_compare'); });
    if (page + 1 < pages) action(6, 5, 'minecraft:arrow', '下一页', [], function () { st.buildPage = page + 1; go(gui, st, p, 'build_compare'); });
    put(gui, 4, 5, Item.of('minecraft:paper'), gold('第 ' + (page + 1) + ' / ' + pages + ' 页'), [gray(st.buildMessage || '先记录A，再换装读取B'),
      gray('仅服务器当时只读快照；无总战力/DPS，不改旧资产与战力'), gray('过期/跨阶/规则变化将清除A，重登/重生同样须重记')]);
  }
  function profile(gui, st, p) {
    nav(gui, st, p, 'equipment_changes', 7, 5, 'minecraft:paper', '旧装与旧证 · 实际影响', [gray('旧物和经验保留不等于原强度；生命、施法、能耗与全局重签')]);
    var rows = skillsData(p);
    var next = LDLevel.cfg.rewards.filter(r => r.level > LDLevel.level(p))[0];
    if (!next && LDLevel.level(p) < LDLevel.cfg.max_level) next = {level: (Math.floor(LDLevel.level(p) / 10) + 1) * 10, items: LDLevel.cfg.repeat_reward.items};
    var reward = next ? Text.gray(Text.of('下档奖励 ' + next.level + ' 级：')).append(Text.gray(itemsText(next.items))) : gray('等级奖励已全部解锁');
    put(gui, 4, 1, head(nameOf(p)), gold(nameOf(p)), profileLines(p, rows).concat(LDLevel.parts(p).map(s =>
      gray(s.name + ' ' + s.got + (s.max === null ? '（每周前' + LDLevel.cfg.weekly_cap + '全额，之后20%）' : '/' + s.max) + ' · ' + s.how)), [reward, gray(footprints(p))]));
    nav(gui, st, p, 'build_compare', 0, 3, 'minecraft:book', '当前有效战力 · 配装对照', [
      gray('记录本人A → 关闭菜单自行换B → 重开读取并比较'),
      gray('主手对照：持武器/书，用 /guild skills 打开档案'),
      gray('全部已识别神化属性、法强/冷却、强化与能源资格'),
      gray('当前读数与预算各自显示；未知效果不计总分'),
      gray('只读不改旧装、等级、资产或战力；真实承伤仍未知')]);
    [['HEAD', '头盔'], ['CHEST', '胸甲'], ['LEGS', '护腿'], ['FEET', '靴子']].forEach(function (a, i) {
      safe('装备 ' + a[0], function () {
        var s = p.getItemBySlot(ES[a[0]]);
        if (s.isEmpty()) put(gui, 1 + i, 3, Item.of('minecraft:light_gray_stained_glass_pane'), gray('没穿' + a[1]), []);
        else put(gui, 1 + i, 3, s, null, gearLines(p, s));
      });
    });
    nav(gui, st, p, 'promotion', 7, 1, 'minecraft:nether_star', '文明晋升',
      [gray('查看本人研究、猎场试炼、等级和材料金币缺口'), gray('确认后按本次条件交付')]);
    var ws = [];
    for (var i = 0; i < 9 && ws.length < 3; i++) {
      var s = p.getInventory().getItem(i);
      if (!s.isEmpty() && Ingredient.of(quench.weapon_tag).test(s)) ws.push(s);
    }
    if (!ws.length) put(gui, 6, 3, Item.of('minecraft:light_gray_stained_glass_pane'), gray('快捷栏里没有武器'), []);
    ws.forEach(function (s, i) { put(gui, 5 + i, 3, s, null, gearLines(p, s)); });
    put(gui, 4, 4, Item.of('minecraft:smithing_table'), gold('怎么强化'),
      [gray('主手拿装备、副手拿淬炼料'), gray('蹲下右键锻造台'), gray('材料和每次手续费见上方装备'), gray('失败可能掉级、扣耐久，不会碎')]);
    nav(gui, st, p, 'handbook_gems', 1, 4, 'apotheosis:gem_dust', '神化强化 · 操作与材料', [gray('查看重铸、镶嵌、宝石切割与本阶收益')]);
    nav(gui, st, p, 'handbook_equipment', 4, 5, 'minecraft:diamond_chestplate', '装备与工坊 · 选一条制作路线', [gray('战士、魔艺护甲、铁魔法法袍、生产工具与材料加工')]);
    stageActions(gui, st, p, 2);
  }
  // 新手册只复用现有资格与晋升规则；其他阶仅展示配置，不推断本人资格。
  function civilizationLive(st, p, page, token, menu, menuIdentity) {
    try { return !!st.inventoryRestored && st.page === page && st.civilizationRender === token &&
      ServerMenus.containerId(p) === menu && menuIdentity.matches(p) &&
      buildSame(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p); }
    catch (err) { return false; }
  }
  function civilizationAction(gui, st, p, x, y, icon, title, lines, fn) {
    var page = st.page, token = st.civilizationRender, menu = ServerMenus.containerId(p), object = ServerMenus.capture(p);
    put(gui, x, y, Item.of(icon), typeof title === 'string' ? gold(title) : title, lines.concat([yellow('点击打开')]), function () {
      if (civilizationLive(st, p, page, token, menu, object)) fn();
    });
  }
  function civilization(gui, st, p) {
    var chapters = [
      ['新手与生存','minecraft:compass','next','并行选择成长、收入和冒险'],
      ['文明阶位晋升','minecraft:nether_star','civilization_stage','查看各阶配置和本人下一阶缺项'],
      ['采矿与收藏','minecraft:iron_pickaxe','collections','采集进度与自选上交'],
      ['农业与料理','minecraft:wheat','living_expedition','食物、养殖与生产路线'],
      ['机械动力','create:water_wheel','handbook_tech','现有机械及研究路线'],
      ['工业与能源','mekanism:enrichment_chamber','handbook_tech','查看本阶设备路线'],
      ['魔法与仪式','ars_nouveau:worn_notebook','handbook_magic','查看魔源和仪式路线'],
      ['猎场与装备','minecraft:iron_sword','handbook_trial','本人试炼和装备入口'],
      ['首领与讨伐','minecraft:wither_skeleton_skull','bosses','查看首领名录与战绩'],
      ['特殊维度','minecraft:ender_pearl','services','查看各维度路线与前置要求'],
      ['建筑与城镇','minecraft:bricks','social','领地认领与伙伴管理'],
      ['综合等级与技能','minecraft:experience_bottle','skills','查看各项技能等级与涨经验方式']
    ];
    chapters.forEach(function (c, i) {
      civilizationAction(gui, st, p, 1 + (i % 4) * 2, 1 + Math.floor(i / 4), c[1], (i + 1) + '. ' + c[0],
        [gray(c[3])], function () { go(gui, st, p, c[2]); });
    });
    civilizationAction(gui, st, p, 2, 4, 'minecraft:amethyst_shard', '神化强化', [gray('宝石、重铸与强化路线')], function () { go(gui, st, p, 'handbook_gems'); });
    civilizationAction(gui, st, p, 6, 4, 'minecraft:diamond_chestplate', '装备与工坊', [gray('各阶装备与材料来源')], function () { go(gui, st, p, 'handbook_equipment'); });
    civilizationAction(gui, st, p, 8, 4, 'minecraft:experience_bottle', '综合等级与成就', [gray('个人档案与成长记录')], function () { go(gui, st, p, 'profile'); });
    civilizationAction(gui, st, p, 4, 4, 'minecraft:nether_star', '前往文明晋升', [gray('各章可随时查阅；仅作路线指引'),
      gray('点击直接打开晋升页查看当前要求')], function () { go(gui, st, p, 'promotion'); });
  }
  function civilizationStage(gui, st, p) {
    var current = LDLevel.stage(p), selected = Number(st.civilizationStage || current + 1);
    selected = Math.max(1, Math.min(LDLevel.cfg.stages.length - 1, selected)); st.civilizationStage = selected;
    var rule = LDLevel.cfg.civilization.promotions[String(selected)];
    for (var i = 1; i < LDLevel.cfg.stages.length; i++) (function (n) {
      civilizationAction(gui, st, p, n - 1, 1, 'minecraft:paper', (n === selected ? '当前查看 · ' : '') + LDLevel.cfg.stage_names[n],
        [gray('需要等级 Lv' + LDLevel.cfg.stages[n]), gray(n === current + 1 ? '你的下一阶目标' : '点击浏览本阶要求')],
        function () { st.civilizationStage = n; go(gui, st, p, 'civilization_stage'); });
    })(i);
    if (!rule) {
      put(gui, 4, 2, Item.of('minecraft:barrier'), gold('此阶暂未开放'), [gray('请先关注当前已开放的阶段')]);
      civilizationAction(gui, st, p, 1, 4, 'minecraft:book', '本人研究', [], function () { go(gui, st, p, 'handbook_research'); });
      civilizationAction(gui, st, p, 3, 4, 'minecraft:iron_sword', '本人试炼', [], function () { go(gui, st, p, 'handbook_trial'); });
      civilizationAction(gui, st, p, 5, 4, 'minecraft:experience_bottle', '本人技能', [], function () { go(gui, st, p, 'skills'); });
      civilizationAction(gui, st, p, 7, 4, 'minecraft:nether_star', '前往晋升', [], function () { go(gui, st, p, 'promotion'); });
      return;
    }
    var own = selected === current + 1, state = own ? safe('手册晋升进度', function () { return XHPromotion.progress(p); }, null) : null;
    var lines = [gray('你当前在：' + LDLevel.cfg.stage_names[current] + ' · 综合 Lv' + LDLevel.level(p)),
      gray('目标要求 Lv' + rule.level + ' · ' + (rule.enabled ? '已开放' : '暂未开放'))];
    if (current + 1 >= LDLevel.cfg.stages.length) lines.push(gray('已达当前最高阶'));
    if (state && state.rule) {
      lines.push(gray('综合等级：' + (state.level >= rule.level ? '已达到' : '还差 ' + (rule.level - state.level) + ' 级')));
      lines.push(gray('个人研究：' + (state.research ? '已完成' : '未完成') + ' · 试炼：' + (state.trial ? '已完成' : '未完成')));
      lines.push(gray('背包铜币：' + state.balance + '/' + rule.coins + ' 铜 · 还差 ' + Math.max(0, rule.coins - state.balance)));
      lines.push(gray(state.ready ? '所有条件已齐，可前往晋升页确认办理' : '还差：' + (state.missing.join('；') || '请查看下方材料')));
    } else lines.push(gray(own ? '进度读取中，请稍后再看' : '此处只显示你下一阶的个人进度'));
    put(gui, 4, 2, Item.of('minecraft:nether_star'), gold('当前进度与目标'), lines);
    (rule.items || []).slice(0, 7).forEach(function (row, i) {
      var actual = state && state.items.filter(function (v) { return String(v.id) === String(row.id); })[0];
      civilizationAction(gui, st, p, 1 + i, 3, row.id, itemName(row.id),
        [gray(actual ? '已有 ' + actual.count + '/' + actual.required + ' · 还差 ' + actual.missing : '需要 ' + row.count + ' 个'),
         gray(handbookCfg.sources[String(row.id)] ? '点击查看获取方式' : '暂无来源说明')],
        function () { st.civilizationSource = String(row.id); go(gui, st, p, 'civilization_source'); });
    });
    civilizationAction(gui, st, p, 1, 4, 'minecraft:book', '本人研究', [gray('查看研究要求与制作指引')], function () { go(gui, st, p, 'handbook_research'); });
    civilizationAction(gui, st, p, 3, 4, 'minecraft:iron_sword', '本人试炼', [gray('查看试炼要求与进度')], function () { go(gui, st, p, 'handbook_trial'); });
    civilizationAction(gui, st, p, 5, 4, 'minecraft:experience_bottle', '本人技能', [gray('查看各项技能等级')], function () { go(gui, st, p, 'skills'); });
    civilizationAction(gui, st, p, 7, 4, 'minecraft:nether_star', '前往晋升', [gray('前往晋升页确认交付办理')], function () { go(gui, st, p, 'promotion'); });
  }
  function civilizationSource(gui, st, p) {
    var id = String(st.civilizationSource || ''), src = handbookCfg.sources[id];
    if (!src) { put(gui, 4, 2, Item.of('minecraft:paper'), gold('暂无来源说明'), [gray('可在 JEI 中搜索该物品查看合成配方')]); return; }
    put(gui, 4, 2, Item.of(id), gold(src.title), src.lines.map(gray));
    if (src.page && PAGES[src.page]) civilizationAction(gui, st, p, 4, 4, 'minecraft:compass', '打开原路线入口', [gray('继续查看，不自动交易')], function () { go(gui, st, p, src.page); });
    else put(gui, 4, 4, Item.of('minecraft:paper'), gold('执行入口未登记'), [gray('返回阶位页可进入原晋升、研究或试炼')]);
  }
  function promotion(gui, st, p) {
    var state = XHPromotion.progress(p), rule = state.rule;
    if (!rule) {
      put(gui, 4, 2, Item.of('minecraft:nether_star'), green('本阶内容已开放'),
        levelData(p).lines.map(gray));
      stageActions(gui, st, p, 3);
      return;
    }
    var lines = [gray('等级 Lv' + state.level + ' / Lv' + rule.level),
      state.research ? green('本人研究已完成') : yellow(state.target === 1 ? '本人研究尚未完成，水轮动力与基础灌注任选一路' : state.target === 2 ? '本人研究尚未完成，请亲手制造二阶加工设备' : state.target === 3 ? '本人研究尚未完成，请亲手制造搅拌器与鼓风机' : state.target === 9 ? '本人研究尚未完成，请亲手制造末影箱和书架' : state.target === 8 ? '本人研究尚未完成，化工两机或本人原料新制施法弓任选' : state.target === 7 ? '本人研究尚未完成，工业两机或原料制造坩埚+卷轴台任选' : state.target === 6 ? '本人研究尚未完成，AE两设备或本人原料制造基础法术炮塔任选' : state.target === 5 ? '本人研究尚未完成，工业两机或附魔装置与仪式火盆任选一路' : '本人研究尚未完成，请亲手制造农艺魔源链接器与魔源罐'),
      state.trial ? green('本人试炼已完成') : yellow('本人试炼尚未完成'),
      gray('交付 ' + rule.coins + ' 铜 · 主背包 ' + state.balance + ' 铜')];
    state.items.forEach(row => lines.push(Text.gray(Text.of('材料 ').append(itemName(row.id))
      .append(Text.of(' ' + row.count + '/' + row.required + (row.missing ? ' · 还差 ' + row.missing : ' · 已备齐'))))));
    put(gui, 4, 1, Item.of('minecraft:nether_star'), gold('晋升' + LDLevel.cfg.stage_names[state.target]), lines);
    put(gui, 2, 3, Item.of('minecraft:lime_dye'), state.ready ? green('确认材料金币交付并晋升') : gray('条件尚未齐备'),
      state.missing.length ? state.missing.map(yellow) : [yellow(state.target === 8 ? '交付钱料并晋升；装备防护与飞行仍按原生，整体强度未验' : '交付上列材料和硬币，完成后立即获得本阶使用权')],
      state.ready ? function () {
        var offered = st.promotionQuote;
        act(gui, st, p, function () {
          if (!offered) throw Error('请重新打开晋升页确认条件');
          return LDShop.transact(p.server, p, 'promotion', offered.id);
        });
      } : null);
    put(gui, 6, 3, Item.of('minecraft:book'), gold('本人研究与留料'), XHResearch.lines(p).map(gray));
    nav(gui, st, p, 'handbook_research', 1, 2, 'minecraft:book', state.target === 1 ? '两路本人研究' : state.target === 2 ? '二阶设备研究' : state.target === 3 ? '三阶加工研究' : state.target === 9 ? '九阶传承制造研究' : state.target === 8 ? '八阶化工/施法弓制造研究' : state.target === 7 ? '七阶工业/墨水卷轴制造研究' : state.target === 6 ? '六阶AE2/魔法制造研究' : state.target === 5 ? '五阶工业/魔法制造研究' : '四阶魔源设备制造研究', [gray('查看本人进度与材料来源')]);
    nav(gui, st, p, 'handbook_trial', 3, 2, 'minecraft:iron_sword', state.target >= 8 ? '末地龙本人试炼' : state.target === 7 ? '末地步行试炼' : state.target === 6 ? '暮色步行试炼' : '猎场试炼', [gray('查看本人试炼进度')]);
    nav(gui, st, p, 'handbook_materials', 5, 2, 'minecraft:iron_ingot', '材料来路', [gray('点击每种材料查看取得方式')]);
    nav(gui, st, p, 'orders', 7, 2, 'lightmanscurrency:coin_copper', '赚取费用', [gray('主背包还差 ' + Math.max(0, rule.coins - state.balance) + ' 铜')]);
    st.promotionQuote = XHPromotion.quote(p);
    statusItem(gui, p);
  }
  function next(gui, st, p) {
    var rows = safe('下一步', function () { return nextSteps(p); }, []);
    console.info('[ldtel] next ' + nameOf(p) + ' ' + rows.map(function (r) { return r.id; }).join(','));
    rows.slice(0, 6).forEach(function (r, i) {
      nav(gui, st, p, r.page, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, r.icon, r.title, (r.lines || []).slice(0, 3));
    });
    nav(gui, st, p, 'travel', 4, 4, 'minecraft:compass', '回家与死亡找回', [gray('出发前保存自己的家或远行点'), gray('查看死亡历史与遗体位置，先确认沿途安全')]);
  }
  function handbookResearch(gui, st, p) {
    var state = XHPromotion.progress(p), first = state.current === 0;
    put(gui, 4, 1, Item.of('minecraft:book'), gold(first ? '本人研究 · 两路任选' : state.current === 1 ? '本人研究 · 二阶设备制造' : state.current === 2 ? '本人研究 · 三阶加工设备' : state.current === 3 ? '本人研究 · 四阶魔源设备制造' : state.current === 4 ? '本人研究 · 五阶工业/魔法任选' : state.current === 5 ? '本人研究 · 六阶AE2/魔法任选' : state.current === 6 ? '本人研究 · 七阶工业/墨水卷轴任选' : state.current === 7 ? '本人研究 · 八阶化工/施法弓任选' : '本人研究记录'), XHResearch.lines(p).map(gray));
    nav(gui, st, p, 'handbook_tech', 2, 2, first ? 'create:water_wheel' : 'create:mechanical_press', first ? '科技 · 水轮动力' : state.current === 1 ? '压机与磨石 · 本人制造' : state.current === 2 ? '搅拌器与鼓风机 · 本人制造' : state.current === 6 ? '高级设备 · 本人制造' : state.current >= 7 ? '化境 · 通量与储能' : state.current === 5 ? '存储设备 · 本人制造' : state.current === 4 ? '工业设备 · 本人制造' : '魔源设备 · 本人制造',
      [gray(first ? '本人制作合金、传动杆，放置水轮并通水检查' : state.current === 1 ? '在二阶本人亲手合成两台设备；购买成品不记研究' : state.current === 2 ? '在三阶亲手合成搅拌器与鼓风机；购买不计' : state.current === 6 ? '七阶亲手制造净化室和合成单元；不证明运行' : state.current >= 7 ? '通量网络与储能路线；实际运行待验证' : state.current === 5 ? '六阶亲手制造驱动器与终端；不证明联网或运行' : state.current === 4 ? '五阶亲手制造灌注机与富集室；不证明运行' : '四阶亲手制造链接器与魔源罐；不证明运行')]);
    nav(gui, st, p, state.current === 7 ? 'handbook_magic_bow' : state.current === 6 ? 'handbook_magic_ink' : state.current === 5 ? 'handbook_magic_growth' : 'handbook_magic', 6, 2, state.current === 7 ? 'ars_nouveau:spell_bow' : state.current === 6 ? 'irons_spellbooks:alchemist_cauldron' : state.current === 5 ? 'ars_nouveau:basic_spell_turret' : 'ars_nouveau:imbuement_chamber', first ? '魔法 · 基础灌注' : state.current === 7 ? '施法弓 · 本人原料制造与备战' : state.current === 6 ? '墨水与卷轴 · 本人工坊制造' : state.current === 5 ? '炮塔制造 · 定点收获工坊' : state.current === 4 ? '魔法设备 · 本人制造' : '魔法 · 辅助生产',
      [gray(first ? '本人放置灌注室并完成一次灌注，可替代科技研究' : state.current === 7 ? '工作台原料新制施法弓可替代化工；点击看铭刻、弹药、机动与合法龙战准备' : state.current === 6 ? '本人原料工作台造坩埚+卷轴台可替代工业研究；点击看原生炼墨、撰写与铭刻' : state.current === 5 ? '本人原料制造基础法术炮塔可替代AE研究；点击看原生供源、收获和后续升级' : state.current === 4 ? '本人工作台合成附魔装置与仪式火盆，可替代工业制造研究' : '魔源宝石继续留作晋升，法术辅助收获与探索')]);
    nav(gui, st, p, 'handbook_materials', 4, 4, 'minecraft:iron_ingot', '晋升留料', [gray('核对当前晋升的交付材料与加工投入')]);
  }
  function handbookRoutes(gui, st, p, kind) {
    var current = Math.min(kind === 'technology' || kind === 'adventure' ? 7 : 9, Number(LDLevel.stage(p)));
    var routes = ((handbookCfg.routes || {})[kind] || []).filter(function (r) { return Number(r.stage) === current; });
    // AC1：八阶沿用页新增第五条路线，五格完整显示，保留原有高塔与迷阵入口。
    var slots = routes.length >= 5 ? [0, 2, 4, 6, 8] : routes.length === 4 ? [0, 2, 6, 8] : [1, 4, 7];
    routes.slice(0, slots.length).forEach(function (r, i) {
      var lines = r.lines.map(gray), x = slots[i];
      if (r.page) nav(gui, st, p, r.page, x, 2, r.item, r.title, lines);
      else put(gui, x, 2, Item.of(r.item), gold(r.title), lines);
    });
  }
  function handbookTech(gui, st, p) {
    var current = LDLevel.stage(p);
    put(gui, 8, 3, Item.of('minecraft:stone_bricks'), gold('建筑返工 · 砖材分流'), [
      gray('拆下的石砖或深板岩砖构件先分类；动力机械压力机置于工作盆上方'),
      gray('同族楼梯和半砖任意两件压回该族基础砖1；不同材质不能混合'),
      gray('两半砖回一块；楼梯按切石每件值一块，返工会损失材料'),
      gray('成块后用原版切石机重新选择楼梯、半砖或其他形状'),
      gray('只接收默认组件，改名或带其他组件的构件不会被此配方消耗；不需加热'),
      gray('暮色拆解台可选1件对应楼梯+1级经验→1同族砖；不影响正向配方'),
      gray('拆解沿原生组件处理，名字等可能丢失；旧工作台楼梯也按此新比例回收')]);
    put(gui, 4, 1, Item.of('create:water_wheel'), gold(current > 0 ? '科技 · 本阶生产' : '水轮动力 · 本人研究'),
      (current > 0 ? [LDLevel.cfg.civilization.details[current].technology, '已有水轮继续供动力；JEI查看配方，按住W查看搭法'] : XHResearch.lines(p).slice(0, 2)).map(gray));
    if (current === 0) {
      put(gui, 2, 2, Item.of('create:andesite_alloy'), gold('安山合金与传动杆'), [gray('采安山岩和铁矿；铁锭拆铁粒'), gray('工作台用安山岩与铁粒合金，再合传动杆'), gray('本人亲手制作才计入水轮研究')]);
      put(gui, 6, 2, Item.of('create:water_wheel'), gold('搭建水轮'), [gray('木板和传动杆合成水轮'), gray('本人放置后引水使其转动，再右键检查')]);
    } else {
      handbookRoutes(gui, st, p, 'technology');
      nav(gui, st, p, 'handbook_research', 4, 3, 'minecraft:book', current === 1 ? '查看二阶本人制造研究' : current === 2 ? '查看三阶本人加工研究' : '查看本人研究', XHResearch.lines(p).slice(0, 3).map(gray));
    }
    nav(gui, st, p, 'workshop', 7, 1, 'mekanism:metallurgic_infuser', '共享工坊 · 设备管理', [gray('先看准附近灌注机或富集室，再打开菜单'), gray('登记、队伍共享、查看资格与交接')]);
    put(gui, 1, 3, Item.of('minecraft:paper'), gold('压机离线运行'),
      [gray('旧离线证书需本人上线核定，再正常下线重签'), gray('当前合法合格共有人可维持；无有效资格时压机拒绝运行')]);
    nav(gui, st, p, 'handbook_gems', 0, 2, 'apotheosis:gem_dust', '神化强化 · 操作与材料', [gray('查看重铸、镶嵌、宝石切割与本阶收益')]);
    nav(gui, st, p, 'tools', 1, 4, 'minecraft:crafting_table', '打开随身工具', [gray('工作台和其他工具入口')]);
    nav(gui, st, p, 'handbook_materials', 4, 4, 'minecraft:iron_ingot', '晋升材料与加工', [gray('板材、宝石与骨料的实时缺口')]);
    nav(gui, st, p, 'orders', 7, 4, 'lightmanscurrency:coin_copper', '生产成果换收入', [gray('委托看今日收货；交付前留好晋升与设备用料')]);
    nav(gui, st, p, 'handbook_equipment', 4, 5, 'create:goggles', '装备与工坊 · 把材料做成用品', [gray('板件做工具，战利品做皮革、骨箭和法袍')]);
    nav(gui, st, p, 'shop_sell', 7, 3, 'minecraft:hopper', '余量直接回收', [gray('板材、面粉、墨水和石英按当日报价回收'), gray('回收价格会递减，全服共用市场额度')]);
  }
  function workshop(gui, st, p) {
    var selected = st.workshopSelection, lines = [], view = null, token = st.workshopRender, menu = ServerMenus.containerId(p);
    if (selected) {
      try { view = XHWorkshop.selectedState(p, selected); }
      catch (err) { lines = [failureMessage(err)]; }
    } else lines = [st.workshopError || '未选中设备。', '关掉菜单，看准8格内设备，再用 /ld-workshop open 打开。'];
    if (selected) lines.unshift('坐标：' + selected.x + ', ' + selected.y + ', ' + selected.z + '；维度：' + selected.dimension);
    put(gui, 4, 1, Item.of(selected && selected.kind === 'mekanism:enrichment_chamber' ? 'mekanism:enrichment_chamber' : 'mekanism:metallurgic_infuser'), gold(selected ? '已选择 · ' + (selected.kind === 'mekanism:enrichment_chamber' ? '富集室' : '冶金灌注机') : '先选中设备'), lines.map(gray));
    if (view) {
      var known = view.recordKnown === true, registered = view.registered === true;
      var roleNames = {MANAGER:'管理者', MEMBER:'共享队员', OTHER:'其他玩家'};
      var identity = [];
      if (view.recordKnown === false) identity.push('无可核实放置记录；旧机不可认领');
      else if (known && typeof view.registered === 'boolean' && typeof view.manager === 'string' && view.manager) {
        identity.push(registered ? '已登记' : '待放置者登记');
        identity.push('管理者：' + (view.managerNameSource === 'ONLINE_PROFILE' && view.managerName ? view.managerName : '离线或未知，名称不可核实'));
        identity.push('管理者UUID：' + view.manager);
        identity.push('你的身份：' + (roleNames[view.role] || '不可核实'));
      } else identity.push('登记与管理者状态不可核实');
      put(gui, 1, 1, Item.of('minecraft:name_tag'), gold('设备身份'), identity.map(gray));
      var personal = [];
      if (typeof view.personalAllowed === 'boolean' && typeof view.requiredStage === 'number' && isFinite(view.requiredStage) && view.requiredStage >= 0 && Math.floor(view.requiredStage) === view.requiredStage) {
        personal.push('本人设备资格：' + (view.personalAllowed ? '已达到' : '未达到') + '；要求第' + (view.requiredStage + 1) + '阶');
      } else personal.push('本人资格暂不可核实');
      if (known && typeof view.teamShared === 'boolean' && typeof view.member === 'boolean') {
        personal.push('队伍共享：' + (view.teamShared ? '已绑定队伍' : '关闭'));
        if (view.teamShared) personal.push(view.member ? '你与管理者均属绑定队伍' : '你或管理者不属绑定队伍');
      } else personal.push('队伍共享状态不可核实');
      personal.push('原生安全模式与领地权限仍生效');
      put(gui, 7, 1, Item.of('minecraft:shield'), gold('本人资格与队伍'), personal.map(gray));
      var inv = view.invitation, invitation = [];
      if (inv && typeof inv.present === 'boolean' && typeof inv.acceptAllowed === 'boolean' && typeof inv.reason === 'string' && inv.reason &&
          ((!inv.present && !inv.acceptAllowed && inv.code === 'NONE') || (inv.present && inv.acceptAllowed && inv.code === 'READY') ||
           (inv.present && !inv.acceptAllowed && ['EXPIRED', 'DEVICE_CHANGED', 'FROM_OFFLINE', 'FROM_OTHER_DIMENSION', 'FROM_TOO_FAR', 'NOT_TEAMMATE', 'PERSONAL_REQUIRED'].indexOf(inv.code) >= 0))) {
        invitation.push(inv.reason);
        if (inv.present && typeof inv.remainingSeconds === 'number' && isFinite(inv.remainingSeconds)) invitation.push('剩余约 ' + Math.max(0, inv.remainingSeconds) + ' 秒');
        if (inv.acceptAllowed && inv.code === 'READY') invitation.push('可尝试点击接受；提交时重新核验');
      } else invitation.push('邀请状态暂不可核实');
      put(gui, 1, 4, Item.of('minecraft:paper'), gold('发给你的交接'), invitation.map(gray));
      var prod = view.production, production = [];
      if (prod && prod.supported === true && prod.managed === true && prod.allowed === false && prod.code === 'PROOF_NOT_RECHECKED' && typeof prod.reason === 'string' && prod.reason) {
        production.push(prod.reason);
        production.push('只读状态未复核离线证，不能据此判断停工；实际加工时会现核');
      } else if (prod && prod.supported === true && typeof prod.managed === 'boolean' && typeof prod.allowed === 'boolean' && typeof prod.reason === 'string' && prod.reason &&
          ((prod.managed && prod.allowed && prod.code === 'READY') || (prod.managed && !prod.allowed && ['NO_QUALIFIED_AUTHORITY', 'OFFLINE_CHECK_PENDING', 'POLICY_UNAVAILABLE', 'INVALID_CONTEXT'].indexOf(prod.code) >= 0) || (!prod.managed && prod.allowed && prod.code === 'UNMANAGED'))) {
        production.push(prod.reason);
        if (prod.managed && prod.allowed) production.push('资格可核实；仍须检查供电、红石、配方与输出');
        else if (prod.managed) production.push('恢复管理者或合法共享成员资格后，设备下次检查会再尝试');
        else production.push('此设备不在本次可信登记生产范围；不推定归属');
      } else production.push('生产资格暂不可核实');
      put(gui, 7, 4, Item.of('minecraft:redstone'), gold('生产资格与恢复'), production.map(gray));
    }
    function button(x, y, icon, title, op, desc) {
      put(gui, x, y, Item.of(icon), gold(title), desc.map(gray).concat([yellow('点击执行；会重新核对设备与身份')]), function () {
        if (!workshopContextLive(st, p, 'workshop', token, menu, selected)) return;
        act(gui, st, p, function () { return XHWorkshop.selectedAction(p, selected, op, '').join(' '); });
      });
    }
    button(1, 2, 'minecraft:writable_book', '登记本人新放设备', 'register', ['本人达到设备资格并亲自放置；旧机不可认领']);
    button(3, 2, 'minecraft:lime_dye', '共享给当前队伍', 'share', ['先在队伍页邀请队友；合格成员提供设备资格']);
    button(5, 2, 'minecraft:red_dye', '关闭队伍共享', 'unshare', ['队伍成员由 FTB Teams 管理；失权界面关闭，机内材料保留']);
    button(7, 2, 'minecraft:chest', '接受管理交接', 'accept', ['须收到邀请；双方在线靠近，本人达到设备资格']);
    nav(gui, st, p, 'workshop_handoff', 1, 3, 'minecraft:player_head', '向队员交接管理', [gray('选择在线队员发送60秒邀请'), gray('接收前设备仍由原管理者负责')]);
    nav(gui, st, p, 'players', 4, 3, 'minecraft:white_banner', '邀请或管理队伍', [gray('在线玩家页右键邀请；移除用 FTB Teams')]);
    put(gui, 7, 3, Item.of('minecraft:iron_ingot'), gold('合作做什么'), [gray('队友可供料取产；原生安全与领地规则仍生效'), gray('碳灌铁→钢粉→钢锭；钢与奥术精华做奥术锭'), gray('富集铁矿得铁粉，熔炼成锭；奥术锭可做法力戒指'), gray('本人制造研究不能由队友代签；实际运行待验证')]);
    put(gui, 4, 4, Item.of('minecraft:book'), gold('选设备与取回'), [gray('关闭菜单，看准8格内设备，输入 /ld-workshop open'), gray('失权时请当前合格玩家通过界面取料，或恢复资格与队伍'), gray('旧离线证由本人上线核定并正常下线重签'), gray('原生管线和安全规则仍生效；改变输入可能改变旧进度'), gray('生产及取回实际行为待验证')]);
  }
  function workshopHandoff(gui, st, p) {
    var players = p.server.getPlayerList().getPlayers(), other = [], selected = st.workshopSelection;
    var token = st.workshopRender, menu = ServerMenus.containerId(p);
    for (var i = 0; i < players.size(); i++) if (String(players.get(i).uuid) !== String(p.uuid)) other.push(players.get(i));
    other.sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b)); });
    if (!other.length) put(gui, 4, 2, Item.of('minecraft:paper'), gold('暂无其他在线玩家'), []);
    var pages = Math.max(1, Math.ceil(other.length / 28));
    var page = Math.max(0, Math.min(Number(st.workshopHandoffPage || 0), pages - 1));
    st.workshopHandoffPage = page;
    other.slice(page * 28, (page + 1) * 28).forEach(function (q, i) {
      var xy = grid(i), n = nameOf(q);
      put(gui, xy[0], xy[1], head(n), gold(n), [gray(selected ? '目标设备坐标：' + selected.x + ', ' + selected.y + ', ' + selected.z : '未选中设备'), gray('仅当前共享队员可收到邀请'), yellow('点击发送60秒交接邀请')], function () {
        if (!workshopContextLive(st, p, 'workshop_handoff', token, menu, selected)) return;
        act(gui, st, p, function () { return XHWorkshop.selectedAction(p, selected, 'offer', n).join(' '); });
      });
    });
    function turn(x, title, next) {
      put(gui, x, 5, Item.of('minecraft:arrow'), gold(title), [gray('第 ' + (page + 1) + ' / ' + pages + ' 页')], function () {
        if (!workshopContextLive(st, p, 'workshop_handoff', token, menu, selected)) return;
        st.workshopHandoffPage = next; go(gui, st, p, 'workshop_handoff');
      });
    }
    if (page > 0) turn(2, '上一页', page - 1);
    if (page + 1 < pages) turn(6, '下一页', page + 1);
  }
  function handbookEquipment(gui, st, p) {
    var current = Number(LDLevel.stage(p));
    (handbookCfg.equipment.routes || []).slice(0, 6).forEach(function (r, i) {
      var lines = r.summary.map(gray);
      lines.push(current >= r.stage ? green('本阶建议路线，点击查看原料与步骤') : yellow('建议文明第' + (r.stage + 1) + '阶展开，可先预览备料'));
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(r.item), gold(r.title), lines,
        function () { st.equipmentRoute = r.id; go(gui, st, p, 'handbook_equipment_detail'); });
    });
    nav(gui, st, p, 'handbook_equipment_late', 7, 0, 'twilightforest:fiery_chestplate', '中高阶配装 · 三条路线', [gray('远征战士、法术与能源装备，材料与持续消耗')]);
    nav(gui, st, p, 'tools', 1, 4, 'minecraft:crafting_table', '随身工具', [gray('普通合成用工作台；机器与附魔装置须自己搭建')]);
    nav(gui, st, p, 'gates', 4, 4, 'minecraft:crossbow', '材料与补给 · 混合讨伐', [gray('交叉火线、炼药伏击及原有门的钥匙、风险与奖励')]);
    nav(gui, st, p, 'orders', 7, 4, 'lightmanscurrency:coin_copper', '富余再交委托', [gray('先留装备、晋升和研究用料；委托有轮值与额度')]);
  }
  function handbookEquipmentLate(gui, st, p) {
    var current = Number(LDLevel.stage(p));
    (handbookCfg.equipment.routes || []).slice(6, 9).forEach(function (r, i) {
      var lines = r.summary.map(gray);
      lines.push(current >= r.stage ? green('点击查看原料、制作与取舍') : yellow('建议文明第' + (r.stage + 1) + '阶展开，可先预览备料'));
      put(gui, 1 + i * 3, 2, Item.of(r.item), gold(r.title), lines,
        function () { st.equipmentRoute = r.id; go(gui, st, p, 'handbook_equipment_detail'); });
    });
    nav(gui, st, p, 'handbook_equipment', 4, 4, 'minecraft:diamond_chestplate', '返回基础装备路线', [gray('原有制作与工坊入口保留')]);
    nav(gui, st, p, 'expedition_material_use', 7, 4, 'minecraft:shulker_shell', '远征装载 · 壳材分配', [gray('先选杂物格数、同类堆叠或工业用料')]);
  }
  function handbookEquipmentDetail(gui, st, p) {
    var rows = handbookCfg.equipment.routes || [];
    var r = rows.filter(function (row) { return row.id === st.equipmentRoute; })[0] || rows[0];
    if (!r) return;
    put(gui, 4, 0, Item.of(r.item), gold(r.title), [gray('建议文明第' + (r.stage + 1) + '阶展开；机器、装备与法术仍按各自本人资格及原生条件')]);
    r.steps.slice(0, 6).forEach(function (step, i) {
      var lines = step.lines.map(gray);
      if (r.id === 'late_energy' && i === 5) {
        try {
          var meka = MekaDefenseAccess.view(p);
          if (meka.limited()) {
            lines.push(gray('本人能源吸收层最多 ' + (100 * Number(meka.absorptionMax())).toFixed(0) + '%；不是最终总减伤'));
            lines.push(gray('普通伤害成本下界 ' + String(meka.ordinaryEnergyCostFloor()) + ' J/实际吸收1点伤害；更高原生成本仍生效'));
          } else lines.push(gray('本人能源规则暂不可读；请勿按示例估算实际扣能'));
        } catch (e) { lines.push(gray('本人能源规则暂不可读；请勿按示例估算实际扣能')); }
      }
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item), gold((i + 1) + '. ' + step.title), lines);
    });
    nav(gui, st, p, 'tools', 1, 4, 'minecraft:crafting_table', '打开随身工具', [gray('JEI查配方；机器、附魔装置与机械合成须搭建')]);
    nav(gui, st, p, 'books', 4, 4, 'ars_nouveau:worn_notebook', '原生指南 · 搭法与能力', [gray('法术学习、改衣台、魔源与设备原生要求')]);
    nav(gui, st, p, 'handbook_gems', 7, 4, 'apotheosis:gem_dust', '强化现有装备', [gray('词缀重铸、镶嵌与宝石切割；淬炼回个人页')]);
  }
  function handbookGems(gui, st, p) {
    var current = Number(LDLevel.stage(p));
    var tiers = [
      ['一阶 · 初试切割', '碎裂 → 开裂', '1宝石粉 + 3废金属或1旧布'],
      ['二阶 · 精细打磨', '开裂 → 有瑕', '3宝石粉 + 9废金属、3旧布或1晶片'],
      ['三阶 · 精工成型', '有瑕 → 正常', '5宝石粉 + 27废金属、9旧布或3晶片等']
    ];
    tiers.forEach(function (row, i) {
      put(gui, 1 + i * 3, 1, Item.of('apotheosis:gem_dust'), gold(row[0]),
        [gray(current >= i ? '本阶已开放此级切割' : '晋升至该阶后开放'), gray(row[1]), gray(row[2]), gray('两颗同种同纯度宝石合一；具体配方看JEI')]);
    });
    put(gui, 4, 2, Item.of('apotheosis:gem_dust'), gold('四阶 · 继续切割'),
      [gray(current >= 3 ? '已具备此级切割资格' : '四阶启灵后开放'), gray('NORMAL → FLAWLESS'),
        gray('四阶不允许 FLAWLESS → PERFECT；五阶起仍按原生配方'), gray('两颗同种同纯度宝石；材料与用量看JEI')]);
    put(gui, 1, 3, Item.of('minecraft:anvil'), gold('重铸 · 选择词缀'),
      [gray('重铸台按配方消耗材料与经验，部分配方需符印'), gray('可在原生选项中选择；工作台和材料决定可用配方')]);
    nav(gui, st, p, 'salvage_production', 4, 3, 'minecraft:smithing_table', '拆解与重铸 · 先留装备',
      [gray('查看罕见旧布、符石和重铸成本；点击只查看路线'), gray('拆解按损失整件处理，不承诺镶嵌物或其他组件返还'), gray('镶嵌仍在锻造台把合适宝石装入空孔')]);
    put(gui, 7, 3, Item.of('minecraft:diamond_chestplate'), gold('收益与晋升'),
      [gray('普通词缀和宝石的输出、防护、回复共享本阶空间'), gray('一至十阶已识别普通属性持续共享本阶空间'), gray('品质、孔位和宝石原样保留；旧装生效可能下降，特殊效果另判')]);
  }
  function handbookMagicGrowth(gui, st, p) {
    var route = handbookCfg.magic_growth;
    if (!route) return;
    put(gui, 4, 0, Item.of('ars_nouveau:basic_spell_turret'), gold(route.title),
      [gray('六升七制造记录 · AE2' + (XHResearch.completed(p, 'xh_stage7:research_storage') ? '已完成' : '未完成') +
        ' / 魔法' + (XHResearch.completed(p, 'xh_stage7:research_spell_turret') ? '已完成' : '未完成')), gray('研究只记本人制造；原生运行与持续生产另验')]);
    route.steps.slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item),
        gold((i + 1) + '. ' + step.title), step.lines.map(gray));
    });
    nav(gui, st, p, 'handbook_research', 1, 4, 'minecraft:book', '本人研究进度', [gray('AE2/魔法任选；制造记录与运行分开')]);
    nav(gui, st, p, 'handbook_magic_production', 4, 4, 'ars_nouveau:blank_parchment', '源的后续用途 · 仪式与远征', [gray('查看羊皮纸、一次性卷轴、护甲升级与实际用料')]);
    nav(gui, st, p, 'books', 7, 4, 'ars_nouveau:worn_notebook', '原生搭建与法术笔记', [gray('学习收获、炮塔设置、红石与中转器；不签运行证明')]);
  }
  function handbookMagicInk(gui, st, p) {
    var route = handbookCfg.magic_ink_workshop;
    if (!route) return;
    put(gui, 4, 0, Item.of('irons_spellbooks:alchemist_cauldron'), gold(route.title),
      [gray('七升八制造记录 · 工业' + (XHResearch.completed(p, 'xh_stage8:research_synthesis') ? '已完成' : '未完成') +
        ' / 魔法' + (XHResearch.completed(p, 'xh_stage8:research_ink_workshop') ? '已完成' : '未完成')), gray('只证明本人造工坊；炼墨、撰写、铭刻和实际施法另验')]);
    route.steps.slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item),
        gold((i + 1) + '. ' + step.title), step.lines.map(gray));
    });
    nav(gui, st, p, 'handbook_research', 1, 4, 'minecraft:book', '本人研究与晋升留料', [gray('工业/魔法任选；Lv165、末地步行、1500铜与原材料不变')]);
    nav(gui, st, p, 'handbook_magic_production', 4, 4, 'ars_nouveau:blank_parchment', '原魔源与远征生产', [gray('Ars魔源与Iron墨水/法力各自独立；原路线继续可用')]);
    nav(gui, st, p, 'books', 7, 4, 'irons_spellbooks:common_ink', '原生笔记与JEI', [gray('查看当前墨水、触媒、卷轴台、抄写台与法术候选')]);
  }
  function handbookMagicBow(gui, st, p) {
    var route = handbookCfg.magic_bow_preparation;
    if (!route) return;
    put(gui, 4, 0, Item.of('ars_nouveau:spell_bow'), gold(route.title),
      [gray('八升九研究 · 化工' + (XHResearch.completed(p, 'xh_stage9:research_chemical_equipment') ? '已完成' : '未完成') +
        ' / 施法弓' + (XHResearch.completed(p, 'xh_stage9:research_enchanter_bow') ? '已完成' : '未完成')),
        gray('本人原料工作台新制才计；持有旧弓须重新备料，装置升级旧弓不补本研究')]);
    route.steps.slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item),
        gold((i + 1) + '. ' + step.title), step.lines.map(gray));
    });
    nav(gui, st, p, 'handbook_research', 1, 4, 'minecraft:book', '本人研究与晋升留料', [gray('化工/魔法任选；Lv200、龙证、2000铜及原材料另须满足')]);
    nav(gui, st, p, 'books', 4, 4, 'ars_nouveau:worn_notebook', '原生铭刻与机动指南', [gray('查施法弓、抄写台、浸魔精华与跳跃戒指的当前配方')]);
    nav(gui, st, p, 'handbook_trial', 7, 4, 'minecraft:bow', '合法手段参与龙战', [gray('法术弓箭不承诺计龙证；看原版弓弩、近战及指定Ars书路径')]);
  }
  function handbookMagicProduction(gui, st, p) {
    var route = handbookCfg.magic_production;
    if (!route) return;
    put(gui, 4, 0, Item.of('ars_nouveau:enchanting_apparatus'), gold(route.title),
      [gray('六至八阶可选路线；已有材料可提前准备，不新增本人资格或晋升门')]);
    route.steps.slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item),
        gold((i + 1) + '. ' + step.title), step.lines.map(gray));
    });
    nav(gui, st, p, 'books', 2, 4, 'ars_nouveau:worn_notebook', '魔艺笔记 · 搭法与仪式', [gray('查看附魔装置、魔源、仪式炉和护甲升级的原生操作')]);
    nav(gui, st, p, 'handbook_magic_farm', 4, 4, 'farmersdelight:organic_compost', '稻草育土 · 魔法农园', [gray('稻米进厨房，稻草选建筑或源制堆肥')]);
    nav(gui, st, p, 'travel', 6, 4, 'minecraft:ender_pearl', '远征出发', [gray('羊皮纸制成一次性同维度卷轴；跨维度另备交通与口粮')]);
  }
  function handbookMagicFarm(gui, st, p) {
    var route = handbookCfg.magic_farm_compost;
    if (!route) return;
    put(gui, 4, 0, Item.of('farmersdelight:organic_compost'), gold(route.title),
      [gray('农场、魔源与厨房共同备货；不新增晋升或本人研究资格')]);
    route.steps.slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item),
        gold((i + 1) + '. ' + step.title), step.lines.map(gray));
    });
    nav(gui, st, p, 'handbook_magic_production', 4, 4, 'ars_nouveau:source_jar', '返回魔源工坊', [gray('查看原生收获、供源与其他魔源用途')]);
    nav(gui, st, p, 'cuisine_routes', 7, 4, 'farmersdelight:cooking_pot', '厨房生产', [gray('农产进入既有料理路线')]);
  }
  // ER1：原生整合说明。仅本菜单临时选页，不计任务进度、库存或资产。
  function expeditionDecisions(gui, st, p) {
    var data = handbookCfg.expedition_decisions;
    if (!data) return;
    data.routes.slice(0, 3).forEach(function (route, i) {
      put(gui, 1 + i * 3, 2, Item.of(route.item), gold(route.title), route.summary.map(gray), function () {
        st.expeditionRoute = route.id; go(gui, st, p, 'expedition_decision');
      });
    });
    put(gui, 4, 3, Item.of('minecraft:book'), gold(data.title), data.lines.map(gray));
    nav(gui, st, p, 'expedition_preparation', 2, 4, 'minecraft:bundle', '本人补给整备', [gray('沿原清单自选携带量；本页的用途目标不会改整备选择')]);
    nav(gui, st, p, 'equipment_changes', 6, 4, 'minecraft:paper', '当前强度与旧证', [gray('先看旧装、原施法费用和全局离线证影响')]);
  }
  function expeditionDecision(gui, st, p) {
    var data = handbookCfg.expedition_decisions;
    var route = data && data.routes.filter(function (r) { return r.id === st.expeditionRoute; })[0];
    if (!route) { go(gui, st, p, 'expedition_decisions'); return; }
    productionCards(gui, route.steps);
    put(gui, 4, 0, Item.of(route.item), gold(route.title), [gray('展示材料分流；不计完成，不搬物、不发奖')]);
    nav(gui, st, p, route.source_page, 1, 4, route.item, route.source_label, [gray('确认来源、门珠或交通报价后自行行动')]);
    nav(gui, st, p, 'expedition_preparation', 4, 4, 'minecraft:bundle', '按原目标整备', [gray('自行匹配原猎场V/迷阵/重枪清单；用途页不会自动代选')]);
    nav(gui, st, p, route.use_page, 7, 4, 'minecraft:crafting_table', route.use_label, [gray('原生设备真生产；保留物品组件，不自动回收')]);
  }
  function equipmentChanges(gui, st, p) {
    var data = handbookCfg.equipment_changes;
    if (!data) return;
    productionCards(gui, data.steps);
    nav(gui, st, p, 'build_compare', 2, 4, 'minecraft:armor_stand', '本人A/B配装对照', [gray('原只读功能；实际战斗、隐藏效果与续航仍未知')]);
    nav(gui, st, p, 'workshop', 6, 4, 'mekanism:metallurgic_infuser', '原工坊资格', [gray('查看原受管设备与当前授权，不改证书或权限')]);
  }
  function expeditionConsumables(gui, st, p) {
    var route = handbookCfg.expedition_consumables;
    if (!route) return;
    productionCards(gui, route.steps);
    nav(gui, st, p, 'living_expedition', 1, 4, 'minecraft:wheat', '农园、蜂场与口粮', [gray('先留日常与成长材料；本页不采购、扣料或发奖')]);
    nav(gui, st, p, 'handbook_magic_ink', 4, 4, 'irons_spellbooks:alchemist_cauldron', '原坩埚工坊', [gray('墨水与灵药分流；仍需原生设备、原料与资格')]);
    nav(gui, st, p, 'expedition_preparation', 7, 4, 'minecraft:bundle', '本次目标与整备', [gray('麦酒与灵药按需选，不是出征必备；携带量由你决定')]);
  }
  function expeditionUtilityChoices(gui, st, p) {
    var route = handbookCfg.expedition_utility_choices;
    if (!route) return;
    productionCards(gui, route.steps);
    nav(gui, st, p, 'handbook_hunting', 2, 4, 'minecraft:slime_ball', '采集带与行程', [gray('未用箱和自然掉落均不保证每趟取得')]);
    nav(gui, st, p, 'expedition_material_use', 6, 4, 'minecraft:shulker_shell', '背包堆叠与装载', [gray('与拾取模块竞争升级槽；按本人背包选择')]);
  }
  function expeditionMaterialUse(gui, st, p) {
    var route = handbookCfg.expedition_material_use;
    if (!route) return;
    route.steps.slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item), gold(step.title), step.lines.map(gray));
    });
    nav(gui, st, p, 'handbook_hunting', 1, 4, 'ae2:certus_quartz_crystal', '猎场 V · 晶材与奥术料', [gray('原有双线遗迹与制造用途；不新增壳掉落')]);
    nav(gui, st, p, 'handbook_magic_production', 4, 4, 'ars_nouveau:blank_parchment', '补好卷轴再远征', [gray('羊皮纸、产源与原生一次性同维度卷轴')]);
    nav(gui, st, p, 'travel', 7, 4, 'minecraft:ender_pearl', '交通与返程', [gray('末地沿原生交通；提前留好返程与防坠准备')]);
  }
  TITLES.cooperative_field_survey = '双人实地勘察';
  function cooperativeFieldSurvey(gui, st, p) {
    var token=st.fieldAtlasRender, menu=ServerMenus.containerId(p), menuObject=ServerMenus.capture(p), coop=XHCooperativeSurvey;
    var invitation=coop.invitationToken(p), session=coop.sessionToken(p), inviteState=coop.inviteState(p);
    function live() { return coop === XHCooperativeSurvey && coop.invitationToken(p) === invitation && coop.sessionToken(p) === session && coop.inviteState(p) === inviteState && st.page === 'cooperative_field_survey' && st.fieldAtlasRender === token && ServerMenus.containerId(p) === menu && menuObject.matches(p); }
    put(gui, 1, 1, Item.of('minecraft:filled_map'), gold('邀请附近同伴'),
      [gray('双方各自有猎场V资格，相距6格内；邀请有效60秒'), gray('场地须已加载、无领地与附近第三人；不保证识别全部建筑')],
      function () { if (!live()) return; p.closeMenu(); coop.invite(p); });
    put(gui, 3, 1, Item.of('minecraft:map'), gold('主动接受邀请'),
      [gray('轮流守点观察、前往西东两侧采样，再共同会合'), gray('离线、死亡、失去资格、离场或超时结束；不发奖励')],
      function () { if (!live()) return; p.closeMenu(); coop.accept(p,invitation); });
    put(gui, 5, 1, Item.of('minecraft:clock'), gold('确认本次行动'),
      [gray('观察者守点3秒后确认；采样者到目标确认'), gray('两轮完成后双方在起点各自确认会合')],
      function () { if (!live()) return; p.closeMenu(); coop.act(p,session); });
    put(gui, 7, 1, Item.of('minecraft:compass'), gold('查看本场进度'),
      [gray('查看当前角色、目标及剩余时间')],
      function () { if (!live()) return; p.closeMenu(); coop.status(p,session); });
    put(gui, 2, 3, Item.of('minecraft:writable_book'), gold('出版本人合作纪行'),
      [gray('主手单本默认组件书与笔原位替换；不公开姓名与坐标'), gray('两人记录分别保存，异常可能只有一方成功')],
      function () { if (!live()) return; coop.publish(p,live); });
    put(gui, 6, 3, Item.of('minecraft:barrier'), gold('退出双人勘察'),
      [gray('任一方退出立即结束，不发放纪行')],
      function () { if (!live()) return; p.closeMenu(); coop.stop(p,session,inviteState); });
  }
  function handbookHunting(gui, st, p) {
    var surveyMenu=ServerMenus.containerId(p), surveyMenuObject=ServerMenus.capture(p), surveyRender=st.fieldAtlasRender;
    function surveyLive() { return st.page === 'handbook_hunting' && st.fieldAtlasRender === surveyRender &&
      ServerMenus.containerId(p) === surveyMenu && surveyMenuObject.matches(p); }
    nav(gui, st, p, 'expedition_consumables', 7, 5, 'irons_spellbooks:fire_ale', '远征消耗品生产', [gray('热缸短时麦酒与坩埚恢复；材料、负面与留料成本')]);
    nav(gui, st, p, 'expedition_preparation', 4, 5, 'minecraft:bundle', '本次目标与本人整备', [gray('自选补给量，关闭菜单后刷新携带缺口')]);
    nav(gui, st, p, 'cooperative_field_survey', 2, 5, 'minecraft:filled_map', '双人实地勘察', [gray('自愿分工、交换角色、会合与本人纪行')]);
    var route = handbookCfg.hunting_exploration;
    if (!route) return;
    route.steps.slice(0, 8).forEach(function (step, i) {
      put(gui, 1 + (i % 4) * 2, 1 + Math.floor(i / 4) * 2, Item.of(step.item), gold(step.title), step.lines.map(gray));
    });
    put(gui, 0, 4, Item.of('minecraft:spyglass'), gold('在此开始勘察练习'),
      [gray('V采集带开阔地：蟹与狗头人；100秒内走到东西两侧并击败它们'), gray('追逃跑的狗头人或先应付扑跳蟹：远射与近战各有取舍'), gray('场地/领地/附近玩家检查通过才开始；本场敌人无掉落或经验'), gray('周边自然掉落保留；失败与完成后冷却5分钟，重启或重载会中断')],
      function () { p.closeMenu(); XHFieldSurvey.begin(p); });
    put(gui, 1, 4, Item.of('minecraft:compass'), gold('开始正式勘探'),
      [gray('V采集带：100秒内本人击败两只、到东西各5格'), gray('回起点选择基础撤出，或放弃基础收获继续深入'), gray('不扣入场材料；场地、领地、附近玩家与本人资格照常核查'), gray('正式领取间隔1小时，练习不发奖励')],
      function () { if (!surveyLive()) return; p.closeMenu(); XHFieldSurvey.beginFormal(p); });
    put(gui, 0, 2, Item.of('minecraft:spyglass'), gold('继续深入 · 南北取样'),
      [gray('基本目标完成后回起点3格内选择；一旦选择放弃基础收获'), gray('先核两点局部地面和空间；不通过仍可领基础，不保证途中可达'), gray('另计1200 tick：先北后南各8至11格，左右及高差2格内潜行80 tick'), gray('离开采样位置或松开潜行会重计，防周边自然怪；失败或取消无奖励')],
      function () { if (!surveyLive()) return; p.closeMenu(); XHFieldSurvey.deepen(p); });
    put(gui, 8, 2, Item.of('create:sturdy_sheet'), gold('专业撤出 · 铁路建材'),
      [gray('完成深入两点取样后回起点3格内领取坚固板2'), gray('与黄铜机壳制铁路机壳，可继续做车站或信号'), gray('仍需余下原料、机器和资格；与基础领取共用1小时冷却'), gray('背包满可在时限内整理；极端中断可能少发，不自动补发')],
      function () { if (!surveyLive()) return; p.closeMenu(); XHFieldSurvey.extract(p,'professional'); });
    put(gui, 3, 4, Item.of('minecraft:slime_ball'), gold('正式撤出 · 工业材料'),
      [gray('完成本场目标且返回起点3格内，领取黏液球2'), gray('用于胶或黏性活塞；需要背包空格'), gray('满包可整理后重试；撤离、超时或断线不补发')],
      function () { if (!surveyLive()) return; p.closeMenu(); XHFieldSurvey.extract(p,'industry'); });
    put(gui, 5, 4, Item.of('irons_spellbooks:arcane_essence'), gold('正式撤出 · 魔法材料'),
      [gray('完成本场目标且返回起点3格内，领取奥术精华2'), gray('用于魔法布或墨水；需要背包空格'), gray('与黏液球二选一；极端中断可能少发，不自动补发')],
      function () { if (!surveyLive()) return; p.closeMenu(); XHFieldSurvey.extract(p,'magic'); });
    put(gui, 8, 4, Item.of('minecraft:barrier'), gold('撤离当前勘察'),
      [gray('停止本场并清理本场余敌；周边原生战利品保留')],
      function () { p.closeMenu(); XHFieldSurvey.stop(p); });
    var offer = LDServices.preview(p,'hunting_5');
    put(gui, 2, 4, Item.of(offer.icon), gold('查看' + offer.name + '报价'),
      [offer.available ? yellow('当前路费 ' + offer.cost + ' 铜；确认前不扣费') : red(offer.reason), gray('不安全落点拒绝出发；已付款未派发可退款')],
      offer.available ? function () { quoteService(gui, st, p,'hunting_5'); } : null);
    nav(gui, st, p, 'expedition_material_use', 4, 4, 'minecraft:shulker_shell', '远征装载 · 壳材分配', [gray('潜影盒、背包堆叠、生产仓储与既有原子合金')]);
    nav(gui, st, p, 'expedition_utility_choices', 7, 4, 'create:extendo_grip', '黏液分流 · 扩距或拾取', [gray('新制机械手压合与原生拾取模块；占槽和原消耗')]);
    nav(gui, st, p, 'travel', 6, 4, 'minecraft:lodestone', '回城、回家与返程', [gray('低血量及时免费回主城；回野外会回到离开处，可能仍有敌人')]);
  }
  function handbookMagic(gui, st, p) {
    var current = LDLevel.stage(p);
    put(gui, 4, 1, Item.of('ars_nouveau:imbuement_chamber'), gold(current > 0 ? '魔法 · 本阶入门' : '基础灌注 · 本人研究'),
      current > 0 ? [gray(LDLevel.cfg.civilization.details[current].magic), gray('使用资格、书等级、已学法术与魔力均需满足')] :
        [gray(XHResearch.lines(p)[0]), gray(XHResearch.lines(p)[2])]);
    if (current === 0) {
      put(gui, 2, 2, Item.of('ars_nouveau:archwood_planks'), gold('准备灌注室'), [gray('奥术木板和金锭在工作台合成灌注室'), gray('请本人放置灌注室')]);
      put(gui, 6, 2, Item.of('ars_nouveau:source_gem'), gold('制作魔源宝石'), [gray('本人右键投入青金石或紫晶碎片并等灌注完成'), gray('收藏自动保护晋升宝石，可减少交付量留作制书')]);
    } else {
      handbookRoutes(gui, st, p, 'magic');
    }
    put(gui, 4, 3, Item.of('minecraft:book'), gold('法术与当前有效战力'),
      [gray('Iron法强与冷却共享本阶空间；面板原值不是最终法术伤害'),
        gray('文明资格不代替已学法术、资源和原生冷却'), gray('帷幕与圣坠新增授予共用本人等待；旧状态保留'),
        gray('成长、Iron与淬炼及部分神化/遗物/Ars能力已有预算；其余能力未全覆盖'),
        gray('资产和存储等级保留；按当前阶位计算，旧装收益可能下降'),
        gray('四至十阶持续有预算；火球与列举法袍另核资格'),
        gray('高基础法术、装备资格与未知路径尚未全覆盖')]);
    nav(gui, st, p, 'books', 2, 4, 'ars_nouveau:worn_notebook', '魔艺笔记与指南书', [gray('按原生手册学习法术制作与组合')]);
    nav(gui, st, p, 'handbook_equipment', 4, 4, 'ars_nouveau:battlemage_robes', '制作护甲与丝线', [gray('法师之花、三种基底、改衣与三阶升级')]);
    nav(gui, st, p, 'col_sorcery', 6, 4, 'minecraft:item_frame', '魔艺收藏', [gray('晋升料自动保护；收藏可选量保留法术书和研究用料')]);
  }
  function handbookTrial(gui, st, p) {
    var state = XHPromotion.progress(p), active = !!state.rule;
    var key = active && state.target < 6 ? state.rule.trial_criteria.region : 'hunting_4', offer = state.target >= 6 && active ? null : LDServices.preview(p, key);
    if (active && (state.target === 8 || state.target === 9)) {
      var dragon = XHTrial.progress(p, 8);
      put(gui, 4, 1, Item.of('minecraft:dragon_head'), gold('末地龙 · 本人战斗试炼'), [gray('本人贡献：' + (dragon.completed ? '已完成' : '未完成')), gray('生存近战、原版弓弩或指定法术累计有效伤害达龙最大生命20%，并完成正常龙战'), gray(state.target === 9 ? '复用本人八升九已签发收据；无需重打' : '八阶即可完成；收据也可用于九升十'), gray('仅原生战斗新龙计入；旧龙可依原生复召仪式再挑战'), gray('原版弓松弦或手持弩对空使用；本人箭未转属才计'), gray('本人法术书对空施放：仅投射物＋伤害两符文；炮台不计'), gray('装备防护、飞行与整体战力尚未纳管或验证')]);
      nav(gui, st, p, 'promotion', 4, 4, 'minecraft:nether_star', '查看晋升', [gray('研究、等级与钱料可并行准备')]);
    } else if (active && state.target === 7) {
      var end = XHTrial.progress(p, 7);
      put(gui, 4, 1, Item.of('minecraft:end_stone'), gold('末地 · 本人步行试炼'), [gray('本人步行探索：' + (end.completed ? '已完成' : '未完成')), gray('生存模式累计步行64米且离起点48米；传送或跨维度重新起步'), gray('末地入口目前无新增阶位硬门；备好返程与防坠物资')]);
      nav(gui, st, p, 'promotion', 4, 4, 'minecraft:nether_star', '查看晋升', [gray('研究、等级与钱料可并行准备')]);
    } else if (active && state.target === 6) {
      var twilight = XHTrial.progress(p, 6);
      put(gui, 4, 1, Item.of('minecraft:compass'), gold('暮色 · 本人步行试炼'), [gray('本人步行探索：' + (twilight.completed ? '已完成' : '未完成')), gray('生存模式累计步行24米且离起点20米；传送或跨维度重新起步'), gray('暮色入口目前无新增阶位硬门；出发前留好返程点')]);
      nav(gui, st, p, 'promotion', 4, 4, 'minecraft:nether_star', '查看晋升', [gray('研究、等级与钱料可并行准备')]);
    } else if (active) {
      var t = XHTrial.progress(p, state.target), rule = state.rule.trial_criteria;
      put(gui, 4, 1, Item.of('minecraft:iron_sword'), gold(offer.name + ' · 本人试炼'),
        [gray('探索：' + (t.exploration ? '已完成' : '未完成')), gray((state.target === 1 ? '自然僵尸' : state.target === 2 ? '自然骷髅' : state.target === 3 ? '自然女巫' : state.target === 5 ? '自然骷髅' : '自然末影人') + '：' + t.kills + '/' + t.required),
          gray('本人有效伤害至少 ' + (Number(rule.minimum_damage_fraction) * 100) + '%'), state.target === 3 ? gray('下界本人步行探索：' + (t.nether ? '已完成' : '未完成')) : gray('本人探索和战斗均须完成'), offer.available ? green('旅行已开放 · ' + offer.cost + ' 铜') : yellow(offer.reason)]);
      var policy = XHHunting.cfg;
      put(gui, 4, 3, Item.of('minecraft:paper'), gold('如何计入'), [gray('本人从安全落点步行，离开安全区探索'),
        gray('累计步行至少 ' + (Number(policy.exploration_walk_cm) / 100) + ' 米，并离落点至少 ' + policy.exploration_distance + ' 米'),
        gray('本人参与击败本区自然生成的指定怪物'), gray('命令怪、刷怪笼和队友独杀不计')].concat(state.target === 3 ? [gray('下界另步行24米并离起点20米；传送需重新起步')] : []));
      nav(gui, st, p, 'promotion', 4, 4, 'minecraft:nether_star', t.completed ? '试炼已齐 · 查看晋升' : '查看其他晋升条件', [gray('研究、等级与钱料可并行准备')]);
    } else {
      put(gui, 4, 1, Item.of('minecraft:netherrack'), gold(LDLevel.stage(p) >= 7 ? '冒险 · 暮色黑暗高塔' : LDLevel.stage(p) >= 4 ? '冒险 · 地下花园与猎场 IV' : '冒险 · 暮色前期与猎场 IV'), [gray(LDLevel.cfg.civilization.details[LDLevel.stage(p)].adventure), gray(LDLevel.stage(p) >= 7 ? '推荐八阶；不是新增硬门，真实远征与战斗待验证' : '猎场 IV 遗迹可提供随机补给；实际探索与返程待验证')]);
      handbookRoutes(gui, st, p, 'adventure');
      nav(gui, st, p, 'profile', 4, 3, 'minecraft:book', '回看本阶能力', [gray('查看本阶生产、魔法和冒险入口')]);
    }
    var feeLines = offer ? [gray('当前路费 ' + offer.cost + ' 铜；确认前不扣费')] : [];
    if (active) feeLines.push(gray('晋升另留 ' + state.rule.coins + ' 铜；主背包 ' + state.balance + ' 铜'));
    if (offer && offer.available) put(gui, 6, 4, Item.of('minecraft:ender_pearl'), gold('查看' + offer.name + '报价'), feeLines,
      function () { quoteService(gui, st, p, key); });
    nav(gui, st, p, 'services', 7, 2, 'minecraft:map', '全部路线与已付行程', [gray('已有付款请在此继续行程或退款')]);
    nav(gui, st, p, 'travel', 2, 4, 'minecraft:compass', '回家与安全返程', [gray('出发前保存家；传送页可免费回主城'), gray('回野外返回进城前位置；回家沿用家冷却')]);
  }
  function handbookMaterials(gui, st, p) {
    var state = XHPromotion.progress(p);
    if (!state.rule) {
      put(gui, 4, 1, Item.of('minecraft:nether_star'), green('本轮晋升已完成'), [gray('下一次晋升暂未配置，继续生产与冒险')]);
      stageActions(gui, st, p, 2);
      return;
    }
    if (state.current === 1 || state.current === 2 || state.current === 3 || state.current === 4 || state.current === 5 || state.current === 6 || state.current === 7 || state.current === 8) {
      put(gui, 4, 1, Item.of('minecraft:nether_star'), gold(state.current === 8 ? '十阶晋升 · 九阶备料' : state.current === 7 ? '九阶晋升 · 八阶备料' : state.current === 1 ? '三阶晋升 · 二阶备料' : state.current === 2 ? '四阶晋升 · 三阶备料' : state.current === 6 ? '八阶晋升 · 七阶备料' : state.current === 5 ? '七阶晋升 · 六阶备料' : state.current === 4 ? '六阶晋升 · 五阶备料' : '五阶晋升 · 四阶备料'), [gray('下方是主背包实时交付量；设备、燃料与研究用料另计'), gray(state.current === 8 ? '精英电路、末地石、魔源宝石与福鲁伊克斯按现有路线备齐' : state.current === 7 ? '强化合金、精英电路、末地石与魔源宝石按现有路线备齐' : state.current === 1 ? '两种板材用压机；宝石继续灌注；骨来自猎场 II' : state.current === 2 ? '黄铜加热搅拌；下界采石英；宝石灌注，铁板压制' : state.current === 6 ? '末地石采集；强化合金、福鲁伊克斯与魔源宝石按现有路线加工' : state.current === 5 ? '强化合金、基础电路、福鲁伊克斯与魔源宝石按现有路线加工' : state.current === 4 ? '钢、灌注合金与基础电路取自五阶工业；魔源宝石继续灌注' : '铜线加工、末影珍珠、石英与魔源宝石均可在四阶备齐')]);
      state.items.forEach(function(row, i) {
        var data = handbookCfg.sources[String(row.id)];
        var lines = [gray('已有 ' + row.count + ' / 需要 ' + row.required + ' · 还差 ' + row.missing)];
        if (data) lines = lines.concat(data.lines.map(gray));
        put(gui, 1 + i * 2, 2, Item.of(row.id), itemName(row.id), lines, data ? function() { st.handbookSource = String(row.id); go(gui, st, p, 'handbook_source'); } : null);
      });
      nav(gui, st, p, 'orders', 3, 4, 'lightmanscurrency:coin_copper', '赚取晋升费用', [gray('需要 ' + state.rule.coins + ' 铜，已有 ' + state.balance + ' 铜')]);
      nav(gui, st, p, 'promotion', 5, 4, 'minecraft:nether_star', '查看晋升', [gray('研究、试炼和钱料实时核对')]);
      return;
    }
    var missing = function(id) {
      var row = state.items.filter(function(r) { return String(r.id) === id; })[0];
      return row ? Number(row.missing) : 0;
    };
    // 首晋手工路线按现有配方：1合金=2安山岩+2铁粒，1铁锭=9铁粒；灌注室=6奥术木板+2金锭。
    var alloy = missing('create:andesite_alloy'), gems = missing('ars_nouveau:source_gem');
    var nuggets = Math.max(0, 2 * alloy - inventoryCount(p, 'minecraft:iron_nugget'));
    var ironRow = state.items.filter(function(r) { return r.id === 'minecraft:iron_ingot'; })[0];
    var splitIron = Math.ceil(nuggets / 9);
    var ironSmelt = ironRow ? Math.max(0, Number(ironRow.required) + splitIron - Number(ironRow.count)) : 0;
    var copperSmelt = missing('minecraft:copper_ingot');
    var mayNeedChamber = gems > 0 && inventoryCount(p, 'ars_nouveau:imbuement_chamber') === 0;
    var goldSmelt = mayNeedChamber ? Math.max(0, 2 - inventoryCount(p, 'minecraft:gold_ingot')) : 0;
    var plankGap = mayNeedChamber ? Math.max(0, 6 - inventoryCount(p, 'ars_nouveau:archwood_planks')) : 0;
    var gemInput = Math.max(0, gems - inventoryCount(p, 'minecraft:lapis_lazuli') - inventoryCount(p, 'minecraft:amethyst_shard'));
    var smelts = ironSmelt + copperSmelt + goldSmelt, coalGap = Math.max(0, Math.ceil(smelts / 8) - inventoryCount(p, 'minecraft:coal'));
    put(gui, 4, 1, Item.of('minecraft:nether_star'), gold('晋升材料 · 主背包'),
      [gray('下方“还差”仅为直接交付差额；加工投入另算'),
        gray('按手工铁粒路线及主背包物品ID估算加工'),
        gray('铁/铜需熔 ' + (ironSmelt + copperSmelt) + ' 次' + (mayNeedChamber ? '；若需新造灌注室另熔金 ' + goldSmelt + ' 次' : '')),
        gray('按上述条件合计 ' + smelts + ' 次；连续无空烧按煤计另缺 ' + coalGap),
        gray('已有可用灌注室免新造；工具、空烧、其他燃料、研究及收藏另计'),
        yellow('收藏自动保护晋升料；设备和研究用料可在选量时保留')]);
    state.items.forEach(function(row, i) {
      var data = handbookCfg.sources[String(row.id)];
      var lines = [gray('交付：已有 ' + row.count + ' / 需要 ' + row.required + ' · 还差 ' + row.missing)];
      if (row.id === 'minecraft:iron_ingot') {
        lines.push(gray('另拆铁锭 ' + splitIron + ' 个补合金铁粒；合计需熔铁 ' + ironSmelt + ' 次'));
        lines.push(gray('按每粗铁熔1锭，主背包粗铁另缺 ' + Math.max(0, ironSmelt - inventoryCount(p, 'minecraft:raw_iron'))));
      } else if (row.id === 'minecraft:copper_ingot') {
        lines.push(gray('按每粗铜熔1锭，主背包粗铜另缺 ' + Math.max(0, copperSmelt - inventoryCount(p, 'minecraft:raw_copper'))));
      } else if (row.id === 'create:andesite_alloy') {
        lines.push(gray('加工 ' + alloy + ' 合金需安山岩 ' + (2 * alloy) + '、铁粒 ' + (2 * alloy)));
        lines.push(gray('主背包安山岩另缺 ' + Math.max(0, 2 * alloy - inventoryCount(p, 'minecraft:andesite')) + '、铁粒另缺 ' + nuggets + '（可拆锭）'));
        lines.push(gray('按铁粒配方；锌粒替代路线未计'));
      } else if (row.id === 'ars_nouveau:source_gem') {
        lines.push(gray('待灌注 ' + gems + ' 颗；青金石或紫晶碎片另缺 ' + gemInput));
        if (mayNeedChamber) {
          lines.push(gray('主背包无灌注室；若附近无可用室，需6奥术木板、2金锭'));
          lines.push(gray('按新造一台，主背包木板另缺 ' + plankGap));
          lines.push(gray('金锭需熔 ' + goldSmelt + ' 次，按每粗金1锭另缺 ' + Math.max(0, goldSmelt - inventoryCount(p, 'minecraft:raw_gold'))));
          lines.push(gray('缺板按每根4板折算需奥术木原木 ' + Math.ceil(plankGap / 4) + ' 根；原木库存未抵扣'));
        } else if (gems > 0) lines.push(gray('主背包已有灌注室；无需再为本批宝石制作一台'));
      }
      lines.push(yellow(data ? '点击查看来路' : '来源暂未登记'));
      put(gui, 1 + i * 2, 2, Item.of(row.id), itemName(row.id), lines, data ? function() { st.handbookSource = String(row.id); go(gui, st, p, 'handbook_source'); } : null);
    });
    nav(gui, st, p, 'orders', 3, 4, 'lightmanscurrency:coin_copper', '赚取晋升费用', [gray('需要 ' + state.rule.coins + ' 铜，已有 ' + state.balance + ' 铜'), gray('还差 ' + Math.max(0, state.rule.coins - state.balance) + ' 铜')]);
    nav(gui, st, p, 'promotion', 5, 4, 'minecraft:nether_star', '查看晋升', [gray('核对全部条件与交付')]);
  }
  function handbookSource(gui, st, p) {
    var id = String(st.handbookSource || ''), src = handbookCfg.sources[id];
    if (!src) { put(gui, 4, 2, Item.of('minecraft:paper'), gold('来源暂未登记'), []); return; }
    var state = XHPromotion.progress(p), row = state.items.filter(function(x) { return String(x.id) === id; })[0];
    var lines = src.lines.map(gray);
    if (row) lines.unshift(gray('已有 ' + row.count + ' / 需要 ' + row.required + ' · 还差 ' + row.missing));
    put(gui, 4, 2, Item.of(id), gold(src.title), lines);
    nav(gui, st, p, src.page, 4, 4, 'minecraft:compass', '打开相关操作', [gray('继续查看路线或收藏')]);
  }
  function skills(gui, st, p) {
    var rows = skillsData(p);
    var xs = [2, 4, 6];
    CAT_ORDER.forEach(function (cat, i) {
      var r = rows[i], x = cat === 'hunting' || cat === 'dungeoneering' ? 1 : cat === 'runecrafting' ? 4 : cat === 'foraging' ? 7 : xs[i % xs.length], y = cat === 'foraging' || cat === 'dungeoneering' ? 4 : cat === 'hunting' || cat === 'runecrafting' ? 1 : 2 + Math.floor(i / xs.length);
      if (!r) { put(gui, x, y, Item.of(CAT_ICON[cat]), gold(LDSkills.cfg.cats[cat].name), [gray('暂时读不到')]); return; }
      if (cat === 'dungeoneering') {
        var dungeon = safe('地牢探索', function () { return XHDungeonStudy.progress(p); }, null);
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('地牢探索 Lv.' + r.level), [
          gray(dungeon ? '本人记录 ' + dungeon.count + '/60 处；每类最多20处' : '本人记录暂不可读取'),
          gray('暮色娜迦庭院、巫妖塔与黑暗高塔：到现场输入 /dungeon_study'),
          gray('站在遗迹内靠近起点，选择种类登记；同一处不重复给经验'),
          gray('每处120技能经验；技能等级贡献探索方向和综合成长'),
          gray('暮境迷阵、黏弹与跳扑、书页与重枪：本人终结并在场通关可获经验，每日最多5场'),
          gray('至少两人各自终结并在场时获协作加成；每场最多记录64人'),
          gray('仅本人近身或本人投射物终结；掉线、门卸载或重启会丢失本场记录'),
          gray('超过72000服务器刻或记录容量已满时，本场成长可能不计'),
          gray('试炼密室 /trial_run：普通或凶兆，寻宝支线，1–5人合作；本人击杀才计成长'),
          gray('遗迹登记不代表清场或开箱，门保留原有战利品')]);
        return;
      }
      if (cat === 'foraging') {
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('伐木 Lv.' + r.level), [
          gray('本人持斧成功采收附近有自然叶的基础原木；每次 +' + LDSkills.cfg.forestry.xp_per_log + ' 经验'),
          gray('当日同坐标不重复，手放原木不计；每日最多 ' + LDSkills.cfg.forestry.daily_harvests + ' 次'),
          gray('本阶生效 ' + r.effective + '/' + r.rewardLimit + ' 级；额外原木概率 ' + (r.effective * LDSkills.cfg.forestry.extra_chance_per_level * 100) + '%'),
          gray('每日额外原木最多 ' + LDSkills.cfg.forestry.daily_extra_logs + '；原生掉落照常'),
          gray('下级经验 ' + r.cur + '/' + r.need + '；木材可作建筑、工业与燃料'),
          yellow('下一级：' + LDSkills.nextText(cat, r.level, p)),
          gray(LDLevel.skillGrowthHint(cat, r.level)),
          gray('旧世界人工来源和活塞搬运无法完全识别；未知树种暂不计林业')]);
        return;
      }
      if (cat === 'runecrafting') {
        var runes = safe('铭刻研究', function () { return XHRunecraftingStudy.progress(p); }, null);
        if (!runes) { put(gui, x, y, Item.of('minecraft:book'), gold('铭刻研究 · 待核'), [gray('本人事务或账本待恢复')]); return; }
        put(gui, x, y, Item.of('minecraft:book'), gold('符文 Lv.' + r.level + ' · 有限铭刻研究'), [
          gray(runes.map(function (v) { return (v.done ? '已完成 ' : '待做 ') + v.name; }).join(' / ')),
          gray('消耗原生卷轴写入有限书槽：火矢攻击，治疗恢复'),
          gray('完成后关台，输入 /rune_confirm；/rune_study 查看路线'),
          gray('每类首证120经验；本人消耗卷轴铭刻练习每次120经验，20级后600；每日最多10次'),
          gray('仅两项有限研究，不解锁原生法术或新增属性'),
          gray(LDLevel.skillGrowthHint(cat, r.level))]);
        return;
      }
      if (cat === 'hunting') {
        var hunt = safe('狩猎图鉴', function () { return XHHuntingStudy.progress(p); }, null);
        if (!hunt) { put(gui, x, y, Item.of(CAT_ICON[cat]), gold('狩猎 · 记录待核'), [gray('本人事务或账本待恢复')]); return; }
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('狩猎 Lv.' + r.level + ' · 图鉴 ' + hunt.completed + '/' + hunt.total), [
          gray('近距离攻击未隐身、视线无遮挡的目标可记录接敌尝试'),
          gray('本人直接伤害终结各记一次；攻击尝试不保证命中'),
          gray('下一目标：' + (hunt.missing.length ? hunt.missing.join('、') : '本批已完成')),
          gray('输入 /hunting_atlas 查看接敌、神化标记与材料用途'),
          gray('指令同时记录主背包材料持有快照，不消耗、不推断来源'),
          gray('下级 ' + r.cur + '/' + r.need + ' · 本阶生效 ' + r.effective + '/' + r.rewardLimit),
          gray(LDLevel.skillGrowthHint(cat, r.level, hunt.completed >= hunt.total)),
          gray('不溯源历史；不计假人、创造、旁观或他人终结')]);
        return;
      }
      if (cat === 'alchemy') {
        var alc = safe('炼药首证', function () { return XHAlchemyStudy.progress(p); }, null);
        if (!alc) { put(gui, x, y, Item.of(CAT_ICON[cat]), gold('炼药 · 首证待核'), [gray('本人事务待恢复或账本不可核')]); return; }
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('炼药 Lv.' + r.level + ' · 研究 ' + alc.completed + '/' + alc.total), [
          gray('面向酿造台输入 /alchemy_study，再打开该台等待完成'),
          gray('只放一瓶粗制药水；材料依原生配方投入'),
          gray('待研究：' + (alc.missing.length ? alc.missing.join('、') : '四类已完成')),
          gray('糖→迅捷赶路；闪烁西瓜→治疗应急'),
          gray('岩浆膏→抗火；金胡萝卜→夜视探索'),
          gray('每类首证120经验；下级 ' + r.cur + '/' + r.need + ' · 本阶生效 ' + r.effective + '/' + r.rewardLimit),
          yellow('下一级：' + LDSkills.nextText(cat, r.level, p) + '；升级铜币可用于晋升'),
          gray(LDLevel.skillGrowthHint(cat, r.level, alc.completed >= alc.total)),
          gray('单人开窗研究；多人开窗或失效不记，原生酿造不受影响')]);
        return;
      }
      if (cat === 'enchanting') {
        var enc = safe('附魔首证', function () { return XHEnchantStudy.progress(p); }, null);
        if (!enc) { put(gui, x, y, Item.of(CAT_ICON[cat]), gold('附魔 · 首证待核'), [gray('本人事务待恢复或首证账本不可核，请稍后查看')]); return; }
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('附魔 Lv.' + r.level + ' · 首证 ' + enc.completed + '/' + enc.total), [
          gray('本人使用附魔台完成目录内附魔；不同类型各记一次'),
          gray('未完成：' + (enc.missing.length ? enc.missing.join('、') : '本批全部完成')),
          gray('每类首次 +' + XHEnchantStudy.xp + ' 经验；本人成功附魔练习每次120经验，20级后600；每日最多10次'),
          gray('下级经验：' + r.cur + '/' + r.need + ' · 当前生效 ' + r.effective + ' / 本阶上限 ' + r.rewardLimit),
          gray('升级按既有规则发铜，可用于现有晋升费用；无额外属性'),
          yellow('下一级：' + LDSkills.nextText(cat, r.level, p)),
          gray(LDLevel.skillGrowthHint(cat, r.level)),
          gray('购买成品、铁砧、机器、重复同类型与历史附魔不计')]);
        return;
      }
      if (cat === 'crafting') {
        var craft = LDCraftDiscovery.progress(p);
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('制作 · ' + (craft.complete ? '本批毕业' : '有限首作')), [
          gray('探索 ' + craft.discoveries + '/' + LDCraftDiscovery.cfg.targets.length + (craft.explorationComplete ? ' · 探索毕业' : '')),
          gray('实用专修 ' + craft.specializations + '/' + LDCraftDiscovery.cfg.specializations.length + ' · 储能接线 / 钢与奥术'),
          gray('累计制作经验 ' + LDSkills.experience(cat).getTotal(p) + ' · Lv.' + r.level),
          yellow(LDSkills.nextText(cat, r.level, p)),
          gray(LDLevel.skillGrowthHint(cat, r.level, craft.complete)),
          gray('每项本人首作 +' + LDCraftDiscovery.cfg.xp_each + ' 经验；升级经费沿既有已发等级结算'),
          gray('目录完成即毕业；不用追50级，旧经验和奖励保留'), yellow('点击查看探索路线')
        ], function () { go(gui, st, p, 'craft_discovery'); });
        return;
      }
      if (cat === 'cuisine') {
        var food = LDCuisine.progress(p);
        put(gui, x, y, Item.of(CAT_ICON[cat]), gold('烹饪 Lv.' + r.level + ' · 首作 ' + food.completed + '/' + food.total), [
          gray('农园鲜食 / 渔获便当 / 牧场行粮，按手头食材选择'),
          gray('每道本人首作 +' + LDCuisine.cfg.xp_each + ' 经验；剩余 ' + food.remainingXp),
          gray(food.complete ? '三条首作路线完成；原两道口粮练习保留' : '每道只记一次，批量不加倍；买入、锅取出不计'),
          gray('原鸡肉三明治/鳕鱼卷仍每有效合成事件12经验'),
          gray('本阶收益至 ' + r.rewardLimit + ' 级 · 当前生效 ' + r.effective + ' 级'),
          gray('每级2×等级铜，每5级另得5×等级铜；无新增属性'),
          yellow('下一级：' + LDSkills.nextText(cat, r.level, p)),
          gray(LDLevel.skillGrowthHint(cat, r.level)), yellow('点击查看食材、成品用途和本人进度')
        ], function () { go(gui, st, p, 'cuisine_routes'); });
        return;
      }
      var lines = safe('技能奖励 ' + cat, function () {
        var filled = r.max ? 10 : Math.max(0, Math.min(10, Math.floor(Number(r.cur) * 10 / Math.max(1, Number(r.need)))));
        var bar = green('▮'.repeat(filled)).append(gray('▮'.repeat(10 - filled)));
        bar.append(gray(r.max ? ' 已满级' : ' ' + r.cur + '/' + r.need));
        var a = [bar, gray('怎么涨：' + r.how)];
        a.push(Text.of('现在：' + ((cat === 'cuisine' || cat === 'crafting') ? '升级领取铜币，不增加战斗属性' : (r.effective === 0 ? '还没有加成' : LDSkills.bonus(cat, r.level, p).map(LDSkills.fmt).join(' · ')))));
        if (cat === 'cuisine' || cat === 'crafting') a.push(gray('每5级另得 5 × 该等级铜币，受本阶收益上限约束'));
        a.push(gray('本阶收益生效至 ' + r.rewardLimit + ' 级 · 当前生效 ' + r.effective + ' 级'));
        a.push(yellow('下一级：' + LDSkills.nextText(cat, r.level, p)));
        a.push(gray(LDLevel.skillGrowthHint(cat, r.level)));
        var milestone = (Math.floor(r.level / 5) + 1) * 5;
        if (milestone <= r.rewardLimit && milestone !== r.level + 1 && LDSkills.cfg.cats[cat].per_five.length > 0) {
          var bonuses = LDSkills.cfg.cats[cat].per_five.map(function (b) {
            return LDSkills.fmt({label: b.label, value: b.amount, pct: !!b.pct});
          });
          a.push(gray('Lv.' + milestone + '：' + bonuses.join(' · ')));
        }
        return a;
      }, [gray('暂时读不到')]);
      put(gui, x, y, Item.of(CAT_ICON[cat]), gold(r.name + ' Lv.' + r.level + '/' + r.limit + (r.max ? ' · 满级' : '')), lines);
    });
    put(gui, 7, 1, Item.of('minecraft:experience_bottle'), gold('技能平均 Lv.' + skillAverage(rows)), [gray('沿原15项技能计算；地牢探索暂不纳入平均')]);
    nav(gui, st, p, 'craft_specializations', 7, 5, 'mekanism:basic_energy_cube', '制作 · 实用专修', [gray('储能接线与钢奥术；查看材料、本人进度和成品用途')]);
  }
  function craftDiscovery(gui, st, p) {
    var rows = LDCraftDiscovery.cfg.targets, stage = LDLevel.stage(p);
    rows.forEach(function (r, i) {
      var complete = LDCraftDiscovery.done(p, r.id);
      put(gui, 1 + i % 7, 1 + Math.floor(i / 7), Item.of(r.id), gold(r.name + (complete ? ' · 已发现' : ' · 可选')), [
        gray(r.hint), gray('建议文明 ' + (r.suggested_stage + 1) + ' 阶；普通配方不锁定'),
        gray(complete ? '本人首作已记录' : (stage < r.suggested_stage ? '可提前准备材料；亲手制作可记录' : '亲手制作一次获得120制作经验'))]);
    });
    var n = LDCraftDiscovery.count(p);
    put(gui, 2, 4, Item.of('minecraft:book'), gold('探索 ' + n + '/' + rows.length + (n === rows.length ? ' · 探索毕业' : '')), [
      gray('各项一次经验；可以只选自己需要的成品'), gray('收齐17项即探索毕业；另有两条实用专修'),
      gray('本人工作台首作；购买、拾取和机器产物不计'), gray('新记录不追溯历史；不替代本人研究与试炼')]);
    nav(gui, st, p, 'craft_specializations', 6, 4, 'mekanism:basic_energy_cube', '继续 · 实用专修', [gray('储能接线 / 钢与奥术，不要求先收齐探索')]);
  }
  function craftSpecializations(gui, st, p) {
    LDCraftDiscovery.cfg.specializations.forEach(function (route, i) {
      var x = 2 + i * 4, completed = LDCraftDiscovery.routeCount(p, route);
      put(gui, x, 1, Item.of(route.icon), gold(route.name + ' ' + completed + '/' + route.targets.length + (completed === route.targets.length ? ' · 毕业' : '')), [
        gray('建议文明 ' + (route.suggested_stage + 1) + ' 阶；可提前用共享或交易材料'),
        gray('下面两件成品各首作一次，即完成本条专修')].concat(route.steps.map(gray)));
      route.targets.forEach(function (r, j) {
        var complete = LDCraftDiscovery.done(p, r.id);
        put(gui, x - 1 + j * 2, 2, Item.of(r.id), gold(r.name + (complete ? ' · 已首作' : ' · 待首作')), [
          gray(r.hint), gray(complete ? '本项经验已记录；重复不发' : '本人工作台做出一次：+' + LDCraftDiscovery.cfg.xp_each + ' 制作经验'),
          gray('批量也只记一次，不收走成品；不要求本人生产每份原料')]);
      });
      nav(gui, st, p, route.page, x, 3, 'minecraft:book', '查看生产与用途', [gray('原生工坊与装备路线；不是领料或提交订单')]);
    });
    var craft = LDCraftDiscovery.progress(p);
    put(gui, 4, 4, Item.of('minecraft:book'), gold('全目录 ' + craft.completed + '/' + craft.total + (craft.complete ? ' · 本批毕业' : '')), [
      gray('探索与专修各自毕业，无先后硬门；全目录收齐即本批结束'),
      gray('有限首作；同一成品拆回重制也不再奖，拾取和交易不计'),
      gray('现有升级经费一次领取；不奖材料，不增加战斗属性'), yellow(LDSkills.nextText('crafting', LDSkills.level(p, 'crafting'), p))]);
    nav(gui, st, p, 'craft_discovery', 1, 4, 'minecraft:crafting_table', '查看首作探索', [gray('保留原17项本人发现与经验')]);
    nav(gui, st, p, 'skills', 7, 4, 'minecraft:experience_bottle', '返回技能', [gray('查看已得经验与其他技能')]);
  }
  function livingExpedition(gui, st, p) {
    put(gui, 4, 2, Item.of('xinhuo_region:workshop_assistant'), gold('工坊助手 · 基础资源'), [
      gray('工作台用木桶和8铁锭制作；放在本人个人领地'),
      gray('本人在线且区块加载、名额有效时工作，不补离线时间'),
      gray('放烈焰粉：每次消耗1份，产出16件；等级越高周期越短'),
      gray('手持木棍右键换种；双手空潜行右键用机内材料升级'),
      gray('取空全部槽位、关容器，持铁镐右键两次确认搬迁'),
      gray('面向32格内本人领地支撑块：/assistant_move；取消：/assistant_move_cancel'),
      gray('搬迁保留种类与等级、清零进度，仍占名额；不回收成物品'),
      gray('/assistant_sites 查登记；遗失设备清理空位后可 /assistant_reconcile x y z'),
      gray('名额随综合等级和已领取收藏档位增长，失权暂停生产')]);
    put(gui, 8, 2, Item.of('ars_nouveau:source_jar'), gold('畜牧护理 · 饲料与魔源'), [
      gray('本人领地在干草块上放普通魔源罐并供源；动物位置也须为本人领地'),
      gray('持默认饲料潜行右键罐选点，30秒内潜行右键附近受伤成年牲畜'),
      gray('牛羊用小麦、猪用胡萝卜、鸡用小麦种子；拴绳、骑乘及带鞍猪不适用'),
      gray('每次扣饲料1和魔源100，向原生治疗事件请求最多4点生命；可能被其他规则取消或更改'),
      gray('重复护理先重新选罐；正常非潜行喂养仍用于原生繁殖，不证明动物归属'),
      gray('治疗事件取消或条件变化可能白耗，不自动补偿；实际效果未运行验证')]);
    put(gui, 8, 3, Item.of('create:fluid_tank'), gold('田间灌溉 · 水罐与管线'), [
      gray('本人领地单块Create水罐正下方放空或水炼药锅，罐接水管供默认水'),
      gray('主手木锄潜行右键水罐登记或注销；每人一处，需红石信号才工作'),
      gray('锅下层5×5内，逐格仅维护本人领地普通耕地；每次补湿消耗20mB'),
      gray('全服每tick最多处理4个地块，扫完后至少等待100tick；饥水与负载会延迟'),
      gray('本人离线、跨维度、罐卸载或重启后需重设；无催熟或额外收获'),
      gray('无就地水时耕地仍按随机tick变干，未承诺永久保持耕地')]);
    put(gui, 0, 3, Item.of('ars_nouveau:drygmy_charm'), gold('魔法生态牧场 · 产物聚焦'), [
      gray('野生Drygmy交互消耗荒野号角/尖刺/翅，取得碎片，再用原生附魔装置制作护符'),
      gray('护符用于苔石与牧场安置；备相邻箱、周边动物和魔源，繁殖或农产食物可支持产源'),
      gray('主手空闲支配魔杖、副手普通书，潜行点牧场石，轮换牛羊、鸡兔及原生全部；不消耗书'),
      gray('牧场周围10格涉及的区块必须均为本人个人领地；团队或未认领区域不启用聚焦'),
      gray('附近7格内存在特殊魔源提供者，或全维提供者过多时聚焦不启用，保留原生行为'),
      gray('聚焦仅从对应普通动物的原版战利品表取材；未选生物仍参与原生多样性计算'),
      gray('缺目标时等待；箱满可能损失原生输出。皮革做装备或密封件，羽毛做箭；魔源与其他用途竞争')]);
    nav(gui, st, p, 'expedition_consumables', 1, 4, 'irons_spellbooks:fire_ale', '酿造补给 · 生产与取舍', [gray('灰烬源质与农蜂材料酿炽焰啤酒；恢复沿原生坩埚')]);
    var kitchen = handbookCfg.living_production;
    if (kitchen) kitchen.cards.forEach(function (card, i) {
      put(gui, 2 + i * 4, 1, Item.of(card.item), gold(card.title), card.lines.map(gray));
    });
    put(gui, 2, 2, Item.of('farmersdelight:chicken_sandwich'), gold('牧场 · 鸡肉三明治'), [
      gray('养鸡取鸡肉并烤熟；种粮、胡萝卜与叶菜'),
      gray('工作台：面包、熟鸡肉、叶菜、胡萝卜各一份'),
      gray('每份恢复10点饥饿；可自带或交8份轮值委托')]);
    put(gui, 6, 2, Item.of('farmersdelight:cod_roll'), gold('渔港 · 鳕鱼卷'), [
      gray('钓鳕鱼，切菜板用刀切为2片，另得骨粉'),
      gray('厨锅煮熟米饭；工作台2鱼片加1熟米饭得2卷'),
      gray('每卷恢复7点饥饿；可自带或交12卷轮值委托')]);
    var food = LDCuisine.progress(p);
    nav(gui, st, p, 'cuisine_routes', 4, 3, 'minecraft:paper', '料理首作 ' + food.completed + '/' + food.total, [
      gray('农园、渔获与牧场三条本人料理路线；点击查看食材与进度'),
      gray('每道首作 +' + LDCuisine.cfg.xp_each + ' 烹饪经验；剩余 ' + food.remainingXp),
      gray('原两道口粮每有效事件12经验；同刻一次，不乘成品数量'),
      gray('食物可自带远征，原委托仍共用每日额度')].concat(kitchen ? kitchen.common.map(gray) : []));
    nav(gui, st, p, 'orders', 4, 4, 'minecraft:wheat', '查看今日委托', [gray('轮到时主背包交货，收入可买旅行物资')]);
    nav(gui, st, p, 'bee_production', 7, 4, 'productivebees:advanced_oak_beehive', '蜂场 · 织补或矿料', [gray('两条原生培育路线；线、蜂蜡、粗铁连接装备与工坊')]);
  }
  function cuisineRoutes(gui, st, p) {
    LDCuisine.cfg.routes.forEach(function (route, i) {
      var x = 1 + i * 3, count = LDCuisine.routeCount(p, route);
      put(gui, x, 1, Item.of(route.icon), gold(route.name + ' · ' + count + '/' + route.targets.length), [
        gray(route.how), gray('按食材任选路线，成品可直接留作口粮'),
        yellow('本路线还可得 ' + ((route.targets.length - count) * LDCuisine.cfg.xp_each) + ' 烹饪经验')]);
      route.targets.forEach(function (row, n) {
        var done = LDCuisine.done(p, row.id);
        put(gui, x, n + 2, Item.of(row.id), (done ? green : gold)((done ? '已首作 · ' : '待首作 · ') + row.name),
          row.lines.map(gray).concat([done ? green('本项经验已记录；重复无首作奖励') : yellow('本人首次手合 +' + LDCuisine.cfg.xp_each + ' 烹饪经验')]));
      });
    });
    put(gui, 4, 5, Item.of('minecraft:book'), gold('按本人首作成长'), handbookCfg.cuisine_growth.lines.map(gray));
  }
  function productionCards(gui, steps) {
    (steps || []).slice(0, 6).forEach(function (step, i) {
      put(gui, 1 + (i % 3) * 3, 1 + Math.floor(i / 3) * 2, Item.of(step.item), gold(step.title), step.lines.map(gray));
    });
  }
  function beeProduction(gui, st, p) {
    var data = handbookCfg.bee_production;
    if (!data) return;
    put(gui, 4, 2, Item.of('productivebees:gene'), gold('遗传蜂场 · 留种与小食'), [
      gray('原生黄铜蜂由铜蜂与锌蜂繁育；留亲本，后代入高级蜂箱并用黄铜块授粉'),
      gray('原生装瓶机配活塞、玻璃瓶装取蜜蜂再离心得到基因；装瓶会消耗被取样的蜂'),
      gray('同属性基因可合并提高纯度，与蜜蜂小食合成后喂蜂；结果按原生纯度与规则'),
      gray('新增衔接：Create蜂蜜250mB加蜜脾1，经原生装瓶机得小食1；供遗传处理或其他原生用途'),
      gray('同样250mB加玻璃瓶1得蜂蜜瓶1，可配木板造蜂笼，继续留种；两条均仅默认组件'),
      gray('先清空装瓶机产物槽或确保是有空位的默认同类；不足250mB及残液按原生规则'),
      gray('黄铜蜂蜜脾原生离心得4–6黄铜粒与蜡；花源、繁育和供电条件不变')]);
    data.routes.slice(0, 2).forEach(function (route, i) {
      put(gui, 2 + i * 4, 1, Item.of(route.item), gold(route.title), route.summary.map(gray),
        function () { st.beeRoute = route.id; go(gui, st, p, 'bee_route'); });
    });
    put(gui, 4, 3, Item.of('productivebees:bee_cage'), gold('先选缺口 · 再留蜂种'), [gray('主世界养蚕丝蜂补线，去下界接铁蜂补工坊矿料'), gray('两线副产蜂蜡供皮革和法袍；已有蜘蛛、畜牧与采矿继续可用'), gray('生产和团队供料不替代本人研究、试炼或机器使用资格')]);
    nav(gui, st, p, 'bee_automation', 4, 4, 'productivebeesgenesis:mek_apiary', '蜂场升级 · 成本与产物分流', [gray('先普通蜂场，已有供电再接电力蜂箱；保留培育与花源')]);
  }
  function beeRoute(gui, st, p) {
    var data = handbookCfg.bee_production;
    if (!data) return;
    var route = data.routes.filter(function (r) { return r.id === st.beeRoute; })[0] || data.routes[0];
    if (!route) return;
    productionCards(gui, route.steps);
    nav(gui, st, p, 'bee_production', 1, 4, 'productivebees:bee_cage', '换一条蜂场路线', [gray('按当前材料缺口选择，不强制两条都做')]);
    nav(gui, st, p, 'bee_automation', 4, 4, 'productivebeesgenesis:mek_apiary', '查看自动化成本', [gray('机器、供电、花源和出口各自备齐')]);
    nav(gui, st, p, 'handbook_equipment', 7, 4, 'irons_spellbooks:magic_cloth', '把产物做成装备', [gray('弓、护目镜、皮革和法袍；材料加工按现有资格')]);
  }
  function beeAutomation(gui, st, p) {
    var data = handbookCfg.bee_production;
    if (!data) return;
    productionCards(gui, data.automation);
    nav(gui, st, p, 'bee_production', 1, 4, 'productivebees:bee_cage', '返回蜂种选择', [gray('取得亲本和匹配花源，再安排设备')]);
    nav(gui, st, p, 'handbook_tech', 4, 4, 'create:mechanical_press', '工坊供电与加工', [gray('材料加工、工业供电与存储沿已有路线')]);
    nav(gui, st, p, 'books', 7, 4, 'minecraft:book', '原生蜜蜂指南', [gray('资源蜜蜂指南查育种和设备；JEI查各亲本繁殖物')]);
  }
  function salvageProduction(gui, st, p) {
    var data = handbookCfg.salvage_production;
    if (!data) return;
    productionCards(gui, data.steps);
    nav(gui, st, p, 'handbook_gems', 1, 4, 'apotheosis:gem_dust', '回看本阶宝石切割', [gray('原有切割阶位与有效战力规则保持')]);
    nav(gui, st, p, 'bee_production', 4, 4, 'minecraft:string', '蜂场补线 · 织羊毛', [gray('羊毛可供既有旧布生产，废金属与加热另备')]);
    nav(gui, st, p, 'handbook_equipment', 7, 4, 'minecraft:diamond_chestplate', '查看装备制作与留料', [gray('先留自己要用的装备和强化材料')]);
  }
  function orders(gui, st, p) {
    var r = rec(p), daily = LDShop.todayOrders(p);
    daily.forEach(function (k, i) {
      var o = LDShop.cfg.orders[k], xy = grid(i), used = r.used[k] || 0;
      var full = r.orders >= LDShop.quota(p).daily_orders || r.earned + o.pay > LDShop.quota(p).daily_copper || used >= 1;
      put(gui, xy[0], xy[1], Item.of(o.item), gold(o.name), [
        gray('交货：' + o.count + ' × ' + o.item_name), yellow('报酬：' + o.pay + ' 铜（' + LDShop.cfg.skill_names[o.skill] + '）'),
        used >= 1 ? green('已交') : gray('未交'), used >= 1 ? gray('这张委托已完成') : full ? red('今日额度已满') : yellow('点击交货')
      ], full ? null : function () { act(gui, st, p, function () { return LDShop.transact(p.server, p, 'sell', k); }); });
    });
    if (r.orders >= LDShop.quota(p).daily_orders || daily.every(k => (r.used[k] || 0) >= 1))
      put(gui, 4, 2, Item.of('minecraft:clock'), gold('今日委托已完成'), [gray('北京时间明天零点换新委托')]);
    quotaItem(gui, p, 4, 3);
    try {
      var wk=LDShop.weeklyView(p), status;
      if(wk.pending) status=red('账本有待恢复事务，暂不能领取');
      else if(wk.claimed) status=green('本周已领取');
      else if(wk.available) status=yellow('点击领取 '+wk.coins+' 铜');
      else if(!wk.initialized) status=gray('完成首次有效行动后开始记录');
      else if(!wk.previousComplete) status=gray('首个记录周不补；记录跨过完整自然周后次周可领');
      else if(wk.previousActions===0) status=gray('上周没有有效行动，不产生补回');
      else if(wk.missingDays===0) status=gray('上周每天都有有效行动，无缺勤日补回');
      else status=gray('本周还需完成 '+Math.max(0,2-wk.weekActions)+' 项行动');
      put(gui, 7, 3, Item.of('minecraft:clock'), gold('每周任务与补回'), [
        gray('本周完成 '+wk.weekActions+' 项；上周活动 '+wk.previousActiveDays+' 天'),
        gray('委托交付、料理/工艺首作、领取首领悬赏均可计入'),
        gray('同次批量首作只记1项；不将悬赏领奖当新击杀证明'),
        gray('本周2项可补上周未行动日，每日30铜、最多90铜'),
        gray('首个记录周不补；完整自然周后次周可领，逾期不累积'),status
      ], wk.available && !wk.pending ? function(){act(gui,st,p,function(){return LDShop.transact(p.server,p,'weekly_claim','catchup');});} : null);
    } catch(err) {
      put(gui, 7, 3, Item.of('minecraft:barrier'), red('周补回暂不可用'), [gray('记录待核；原日委托不受影响')]);
    }
    nav(gui, st, p, 'cooperative_project', 3, 4, 'minecraft:oak_sign', '合作 · 自愿筹备清单', [gray('认领分工、成员确认已准备，自行制作保管'), gray('无托管扣料或奖励；单人也可使用')]);
    nav(gui, st, p, 'living_expedition', 2, 4, 'farmersdelight:cod_roll', '生活 · 远征口粮', [gray('查看牧场与渔港料理路线')]);
    if (LDLevel.stage(p) >= 9 || LDShop.projectView(p).active)
      nav(gui, st, p, 'legacy_project', 1, 4, 'minecraft:book', '薪传项目', [gray('个人筹备、分阶段交付与补给选择'), gray(projectHistory(p))]);
    nav(gui, st, p, 'shop_sell', 7, 4, 'minecraft:hopper', '委托之外 · 系统回收', [gray('没有抽到生产委托时，查看余量回收报价'), gray('回收不替你留料，请先留晋升和设备所需')]);
  }
  function cooperativeProject(gui, st, p) {
    nav(gui,st,p,'cooperative_escrow',7,4,'minecraft:chest','旧托管 · 本人权益记录',[gray('保留旧工程交付、退款、领取和待恢复记录'),gray('新清单不改旧合同；不再新建或加入托管')]);
    var model;try {model=XHPlanning.view(p,st.planRef||null);}catch(err){put(gui,4,2,Item.of('minecraft:barrier'),red('筹备清单暂不可用'),[gray(String(err.message||err)),gray('旧托管记录可从右下入口查看')]);return;}
    if(!model.board) {
      put(gui,4,0,Item.of('minecraft:paper'),gold(handbookCfg.cooperative_planning.title),handbookCfg.cooperative_planning.lines.map(gray));
      var page=Math.max(0,Math.min(Number(st.planPage||0),Math.max(0,Math.ceil(model.boards.length/14)-1)));st.planPage=page;
      model.boards.slice(page*14,page*14+14).forEach(function(b,i){var xy=grid(i);
        put(gui,xy[0],xy[1],Item.of('minecraft:oak_sign'),gold(b.name),[gray(b.current?'当前队伍或个人用途清单':'本人参与过的旧队伍清单'),gray('只汇总成员声明，历史确认不代表实物已交付')],function(){st.planRef=b.id;go(gui,st,p,'cooperative_project');});});
      if(!model.boards.length)put(gui,4,2,Item.of('minecraft:book'),gold('先选一个共同用途'),[gray('小批量炼钢或自然生长供源；单人也可使用')]);
      if(page>0)put(gui,1,3,Item.of('minecraft:arrow'),gold('上一页'),[],function(){st.planPage--;go(gui,st,p,'cooperative_project');});
      if((page+1)*14<model.boards.length)put(gui,7,3,Item.of('minecraft:arrow'),gold('下一页'),[],function(){st.planPage++;go(gui,st,p,'cooperative_project');});
      nav(gui,st,p,'cooperative_templates',1,4,'minecraft:book','选择用途清单',[gray('已有同用途清单会直接打开'),gray('物资自行制作保管；没有托管完工领奖')]);return;
    }
    var view=model.board,b=view.record,mine=view.mine,prefix={ref:b.id,quote:view.quote};
    function declare(kind,line) {act(gui,st,p,function(){return XHPlanning.act(p,{kind:kind,ref:prefix.ref,quote:prefix.quote,line:line}).message;});}
    put(gui,4,0,Item.of('minecraft:paper'),gold(b.definition.name),[gray(b.definition.purpose),gray('数量是可替代建议；只记成员确认，不检测物资或运行')]);
    put(gui,4,1,Item.of('minecraft:book'),gold('另外需要先备好'),b.definition.prerequisites.map(gray));
    b.definition.tasks.forEach(function(t,i){
      var holder=view.holders[i],own=holder===String(p.uuid),old=mine&&mine.lines[i].status>0;
      var lines=[gray('建议：').append(itemsText(t.items)),gray(t.note),
        holder?gray('认领：'+b.members[holder].name+(view.ready[i]?' · 成员确认已准备':' · 筹备中')):gray('当前无人有效认领'),
        gray('成员确认不代表系统检测，不转移任何物品')];
      var left=null;
      if(own) {lines.push(yellow(view.ready[i]?'左键撤回已准备，保留认领':'左键：我确认已准备（自述）'));left=function(){declare(view.ready[i]?'unprepare':'prepare',i);};}
      else if(!holder&&view.current) {lines.push(yellow('左键认领此项；可按已有条件替代建议'));left=function(){declare('claim',i);};}
      if(old)lines.push(yellow('右键撤回本人认领/旧声明，不改队友记录'));
      if(mine&&mine.lines[i].changedAt)lines.push(gray('本人最近声明：'+mine.lines[i].changedAt));
      put(gui,1+i*2,2,Item.of(t.items[0].id),gold(t.name),lines,left,old?function(){declare('withdraw',i);}:null);
    });
    var history=view.milestones.map(function(x){return x.ready?green(x.name+' · 当前自述已齐'):gray(x.name+' · 尚未齐');});
    history.push(gray('撤回/队员离开可使当前里程碑回落；无奖励'));
    view.members.forEach(function(x){history.push(gray(x.name+' · '+(!x.current?'已非当前队员':!x.joined?'已退出清单':'当前成员')+' · 曾自述备好'+x.everPrepared+'项'));});
    put(gui,4,3,Item.of('minecraft:oak_sign'),gold('共同声明与历史'),history);
    put(gui,1,4,Item.of('minecraft:arrow'),gold('清单列表'),[],function(){delete st.planRef;go(gui,st,p,'cooperative_project');});
    if(mine&&mine.joined)put(gui,4,4,Item.of('minecraft:arrow'),gold('退出并撤回本人当前声明'),[gray('历史自述保留；本人不再占用分工'),gray('发起人也只影响自己，物品仍由各人保管')],function(){declare('leave');});
    else if(!view.current)put(gui,4,4,Item.of('minecraft:paper'),gold('本人旧队伍历史'),[gray('可撤回本人的旧声明；不能替当前队员确认')]);
  }
  function cooperativeTemplates(gui,st,p) {
    var model;try {model=XHPlanning.view(p);}catch(err){put(gui,4,2,Item.of('minecraft:barrier'),red('清单暂不可用'),[gray(String(err.message||err))]);return;}
    model.templates.forEach(function(t,i){
      var lines=[gray(t.definition.purpose),gray('数量是建议，可复用已有设施或原生替代'),yellow('左键：当前队伍清单，无队伍则个人清单'),yellow('右键：个人清单（即使已有队伍）')];
      function choose(solo) {
        var ref=solo?t.soloRef:t.ref;
        if(model.boards.some(function(b){return b.id===ref;})){st.planRef=ref;go(gui,st,p,'cooperative_project');return;}
        act(gui,st,p,function(){var result=XHPlanning.act(p,{kind:'create',templateId:t.id,solo:solo,quote:solo?t.soloQuote:t.quote});st.planRef=result.ref;st.page='cooperative_project';return result.message;});
      }
      put(gui,2+i*4,2,Item.of(t.definition.icon),gold(t.definition.name),lines,function(){choose(false);},function(){choose(true);});
    });
  }
  function cooperativeEscrowList(gui,st,p) {
    var model;try{model=XHCooperative.legacyList(p);}catch(err){put(gui,4,2,Item.of('minecraft:barrier'),red('旧记录待核'),[gray(String(err.message||err)),gray('原数据保留，不会自动清除或补发')]);return;}
    put(gui,4,0,Item.of('minecraft:chest'),gold('旧托管 · 仅本人既有权益'),[gray('原锚点、冻结合同、投入/领取/待恢复记录保留'),gray('不再新建或新加入；既有成员仍按原合同处理')]);
    var page=Math.max(0,Math.min(Number(st.escrowPage||0),Math.max(0,Math.ceil(model.records.length/14)-1)));st.escrowPage=page;
    model.records.slice(page*14,page*14+14).forEach(function(r,i){var xy=grid(i);put(gui,xy[0],xy[1],Item.of('minecraft:paper'),gold(r.active?'本人进行中的旧工程':'本人旧记录'),[gray(r.ref),gray(r.entry?r.entry.claimed?'已领取记录保留':'原参与/贡献记录保留':'锚点或待恢复引用保留')],function(){st.escrowRef=r.ref;go(gui,st,p,'cooperative_escrow_record');});});
    if(!model.records.length)put(gui,4,2,Item.of('minecraft:paper'),gold(model.pending?'本人有原事务待恢复':'未列出本人旧托管记录'),[gray(model.pending?'请本人重连沿原恢复入口处理，不自动补发':'这是按当前可读记录列举，不会删除历史数据')]);
    if(page>0)put(gui,1,3,Item.of('minecraft:arrow'),gold('上一页'),[],function(){st.escrowPage--;go(gui,st,p,'cooperative_escrow');});
    if((page+1)*14<model.records.length)put(gui,7,3,Item.of('minecraft:arrow'),gold('下一页'),[],function(){st.escrowPage++;go(gui,st,p,'cooperative_escrow');});
  }
  function cooperativeEscrow(gui, st, p) {
    var model;try {model=XHCooperative.legacyView(p,st.escrowRef);}catch(err){put(gui,4,2,Item.of('minecraft:barrier'),red('旧托管记录待恢复'),[gray(String(err.message||err)),gray('数据保留，请本人沿原重连恢复，不猜测补发')]);return;}
    var v=model.project;
    function transact(kind,key) { act(gui,st,p,function(){return LDShop.transact(p.server,p,kind,key);}); }
    var terms=[gray('全队共同筹备一套；各工作包原料换等量原生成果'),gray('谁交一整包，谁得该包成果；不按材料件数比价值'),gray('全部到齐后各领本人份额；不代表亲手制造或建好设施'),gray('未完工可退本人原料；完工后只能领取，不能退料'),gray('只用主背包原始物品；不足一包或空间不足整笔拒绝')];
    put(gui,4,0,Item.of('minecraft:book'),gold('旧托管冻结合同'),terms);
    nav(gui,st,p,'cooperative_escrow',1,4,'minecraft:arrow','本人旧托管列表',[gray('按原工程编号寻址，不迁移或删记录')]);
    var mine=v.mine, joined=mine && mine.joined, prefix=v.ref+'|'+v.quote;
    v.anchor.definition.tasks.forEach(function(t,i){
      var lines=[gray('全队投入 '+(v.unknown?'待核':v.pending?v.min[i]+'～'+v.max[i]:v.totals[i])+'/'+t.units+' 包；本人 '+(mine?mine.units[i]:0)+' 包'),
        gray('本次一包需：').append(itemsText(t.inputs)),green('本包成果归本人：').append(itemsText(t.outputs)),
        yellow('全工程到齐后才可领取；本次不立即发成果')];
      var enabled=joined && v.allowed && !v.pending && !v.selfPending && !v.complete && v.totals[i]<t.units;
      lines.push(enabled?yellow('点击交付一整包；只扣本包'):gray(v.complete?'共同筹备已完成':v.pending?'相关成员事务待重连恢复':!joined?'先加入再交料':!v.allowed?'已离队，可退料或完工后领取':'这项已交齐'));
      put(gui,1+i*2,2,Item.of(t.icon),gold(t.name),lines,enabled?function(){transact('coop_deliver',prefix+'|'+i);}:null);
    });
    var people=v.rows.map(function(r){return gray(r.entry.name+'：'+r.entry.units.join('/')+(v.pendingRows.some(function(w){return w.id===r.id;})?' 上笔待确认':r.entry.claimed?' 已领':r.entry.joined?' 参与中':' 已退出'));});
    v.pendingRows.forEach(function(w){people.push(yellow('待恢复：'+w.name+' · '+w.kind));});
    people.unshift(gray('顺序：物流/空罐/通路/照明；数量为工作包'));
    people.push(gray('工程 '+v.ref));
    put(gui,4,3,Item.of('minecraft:paper'),gold('共享进度 · '+v.joined+'/5人'),people);
    if(joined && v.canClaim) {
      var rewards=[];mine.units.forEach(function(n,i){if(n)v.anchor.definition.tasks[i].outputs.forEach(function(x){rewards.push({id:x.id,count:x.count*n});});});
      put(gui,4,4,Item.of('minecraft:chest'),gold('领取本人份额并结束参与'),[green('本人可领：').append(itemsText(rewards)),gray(v.pending?'他人的领取待确认，你的份额独立可领':'离队也可领；背包满则保留权益，下次再领')],function(){transact('coop_claim',prefix);});
    } else if(joined && v.canLeave)put(gui,4,4,Item.of('minecraft:arrow'),gold('退回本人全部原料并退出'),[gray('未完工：本人投入原样返还；共享进度相应减少'),gray('不会拿走队友原料；空间不足整体拒绝'),gray(v.pending?'未决结果均未完工，本人原料可独立退回':'发起人退出后，队友仍可继续或退回各自原料'),green('本人退料：').append(itemsText((function(){var a=[];mine.units.forEach(function(n,i){if(n)v.anchor.definition.tasks[i].inputs.forEach(function(x){a.push({id:x.id,count:x.count*n});});});return a;})()))],function(){transact('coop_leave',prefix);});
    else if(v.pending || v.selfPending)put(gui,4,4,Item.of('minecraft:clock'),red(v.selfPending?'本人事务待恢复':'完工或原记录待确认'),[gray('待恢复：'+v.pendingRows.map(function(w){return w.name;}).join('、')),gray(v.unknown?'缺少一致前后证据，须相关成员重连':'最后投入结果可能影响完工，须相关成员重连'),gray('本人权益保留，不自动补发或保证到期退款')]);
    else put(gui,4,4,Item.of('minecraft:paper'),gold('旧记录保留'),[gray('不新增参与者；只处理本人既有合同与权益')]);
  }
  function legacyProject(gui, st, p) {
    var state = LDShop.projectView(p), defs = LDShop.projectDefinitions(), active = state.active;
    if (Number(state.version) !== 1) {
      put(gui, 4, 2, Item.of('minecraft:barrier'), red('项目记录版本不兼容'), [gray('请联系管理员，不会自动覆盖进度')]); return;
    }
    var recent = state.lastCompletion;
    put(gui, 4, 4, Item.of('minecraft:book'), gold('个人筹备记录'), [gray(projectHistory(p)),
      gray(recent ? '上次：' + recent.day + ' · ' + recent.name : '旧记录保留完成次数，没有补写历史奖励'),
      gray(recent ? '领取：' + recent.reward : '完成后记录本次成果；不检测建筑建成')]);
    if (!active) {
      var routeId=st.projectRoute, selected = routeId && defs[routeId];
      if (selected) {
        selected.rewards.forEach(function(reward, i) {
          var phases = reward.phases || selected.phases;
          var lines = [gray(reward.use || selected.description), Text.gray(Text.of('领取：').append(itemsText(reward.items)))];
          if (reward.items.some(function(row) { return row.id==='ars_nouveau:relay_splitter'; })) {
            lines.push(gray('十阶委托装配：交材料取得成套成果'));
            lines.push(gray('分流链接器原配方不耗魔源，可代附魔台装配'));
            lines.push(gray('不代表本人附魔台加工或研究完成，也不授首作'));
          }
          phases.forEach(function(phase, n) { lines.push(Text.gray(Text.of((n+1) + '. ' + phase.name + '：').append(itemsText(phase.items)))); });
          lines.push(gray('点击选择此成果并开始；开始后不换路线或成果'));
          lines.push(gray('每天最多开始一项，可跨日交付；不发金币'));
          put(gui, 2 + i * 4, 2, Item.of(reward.items[0].id), gold('筹备 · ' + reward.name), lines, function() {
            act(gui, st, p, function() { return LDShop.transact(p.server,p,'project_start',routeId+'|'+i); });
          });
        });
        put(gui, 1, 4, Item.of('minecraft:arrow'), gold('重选专精路线'), [gray('查看四类用途与完成记录')], function() { delete st.projectRoute; go(gui,st,p,'legacy_project'); });
      } else {
        Object.keys(defs).forEach(function(id, i) {
          var d = defs[id], counts=state.rewardCounts||{}, lines = [gray(d.description)];
          d.rewards.forEach(function(reward, n) {
            lines.push(gray(reward.name + ' · 本版完成 ' + Number(counts[id+'|'+d.revision+'|'+n]||0) + ' 次'));
            lines.push(gray(reward.use || '查看具体投入与成果'));
          });
          lines.push(gray('本路线累计完成 ' + Number(state.completed[id] || 0) + ' 次（含旧版）'));
          lines.push(yellow('点击查看两种成果及各自账单，此步不开始'));
          put(gui, 1 + i * 2, 2, Item.of(d.icon), gold(d.name), lines, function() { st.projectRoute=id; go(gui,st,p,'legacy_project'); });
        });
        put(gui, 4, 3, Item.of('minecraft:paper'), gold('按需要扩建，再选筹备成果'), [gray('提供委托装配；不记本人研究或制作首作'), gray('也可自行按原生配方制造；旧快照清单保留')]);
        nav(gui, st, p, 'orders', 1, 4, 'minecraft:paper', '返回委托', [gray('项目不占每日委托单数，也不发金币')]);
      }
      nav(gui, st, p, 'handbook_materials', 7, 4, 'minecraft:crafting_table', '材料与原生用途', [gray('保留自用晋升和生产材料，再安排项目')]);
      return;
    }
    if (!LDShop.projectValid(state)) {
      put(gui, 4, 2, Item.of('minecraft:barrier'), red('项目记录不可用'), [gray('进度保留，请联系管理员')]); return;
    }
    var d = active.definition, phase = LDShop.projectPhase(active), planned=active.rewardIndex;
    put(gui, 4, 0, Item.of(d.icon), gold(d.name), [gray('只记本人交付，不检测建筑或共有权'), gray('本路线累计 ' + Number(state.completed[active.id] || 0) + ' 次'),
      gray(planned===undefined ? '旧版项目：全部交付后原奖励二选一' : '本次成果：' + d.rewards[planned].name)]);
    d.phases.forEach(function(row, i) {
      put(gui, 1 + i * 3, 1, Item.of(i < phase ? 'minecraft:lime_dye' : i === phase ? 'minecraft:yellow_dye' : 'minecraft:gray_dye'), gold((i+1) + '. ' + row.name),
        [gray(i < phase ? '已完成' : i === phase ? '正在筹备' : '等待前一阶段'), Text.gray(itemsText(row.items))]);
    });
    if (phase < 3) d.phases[phase].items.forEach(function(row, i) {
      var done=active.done[phase][i];
      put(gui, 3 + i * 2, 2, Item.of(row.id), itemName(row.id), [gray('本阶段交付 ' + row.count + ' 个'), done ? green('已交付') : yellow('点击从主背包交付'), gray('材料不足不会扣除；请先留自用材料')], done ? null : function() {
        act(gui, st, p, function() { return LDShop.transact(p.server,p,'project_deliver',active.token+'|'+phase+'|'+i); });
      });
    });
    else d.rewards.forEach(function(row, i) {
      if (planned!==undefined && i!==planned) return;
      put(gui, planned===undefined ? 3 + i * 2 : 4, 2, Item.of(row.items[0].id), gold('领取 · ' + row.name), [Text.gray(itemsText(row.items)), gray(row.use || '原项目补给'),
        yellow(planned===undefined ? '二选一，领取后结算本项目' : '领取开始时选择的成果并结算'), gray('背包空间不足不会完成')], function() {
        act(gui, st, p, function() { return LDShop.transact(p.server,p,'project_claim',active.token+'|claim|'+i); });
      });
    });
    var progressLines=[gray(phase===3 ? '领取后记入个人次数和上次成果' : '两项均交付后进入下一阶段'), gray('材料可以交换；可独立完成；每天最多开始一个')];
    if (planned!==undefined) progressLines.push(Text.gray(Text.of('筹备成果：').append(itemsText(d.rewards[planned].items))));
    put(gui, 4, 3, Item.of('minecraft:paper'), gold(phase===3 ? '全部筹备完成' : '当前阶段 ' + (phase+1) + '/3'), progressLines);
    nav(gui, st, p, 'orders', 1, 4, 'minecraft:paper', '委托与供货', [gray('项目与每日委托分别记录')]);
    nav(gui, st, p, 'shop', 7, 4, 'minecraft:bricks', '建材与补给', [gray('自行购买和建设')]);
  }
  function featuredLine() {
    return '今日高价：' + LDShop.featured().map(function (k) { return LDShop.cfg.system.sell[k].name; }).join('、');
  }
  // T15：买卖两页沿用 7,5 切换；行情和上次结果写在 4,5。
  function shopStatus(gui, p) {
    var v = last[String(p.uuid)], lines = v ? wrap(v.msg, 26).map(function (s) { return v.ok ? gray(s) : red(s); }) : [];
    lines.unshift(gray(featuredLine()));
    put(gui, 4, 5, Item.of('minecraft:paper'), gold('卖得越多越便宜，每天回升一半'), lines);
    put(gui, 2, 5, Item.of('lightmanscurrency:coin_copper'), gold('身上 ' + coins(p) + ' 铜'), []);
  }
  // 每份仍走原事务；部分成交后保留实际成交回执。
  function buyMany(server, p, kind, key, n) {
    var w = JsonIO.read('kubejs/config/liandong_y14_text.json');
    var g = kind === 'sysbuy' ? LDShop.cfg.system.buy[key] : LDShop.cfg.island[String(key).split('/')[0]].goods[String(key).split('/')[1]];
    var done = 0, reason = '';
    for (var i = 0; i < n; i++) {
      try { LDShop.transact(server, p, kind, key); done++; }
      catch (err) { reason = failureMessage(err); console.warn('[菜单] 批量购买 ' + err); break; }
    }
    var msg = String(w.buy_result).replace('{done}', done).replace('{total}', n).replace('{cost}', done * g.cost);
    if (reason) msg += String(w.buy_stop).replace('{reason}', reason);
    return msg;
  }
  function shop(gui, st, p) {
    Object.keys(LDShop.cfg.system.buy).forEach(function (k, i) {
      var g = LDShop.cfg.system.buy[k], xy = grid(i);
      function buy(n) {
        act(gui, st, p, function () {
          return buyMany(p.server, p, 'sysbuy', k, n);
        });
      }
      put(gui, xy[0], xy[1], Item.of(g.item), gold(g.name), [gray(g.count + ' 个 · ' + g.cost + ' 铜'), gray(String(y14.buy_total).replace('{cost}', 4 * g.cost)), yellow('左键买一份 · Shift 左键买四份')],
        function () { buy(1); }, null, function () { buy(4); });
    });
    nav(gui, st, p, 'shop_sell', 7, 5, 'minecraft:hopper', '去卖', [gray('杂物和机器产出都能换铜')]);
    shopStatus(gui, p);
  }
  function shopSell(gui, st, p) {
    Object.keys(LDShop.cfg.system.sell).forEach(function (k, i) {
      var g = LDShop.cfg.system.sell[k], xy = grid(i), price = LDShop.price(k);
      var high = LDShop.featured().indexOf(k) >= 0, arrow = price > g.pay ? ' ↑' : price < g.pay ? ' ↓' : '';
      put(gui, xy[0], xy[1], Item.of(g.item), gold((high ? '高价 ' : '') + g.name + ' ×' + g.count + ' → ' + price + ' 铜' + arrow),
        [price < 1 ? red('最近收得太多了，过两天价钱会回来。') : yellow('左键卖一份'), gray('卖得越多越便宜，每天回升一半')],
        function () { act(gui, st, p, function () { return LDShop.transact(p.server, p, 'syssell', k); }); });
    });
    nav(gui, st, p, 'shop', 7, 5, 'minecraft:chest', '去买', [gray('基础材料、经验瓶、背包')]);
    shopStatus(gui, p);
  }
  // H8b：岛上师傅页。只卖本岛专卖的货，只有主城岛上能买（islebuy 里再核一次维度）。
  function isle(gui, st, p, key) {
    var c = LDShop.cfg.island && LDShop.cfg.island[key];
    if (!c) return;
    Object.keys(c.goods).forEach(function (k, i) {
      var g = c.goods[k];
      function buy(n) {
        act(gui, st, p, function () {
          return buyMany(p.server, p, 'islebuy', key + '/' + k, n);
        });
      }
      put(gui, 1 + i, 1, Item.of(g.item, g.count), Text.gold(Text.of('')).append(itemName(g.item)),
        [gray(g.count + ' 个 · ' + g.cost + ' 铜'), gray('只在这里卖'), gray(String(y14.buy_total).replace('{cost}', 4 * g.cost)), yellow('左键买一份 · Shift 左键买四份')],
        function () { buy(1); }, null, function () { buy(4); });
    });
    nav(gui, st, p, c.col, 2, 3, 'minecraft:book', '看这个方向的收藏进度', []);
    put(gui, 2, 5, Item.of('lightmanscurrency:coin_copper'), gold('身上 ' + coins(p) + ' 铜'), []);
    statusItem(gui, p);
  }
  function travel(gui, st, p) {
    nav(gui, st, p, 'services', 1, 1, 'minecraft:map', '旅行服务',
      [gray('先看目的地与费用，确认后付款'), gray('已有回城与回野外入口免费')]);
    nav(gui, st, p, 'homes', 2, 1, 'minecraft:white_bed', '我的家',
      [gray('选家回去，或把当前位置保存为家/远行点'), gray('覆盖旧位置前会再次确认')]);
    commandButton(gui, st, p, 5, 1, 'minecraft:ender_pearl', '回到上一个位置', 'back', [gray('死亡或传送后，可以从这里回去')]);
    commandButton(gui, st, p, 6, 1, 'minecraft:compass', '随机远行', 'rtp');
    // 主城格：城里给「回野外」，城外给「回主城」；动作在 LDHub，这里只转调。
    // 11-04 取消生存世界出生点，原「出生点」格（第 4 格）让给主城格。
    safe('主城格', function () {
      var inHub = String(p.serverLevel().dimension) === 'liandong:hub';
      put(gui, 4, 1, Item.of(inHub ? 'minecraft:oak_door' : 'minecraft:lodestone'), gold(inHub ? '回野外' : '回主城'),
        inHub ? [gray('回到进城前的位置，可能仍有危险'), gray('没有记录就回床或世界出生点'), yellow('点击执行')] :
          [gray('去云上的主城：出生点、商店、委托、讨伐门'), gray('回程用主城里的回野外'), yellow('点击执行')],
        function () {
          var ok = true, msg;
          try { close(p); msg = String(inHub ? LDHub.fromHub(p) : LDHub.toHub(p)); }
          catch (err) { ok = false; msg = failureMessage(err); console.warn('[菜单] 回主城 ' + err); }
          setLast(p, ok, msg);
          safe('主城提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
        });
    });
    // H6 铺子格：领过楼的人随时回自己的楼；没领就写去哪领（同一个功能只这一处入口）。
    safe('铺子格', function () {
      var mine = LDHub.plotOf(p);
      put(gui, 3, 1, Item.of(mine ? 'minecraft:barrel' : 'minecraft:oak_sign'), gold('我的铺子'),
        mine ? [gray(mine.name + ' · ' + mine.isle), yellow('点击回自己的楼')] :
          [gray('还没领楼'), gray('去中央广场找房管领一栋'), gray('领了就能在里面摆售货机')],
        mine ? function () {
          var ok = true, msg;
          try { close(p); msg = String(LDHub.plotBack(p)); }
          catch (err) { ok = false; msg = failureMessage(err); console.warn('[菜单] 回铺子 ' + err); }
          setLast(p, ok, msg);
          safe('铺子提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
        } : null);
    });
    var ws = waystones(p);
    if (!ws || !ws.length) {
      put(gui, 4, 3, Item.of('minecraft:paper'), gold(ws ? '还没有点亮的传送石碑' : '暂时读不到'),
        [gray('野外找到传送石碑，右键点亮就会出现在这里')]); return;
    }
    ws.slice(0, 21).forEach(function (w, i) {
      safe('石碑格', function () {
        var xy = [1 + i % 7, 2 + Math.floor(i / 7)], pos = w.getPos();
        put(gui, xy[0], xy[1], Item.of('waystones:waystone'), gold(w.getName().getString() || '无名石碑'),
          [gray(dimName(w.getDimension().location()) + ' · ' + pos.getX() + ', ' + pos.getY() + ', ' + pos.getZ()), yellow('点击执行')], function () {
            safe('石碑传送', function () {
              close(p);
              var WS = Java.loadClass('net.blay09.mods.waystones.api.WaystonesAPI');
              var Flags = Java.loadClass('net.blay09.mods.waystones.api.TeleportFlags');
              var r = WS.createDefaultTeleportContext(p, w, function (ctx) { ctx.addFlag(Flags.INVENTORY_BUTTON); });
              if (r.left().isPresent() && !WS.tryTeleport(r.left().get()).right().isPresent()) return;
              var msg = '现在传不过去（冷却中或经验不够）';
              setLast(p, false, msg); p.setStatusMessage(red(msg));
            });
          });
      });
    });
  }
  function hubWarp(gui, st, p) {
    LDHub.cfg.warps.forEach(function (w, i) {
      var dx = p.getX() - w.x - 0.5, dy = p.getY() - w.y, dz = p.getZ() - w.z - 0.5;
      var here = LDHub.isHub(p) && dx * dx + dy * dy + dz * dz <= 32 * 32;
      put(gui, 1 + i % 7, 1 + Math.floor(i / 7), Item.of(w.icon), gold(w.name),
        [gray(w.has), gray('灵萤 ' + LDHubTreasure.progress(p, w.id).done + '/' + LDHubTreasure.progress(p, w.id).total), here ? green('你在这里') : yellow('点击前往')], here ? null : function () {
          var ok = true, msg;
          try { close(p); msg = String(LDHub.warp(p, w.id)); }
          catch (err) { ok = false; msg = failureMessage(err); console.warn('[菜单] 摆渡 ' + err); }
          setLast(p, ok, msg);
          safe('摆渡提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
        });
    });
    // H6 铺子行：已开张的楼按房主列出来，点一下直接去逛；这也是逛别人铺子的唯一入口。
    var list = LDHub.shops(p.server).slice(0, 14);
    if (!list.length) {
      put(gui, 1, 3, Item.of('minecraft:paper'), gold('还没有人开铺子'), [gray('去中央广场找房管领一栋楼，摆上售货机')]);
      return;
    }
    list.forEach(function (s, i) {
      put(gui, 1 + i % 7, 3 + Math.floor(i / 7), head(s.owner), gold(s.owner + ' 的铺子'),
        [gray(s.name + ' · ' + s.isle), yellow('点击去逛')], function () {
          var ok = true, msg;
          try { close(p); msg = String(LDHub.plotVisit(p, s.id)); }
          catch (err) { ok = false; msg = failureMessage(err); console.warn('[菜单] 逛铺子 ' + err); }
          setLast(p, ok, msg);
          safe('逛铺子提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
        });
    });
  }
  function serviceAction(p, fn) {
    close(p);
    try { p.tell(green(fn())); }
    catch (err) {
      var msg = failureMessage(err);
      setLast(p, false, msg); p.tell(red(msg)); console.warn('[菜单] 旅行服务 ' + err);
    }
  }
  // 所有猎场报价入口共用同一份行前准备，确认付款前也可查看。
  function huntingPreparation(key) {
    var risks = {
      hunting_1: 'I：僵尸、尸壳与蜘蛛；带护甲、武器和食物',
      hunting_2: 'II：骷髅远射、流浪者迟缓及沼骸毒箭；用盾牌和掩体',
      hunting_3: 'III：女巫药水、苦力怕与骷髅；保持距离、留好退路',
      hunting_4: 'IV：远射、蜘蛛、爆炸、女巫药水与末影人；控制距离，准备牛奶和退路',
      hunting_5: 'V：北面负Z是减速弓手与蜘蛛；南面正Z是毒箭与小体型蜘蛛；备盾、食物与牛奶',
      hunting_6: 'VI：重甲骑士、重型骷髅和壮汉；逐个拉开，备盾、食物与退路'
    };
    if (!risks[key]) return [];
    var lines = [yellow(risks[key]), gray('备粮：种小麦做面包，或在系统商店购买'),
      gray('备盾：木板与铁锭制作；铁桶可制作或在商店购买'),
      gray('铁桶向牛取奶可清除药水效果，也会清除有益效果'),
      gray('留意体温及天气；出发前保存家，低血量及时撤退'),
      gray('传送页可免费回主城；回野外会回到进城前的位置')];
    if (key === 'hunting_3') lines.push(gray('遗迹随机补给：石英可升级学徒书，墨水可做卷轴'));
    if (key === 'hunting_4') lines.push(gray('遗迹随机补给铜板、魔花纤维、魔源、箭或墨水；自然怪物在暗处生成'));
    if (key === 'hunting_6') lines.push(gray('自然生成受光照与原生条件限制；夜间或暗处寻找，不保证数量'), gray('原生掉落有暗金属碎片及其他材料；未用遗迹箱有9碎片、4铁锭、8红石'), gray('9碎片合一堆，高炉熔为暗金属锭；可免费回城，不保证路费回本'));
    if (key === 'hunting_5') lines.push(gray('北线箱主料赛特斯水晶4–8；南线箱主料奥术精华4–8，按箱所在侧分配'), gray('水晶接压印/线缆；精华8另备钢1制奥术锭，锭4另备钻石1制法力戒指'), gray('去过的区域/箱子可能已用；不能保证现场空闲、遗迹位置或产出频率'));
    return lines;
  }
  function quoteService(gui, st, p, key) {
    act(gui, st, p, function () {
      st.pendingService = LDServices.quote(p, key); st.page = 'service_confirm';
      return '请核对目的地和费用后确认';
    });
  }
  function services(gui, st, p) {
    Object.keys(LDServices.cfg.services).forEach(function (key, i) {
      var offer = LDServices.preview(p, key);
      put(gui, 1 + (i % 4) * 2, 1 + Math.floor(i / 4), Item.of(offer.icon), gold(offer.name), [
        gray('基础 ' + offer.base + ' 铜 · 当前 ' + offer.cost + ' 铜'),
        gray('按综合等级折扣，最低六折'),
        offer.available ? yellow('点击核对行程，尚不扣费') : red(offer.reason)
      ].concat(huntingPreparation(key)), offer.available ? function () {
        quoteService(gui, st, p, key);
      } : null);
    });
    var pending = LDServices.receipt(p);
    if (pending && (pending.state === 'paid' || pending.state === 'travelling')) {
      put(gui, 2, 3, Item.of('minecraft:ender_pearl'), green('继续已付款行程'),
        [gray(pending.name + ' · 已付款 ' + pending.cost + ' 铜'), yellow('继续行程，无需再次付费')], function () {
          serviceAction(p, function () { return LDServices.confirm(p, pending.id); });
        });
      if (pending.state === 'paid') put(gui, 6, 3, Item.of('lightmanscurrency:coin_copper'), gold('退回行程费'),
        [gray('尚未到达可退回原价 ' + pending.cost + ' 铜'), gray('请预留找零所需的主背包空间')], function () {
          serviceAction(p, function () { return LDServices.refund(p, pending.id); });
        });
    }
    put(gui, 4, 4, Item.of('minecraft:paper'), gold('付款范围'), [
      gray('主背包硬币 ' + coins(p) + ' 铜'), gray('报价与结算统一用铜币，1 金币 = 100 铜'),
      gray('钱包、银行、末影箱内硬币须先取到主背包'), gray('零余额仍可使用传送页的免费回主城/回野外')]);
  }
  function serviceConfirm(gui, st, p) {
    var request = st.pendingService;
    if (!request) { st.page = 'services'; services(gui, st, p); return; }
    put(gui, 4, 1, Item.of('minecraft:map'), gold(request.name), [
      gray(request.destination.dim + ' · ' + Math.floor(request.destination.x) + ', ' + request.destination.y + ', ' + Math.floor(request.destination.z)),
      yellow('本次费用 ' + request.cost + ' 铜 · 主背包 ' + coins(p) + ' 铜'),
      gray('报价有效 ' + LDServices.cfg.quote_seconds + ' 秒，价格变化时重新报价'),
      gray('钱包、银行、末影箱内的币不直接扣取')].concat(huntingPreparation(request.key)));
    put(gui, 2, 3, Item.of('minecraft:lime_dye'), green('确认付款并出发'), [yellow('只扣本次报价，重复点击不重复扣费')], function () {
      serviceAction(p, function () { return LDServices.confirm(p, request.id); });
    });
    put(gui, 6, 3, Item.of('minecraft:arrow'), gold('返回路线'), [gray('返回不扣费')], function () {
      st.pendingService = null; go(gui, st, p, 'services');
    });
  }
  // H6 房管页：只做两件事——领一栋空楼、退自己那栋。回铺子在传送页，逛别人的铺子在摆渡页。
  function hubPlot(gui, st, p) {
    var mine = LDHub.plotOf(p);
    LDHub.plots.forEach(function (plot, i) {
      var o = LDHub.plotOwner(p.server, plot.id), x = 1 + i % 7, y = 1 + Math.floor(i / 7);
      if (o && o.uuid === String(p.uuid)) {
        put(gui, x, y, Item.of('minecraft:oak_door'), gold(plot.name + '（你的铺子）'),
          [gray(plot.isle), green('这栋楼是你的'), gray('回楼：传送页「我的铺子」'), yellow('点击退房：要先把自己放的方块拆干净')], function () {
            act(gui, st, p, function () { return LDHub.releasePlot(p, plot.id); });
          });
      } else if (o) {
        put(gui, x, y, head(o.name), gold(plot.name + '（已开张）'),
          [gray(plot.isle), gray('房主：' + o.name), gray('从摆渡页点「' + o.name + ' 的铺子」去逛')]);
      } else {
        put(gui, x, y, Item.of('minecraft:spruce_door'), gold(plot.name),
          [gray(plot.isle), gray('还没人领'), mine ? gray('你已经领了「' + mine.name + '」') : yellow('点击领下这栋楼')],
          mine ? null : function () { act(gui, st, p, function () { return LDHub.claimPlot(p, plot.id); }); });
      }
    });
    put(gui, 4, 4, Item.of('minecraft:paper'), gold('怎么开铺子'), [
      gray('领了楼，在自己楼里就能放方块'), gray('摆上莱特曼售货机，别人从摆渡页来买'),
      gray('传送页「我的铺子」随时回来'), gray('楼的原建筑拆不动，退房前拆干净自己放的')]);
    statusItem(gui, p);
  }
  function tools(gui, st, p) {
    [['crafting', 'minecraft:crafting_table', '工作台'], ['stonecutter', 'minecraft:stonecutter', '切石机'],
      ['anvil', 'minecraft:anvil', '铁砧'], ['smithing', 'minecraft:smithing_table', '锻造台']].forEach(function (r, i) {
      commandButton(gui, st, p, 1 + i * 2, 2, r[1], r[2], r[0], [gray('随身打开，无需等级')]);
    });
  }
  var HOME_NAMES = [{id: 'home', name: '家'}, {id: 'expedition', name: '远行点'}, {id: 'outpost', name: '第二基地'}];
  function homeLabel(name) {
    var row = HOME_NAMES.filter(function (r) { return r.id === name; })[0];
    return row ? row.name + '（' + name + '）' : name;
  }
  function validHomeName(name) {
    // FTB使用greedyString；禁止空白、引号及分隔符原样进入命令，旧名仍完整列出。
    return !!String(name).length && !/[\s\u0000-\u001f\u007f"'\\;|&/]/.test(String(name));
  }
  function safeHomeName(name) {
    name = String(name);
    if (!validHomeName(name)) throw Error('此旧家名含空格、引号或分隔符，请用FTB Essentials原有 /homes 管理；菜单保留原记录');
    return name;
  }
  function pointData(tag) {
    return {dim: String(tag.getString('dim')), x: Number(tag.getInt('x')), y: Number(tag.getInt('y')), z: Number(tag.getInt('z')),
      xRot: Number(tag.getFloat('xRot')), yRot: Number(tag.getFloat('yRot'))};
  }
  function currentPoint(p) { return pointData(new TeleportPos(p).write()); }
  function pointLine(pos) { return dimName(pos.dim) + ' · ' + pos.x + ', ' + pos.y + ', ' + pos.z; }
  function homeData(p) {
    var opt = FTBEData.getOrCreate(p);
    if (!opt.isPresent()) throw Error('暂时读不到本人的家，请用 /homes 查看');
    var manager = opt.get().homeManager(), names = manager.getNames().toArray(), points = [], stream = manager.destinations();
    try {
      var it = stream.iterator();
      while (it.hasNext()) {
        var e = it.next(); points.push({name: String(e.name()), point: pointData(e.destination().write())});
      }
    } finally { stream.close(); }
    var rows = [];
    for (var i = 0; i < names.length; i++) {
      var name = String(names[i]), pos = points.filter(function (r) { return r.name === name; })[0];
      if (!pos) throw Error('家位置暂时读不到，请重开菜单');
      rows.push({name: name, label: homeLabel(name), point: pos.point, safe: validHomeName(name), existing: true});
    }
    rows.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return {rows: rows, used: rows.length, max: LDLevel.homeLimit(p)};
  }
  // 准备覆盖只做只读快照；按钮第二次点击才进入saveHome。
  function prepareHomeSave(p, name) {
    name = safeHomeName(name);
    var data = homeData(p), old = data.rows.filter(function (r) { return r.name === name; })[0];
    if (!old && !HOME_NAMES.some(function (r) { return r.id === name; })) throw Error('新位置只使用家、远行点、第二基地三个默认名称');
    if (!old && data.used >= data.max) throw Error('家数量已满；可选择已有家更新位置');
    return {name: name, old: old ? old.point : null, point: currentPoint(p), used: false};
  }
  function saveHome(p, request) {
    if (!request || request.used) throw Error('这次保存已处理，请重新选择位置');
    var check = prepareHomeSave(p, request.name);
    if (JSON.stringify(check.old) !== JSON.stringify(request.old) || JSON.stringify(check.point) !== JSON.stringify(request.point)) {
      throw Error('家位置或当前位置已改变，请重新确认');
    }
    request.used = true;
    return run(p, 'sethome', request.name);
  }
  function homeAction(p, fn) {
    try { return fn(); }
    catch (err) {
      var msg = failureMessage(err);
      setLast(p, false, msg); p.tell(red(msg)); console.warn('[菜单] 家管理 ' + err);
    }
  }
  function homes(gui, st, p) {
    homeAction(p, function () {
      var data = homeData(p), rows = data.rows.slice();
      HOME_NAMES.forEach(function (r) {
        if (!rows.some(function (old) { return old.name === r.id; })) {
          rows.push({name: r.id, label: r.name + '（' + r.id + '）', existing: false, safe: true});
        }
      });
      var pages = Math.max(1, Math.ceil(rows.length / 21));
      st.homePage = Math.max(0, Math.min(pages - 1, Number(st.homePage) || 0));
      rows.slice(st.homePage * 21, (st.homePage + 1) * 21).forEach(function (r, i) {
        var xy = grid(i), full = !r.existing && data.used >= data.max;
        var lines = r.existing ? [gray(pointLine(r.point)), yellow('点击选择返回或更新位置')] :
          [gray(full ? '数量已满，可更新已有点' : '尚未保存 · 点击选择当前位置')];
        if (!r.safe) lines = [gray(pointLine(r.point)), red('此家名请用 /homes 管理，原记录保留')];
        if (full) {
          var next = LDLevel.nextConvenience(p);
          if (next) lines.push(gray('Lv' + next.level + ' 可保存' + next.homes + '个家 · 还差 ' + next.xp + ' 经验'));
        }
        put(gui, xy[0], xy[1], Item.of(r.existing ? 'minecraft:white_bed' : 'minecraft:red_bed'), gold(r.label), lines,
          !full ? function () {
            if (!r.safe) { p.tell(red('此家名请用FTB Essentials原有 /homes 管理，菜单保留原记录')); return; }
            st.homeName = r.name; st.pendingHome = null; go(gui, st, p, 'home_detail');
          } : null);
      });
      put(gui, 4, 4, Item.of('minecraft:paper'), gold('已保存 ' + data.used + '/' + data.max + ' · 第' + (st.homePage + 1) + '/' + pages + '页'),
        [gray('家名和位置原样保留；只操作本人记录')]);
      if (st.homePage > 0) put(gui, 1, 4, Item.of('minecraft:arrow'), gold('上一页'), [yellow('点击打开')], function () {
        st.homePage--; go(gui, st, p, 'homes');
      });
      if (st.homePage + 1 < pages) put(gui, 7, 4, Item.of('minecraft:arrow'), gold('下一页'), [yellow('点击打开')], function () {
        st.homePage++; go(gui, st, p, 'homes');
      });
    });
  }
  function homeDetail(gui, st, p) {
    homeAction(p, function () {
      var name = safeHomeName(st.homeName), data = homeData(p), row = data.rows.filter(function (r) { return r.name === name; })[0];
      put(gui, 4, 1, Item.of('minecraft:white_bed'), gold(homeLabel(name)),
        [gray(row ? '旧位置：' + pointLine(row.point) : '此名称尚未保存'), gray('当前位置：' + pointLine(currentPoint(p)))]);
      if (row) put(gui, 2, 2, Item.of('minecraft:ender_pearl'), gold('返回这个家'), [yellow('点击传送，沿用家冷却')], function () {
        homeAction(p, function () { close(p); run(p, 'home', name); });
      });
      if (row || data.used < data.max) put(gui, 6, 2, Item.of('minecraft:red_bed'), gold(row ? '更新为当前位置' : '保存当前位置'),
        [gray(row ? '先查看新旧位置，再确认覆盖' : '新增一个具名位置，不改已有点'), yellow('点击' + (row ? '查看确认' : '保存'))], function () {
          homeAction(p, function () {
            var request = prepareHomeSave(p, name);
            if (request.old) { st.pendingHome = request; go(gui, st, p, 'home_confirm'); }
            else { close(p); saveHome(p, request); }
          });
        });
      else put(gui, 6, 2, Item.of('minecraft:barrier'), red('家数量已满'), [gray('返回列表选择已有点更新位置')]);
    });
  }
  function homeConfirm(gui, st, p) {
    var request = st.pendingHome;
    if (!request || !request.old || request.used) { go(gui, st, p, 'homes'); return; }
    put(gui, 4, 1, Item.of('minecraft:red_bed'), gold('覆盖 ' + homeLabel(request.name)),
      [red('旧位置：' + pointLine(request.old)), green('新位置：' + pointLine(request.point)), gray('确认后只替换这个位置')]);
    put(gui, 2, 3, Item.of('minecraft:lime_dye'), gold('确认覆盖'), [yellow('再次点击才会保存')], function () {
      st.pendingHome = null;
      homeAction(p, function () { close(p); saveHome(p, request); });
    });
    put(gui, 6, 3, Item.of('minecraft:arrow'), gold('保留旧位置'), [yellow('点击返回，不保存')], function () {
      st.pendingHome = null; go(gui, st, p, 'home_detail');
    });
  }
  function players(gui, st, p) {
    var a = p.server.getPlayerList().getPlayers(), other = [];
    for (var i = 0; i < a.size(); i++) if (String(a.get(i).uuid) !== String(p.uuid)) other.push(a.get(i));
    other.sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b)); });
    if (!other.length) put(gui, 4, 2, Item.of('minecraft:paper'), gold('暂时没有其他玩家在线'), []);
    other.slice(0, 28).forEach(function (q, i) {
      var xy = grid(i), n = nameOf(q);
      put(gui, xy[0], xy[1], head(n), gold(n), [gray(dimName(q.level.dimension)), yellow('左键 请求传送 · 右键 邀请入队')],
        function () { safe('请求传送', function () { close(p); run(p, 'tpa', n); }); },
        function () { act(gui, st, p, function () {
          var t = teamData(p); if (!t) throw Error('队伍暂时读不到');
          if (!t.team) run(p, 'teamCreate');
          run(p, 'teamInvite', n); return '已邀请 ' + n;
        }); });
    });
  }
  function playerName(server, uuid) {
    return safe('玩家名', function () {
      var cached = server.getProfileCache().get(uuid);
      return cached.isPresent() ? String(cached.get().getName()) : String(uuid).substring(0, 8);
    }, String(uuid).substring(0, 8));
  }
  function team(gui, st, p) {
    var t = teamData(p);
    put(gui, 4, 1, Item.of('minecraft:white_banner'), gold(teamLine(t)), []);
    if (!t) return;
    if (!t.team) { commandButton(gui, st, p, 4, 4, 'minecraft:white_banner', '建队', 'teamCreate', [], true); return; }
    safe('队员', function () {
      var it = t.team.getMembers().iterator(), i = 0;
      while (it.hasNext() && i < 21) {
        var uuid = it.next(), q = p.server.getPlayerList().getPlayer(uuid), n = q ? nameOf(q) : playerName(p.server, uuid);
        var xy = grid(i++ + 7), captain = String(uuid) === String(t.team.getOwner());
        put(gui, xy[0], xy[1], head(n), q ? green(n + (captain ? '（队长）' : '')) : gray(n + (captain ? '（队长）' : '')), []);
      }
    });
    commandButton(gui, st, p, 4, 4, 'minecraft:oak_door', '离队', 'teamLeave', [], true);
  }
  function claim(gui, st, p) {
    put(gui, 4, 1, Item.of('minecraft:filled_map'), gold('已认领 ' + claimed(p) + ' 块'), []);
    commandButton(gui, st, p, 3, 2, 'minecraft:lime_wool', '认领脚下这块', 'claim', [], true);
    commandButton(gui, st, p, 5, 2, 'minecraft:red_wool', '放弃脚下这块', 'unclaim', [], true);
  }
  function bosses(gui, st, p) {
    bossRows(p).forEach(function (b, i) {
      var xy = grid(i), name = Text.translate('entity.' + b.id.replace(':', '.'));
      var known = b.count > 0 || b.count === null, level = bossLevels[b.id];
      var hint = b.count === null ? '暂时读不到' : b.count > 0 ? '击败 ' + b.count + ' 次' :
        level !== undefined ? '建议 Lv' + level + ' 起' : '还没打过';
      var bounty = LDShop.bounties().some(r=>r.id===b.id), state = bounty ? LDShop.bountyState(p,b.id) : '';
      var lines = [gray(hint)];
      if(bounty) lines=lines.concat([gold('本周悬赏 · '+state),gray(LDShop.bountyLocation(b.id)),
        gray('奖励：骸骨印记 ×'+levelCfg.bounty.reward.count),gray('周一零点刷新（北京时间）')]);
      else if(b.count===0)lines=lines.concat([gray('地点：'+(LDShop.bountyLocation(b.id)||'未查到')),gray('打过一次就显示名字')]);
      put(gui, xy[0], xy[1], Item.of(b.count > 0 ? 'minecraft:wither_skeleton_skull' : 'minecraft:skeleton_skull'),
        bounty ? Text.gold(name) : b.count > 0 ? Text.green(name) : known ? Text.gray(name) : Text.gray('？？？'), lines,
        state==='可领取' ? function(){act(gui,st,p,function(){return LDShop.transact(p.server,p,'bounty',b.id);});} : null);
    });
    nav(gui, st, p, 'gates', 7, 5, cfg.gates.length ? Item.of('gateways:gate_pearl[gateways:gateway="' + cfg.gates[0] + '"]') : Item.of('gateways:gate_pearl'),
      '讨伐门', [gray('原有讨伐与混合挑战；先看开门地点和共享奖励')]);
  }
  // 讨伐令兑换直接读配方文件，避免菜单文案和配方各写一份。
  var TOKEN_RECIPES = ['bone', 'rot', 'void'];
  function tokenRows() {
    var rows = [];
    TOKEN_RECIPES.forEach(function (name) {
      try {
        var recipe = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/token/' + name + '.json')));
        rows.push({id: recipe.ingredients[0].item, result: recipe.result.id,
          count: Number(recipe.result.count || 1), need: recipe.ingredients.length});
      } catch (err) { console.warn('[菜单] 讨伐令兑换 ' + err); }
    });
    return rows;
  }
  function gates(gui, st, p) {
    var size = 14, offset = Math.max(0, Math.min(Number(st.gateOffset) || 0, Math.floor((cfg.gates.length - 1) / size) * size));
    cfg.gates.slice(offset, offset + size).forEach(function (id, i) {
      safe('讨伐门 ' + id, function () {
        var xy = grid(i), path = id.split(':')[1];
        var recipe = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/' + path + '.json')));
        var pattern = recipe.pattern.join(''), materials = Object.keys(recipe.key).map(function (k) {
          var n = pattern.split(k).length - 1;
          return Text.gray(Text.of('').append(itemName(recipe.key[k].item)).append(Text.of(' ×' + n)));
        });
        var hints = [].concat(['bone_1', 'rot_1', 'void_1'].indexOf(path) >= 0 ? [gray('也可用6个讨伐印记做钥匙，见JEI')] : [], path.indexOf('boss_') >= 0 ? [gray('2条命，附近所有玩家共用')] : []);
        var detail = (handbookCfg.challenges || {})[id];
        var notes = detail ? detail.lines.map(gray) : [gray('在工作台做'), gray('拿门珍珠对空地上的方块右键开启讨伐')];
        put(gui, xy[0], xy[1], Item.of('gateways:gate_pearl[gateways:gateway="' + id + '"]'), detail ? gold(detail.name) : null,
          [gray('钥匙：')].concat(materials, notes, hints));
      });
    });
    if (offset > 0) put(gui, 1, 4, Item.of('minecraft:arrow'), gold('上一页'), [gray('保留全部原有门与兑换入口')], function () {
      st.gateOffset = offset - size; go(gui, st, p, 'gates');
    });
    if (offset + size < cfg.gates.length) put(gui, 7, 4, Item.of('minecraft:arrow'), gold('下一页'), [gray('继续看其余讨伐门')], function () {
      st.gateOffset = offset + size; go(gui, st, p, 'gates');
    });
    nav(gui, st, p, 'handbook_equipment', 4, 4, 'minecraft:crafting_table', '奖励变装备与补给', [gray('板材、魔源、箭、墨水与工坊补给的去向')]);
    var tokens = tokenRows();
    if (tokens.length) {
      put(gui, 1, 3, Item.of('minecraft:paper'), gold('讨伐令兑换'),
        [gray('初阶门打完掉的令'), gray('4块放工作台一起合'), gray('不用摆形状')]);
      tokens.forEach(function (r, i) {
        put(gui, 2 + i, 3, Item.of(r.id), null, [
          Text.gray(Text.of('').append(itemName(r.result)).append(Text.of(' ×' + r.count))),
          Text.gray(Text.of('工作台：').append(itemName(r.id)).append(Text.of(' ×' + r.need + ' 合一件'))),
          gray('背包里有 ' + inventoryCount(p, r.id) + ' 块')
        ]);
      });
    }
  }
  function books(gui, st, p) {
    cfg.books.forEach(function (b, i) {
      var xy = grid(i);
      put(gui, xy[0], xy[1], Item.of(b.icon), gold(b.name), [yellow(b.give ? '点击领取' : '点击打开')], function () {
        if (b.give) act(gui, st, p, function () {
          for (var j = 0; j < p.getInventory().getContainerSize(); j++) {
            if (String(p.getInventory().getItem(j).id) === b.give) return '背包里已经有了';
          }
          p.give(Item.of(b.give)); return '已领取 ' + b.name;
        });
        else safe(b.name, function () { close(p); runElevated(p, bookCommand(p, b)); });
      });
    });
    nav(gui, st, p, 'hints', 4, 4, 'minecraft:paper', '提示记录',
      [gray('已收到 ' + hintRows(p).length + ' 条')]);
  }
  function hintRows(p) {
    var byId = {};
    LDHints.cfg.hints.forEach(hint => { byId[hint.id] = hint; });
    return LDHints.shown(p).filter(id => !!byId[id]).map(id => byId[id]);
  }
  function hints(gui, st, p) {
    var rows = hintRows(p);
    var size = 21, offset = Math.max(0, Math.min(Number(st.hintsOffset) || 0,
      Math.max(0, Math.floor((rows.length - 1) / size) * size)));
    st.hintsOffset = offset;
    rows.slice(offset, offset + size).forEach(function (hint, i) {
      var xy = grid(i);
      put(gui, xy[0], xy[1], Item.of('minecraft:paper'), gold(hint.title), hint.lines.map(gray));
    });
    if (!rows.length) put(gui, 4, 2, Item.of('minecraft:paper'), gold('还没收到提示'), []);
    put(gui, 4, 4, Item.of('minecraft:paper'), gold('提示 ' + (Math.floor(offset / size) + 1) + '/' + Math.max(1, Math.ceil(rows.length / size)) + ' 页'), []);
    if (offset > 0) put(gui, 1, 4, Item.of('minecraft:arrow'), gold('上一页'), [yellow('点击翻页')], function () {
      st.hintsOffset = offset - size; go(gui, st, p, 'hints');
    });
    if (offset + size < rows.length) put(gui, 7, 4, Item.of('minecraft:arrow'), gold('下一页'), [yellow('点击翻页')], function () {
      st.hintsOffset = offset + size; go(gui, st, p, 'hints');
    });
  }
  function calendar(gui, st, p) {
    var day = dayIndex(p), season = seasonData(p);
    for (var i = 0; i < 7; i++) {
      var lines = [Text.gray(Text.of('今晚 ').append(i === 0 ? currentMoon(p) : moon(p, day + i)))];
      if (i === 0) lines.push(gray(season.name));
      put(gui, 1 + i, 1, Item.of(i === 0 ? 'minecraft:clock' : 'minecraft:paper'), gold('第 ' + (day + i + 1) + ' 天'), lines);
    }
    put(gui, 4, 3, Item.of(season.icon), gold(season.name), [gray('每个小季 8 天')]);
  }
  function ranking(p) {
    return safe('排行榜', function () {
      var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var UUID = Java.loadClass('java.util.UUID'), dir = p.server.getWorldPath(Resource.PLAYER_STATS_DIR).toFile();
      var files = dir.listFiles(), rows = {}, online = p.server.getPlayerList().getPlayers();
      if (files) for (var i = 0; i < files.length; i++) {
        var file = files[i], filename = String(file.getName());
        if (!/^[0-9a-f-]{36}\.json$/.test(filename)) continue;
        safe('排行榜存档 ' + filename, function () {
          var id = filename.substring(0, 36), data = JsonIO.read(String(file.getPath()));
          // 这里是原版统计 JSON 的字段名，不是物品/配方 ID。
          var ns = 'minecraft:', custom = data && data.stats ? data.stats[ns + 'custom'] || {} : {};
          rows[id] = {name: playerName(p.server, UUID.fromString(id)), hours: Number(custom[ns + 'play_time'] || 0) / 72000,
            kills: Number(custom[ns + 'mob_kills'] || 0), deaths: Number(custom[ns + 'deaths'] || 0),
            level: LDLevel.stored(p.server, playerName(p.server, UUID.fromString(id))) || 0};
        });
      }
      // 在线玩家的统计还未落盘，用当前内存补全，保证刚开服也有自己的排名。
      function live(q) {
        var s = statsData(q); if (!s) return;
        rows[String(q.uuid)] = {name: nameOf(q), hours: Number(s.hours), kills: s.kills, deaths: s.deaths,
          level: LDLevel.stored(p.server, nameOf(q)) || 0};
      }
      for (var j = 0; j < online.size(); j++) live(online.get(j));
      live(p);
      // 计分板自己保存离线成绩；即便该玩家还没有统计文件，也保留他的等级排名。
      var board = p.server.getScoreboard(), obj = board.getObjective('ld_level');
      if (obj) {
        var scores = board.listPlayerScores(obj).iterator();
        while (scores.hasNext()) {
          var score = scores.next(), name = String(score.owner()), found = false;
          Object.keys(rows).forEach(id => {
            if (rows[id].name === name) { rows[id].level = Number(score.value()); found = true; }
          });
          if (!found) rows['score:' + name] = {name: name, level: Number(score.value()), hours: 0, kills: 0, deaths: 0};
        }
      }
      return Object.keys(rows).map(function (id) { return rows[id]; });
    }, null);
  }
  function top(gui, st, p) {
    var rows = ranking(p), columns = [{key: 'level', name: '火候', x: 1}, {key: 'hours', name: '在线时长', x: 3},
      {key: 'kills', name: '击杀', x: 5}, {key: 'deaths', name: '死亡', x: 7}];
    columns.forEach(function (c) {
      put(gui, c.x, 0, Item.of('minecraft:paper'), gold(c.name), []);
      if (!rows) { put(gui, c.x, 1, Item.of('minecraft:paper'), gray('暂时读不到'), []); return; }
      rows.slice().sort(function (a, b) { return b[c.key] - a[c.key] || a.name.localeCompare(b.name); }).slice(0, 5).forEach(function (r, i) {
        put(gui, c.x, i + 1, Item.of('minecraft:paper'), gold('第 ' + (i + 1) + ' 名 ' + r.name),
          [gray(c.key === 'hours' ? r.hours.toFixed(1) + ' 小时' : r[c.key] + (c.key === 'level' ? ' 级' : ' 次'))]);
      });
    });
  }
  // T11 收藏：六系入口、每系进度条、上交、收藏点里程碑；数据与发奖都在 LDCollections（26_collections.js）。
  var COL_SKILLS = [
    {skill: 'mining', x: 1, y: 1, icon: 'minecraft:iron_pickaxe'},
    {skill: 'engineering', x: 2, y: 1, icon: 'minecraft:oak_log'},
    {skill: 'farming', x: 3, y: 1, icon: 'minecraft:wheat'},
    {skill: 'combat', x: 4, y: 1, icon: 'minecraft:iron_sword'},
    {skill: 'fishing', x: 5, y: 1, icon: 'minecraft:fishing_rod'},
    {skill: 'husbandry', x: 6, y: 1, icon: 'minecraft:lead'},
    {skill: 'sorcery', x: 7, y: 1, icon: 'ars_nouveau:source_gem'}
  ];
  function rewardLine(r, skill) {
    if (!r) return Text.gray('已满');
    var line = Text.gray('下一级：+' + r.coins + ' 铜 · +' + r.xp + ' ' + skill + '经验');
    if (r.items && r.items.length) line.append(Text.gray(' · ')).append(itemsText(r.items));
    return line;
  }
  function collections(gui, st, p) {
    var rows = safe('收藏数据', function () { return LDCollections.info(p); }, []);
    COL_SKILLS.forEach(function (c) {
      var list = rows.filter(function (r) { return r.skill === c.skill; });
      var got = list.reduce(function (n, r) { return n + Number(r.tier); }, 0);
      var opened = list.filter(function (r) { return r.tier > 0; }).length;
      var lines = [gray('已到 ' + got + '/' + (list.length * 5) + ' 级 · ' + opened + '/' + list.length + ' 种入门')];
      list.filter(function (r) { return r.first_segment; }).forEach(function (r) {
        lines.push(yellow('首段 · ' + r.name + ' ' + r.count + (r.next ? '/' + r.next : ' · 已满档')));
        lines.push(rewardLine(r.reward, LDCollections.skillName(r.skill)));
        LDCollections.guidance(r, p).forEach(function (line) { lines.push(gray(line)); });
      });
      nav(gui, st, p, 'col_' + c.skill, c.x, c.y, c.icon,
        safe('收藏系名', function () { return LDCollections.skillName(c.skill); }, c.skill),
        lines);
    });
    var offer = LDCollections.preview(p), entryToken = st.collectionRender, entryMenu = ServerMenus.containerId(p);
    put(gui, 1, 2, Item.of('minecraft:hopper'), gold('选择材料与数量'), [
      gray('背包中有 ' + offer.length + ' 种可交材料；默认全部不交'),
      gray('先挑类别、设数量，确认后才消耗'),
      yellow('晋升要用的材料会自动保留；做机器/法术用的请自己留好'),
      gray('附魔、改名物品不收，已满档的材料不收')],
      function () {
        if (st.page !== 'collections' || st.collectionRender !== entryToken || st.pendingCollection || ServerMenus.containerId(p) !== entryMenu) return;
        act(gui, st, p, function () {
        st.pendingCollection = LDCollections.quote(p);
        st.collectionMenu = ServerMenus.containerId(p);
        st.collectionPage = 0; st.collectionConfirmPage = 0; st.collectionFilter = null; st.page = 'col_allocate';
        return '请选择本次要交的物料与数量，其余全部保留';
      }); });
    var pts = safe('收藏点', function () { return LDCollections.points(p); }, 0);
    var got = safe('收藏里程碑', function () { return LDCollections.claimedMilestones(p); }, 0);
    nav(gui, st, p, 'col_points', 7, 2, 'minecraft:nether_star', '收藏点',
      [gray(pts + '/' + safe('收藏上限', function () { return LDCollections.maxPoints; }, 350) + ' 点'),
        gray('已领 ' + got + ' 个里程碑'), yellow('点击看全部里程碑')]);
  }
  function collectionView(gui, st, p) {
    if (st.pendingCollection) {
      try { var view = st.pendingCollection.view(p); view.renderToken = st.collectionRender; return view; }
      catch (err) {
        st.pendingCollection.cancel(); delete st.pendingCollection;
        setLast(p, false, failureMessage(err));
      }
    }
    go(gui, st, p, 'collections'); return null;
  }
  function collectionLive(st, p, request, page, view) {
    return collectionContextLive(st, p, request, page, view.renderToken);
  }
  function collectionMaterialLines(row) {
    var lines = [green('本次上交 ×' + row.selected), gray('本次保留 ×' + row.kept),
      gray('晋升留用 ×' + row.reserved + '；附魔或改名 ×' + row.special),
      gray('最多还可再交 ' + row.max + ' 个'),
      gray('本收藏进度 ' + row.progress + ' → ' + row.after + (row.next ? '；下一档 ' + row.next : '；已满档'))];
    if (row.reserve) lines.push(yellow('下次晋升需 ×' + row.reserve + '；已为你保留 ×' + row.reserved));
    return lines;
  }
  function collectionAllocate(gui, st, p) {
    var view = collectionView(gui, st, p); if (!view) return;
    var request = st.pendingCollection;
    var rows = view.options.filter(function (r) { return !st.collectionFilter || r.skill === st.collectionFilter; });
    var pages = Math.max(1, Math.ceil(rows.length / 14));
    var page = Math.max(0, Math.min(Number(st.collectionPage || 0), pages - 1));
    put(gui, 4, 0, Item.of('minecraft:hopper'), gold('已选 ' + view.total + ' 件 · ' + (page + 1) + '/' + pages), [
      gray('当前：' + (st.collectionFilter ? LDCollections.skillName(st.collectionFilter) : '全部类别')),
      yellow('点击查看全部类别；已选数量切页不会丢'), gray('5分钟内有效，背包变动后需重选')], function () {
      if (!collectionLive(st, p, request, 'col_allocate', view)) return;
      st.collectionFilter = null; st.collectionPage = 0; go(gui, st, p, 'col_allocate');
    });
    COL_SKILLS.forEach(function (c) {
      put(gui, c.x, 1, Item.of(c.icon), gold(LDCollections.skillName(c.skill)), [
        gray('只看这一类背包物料；其他选择保留')], function () {
        if (!collectionLive(st, p, request, 'col_allocate', view)) return;
        st.collectionFilter = c.skill; st.collectionPage = 0; go(gui, st, p, 'col_allocate');
      });
    });
    rows.slice(page * 14, (page + 1) * 14).forEach(function (row, i) {
      put(gui, 1 + i % 7, 2 + Math.floor(i / 7), Item.of(row.id), Text.gold(itemName(row.id)),
        collectionMaterialLines(row).concat([yellow('点击设置本次数量')]), function () {
        if (!collectionLive(st, p, request, 'col_allocate', view)) return;
        st.collectionItem = row.id; go(gui, st, p, 'col_amount');
      });
    });
    if (!rows.length) put(gui, 4, 2, Item.of('minecraft:paper'), gold('本类别背包无物料'), [gray('点击顶格回全部类别，或返回收藏')]);
    if (page > 0) put(gui, 1, 4, Item.of('minecraft:arrow'), gold('上一页'), [], function () {
      if (!collectionLive(st, p, request, 'col_allocate', view)) return;
      st.collectionPage = page - 1; go(gui, st, p, 'col_allocate');
    });
    if (page + 1 < pages) put(gui, 7, 4, Item.of('minecraft:arrow'), gold('下一页'), [], function () {
      if (!collectionLive(st, p, request, 'col_allocate', view)) return;
      st.collectionPage = page + 1; go(gui, st, p, 'col_allocate');
    });
    put(gui, 3, 4, Item.of('minecraft:barrier'), gold('取消本次'), [gray('返回收藏，全部不消耗')], function () {
      if (collectionLive(st, p, request, 'col_allocate', view)) go(gui, st, p, 'collections');
    });
    put(gui, 4, 4, Item.of('minecraft:bucket'), gold('清空选择'), [gray('只清空选择，背包不变')], function () {
      if (!collectionLive(st, p, request, 'col_allocate', view)) return;
      act(gui, st, p, function () { request.clear(p, view.version); return '已清空本次选择'; });
    });
    if (view.total) nav(gui, st, p, 'col_confirm', 5, 4, 'minecraft:paper', '核对 ' + view.total + ' 件与收益', [gray('尚不扣料，下一页确认')]);
  }
  function collectionAmount(gui, st, p) {
    var view = collectionView(gui, st, p); if (!view) return;
    var request = st.pendingCollection, row = view.options.filter(function (r) { return r.id === st.collectionItem; })[0];
    if (!row) { go(gui, st, p, 'col_allocate'); return; }
    put(gui, 4, 1, Item.of(row.id), Text.gold(itemName(row.id)), collectionMaterialLines(row).concat([
      gray('普通物品共 ' + row.normal + '；未选数量留给设备、研究或制书')]));
    function choose(amount) {
      if (!collectionLive(st, p, request, 'col_amount', view) || st.collectionItem !== row.id) return;
      act(gui, st, p, function () {
        request.set(p, row.id, amount, view.version);
        return '本项交付量已设为 ' + amount + '，尚未扣料';
      });
    }
    [1, 16, 64].forEach(function (step, i) {
      put(gui, 1 + i, 2, Item.of('minecraft:red_dye'), gold('减少 ' + step), [gray('最低为0')], function () { choose(Math.max(0, row.selected - step)); });
      put(gui, 5 + i, 2, Item.of('minecraft:lime_dye'), gold('增加 ' + step), [gray('最多为 ' + row.max)], function () { choose(Math.min(row.max, row.selected + step)); });
    });
    put(gui, 2, 3, Item.of('minecraft:barrier'), gold('本项不交'), [gray('本项全部保留')], function () { choose(0); });
    put(gui, 4, 3, Item.of('minecraft:experience_bottle'), gold('只补到下一档'), [
      gray('本项设为 ' + row.nextAmount + '；不足则交可用量'), gray('已选同类物料计入；其他选择不变')], function () { choose(row.nextAmount); });
    put(gui, 6, 3, Item.of('minecraft:hopper'), gold('本项可交上限'), [
      yellow('本项设为 ' + row.max + '；自动保护晋升料'), red('设备和研究用料请通过减量保留')], function () { choose(row.max); });
    nav(gui, st, p, 'col_allocate', 3, 4, 'minecraft:arrow', '继续选其他物料', [gray('保留所有选择，尚不扣料')]);
    if (view.total) nav(gui, st, p, 'col_confirm', 5, 4, 'minecraft:paper', '核对清单与收益', [gray('尚不扣料')]);
  }
  function collectionRewardLines(view) {
    var r = view.reward, lines = [gray('本次新增跨档：+' + r.coins + ' 铜 · +' + r.points + ' 收藏点')];
    Object.keys(r.xp).sort().forEach(function (skill) { lines.push(gray('+' + r.xp[skill] + ' ' + LDCollections.skillName(skill) + '技能经验')); });
    Object.keys(r.items).sort().forEach(function (id) { lines.push(Text.gray(Text.of('奖励：').append(itemName(id)).append(Text.of('×' + r.items[id])))); });
    if (!r.points) lines.push(yellow('本次只增加进度，不触发新档奖励'));
    lines.push(gray('收藏点 ' + view.pointsBefore + ' → ' + view.pointsAfter + '；角色成长按既有规则结算'));
    view.milestones.forEach(function (m) { lines.push(Text.gold(Text.of('达到 ' + m.points + ' 点：').append(itemsText(m.items)))); });
    lines.push(gray('仅列本次新增跨档；旧待领奖由原流程补发，背包满会延后'));
    return lines;
  }
  function collectionConfirm(gui, st, p) {
    var view = collectionView(gui, st, p); if (!view) return;
    var request = st.pendingCollection, rows = view.options;
    var pages = Math.max(1, Math.ceil(rows.length / 21));
    var page = Math.max(0, Math.min(Number(st.collectionConfirmPage || 0), pages - 1));
    put(gui, 4, 0, Item.of('minecraft:paper'), gold('本次上交 ' + view.total + ' 件 · 清单 ' + (page + 1) + '/' + pages), [
      gray('当前阶段：' + view.stage + '；只收普通原样物品'),
      yellow('未选的都会留在背包；可点下方箭头返回修改'),
      red('点「确认上交」后才会扣除；背包变动或超时需重选')].concat(collectionRewardLines(view)));
    rows.slice(page * 21, (page + 1) * 21).forEach(function (row, i) {
      put(gui, 1 + (i % 7), 1 + Math.floor(i / 7), Item.of(row.id), Text.gold(itemName(row.id)), collectionMaterialLines(row));
    });
    if (page > 0) put(gui, 1, 4, Item.of('minecraft:arrow'), gold('上一页'), [], function () {
      if (!collectionLive(st, p, request, 'col_confirm', view)) return;
      st.collectionConfirmPage = page - 1; go(gui, st, p, 'col_confirm');
    });
    if (page + 1 < pages) put(gui, 7, 4, Item.of('minecraft:arrow'), gold('下一页'), [gray('尚不扣料')], function () {
      if (!collectionLive(st, p, request, 'col_confirm', view)) return;
      st.collectionConfirmPage = page + 1; go(gui, st, p, 'col_confirm');
    });
    put(gui, 3, 4, Item.of('minecraft:arrow'), gold('返回修改'), [gray('保留选择，不消耗物品')], function () {
      if (collectionLive(st, p, request, 'col_confirm', view)) go(gui, st, p, 'col_allocate');
    });
    put(gui, 4, 4, Item.of('minecraft:barrier'), gold('取消上交'), [gray('丢弃本次选择，全部不消耗')], function () {
      if (collectionLive(st, p, request, 'col_confirm', view)) go(gui, st, p, 'collections');
    });
    if (view.total > 0 && page === pages - 1) put(gui, 5, 4, Item.of('minecraft:lime_dye'), green('确认上交 ' + view.total + ' 件'), [
      red('只会交出上面列出的物品'), gray('确认后立即完成上交，奖励随后到账')].concat(collectionRewardLines(view)), function () {
      if (!collectionLive(st, p, request, 'col_confirm', view)) return;
      delete st.pendingCollection;
      st.page = 'collections';
      act(gui, st, p, function () { return LDCollections.deposit(p, request, view.version); });
    });
  }
  function collection(gui, st, p, skill) {
    var rows = safe('收藏数据', function () { return LDCollections.info(p).filter(function (r) { return r.skill === skill; }); }, []);
    var skillName = safe('收藏系名', function () { return LDCollections.skillName(skill); }, skill);
    rows.forEach(function (r, i) {
      var xy = grid(i);
      var title = r.name + ' ' + safe('收藏档位', function () { return LDCollections.tierName(r.tier); }, r.tier);
      var lines = [];
      if (r.next) {
        var filled = Math.max(0, Math.min(10, Math.floor(Number(r.count) * 10 / Number(r.next))));
        lines.push(Text.green('▮'.repeat(filled)).append(Text.darkGray('▮'.repeat(10 - filled))).append(gray(' ' + r.count + '/' + r.next)));
        lines.push(rewardLine(r.reward, skillName));
      } else {
        lines.push(gray('已满 · ' + r.count));
      }
      if (r.kind === 'deposit') lines.push(yellow('在收藏页选择材料与数量'));
      LDCollections.guidance(r, p).forEach(function (line) { lines.push(gray(line)); });
      put(gui, xy[0], xy[1], Item.of(r.icon), r.tier > 0 ? gold(title) : gray(title), lines);
    });
  }
  function colPoints(gui, st, p) {
    var ms = safe('收藏里程碑', function () { return LDCollections.milestones(); }, []);
    var got = safe('收藏已领', function () { return LDCollections.claimedMilestones(p); }, 0);
    var pts = safe('收藏点', function () { return LDCollections.points(p); }, 0);
    ms.forEach(function (m, i) {
      var xy = grid(i), done = i < got;
      var icon = (m.items && m.items.length) ? m.items[0].id : 'minecraft:nether_star';
      var lines = [done ? green('已领取') : gray(pts >= Number(m.points) ? '在收藏页点开会补发' : '还差 ' + (Number(m.points) - pts) + ' 点')];
      (m.items || []).forEach(function (it) { lines.push(Text.gray(Text.of('').append(itemName(it.id)).append(Text.of('×' + it.count)))); });
      put(gui, xy[0], xy[1], Item.of(icon), done ? green(Number(m.points) + ' 点') : gray(Number(m.points) + ' 点'), lines);
    });
  }
  function museum(gui, st, p) {
    var rows = LDMuseum.status(p);
    rows.forEach(function (r, i) {
      var c = LDMuseum.cfg.categories[i];
      put(gui, 1 + i, 1, Item.of(c.items[0]), gold(r.name),
        [gray('已登记 ' + r.registered + '/' + r.total), gray('还差 ' + r.missing.length + ' 种'), yellow('点击查看未登记物品')],
        function () { st.museumOffset = 0; go(gui, st, p, 'museum_' + r.id); });
    });
    var unlocked = LDMuseum.unlocked(p);
    var bag = LDMuseum.bagStatus(p);
    put(gui, 6, 3, Item.of('minecraft:bundle'), gold('饰品袋 · 已收 ' + bag.count + ' 件'),
      [gray('不同饰品 ' + bag.count + '/' + bag.total), green('累计：' + bag.bonus),
        bag.next ? yellow('下一档还差 ' + bag.next.remaining + ' 件：' + bag.next.text) : green('全部属性档位已解锁'),
        gray('点左侧一键登记，登记后无需随身携带'),
        unlocked ? gray('同种只算一件，物品保留') : red(LDMuseum.unlockText(p))]);
    put(gui, 4, 3, Item.of(unlocked ? 'minecraft:hopper' : 'minecraft:barrier'), gold('一键登记'),
      [unlocked ? green('扫描' + LDMuseum.scanText() + '，物品保留') : red(LDMuseum.unlockText(p)),
        gray('典藏首次登记给经验，不同饰品累计给属性')], unlocked ? function () {
        act(gui, st, p, function () {
          if (!LDMuseum.unlocked(p)) throw Error(LDMuseum.unlockText(p));
          var before = LDMuseum.bagStatus(p).count;
          var added = LDMuseum.register(p), xp = added.reduce((n, r) => n + r.xp, 0);
          var bagAdded = LDMuseum.bagStatus(p).count - before, messages = [];
          if (added.length) messages.push('新登记 ' + added.length + ' 种，获得 ' + xp + ' 角色经验');
          if (bagAdded) messages.push('饰品袋新收录 ' + bagAdded + ' 件，累计 ' + LDMuseum.bagStatus(p).count + ' 件');
          return messages.length ? messages.join('；') + '；物品保留' : '扫描范围：' + LDMuseum.scanText() + '；没有未登记的典藏或饰品';
        });
      } : null);
  }
  function museumMissing(gui, st, p, category) {
    var row = LDMuseum.status(p).filter(r => r.id === category)[0];
    if (!row) throw Error('未知典藏分类：' + category);
    var size = 21, offset = Math.max(0, Math.min(Number(st.museumOffset) || 0,
      Math.max(0, Math.floor((row.missing.length - 1) / size) * size)));
    st.museumOffset = offset;
    put(gui, 4, 0, Item.of('minecraft:paper'), gold('典藏 · ' + row.name),
      [gray('已登记 ' + row.registered + '/' + row.total), gray('还差 ' + row.missing.length + ' 种')]);
    row.missing.slice(offset, offset + size).forEach(function (id, i) {
      var xy = grid(i);
      put(gui, xy[0], xy[1], Item.of(id), itemName(id), [gray('未登记'), gray('带在主背包里，回典藏点一键登记'), green('登记后物品保留')]);
    });
    if (!row.missing.length) put(gui, 4, 2, Item.of('minecraft:emerald'), green('这一类已全部登记'), []);
    put(gui, 4, 4, Item.of('minecraft:paper'), gold('未登记 ' + (Math.floor(offset / size) + 1) + '/' + Math.max(1, Math.ceil(row.missing.length / size)) + ' 页'), []);
    if (offset > 0) put(gui, 1, 4, Item.of('minecraft:arrow'), gold('上一页'), [yellow('点击翻页')], function () {
      st.museumOffset = offset - size; go(gui, st, p, st.page);
    });
    if (offset + size < row.missing.length) put(gui, 7, 4, Item.of('minecraft:arrow'), gold('下一页'), [yellow('点击翻页')], function () {
      st.museumOffset = offset + size; go(gui, st, p, st.page);
    });
  }
  function hearth(gui, st, p) {
    var min = Number(LDHearth.cfg.min_level), missing = Math.max(0, min - Number(LDLevel.level(p)));
    function percent(n) { return (n * 100).toFixed(2) + '%'; }
    var combat = XHCombat.summary(p);
    LDHearth.BRANCHES.forEach(function (key, i) {
      var b = LDHearth.cfg.branches[key], n = LDHearth.level(p, key), effective = XHCombat.hearthLevel(p, n);
      var canInvest = XHCombat.hearthLevel(p, n + 1) >= n + 1, need = LDHearth.cost(n + 1);
      var lines = [gray('存储 ' + n + ' 级 · 当前有效 ' + effective + ' 级'),
        green('当前有效：' + b.label + ' +' + percent(LDHearth.effect(key, effective)))];
      if (effective < n) lines.push(gray('已有投资保留，开放后恢复生效'));
      var next = null;
      b.nodes.forEach(function (node) {
        if (effective >= Number(node.level)) lines.push(green('当前生效 ' + node.level + ' 级：' + node.label));
        else if (!next) next = node;
      });
      if (next) lines.push(gray('下一有效节点 ' + next.level + ' 级：' + next.label));
      else lines.push(gray('有效节点已全部解锁'));
      if (!canInvest) lines.push(red('本阶暂不开放更多心火投资'));
      else {
        lines.push(gray('下一级：' + b.label + ' +' + percent(LDHearth.effect(key, n + 1))), yellow('下一级花费：' + need + ' 火种'));
        lines.push(missing > 0 ? red('火候 ' + min + ' 开炉，还差 ' + missing + ' 级') : yellow('点击投料，提升一级'));
      }
      put(gui, 2 + i, 1, Item.of(b.icon), gold(b.name + ' · 心火'), lines, function () {
        var reason = LDHearth.invest(p, key), ok = reason === null;
        var msg = ok ? b.name + ' · 心火升至 ' + LDHearth.level(p, key) + ' 级' : reason;
        setLast(p, ok, msg);
        go(gui, st, p, 'hearth');
        safe('心火提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
      });
    });
    put(gui, 4, 3, Item.of('kubejs:tinder'), gold('背包火种：' + LDHearth.tinder(p)),
      [gray('只统计主背包与快捷栏'), gray('每次点击只投一级；五个方向自由投入'),
        gray(combat.hearthLimited ? '本阶心火有效最高 ' + combat.ironLimits.hearthLevelMax + ' 级；超阶投资保留，晋升恢复' : '已有心火按当前规则发挥')]);
  }
  var PAGES = {civilization: civilization, civilization_stage: civilizationStage, civilization_source: civilizationSource, field_atlas_publication: fieldAtlasPublication, field_atlas: fieldAtlas, expedition_utility_choices: expeditionUtilityChoices, expedition_decisions: expeditionDecisions, expedition_decision: expeditionDecision, equipment_changes: equipmentChanges, expedition_consumables: expeditionConsumables, expedition_preparation: expeditionPreparation, build_compare: buildCompare, expedition_material_use: expeditionMaterialUse, cuisine_routes: cuisineRoutes, cooperative_project: cooperativeProject, cooperative_templates: cooperativeTemplates, cooperative_escrow: cooperativeEscrowList, cooperative_escrow_record: cooperativeEscrow, bee_production: beeProduction, bee_route: beeRoute, bee_automation: beeAutomation, salvage_production: salvageProduction, handbook_hunting: handbookHunting, craft_specializations: craftSpecializations, craft_discovery: craftDiscovery, living_expedition: livingExpedition, workshop: workshop, workshop_handoff: workshopHandoff, handbook_equipment: handbookEquipment, handbook_equipment_late: handbookEquipmentLate, handbook_equipment_detail: handbookEquipmentDetail, handbook_research: handbookResearch, handbook_tech: handbookTech, handbook_gems: handbookGems, handbook_magic: handbookMagic, handbook_magic_production: handbookMagicProduction, handbook_magic_farm: handbookMagicFarm, handbook_magic_growth: handbookMagicGrowth, handbook_magic_ink: handbookMagicInk, handbook_magic_bow: handbookMagicBow, handbook_trial: handbookTrial, handbook_materials: handbookMaterials, handbook_source: handbookSource, hub_warp: hubWarp, hub_plot: hubPlot, main: main, atlas: atlas, challenge: challenge, social: social, next: next, epoch: epoch, hearth: hearth, profile: profile, promotion: promotion, skills: skills, orders: orders, legacy_project: legacyProject, shop: shop, shop_sell: shopSell, travel: travel, services: services, service_confirm: serviceConfirm,
    tools: tools, homes: homes, home_detail: homeDetail, home_confirm: homeConfirm,
    players: players, team: team, claim: claim, bosses: bosses, gates: gates, books: books, hints: hints, calendar: calendar, top: top,
    collections: collections, col_allocate: collectionAllocate, col_amount: collectionAmount, col_confirm: collectionConfirm, col_mining: (g, s, p) => collection(g, s, p, 'mining'),
    col_engineering: (g, s, p) => collection(g, s, p, 'engineering'),
    col_farming: (g, s, p) => collection(g, s, p, 'farming'),
    col_combat: (g, s, p) => collection(g, s, p, 'combat'),
    cooperative_field_survey: cooperativeFieldSurvey,
    col_fishing: (g, s, p) => collection(g, s, p, 'fishing'),
    col_husbandry: (g, s, p) => collection(g, s, p, 'husbandry'),
    col_sorcery: (g, s, p) => collection(g, s, p, 'sorcery'),
    col_points: colPoints, museum: museum,
    museum_food: (g, s, p) => museumMissing(g, s, p, 'food'),
    museum_fish: (g, s, p) => museumMissing(g, s, p, 'fish'),
    museum_spell: (g, s, p) => museumMissing(g, s, p, 'spell'),
    museum_relic: (g, s, p) => museumMissing(g, s, p, 'relic'),
    museum_creature: (g, s, p) => museumMissing(g, s, p, 'creature'),
    isle_fishing: (g, s, p) => isle(g, s, p, 'fishing'),
    isle_farming: (g, s, p) => isle(g, s, p, 'farming'),
    isle_husbandry: (g, s, p) => isle(g, s, p, 'husbandry'),
    isle_mining: (g, s, p) => isle(g, s, p, 'mining'),
    isle_engineering: (g, s, p) => isle(g, s, p, 'engineering'),
    isle_arcana: (g, s, p) => isle(g, s, p, 'arcana')};
  function backPage(page, p, st) {
    if (st.civilizationReturn && st.civilizationReturn.target === page) return st.civilizationReturn.page;
    if (page === 'civilization_source') return 'civilization_stage';
    if (page === 'civilization_stage') return 'civilization';
    if (page === 'civilization') return 'main';
    if (page === 'field_atlas_publication') return 'field_atlas';
    if (page === 'field_atlas') return 'atlas';
    if (page === 'expedition_decision') return 'expedition_decisions';
    if (page === 'expedition_decisions') return 'challenge';
    if (page === 'equipment_changes') return 'profile';
    if (page === 'expedition_preparation') return 'challenge';
    if (page === 'build_compare') return 'profile';
    if (page === 'craft_discovery' || page === 'cuisine_routes') return 'skills';
    if (page === 'expedition_consumables') return 'living_expedition';
    if (page === 'bee_production') return 'living_expedition';
    if (page === 'bee_route' || page === 'bee_automation') return 'bee_production';
    if (page === 'salvage_production') return 'handbook_gems';
    if (page === 'living_expedition') return 'orders';
    if (page === 'workshop_handoff') return 'workshop';
    if (page === 'workshop') return 'handbook_tech';
    if (page === 'cooperative_escrow_record') return 'cooperative_escrow';
    if (page === 'cooperative_templates' || page === 'cooperative_escrow') return 'cooperative_project';
    if (page === 'cooperative_project' || page === 'legacy_project') return 'orders';
    if (page === 'handbook_equipment_detail') return ['late_warrior', 'late_mage', 'late_energy'].indexOf(st.equipmentRoute) >= 0 ? 'handbook_equipment_late' : 'handbook_equipment';
    if (page === 'handbook_equipment_late') return 'handbook_equipment';
    if (page === 'handbook_equipment' || page === 'handbook_gems') return 'profile';
    if (page === 'handbook_source') return 'handbook_materials';
    if (page === 'expedition_utility_choices' || page === 'cooperative_field_survey') return 'handbook_hunting';
    if (page === 'expedition_material_use') return 'handbook_equipment_late';
    if (page === 'handbook_magic_farm') return 'handbook_magic_production';
    if (page === 'handbook_magic_production' || page === 'handbook_magic_growth' || page === 'handbook_magic_ink' || page === 'handbook_magic_bow') return 'handbook_magic';
    if (page === 'handbook_tech' || page === 'handbook_magic') return LDLevel.stage(p) > 0 ? 'profile' : 'handbook_research';
    if (page.indexOf('handbook_') === 0) return 'promotion';
    if (page === 'hints') return 'books';
    if (page === 'homes' || page === 'services') return 'travel';
    if (page === 'service_confirm') return 'services';
    if (page === 'promotion') return 'profile';
    if (page === 'home_detail') return 'homes';
    if (page === 'home_confirm') return 'home_detail';
    if (page === 'gates') return 'bosses';
    if (page === 'collections' || page === 'museum') return 'atlas';
    if (page === 'bosses' || page === 'epoch' || page === 'calendar') return 'challenge';
    if (page === 'players' || page === 'team' || page === 'claim' || page === 'top') return 'social';
    if (page === 'col_amount' || page === 'col_confirm') return 'col_allocate';
    if (page.indexOf('col_') === 0) return 'collections';
    if (page.indexOf('museum_') === 0) return 'museum';
    return 'main';
  }
  function render(gui, st, p) {
    st.civilizationRender = {};
    st.fieldAtlasRender = {};
    if (!st.fieldAtlasKind) st.fieldAtlasKind = XHFieldAtlas.kinds[0].id;
    if (!st.fieldAtlasDraft) st.fieldAtlasDraft = [];
    st.preparationRules = XHExpeditionPreparation;
    st.preparationRender = {};
    st.preparationRequest = null;
    XHExpeditionPreparation.bind(p, st.preparationRender, st.page === 'expedition_preparation');
    st.buildRules = XHCombat;
    st.buildRender = {};
    st.buildRequest = null; // 导航/重新渲染立即使旧采样回调失效
    st.collectionRender = {};
    st.workshopRender = {};
    who = nameOf(p);
    clear(gui);
    if (!PAGES[st.page]) st.page = 'main';
    if (!st.inventoryRestored && st.page.indexOf('civilization') === 0) {
      put(gui, 4, 2, Item.of('minecraft:paper'), gold('正在恢复背包'), [gray('恢复后读取本人状态')]); return;
    }
    if (st.page !== 'main') chrome(gui, st, p, backPage(st.page, p, st));
    PAGES[st.page](gui, st, p);
  }
  // KubeJS 打开箱子菜单时会把主背包移进 capturedInventory，若不在当场放回，
  // 关屏/崩溃/重载就可能丢物，菜单里的交易也会读到空背包。这里立即按槽位放回。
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
    } catch (e) { console.warn('[公会终端] 取回背包失败：' + e); return false; }
    if (!found) return true; // 本次没有重新捕获，主背包原样保留
    if (saved) {
      var it = saved.entrySet().iterator();
      while (it.hasNext()) {
        var e = it.next();
        p.getInventory().setStackInSlot(e.getKey().intValue(), e.getValue());
        n++;
      }
    }
    // saved 的键类型偶尔取不到时，用菜单保存的副本兜底；此时条目已从恢复表移除，不会重复。
    if (n === 0 && gui && gui.capturedInventory) {
      for (i = 0; i < 36; i++) {
        var c = gui.capturedInventory.getItem(i);
        if (c && !c.isEmpty()) { p.getInventory().setStackInSlot(i, c.copy()); n++; }
      }
    }
    console.info('[公会终端] 背包已放回 ' + n + ' 格');
    return true;
  }
  function open(p, page) {
    XHExpeditionPreparation.cancel(p); // 重开任意联动页都废止旧的关菜单采样
    ensureMenu(p);
    // 收藏页打开前同步补一次：钓鱼/繁殖没有方块事件，靠这里补最新进度；此时主背包未被菜单捕获。
    if (page === 'collections' || (page && page.indexOf('col_') === 0)) {
      safe('收藏检查', function () { LDCollections.check(p); });
    }
    delete last[String(p.uuid)];
    var st = {page: page || 'main'}, holder = {};
    if (st.page === 'workshop') {
      try { st.workshopSelection = XHWorkshop.select(p); }
      catch (err) { st.workshopError = failureMessage(err); }
    }
    console.info('[ldtel] menu ' + nameOf(p) + ' ' + st.page);
    inventoryRestoring[String(p.uuid)] = true;
    try {
      p.openChestGUI(gold(TITLES[st.page] || TITLES.main), 6, function (gui) {
        gui.playerSlots = false; holder.gui = gui;
        render(gui, st, p);
      });
    } finally {
      try {
        st.inventoryRestored = restoreInv(p, holder.gui);
        if (!st.inventoryRestored) inventoryFaults[String(p.uuid)] = true;
      } catch (restoreFailure) {
        inventoryFaults[String(p.uuid)] = true;
        throw restoreFailure;
      } finally { delete inventoryRestoring[String(p.uuid)]; }
      if (!st.inventoryRestored) console.error('[菜单] 背包未能当场恢复，请检查');
    }
    if (holder.gui) {
      render(holder.gui, st, p);
      safe('首屏刷新', function () { holder.gui.sync(); });
    }
  }
  function isLegacyMenu(s) {
    return s && !s.isEmpty() && String(s.id) === 'minecraft:nether_star' && String(s.getHoverName().getString()) === '联动菜单';
  }
  function isMenu(s) {
    return s && !s.isEmpty() && (String(s.id) === 'kubejs:server_menu' || isLegacyMenu(s));
  }
  function menuStack(count) {
    return Item.of('kubejs:server_menu', count || 1).withCustomName(gold('联动菜单')).withLore(cellNotes('menu_item'));
  }
  function migrateMenus(p) {
    var inv = p.getInventory(), has = false;
    for (var i = 0; i < inv.getContainerSize(); i++) {
      var s = inv.getItem(i);
      if (isLegacyMenu(s)) {
        // 保留整组数量；新版菜单与原版星一样可堆叠，避免拆栈丢失。
        inv.setStackInSlot(i, menuStack(s.getCount()));
        has = true;
      } else if (isMenu(s)) has = true;
    }
    return has;
  }
  function giveMenu(p) {
    // 发放入口也要幂等，避免重复登录或打开菜单发出多份。
    if (migrateMenus(p)) return;
    var menu = menuStack(1);
    if (p.getInventory().getItem(8).isEmpty()) p.getInventory().setStackInSlot(8, menu);
    else p.give(menu);
  }
  function ensureMenu(p) { giveMenu(p); }
  return {inventoryReady: function(p) { return !inventoryRestoring[String(p.uuid)] && !inventoryFaults[String(p.uuid)]; },
    open: open, render: render, giveMenu: giveMenu, ensureMenu: ensureMenu, migrateMenus: migrateMenus, isLegacyMenu: isLegacyMenu, isMenu: isMenu, commands: commands, commandSource: commandSource, run: run,
    levelData: levelData, recommendations: recommendations, nextSteps: nextSteps, homeData: homeData, validHomeName: validHomeName,
    prepareHomeSave: prepareHomeSave, saveHome: saveHome};
})();

// e.cancel() 靠抛 EventExit 退出，必须留在 try 外。
ItemEvents.rightClicked(function (e) {
  if (!e.item || e.item.isEmpty()) return;
  var legacy = String(e.item.id) === 'minecraft:clock' && String(e.item.getHoverName().getString()) === '账房时钟';
  if (!legacy && !LDGui.isMenu(e.item)) return;
  if (e.player.isShiftKeyDown()) return;
  try { LDGui.open(e.player); }
  catch (err) { console.error('[菜单] 右键打开失败 ' + err); return; }
  e.cancel();
});
PlayerEvents.loggedIn(function (e) {
  try { LDGui.ensureMenu(e.player); }
  catch (err) { console.error('[菜单] 登录发放失败 ' + err); }
});
// 只在旧菜单进入背包时迁移；普通物品事件不扫描、不补发。
PlayerEvents.inventoryChanged(function (e) {
  if (!LDGui.isLegacyMenu(e.item)) return;
  try { LDGui.migrateMenus(e.player); }
  catch (err) { console.error('[菜单] 旧菜单换新失败 ' + err); }
});

// AC1：仅给本门原生实体设置中文名；配方已给实际门珠命名，不扩语言文件写集。
NativeEvents.onEvent(Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$Opened'), function LDHighStageGateName(e) {
  var gate = e.getEntity();
  var registry = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry').INSTANCE;
  if (!gate.isValid()) return;
  var id = String(registry['holder(dev.shadowsoffire.placebo.codec.CodecProvider)'](gate.getGateway()).getId());
  if (id === 'liandong:expedition_high_pressure') gate.setCustomName(Text.of('书页与重枪'));
});
