// 联动菜单：只汇总现成模组的数据和入口，交易仍走 LDShop 的完整事务。
var LDGui = (() => {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ClosePacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundContainerClosePacket');
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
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
  var who = '';
  var FILLER = Item.of('minecraft:gray_stained_glass_pane').withCustomName(Text.of(' '));
  var CAT_ICON = {
    combat: 'minecraft:iron_sword', mining: 'minecraft:iron_pickaxe', farming: 'minecraft:wheat',
    fishing: 'minecraft:fishing_rod', husbandry: 'minecraft:lead', engineering: 'minecraft:iron_axe',
    sorcery: 'ars_nouveau:novice_spell_book', spellcraft: 'irons_spellbooks:scroll_forge'
  };
  var CAT_ORDER = ['combat', 'mining', 'farming', 'fishing', 'husbandry', 'engineering', 'sorcery', 'spellcraft'];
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
  var TITLES = {hub_warp: '城内摆渡',
    hub_plot: '房管 · 十二栋楼',
    handbook_research: '本人研究', handbook_tech: '水轮动力', handbook_magic: '基础灌注', handbook_trial: '猎场试炼', handbook_materials: '晋升材料', handbook_source: '材料来路',
    main: '联动菜单', atlas: '图鉴', challenge: '挑战', social: '伙伴与领地', next: '下一步', profile: '我的档案', promotion: '文明晋升', skills: '技能', orders: '委托', shop: '系统商店 · 买', shop_sell: '系统商店 · 卖',
    travel: '传送', services: '旅行服务', service_confirm: '确认行程', homes: '我的家', home_detail: '家与远行点', home_confirm: '确认覆盖', tools: '随身工具',
    players: '在线玩家', team: '队伍', claim: '领地',
    bosses: '首领录', gates: '讨伐门', books: '指南书', hints: '提示记录', calendar: '日历', top: '排行榜',
    collections: '收藏', col_mining: '收藏 · 采矿', col_engineering: '收藏 · 工程',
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
  function nav(gui, st, p, page, x, y, icon, name, lines) {
    put(gui, x, y, typeof icon === 'string' ? Item.of(icon) : icon, gold(name),
      (lines || []).concat([yellow('点击打开')]), function () { go(gui, st, p, page); });
  }
  // 等同原版 ServerPlayer.closeContainer；保留已验收的关屏/背包恢复路径。
  function close(p) {
    p.connection.send(new ClosePacket(ServerMenus.containerId(p)));
    p.doCloseContainer();
  }
  function closeButton(gui, p, x, y) {
    var done = function () { close(p); };
    put(gui, x, y, Item.of('minecraft:barrier'), gold('关闭'), [yellow('点击执行')], done, done, done);
  }
  function chrome(gui, st, p, backTo) {
    statusItem(gui, p); closeButton(gui, p, 8, 5);
    var title = TITLES[st.page] || TITLES.main;
    if (LDLevel.stage(p) > 0 && st.page === 'handbook_tech') title = '科技 · 本阶生产';
    if (LDLevel.stage(p) > 0 && st.page === 'handbook_magic') title = '魔法 · 本阶入门';
    put(gui, 4, 0, Item.of('minecraft:paper'), gold(title), []);
    put(gui, 0, 5, Item.of('minecraft:arrow'), gold('返回'), [yellow('点击打开')], function () { go(gui, st, p, backTo || 'main'); });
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
    if (rows.some(function (r) { return !r; })) return '暂时读不到';
    return (rows.reduce(function (n, r) { return n + Number(r.level); }, 0) / rows.length).toFixed(1);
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
  function levelData(p) {
    var state = LDLevel.conveniences(p), next = LDLevel.nextConvenience(p), current = LDLevel.stage(p);
    var names = LDLevel.cfg.stage_names, detail = LDLevel.cfg.civilization.details[current];
    var lines = ['火候 ' + state.level + (state.level >= LDLevel.cfg.max_level ? ' · 已满级' : ' · 下一级还差 ' + LDLevel.toNext(p) + ' 经验'),
      '当前阶位 ' + (current + 1) + '阶 · ' + names[current] + ' · 可保存 ' + state.homes + ' 个家',
      '本阶能力 · ' + detail.technology + ' · ' + detail.magic + ' · ' + detail.adventure];
    if (current + 1 < names.length) {
      var target = current + 1, ability = LDLevel.cfg.civilization.details[target];
      lines.push('下一阶 ' + names[target] + ' · Lv' + LDLevel.cfg.stages[target] +
        (state.level >= LDLevel.cfg.stages[target] ? ' 等级资格已满足' : ' 还差 ' + (LDLevel.cfg.stages[target] - state.level) + ' 级'));
      lines.push('下一阶能力 · ' + ability.technology + ' · ' + ability.magic + ' · ' + ability.adventure);
      lines.push('晋升还须完成新版研究、个人试炼、材料与金币交付');
      if (current === 0) lines = lines.concat(XHResearch.lines(p));
    }
    if (next) lines.push('下一便利：Lv' + next.level + ' 可保存' + next.homes + '个家 · 还差 ' + next.xp + ' 经验');
    else lines.push(state.level >= LDLevel.cfg.max_level ? '等级奖励已全部解锁' : '首批家数量便利已覆盖；后续等级继续给材料和属性');
    if (state.level < LDLevel.cfg.max_level) lines.push('当前升级需 ' + (LDLevel.requiredXp(state.level + 1) - LDLevel.requiredXp(state.level)) + ' 经验（逐级增加）');
    lines.push('综合经验 ' + LDLevel.xp(p) + ' / ' + LDLevel.maxXp());
    lines.push('里程碑经验池上限' + LDLevel.cfg.growth.milestone_cap + '，行为与交付池上限' + LDLevel.cfg.growth.activity_cap);
    lines.push('本阶研究方向 · ' + detail.research_direction);
    lines.push('本阶个人试炼方向 · ' + detail.trial_direction);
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
        action = '手工制作安山合金；先把晋升料移出主背包，再交收藏';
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
    var state = XHPromotion.progress(p), now;
    if (state.current > 0) now = {id:'stage_done', title:'眼前 · 看本阶能力', icon:'minecraft:book', page:'profile', lines:[gray('首段晋升已完成'), gray('从档案选择科技、魔法或猎场，试用本阶能力')]};
    else if (state.level < state.rule.level) now = {id:'level', title:'眼前 · 积累火候', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('当前 Lv' + state.level + '，晋升需要 Lv' + state.rule.level), gray('采集、技能和收藏都能带来成长')]};
    else if (!state.research) now = {id:'research', title:'眼前 · 任选本人研究', icon:'minecraft:book', page:'handbook_research', lines:[gray('科技与魔法任选一路，本人完成动作')]};
    else if (state.items.some(function(r) { return r.missing > 0; })) now = {id:'materials', title:'眼前 · 准备晋升材料', icon:'minecraft:iron_ingot', page:'handbook_materials', lines:[gray('查看实时缺口并点击材料看来源')]};
    else if (state.balance < state.rule.coins) now = {id:'coins', title:'眼前 · 赚取晋升费用', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('主背包还差 ' + (state.rule.coins - state.balance) + ' 铜')]};
    else if (!state.trial) {
      var offer = LDServices.preview(p, 'hunting_1');
      if (!offer.available) now = {id:'trial_wait', title:'眼前 · 继续积累火候', icon:'minecraft:iron_pickaxe', page:'skills', lines:[gray('猎场试炼尚未开放，先做其他准备')]};
      else if (state.balance < offer.cost) now = {id:'travel_coins', title:'眼前 · 准备猎场路费', icon:'lightmanscurrency:coin_copper', page:'orders', lines:[gray('主背包还差 ' + (offer.cost - state.balance) + ' 铜')]};
      else now = {id:'trial', title:'眼前 · 猎场本人试炼', icon:'minecraft:iron_sword', page:'handbook_trial', lines:[gray('查看探索和击败进度'), gray('如需乘驿站，路费 ' + offer.cost + ' 铜；晋升另留 ' + state.rule.coins + ' 铜')]};
    }
    else if (state.ready) now = {id:'ready', title:'眼前 · 办理晋升', icon:'minecraft:nether_star', page:'promotion', lines:[gray('查看条件并确认交付')]};
    else now = {id:'blocked', title:'眼前 · 核对晋升资格', icon:'minecraft:paper', page:'promotion', lines:state.missing.slice(0, 2).map(gray)};
    var side = collectionStep(p); side.title = '随手 · ' + side.title;
    var long = state.current > 0 ? {id:'travel', title:'长期 · 探索与安全返程', icon:'minecraft:ender_pearl', page:'travel', lines:[gray('查看传送、回家和旅行服务')]} :
      now.page === 'promotion' ? {id:'trial_info', title:'长期 · 回看猎场试炼', icon:'minecraft:iron_sword', page:'handbook_trial', lines:[gray('查看本人试炼记录')]} :
      {id:'promotion', title:'长期 · 查看文明晋升', icon:'minecraft:nether_star', page:'promotion', lines:[gray('研究、试炼、等级与钱料实时核对')]};
    return [now, side, long];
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
    var n = LDQuench.level(p.server, s), lines = [yellow('淬炼 +' + n)];
    if (n >= quench.max_level) lines.push(gray('已满 +' + quench.max_level));
    else {
      var step = quench.steps[n];
      lines.push(Text.gray(Text.of('下一级要 ').append(itemName(step.material)).append(Text.of(' ×1'))));
      lines.push(gray('每次手续费 ' + Number(step.fee || 0) + ' 铜'));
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
      [gray(steps.length ? steps[0].title : '点开看看最近能做什么'), gray('点开看三条')]);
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
    put(gui, 4, 4, Item.of('minecraft:writable_book'), gold('更新记录'), changelogLines());
    closeButton(gui, p, 4, 5);
  }
  function atlas(gui, st, p) {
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
  function challenge(gui, st, p) {
    var bosses = bossRows(p), ep = LDEpoch.progress(p);
    nav(gui, st, p, 'bosses', 3, 2, 'minecraft:wither_skeleton_skull', '首领录',
      [gray(bosses.some(function (b) { return b.count === null; }) ? '暂时读不到' :
        '已击败 ' + bosses.filter(function (b) { return b.count > 0; }).length + '/' + cfg.bosses.length)]);
    nav(gui, st, p, 'gates', 2, 2, cfg.gates.length ? Item.of('gateways:gate_pearl[gateways:gateway="' + cfg.gates[0] + '"]') : Item.of('gateways:gate_pearl'),
      '讨伐门', [gray('拿门珍珠对空地右键，打完几波拿装备')]);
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
    if (LDLevel.stage(p) < 1) return;
    var detail = LDLevel.cfg.civilization.details[LDLevel.stage(p)];
    nav(gui, st, p, 'handbook_tech', 1, y, 'create:mechanical_press', '科技 · 本阶生产',
      [gray(detail.technology), gray('查看已开放的研磨、压制与搭建指引')]);
    nav(gui, st, p, 'handbook_magic', 4, y, 'ars_nouveau:worn_notebook', '魔法 · 本阶入门',
      [gray(detail.magic), gray('查看基础灌注与法术学习入口')]);
    var offer = LDServices.preview(p, 'hunting_2');
    put(gui, 7, y, Item.of(offer.icon), gold(offer.name + ' · 查看报价'),
      [gray(detail.adventure), offer.available ? gray('当前路费 ' + offer.cost + ' 铜，确认前不扣费') : yellow(offer.reason)],
      offer.available ? function () { quoteService(gui, st, p, 'hunting_2'); } : null);
    nav(gui, st, p, 'services', 7, 4, 'minecraft:map', '全部路线与已付行程', [gray('继续已付款行程、退款或查看其他路线')]);
  }
  function profile(gui, st, p) {
    var rows = skillsData(p);
    var next = LDLevel.cfg.rewards.filter(r => r.level > LDLevel.level(p))[0];
    if (!next && LDLevel.level(p) < LDLevel.cfg.max_level) next = {level: (Math.floor(LDLevel.level(p) / 10) + 1) * 10, items: LDLevel.cfg.repeat_reward.items};
    var reward = next ? Text.gray(Text.of('下档奖励 ' + next.level + ' 级：')).append(Text.gray(itemsText(next.items))) : gray('等级奖励已全部解锁');
    put(gui, 4, 1, head(nameOf(p)), gold(nameOf(p)), profileLines(p, rows).concat(LDLevel.parts(p).map(s =>
      gray(s.name + ' ' + s.got + (s.max === null ? '（每周前' + LDLevel.cfg.weekly_cap + '全额，之后20%）' : '/' + s.max) + ' · ' + s.how)), [reward, gray(footprints(p))]));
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
    stageActions(gui, st, p, 2);
  }
  function promotion(gui, st, p) {
    var state = XHPromotion.progress(p), rule = state.rule;
    if (state.current > 0) {
      put(gui, 4, 2, Item.of('minecraft:nether_star'), green('首段晋升已完成'),
        levelData(p).lines.map(gray));
      stageActions(gui, st, p, 3);
      return;
    }
    var lines = [gray('等级 Lv' + state.level + ' / Lv' + rule.level),
      state.research ? green('本人研究已完成') : yellow('本人研究尚未完成，水轮动力与基础灌注任选一路'),
      state.trial ? green('猎场Ⅰ本人试炼已完成') : yellow('猎场Ⅰ本人试炼尚未完成'),
      gray('交付 ' + rule.coins + ' 铜 · 主背包 ' + state.balance + ' 铜')];
    state.items.forEach(row => lines.push(Text.gray(Text.of('材料 ').append(itemName(row.id))
      .append(Text.of(' ' + row.count + '/' + row.required + (row.missing ? ' · 还差 ' + row.missing : ' · 已备齐'))))));
    put(gui, 4, 1, Item.of('minecraft:nether_star'), gold('晋升' + LDLevel.cfg.stage_names[state.target]), lines);
    put(gui, 2, 3, Item.of('minecraft:lime_dye'), state.ready ? green('确认材料金币交付并晋升') : gray('条件尚未齐备'),
      state.missing.length ? state.missing.map(yellow) : [yellow('交付上列材料和硬币，完成后立即获得本阶使用权')],
      state.ready ? function () {
        var offered = st.promotionQuote;
        act(gui, st, p, function () {
          if (!offered) throw Error('请重新打开晋升页确认条件');
          return LDShop.transact(p.server, p, 'promotion', offered.id);
        });
      } : null);
    put(gui, 6, 3, Item.of('minecraft:book'), gold('本人研究与留料'), XHResearch.lines(p).map(gray));
    nav(gui, st, p, 'handbook_research', 1, 2, 'minecraft:book', '两路本人研究', [gray('查看本人进度与材料来源')]);
    nav(gui, st, p, 'handbook_trial', 3, 2, 'minecraft:iron_sword', '猎场试炼', [gray('查看本人探索和击败进度')]);
    nav(gui, st, p, 'handbook_materials', 5, 2, 'minecraft:iron_ingot', '材料来路', [gray('点击每种材料查看取得方式')]);
    nav(gui, st, p, 'orders', 7, 2, 'lightmanscurrency:coin_copper', '赚取费用', [gray('主背包还差 ' + Math.max(0, rule.coins - state.balance) + ' 铜')]);
    st.promotionQuote = XHPromotion.quote(p);
    statusItem(gui, p);
  }
  function next(gui, st, p) {
    var rows = safe('下一步', function () { return nextSteps(p); }, []);
    console.info('[ldtel] next ' + nameOf(p) + ' ' + rows.map(function (r) { return r.id; }).join(','));
    if (!rows.length) {
      put(gui, 4, 2, Item.of('minecraft:compass'), gold('暂时没有推荐'), [gray('背包和等级还没给出建议')]);
      return;
    }
    rows.slice(0, 3).forEach(function (r, i) {
      var x = 2 + i * 2;
      if (r.page) nav(gui, st, p, r.page, x, 2, r.icon, r.title, (r.lines || []).slice(0, 3).concat(cellNotes('next_page', r.page)));
      else put(gui, x, 2, Item.of(r.icon), gold(r.title), r.lines || []);
    });
    nav(gui, st, p, 'travel', 4, 4, 'minecraft:compass', '死亡后与回家', [gray('控制设置中可查看死亡历史按键与地点'), gray('找回自己的遗体；先确认沿途安全'), gray('旅行页可查看回家与上一个位置')]);
  }
  function handbookResearch(gui, st, p) {
    var lines = XHResearch.lines(p);
    put(gui, 4, 1, Item.of('minecraft:book'), gold('本人研究 · 两路任选'), lines.map(gray));
    nav(gui, st, p, 'handbook_tech', 2, 2, 'create:water_wheel', '科技 · 水轮动力', [gray('本人制作合金、传动杆，放置水轮并通水检查')]);
    nav(gui, st, p, 'handbook_magic', 6, 2, 'ars_nouveau:imbuement_chamber', '魔法 · 基础灌注', [gray('本人放置灌注室并完成一次灌注')]);
    nav(gui, st, p, 'handbook_materials', 4, 4, 'minecraft:iron_ingot', '晋升留料', [gray('无论选哪路，晋升仍需两类材料')]);
  }
  function handbookTech(gui, st, p) {
    var current = LDLevel.stage(p);
    put(gui, 4, 1, Item.of('create:water_wheel'), gold(current > 0 ? '科技 · 本阶生产' : '水轮动力 · 本人研究'),
      (current > 0 ? [LDLevel.cfg.civilization.details[current].technology, '已有水轮可继续供动力，无需重做首晋研究'] : XHResearch.lines(p).slice(0, 2)).map(gray));
    put(gui, 2, 2, Item.of('create:andesite_alloy'), gold('安山合金与传动杆'), [gray('采安山岩和铁矿；铁锭合成铁粒'), gray('工作台以安山岩和铁粒合金，再合成传动杆'), gray('研究记录要求本人亲手制作')]);
    put(gui, 6, 2, Item.of('create:water_wheel'), gold('搭建水轮'), [gray('木板和传动杆合成水轮'), gray('本人放置后引水使其转动，再右键检查')]);
    if (current > 0) {
      [['create:millstone', '研磨'], ['create:mechanical_press', '压制']].forEach(function (r, i) {
        var required = LDAccess.itemStage(Item.of(r[0]));
        put(gui, 2 + i * 4, 3, Item.of(r[0]), gold(r[1]), LDAccess.allowed(p, required) ?
          [green('本阶已开放使用'), gray('在 JEI 搜索本物品查看制作与加工配方'), gray('按住 W 查看搭法，再接入已有旋转动力'), gray('产物可留作生产，或查看收藏与委托需求')] :
          [yellow('需要文明' + LDLevel.cfg.stage_names[required])]);
      });
    }
    nav(gui, st, p, 'tools', 2, 4, 'minecraft:crafting_table', '打开随身工具', [gray('工作台和其他工具入口')]);
    nav(gui, st, p, 'col_engineering', 6, 4, 'minecraft:item_frame', '工程收藏', [gray('上交前把晋升所需移出主背包')]);
  }
  function handbookMagic(gui, st, p) {
    var current = LDLevel.stage(p);
    put(gui, 4, 1, Item.of('ars_nouveau:imbuement_chamber'), gold(current > 0 ? '魔法 · 本阶入门' : '基础灌注 · 本人研究'),
      current > 0 ? [gray(LDLevel.cfg.civilization.details[current].magic), gray('阶位开放使用资格；法术仍需学习并准备施法材料')] :
        [gray(XHResearch.lines(p)[0]), gray(XHResearch.lines(p)[2])]);
    put(gui, 2, 2, Item.of('ars_nouveau:archwood_planks'), gold('准备灌注室'), [gray('奥术木板和金锭在工作台合成灌注室'), gray('请本人放置灌注室')]);
    put(gui, 6, 2, Item.of('ars_nouveau:source_gem'), gold('制作魔源宝石'), [gray('本人右键投入青金石或紫水晶碎片'), gray('等待灌注完成；魔源不足时需要时间积累'), gray('收藏上交前把晋升用宝石移出主背包')]);
    if (current > 0) nav(gui, st, p, 'books', 4, 3, 'ars_nouveau:worn_notebook', '学习组合与辅助法术',
      [gray('领取或翻阅新生魔艺笔记，查看法术制作与组合'), gray('从已学会、且本阶允许的法术开始')]);
    nav(gui, st, p, 'books', 2, 4, 'minecraft:book', '打开指南书', [gray('查看模组入门说明')]);
    nav(gui, st, p, 'col_sorcery', 6, 4, 'minecraft:item_frame', '魔艺收藏', [gray('上交前把晋升所需移出主背包')]);
  }
  function handbookTrial(gui, st, p) {
    var t = XHTrial.progress(p), state = XHPromotion.progress(p), rule = state.rule.trial_criteria, offer = LDServices.preview(p, 'hunting_1');
    put(gui, 4, 1, Item.of('minecraft:iron_sword'), gold('猎场 I · 本人试炼'), [gray('探索：' + (t.exploration ? '已完成' : '未完成')), gray('自然僵尸：' + t.kills + '/' + t.required), gray('本人有效伤害至少 ' + (Number(rule.minimum_damage_fraction) * 100) + '%'), offer.available ? green('旅行服务已开放 · ' + offer.cost + ' 铜') : yellow('当前未开放：' + offer.reason)]);
    var policy = XHHunting.cfg;
    put(gui, 4, 3, Item.of('minecraft:paper'), gold('如何计入'), [gray('本人从安全落点步行，离开安全区后探索'),
      gray('累计步行至少 ' + (Number(policy.exploration_walk_cm) / 100) + ' 米，并离落点至少 ' + policy.exploration_distance + ' 米'),
      gray('本人参与击败区域内自然生成的僵尸'), gray('命令怪、刷怪笼和队友独杀不计')]);
    var feeLines = [gray('本次路费 ' + offer.cost + ' 铜；确认前不会扣钱')];
    if (state.current === 0 && !t.completed) {
      var budget = Number(state.rule.coins) + Number(offer.cost);
      feeLines.push(gray('如需乘驿站，晋升另留 ' + state.rule.coins + ' 铜；合计 ' + budget + ' 铜'));
      feeLines.push(gray('主背包 ' + state.balance + ' 铜，连同留款还差 ' + Math.max(0, budget - state.balance) + ' 铜'));
    }
    if (offer.available) put(gui, 6, 4, Item.of('minecraft:ender_pearl'), gold('查看猎场 I 报价'), feeLines,
      function () { quoteService(gui, st, p, 'hunting_1'); });
    nav(gui, st, p, 'promotion', 4, 4, 'minecraft:nether_star', t.completed ? '试炼已齐 · 查看晋升' : '查看其他晋升条件',
      t.completed ? [gray('试炼不会代扣晋升钱料，点击核对并确认交付')] : [gray('研究、等级与钱料可并行准备')]);
    nav(gui, st, p, 'services', 7, 2, 'minecraft:map', '全部路线与已付行程', [gray('已有付款请在此继续行程或退款')]);
    nav(gui, st, p, 'travel', 2, 4, 'minecraft:compass', '回家与安全返程', [gray('查看免费回主城和回野外入口')]);
  }
  function handbookMaterials(gui, st, p) {
    var state = XHPromotion.progress(p);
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
        yellow('系统不会自动留料；上交前先移出主背包')]);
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
    var xs = [1, 3, 5, 7];
    CAT_ORDER.forEach(function (cat, i) {
      var r = rows[i], x = xs[i % xs.length], y = 3 + Math.floor(i / xs.length);
      if (!r) { put(gui, x, y, Item.of(CAT_ICON[cat]), gold(LDSkills.cfg.cats[cat].name), [gray('暂时读不到')]); return; }
      var lines = safe('技能奖励 ' + cat, function () {
        var filled = r.max ? 10 : Math.max(0, Math.min(10, Math.floor(Number(r.cur) * 10 / Math.max(1, Number(r.need)))));
        var bar = green('▮'.repeat(filled)).append(gray('▮'.repeat(10 - filled)));
        bar.append(gray(r.max ? ' 已满级' : ' ' + r.cur + '/' + r.need));
        var a = [bar, gray('怎么涨：' + r.how)];
        a.push(Text.of('现在：' + (r.effective === 0 ? '还没有加成' : LDSkills.bonus(cat, r.level, p).map(LDSkills.fmt).join(' · '))));
        a.push(gray('本阶收益生效至 ' + r.rewardLimit + ' 级 · 当前生效 ' + r.effective + ' 级'));
        a.push(yellow('下一级：' + LDSkills.nextText(cat, r.level, p)));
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
    put(gui, 4, 2, Item.of('minecraft:experience_bottle'), gold('技能平均 Lv.' + skillAverage(rows)), [gray('升级奖励自动生效，不用加点')]);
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
        inHub ? [gray('回到进城前的位置'), gray('没有记录就回床或世界出生点'), yellow('点击执行')] :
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
  function quoteService(gui, st, p, key) {
    act(gui, st, p, function () {
      st.pendingService = LDServices.quote(p, key); st.page = 'service_confirm';
      return '请核对目的地和费用后确认';
    });
  }
  function services(gui, st, p) {
    Object.keys(LDServices.cfg.services).forEach(function (key, i) {
      var offer = LDServices.preview(p, key);
      put(gui, 2 + i * 2, 1, Item.of(offer.icon), gold(offer.name), [
        gray('基础 ' + offer.base + ' 铜 · 当前 ' + offer.cost + ' 铜'),
        gray('按综合等级折扣，最低六折'),
        offer.available ? yellow('点击核对行程，尚不扣费') : red(offer.reason)
      ], offer.available ? function () {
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
      gray('钱包、银行、末影箱内的币不直接扣取')]);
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
      '讨伐门', [gray('拿门珍珠对空地右键，打完几波拿装备')]);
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
    cfg.gates.forEach(function (id, i) {
      safe('讨伐门 ' + id, function () {
        var xy = grid(i), path = id.split(':')[1];
        var recipe = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/' + path + '.json')));
        var pattern = recipe.pattern.join(''), materials = Object.keys(recipe.key).map(function (k) {
          var n = pattern.split(k).length - 1;
          return Text.gray(Text.of('').append(itemName(recipe.key[k].item)).append(Text.of(' ×' + n)));
        });
        var hints = [].concat(['bone_1', 'rot_1', 'void_1'].indexOf(path) >= 0 ? [gray('也可用6个讨伐印记做钥匙，见JEI')] : [], path.indexOf('boss_') >= 0 ? [gray('2条命，附近所有玩家共用')] : []);
        put(gui, xy[0], xy[1], Item.of('gateways:gate_pearl[gateways:gateway="' + id + '"]'), null,
          [gray('钥匙：')].concat(materials, [gray('在工作台做'), gray('拿门珍珠对空地上的方块右键开启讨伐')], hints));
      });
    });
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
      [gray('已收到 ' + LDHints.shown(p).length + ' 条')]);
  }
  function hints(gui, st, p) {
    var byId = {};
    LDHints.cfg.hints.forEach(hint => { byId[hint.id] = hint; });
    var rows = LDHints.shown(p).filter(id => !!byId[id]).map(id => byId[id]);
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
        LDCollections.guidance(r).forEach(function (line) { lines.push(gray(line)); });
      });
      nav(gui, st, p, 'col_' + c.skill, c.x, c.y, c.icon,
        safe('收藏系名', function () { return LDCollections.skillName(c.skill); }, c.skill),
        lines);
    });
    var offer = LDCollections.preview(p), signature = JSON.stringify(offer);
    var depositLines = [gray(y14.deposit_intro)];
    offer.slice(0, 6).forEach(function (r) {
      depositLines.push(gray(String(y14.deposit_row).replace('{name}', r.name).replace('{count}', r.count)));
    });
    if (!offer.length) depositLines.push(gray(y14.deposit_empty));
    if (offer.length > 6) depositLines.push(gray(String(y14.deposit_more).replace('{count}', offer.length - 6).replace('{total}', offer.length)));
    rows.filter(function (r) { return r.first_segment && r.kind === 'deposit'; }).forEach(function (r) {
      if (offer.some(function (o) { return o.id === r.id; }))
        LDCollections.guidance(r).slice(2).forEach(function (line) { depositLines.push(yellow(line)); });
    });
    if (offer.length) {
      var promotionState = safe('收藏交后晋升差额', function () { return XHPromotion.progress(p); }, null);
      if (promotionState && promotionState.current === 0) {
        depositLines.push(yellow('若现在上交，首晋交付材料还差：'));
        promotionState.items.forEach(function (item) {
          // deposit 会清空主背包内命中收藏物品的全部堆；晋升只读取主背包。
          var consumed = offer.some(function (o) {
            return collectionCfg.collections.some(function (c) {
              return c.kind === 'deposit' && c.id === o.id && c.targets.indexOf(String(item.id)) >= 0;
            });
          });
          var after = consumed ? 0 : Number(item.count);
          depositLines.push(Text.gray(Text.of('').append(itemName(item.id))
            .append(Text.of(' 还差 ' + Math.max(0, Number(item.required) - after)))));
        });
      } else if (!promotionState) depositLines.push(red('晋升差额暂时读不到，请先查看晋升页'));
    }
    depositLines.push(yellow('不会自动预留；要保留的材料先移出主背包'));
    depositLines.push(red(y14.deposit_warn));
    put(gui, 1, 2, Item.of('minecraft:hopper'), gold('上交'), depositLines,
      function () { act(gui, st, p, function () {
        if (JSON.stringify(LDCollections.preview(p)) !== signature) return y14.deposit_changed;
        return LDCollections.deposit(p);
      }); });
    var pts = safe('收藏点', function () { return LDCollections.points(p); }, 0);
    var got = safe('收藏里程碑', function () { return LDCollections.claimedMilestones(p); }, 0);
    nav(gui, st, p, 'col_points', 7, 2, 'minecraft:nether_star', '收藏点',
      [gray(pts + '/' + safe('收藏上限', function () { return LDCollections.maxPoints; }, 350) + ' 点'),
        gray('已领 ' + got + ' 个里程碑'), yellow('点击看全部里程碑')]);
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
      if (r.kind === 'deposit') lines.push(yellow('在收藏页点上交'));
      LDCollections.guidance(r).forEach(function (line) { lines.push(gray(line)); });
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
    LDHearth.BRANCHES.forEach(function (key, i) {
      var b = LDHearth.cfg.branches[key], n = LDHearth.level(p, key), need = LDHearth.cost(n + 1);
      var lines = [gray('当前 ' + n + ' 级'), green(b.label + ' +' + percent(LDHearth.effect(key, n))),
        gray('下一级：' + b.label + ' +' + percent(LDHearth.effect(key, n + 1))), yellow('下一级花费：' + need + ' 火种')];
      var next = null;
      b.nodes.forEach(function (node) {
        if (n >= Number(node.level)) lines.push(green('已解锁 ' + node.level + ' 级：' + node.label));
        else if (!next) next = node;
      });
      if (next) lines.push(gray('下一节点 ' + next.level + ' 级：' + next.label + ' · 还差 ' + (Number(next.level) - n) + ' 级'));
      else lines.push(gray('节点已全部解锁，仍可继续提升主属性'));
      lines.push(missing > 0 ? red('火候 ' + min + ' 开炉，还差 ' + missing + ' 级') : yellow('点击投料，提升一级'));
      put(gui, 2 + i, 1, Item.of(b.icon), gold(b.name + ' · 心火'), lines, function () {
        var reason = LDHearth.invest(p, key), ok = reason === null;
        var msg = ok ? b.name + ' · 心火升至 ' + LDHearth.level(p, key) + ' 级' : reason;
        setLast(p, ok, msg);
        go(gui, st, p, 'hearth');
        safe('心火提示', function () { p.setStatusMessage(ok ? green(msg) : red(msg)); });
      });
    });
    put(gui, 4, 3, Item.of('kubejs:tinder'), gold('背包火种：' + LDHearth.tinder(p)),
      [gray('只统计主背包与快捷栏'), gray('每次点击只投一级；五个方向自由投入')]);
  }
  var PAGES = {handbook_research: handbookResearch, handbook_tech: handbookTech, handbook_magic: handbookMagic, handbook_trial: handbookTrial, handbook_materials: handbookMaterials, handbook_source: handbookSource, hub_warp: hubWarp, hub_plot: hubPlot, main: main, atlas: atlas, challenge: challenge, social: social, next: next, epoch: epoch, hearth: hearth, profile: profile, promotion: promotion, skills: skills, orders: orders, shop: shop, shop_sell: shopSell, travel: travel, services: services, service_confirm: serviceConfirm,
    tools: tools, homes: homes, home_detail: homeDetail, home_confirm: homeConfirm,
    players: players, team: team, claim: claim, bosses: bosses, gates: gates, books: books, hints: hints, calendar: calendar, top: top,
    collections: collections, col_mining: (g, s, p) => collection(g, s, p, 'mining'),
    col_engineering: (g, s, p) => collection(g, s, p, 'engineering'),
    col_farming: (g, s, p) => collection(g, s, p, 'farming'),
    col_combat: (g, s, p) => collection(g, s, p, 'combat'),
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
  function backPage(page, p) {
    if (page === 'handbook_source') return 'handbook_materials';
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
    if (page.indexOf('col_') === 0) return 'collections';
    if (page.indexOf('museum_') === 0) return 'museum';
    return 'main';
  }
  function render(gui, st, p) {
    who = nameOf(p);
    clear(gui);
    if (!PAGES[st.page]) st.page = 'main';
    if (st.page !== 'main') chrome(gui, st, p, backPage(st.page, p));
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
    } catch (e) { console.warn('[公会终端] 取回背包失败：' + e); }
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
    ensureMenu(p);
    // 收藏页打开前同步补一次：钓鱼/繁殖没有方块事件，靠这里补最新进度；此时主背包未被菜单捕获。
    if (page === 'collections' || (page && page.indexOf('col_') === 0)) {
      safe('收藏检查', function () { LDCollections.check(p); });
    }
    delete last[String(p.uuid)];
    var st = {page: page || 'main'}, holder = {};
    console.info('[ldtel] menu ' + nameOf(p) + ' ' + st.page);
    try {
      p.openChestGUI(gold(TITLES[st.page] || TITLES.main), 6, function (gui) {
        gui.playerSlots = false; holder.gui = gui;
        render(gui, st, p);
      });
    } finally {
      if (!restoreInv(p, holder.gui)) console.error('[菜单] 背包未能当场恢复，请检查');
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
  return {open: open, render: render, giveMenu: giveMenu, ensureMenu: ensureMenu, migrateMenus: migrateMenus, isLegacyMenu: isLegacyMenu, isMenu: isMenu, commands: commands, commandSource: commandSource, run: run,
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
