// PHASES: run
// X1：仅隔离临时世界，复用 LDTest 原生玩家；日期参数与生产选择/交易共用同一路径。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var LocalDate = Java.loadClass('java.time.LocalDate');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var cfg = LDShop.cfg, date = LDShop.today();
    checks['场景执行完成'] = false;
    var category = skill => API.getCategory(RL.parse('liandong:' + skill)).get();
    var xp = (p, skill) => Number(category(skill).getExperience().get().getTotal(p));
    var fresh = function(name, level) {
      var p = LDTest.player(server, name);
      LDSkills.CATS.forEach(skill => category(skill).unlock(p));
      p.getInventory().clearContent();
      LDLevel.migrate(p);
      p.persistentData.putLong('ld_legacy_xp', (level || 0) * LDLevel.cfg.xp_per_level);
      return p;
    };
    var save = p => NbtIo.writeCompressed(p.saveWithoutId(new NBT()), String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat');
    var tx = (p, key) => LDShop.transact(server, p, 'sell', key, date, save);
    var balance = p => LDShop.balance(LDShop.snapshot(p));
    var invText = p => LDShop.snapshot(p).map(s => String(s)).join('|');
    var count = function(p, id) {
      var n = 0; LDShop.snapshot(p).forEach(s => { if (String(s.id) === id) n += Number(s.getCount()); }); return n;
    };
    var give = function(p, key, times) {
      var o = cfg.orders[key], left = o.count * (times || 1), max = Number(Item.of(o.item).getMaxStackSize());
      for (var i = 0; i < 36 && left > 0; i++) if (p.getInventory().getItem(i).isEmpty()) {
        var n = Math.min(max, left); p.getInventory().setItem(i, Item.of(o.item, n)); left -= n;
      }
      if (left) throw Error('场景备货背包不足');
    };
    var rejected = function(p, key) { try { tx(p, key); return ''; } catch (err) { return String(err); } };
    var total = function(p) {
      var t = p.persistentData.getCompound('ld_level_weekly_totals');
      return Object.keys(LDLevel.cfg.directions).reduce((n, d) => n + Number(t.getLong(d)), 0);
    };
    var awardId = key => 'liandong:commission_' + (cfg.orders[key].skill === 'fishing' ? 'farming' : cfg.orders[key].skill);
    var run = function(name, fn) {
      console.info('[场景X1] 开始 ' + name);
      try { fn(); } catch (err) { checks[name] = false; notes[name + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    };
    var open = function(p) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, 'orders');
      if (!p.containerMenu.data) throw Error('委托菜单未生成');
      return p.containerMenu.data;
    };
    var name = (g, x, y) => String(g.getSlot(x, y).getItem().getHoverName().getString());
    var lore = function(g, x, y) {
      var v = g.getSlot(x, y).getItem().get(Components.LORE), out = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) out.push(String(it.next().getString())); }
      return out.join('\n');
    };
    try {
      run('每日选择与等级门槛', function() {
        var p = fresh('LDX1Daily', 0), ledger = JSON.stringify(LDShop.getLedger());
        var a = LDShop.todayOrders(p, date), b = LDShop.todayOrders(p, date);
        checks['同日稳定四单且不重复'] = a.length === 4 && JSON.stringify(a) === JSON.stringify(b) && a.every((k, i) => a.indexOf(k) === i);
        checks['零级只出基础单'] = LDLevel.level(p) === 0 && a.every(k => cfg.orders[k].min_level === 0);
        var changes = true, days = LocalDate.parse(date);
        for (var n = 1; n <= 32; n++) {
          var next = LDShop.todayOrders(p, String(days.plusDays(n)));
          changes = changes && JSON.stringify(a.slice().sort()) !== JSON.stringify(next.slice().sort()); a = next;
        }
        checks['连续32次跨日都更换至少一单'] = changes;
        checks['查询不创建或修改账本'] = JSON.stringify(LDShop.getLedger()) === ledger;
        var stable = LDShop.todayOrders(p, date);
        LDShop.load(server);
        checks['重载账本不改变今日委托'] = JSON.stringify(stable) === JSON.stringify(LDShop.todayOrders(p, date));
        var saved = p.saveWithoutId(new NBT()); p.load(saved);
        checks['玩家存读后今日委托不变'] = JSON.stringify(stable) === JSON.stringify(LDShop.todayOrders(p, date));
        p.persistentData.putLong('ld_legacy_xp', 20 * LDLevel.cfg.xp_per_level);
        var seen = {}, valid = true;
        for (var d = 0; d < 60; d++) LDShop.todayOrders(p, String(days.plusDays(d))).forEach(k => { seen[k] = true; valid = valid && cfg.orders[k].min_level <= 20; });
        checks['二十级可以抽到全部高档单'] = LDLevel.level(p) === 20 && valid && Object.keys(cfg.orders).filter(k => cfg.orders[k].min_level === 20).every(k => seen[k]);
        notes['每日抽取'] = {today: stable, level20Seen: Object.keys(seen), testedDate: date};
      });
      run('交货与失败保护', function() {
        var p = fresh('LDX1Trade', 0), key = LDShop.todayOrders(p, date)[0], o = cfg.orders[key];
        give(p, key, 2);
        var money = balance(p), beforeCount = count(p, o.item), beforeXp = xp(p, o.skill), beforeRole = total(p);
        var result = tx(p, key), rec = LDShop.getLedger().players[String(p.uuid)];
        checks['今日单成交扣货发钱'] = count(p, o.item) === beforeCount - o.count && balance(p) - money === o.pay && rec.orders === 1 && rec.earned === o.pay && rec.used[key] === 1;
        checks['交货技能经验入账'] = xp(p, o.skill) > beforeXp && rec.trained[o.skill] === true && result.indexOf('经验') >= 0;
        var direction = LDLevel.cfg.skill_directions[o.skill];
        checks['角色经验进入委托来源与正确方向'] = total(p) - beforeRole === 10 && Number(p.persistentData.getCompound('ld_level_weekly_totals').getLong(direction)) === 10 && LDLevel.parts(p).some(r => r.name === '委托' && r.got === 10);
        var inventory = invText(p), role = total(p), skill = xp(p, o.skill), ledger = JSON.stringify(LDShop.getLedger());
        var msg = rejected(p, key);
        checks['同一委托不能再交且无副作用'] = msg.indexOf('额度已用完') >= 0 && invText(p) === inventory && total(p) === role && xp(p, o.skill) === skill && JSON.stringify(LDShop.getLedger()) === ledger;
        var outside = Object.keys(cfg.orders).filter(k => cfg.orders[k].min_level === 0 && LDShop.todayOrders(p, date).indexOf(k) < 0)[0];
        give(p, outside); inventory = invText(p); ledger = JSON.stringify(LDShop.getLedger());
        msg = rejected(p, outside);
        checks['非今日单拒绝且不扣货不发经验'] = msg.indexOf('这单今天没有') >= 0 && invText(p) === inventory && total(p) === role && JSON.stringify(LDShop.getLedger()) === ledger;
        var token = date + key, before = total(p);
        checks['角色经验日期加委托键凭证可去重'] = LDLevel.award(p, awardId(key), token) === 0 && total(p) === before;
        notes['交货'] = {key: key, skill: o.skill, direction: direction, result: result, outside: outside};
      });
      run('旧账本兼容', function() {
        var p = fresh('LDX1Legacy', 0), id = String(p.uuid), daily = LDShop.todayOrders(p, date);
        var old = Object.keys(cfg.orders).filter(k => daily.indexOf(k) < 0 && cfg.orders[k].min_level === 0)[0];
        var used = {}; used[old] = 2;
        var rec = {day: date, earned: cfg.orders[old].pay * 2, orders: 2, used: used, trained: {}};
        LDShop.getLedger().players[id] = rec; LDShop.persist(); LDShop.load(server);
        var key = daily[0]; give(p, key); tx(p, key); rec = LDShop.getLedger().players[id];
        checks['带旧used记录仍可交今日新单'] = rec.orders === 3 && rec.used[old] === 2 && rec.used[key] === 1;
        checks['账本版本与玩家字段保持原结构'] = LDShop.getLedger().version === 1 && Object.keys(rec).sort().join(',') === 'day,earned,orders,trained,used' && Object.keys(LDShop.getLedger().pending).length === 0;
        notes['旧账本'] = {oldKey: old, todayKey: key, fields: Object.keys(rec)};
      });
      run('角色经验周上限', function() {
        var p = fresh('LDX1Cap', 0), daily = LDShop.todayOrders(p, date), cap = LDLevel.cfg.weekly_cap;
        var week = new NBT(); week.putLong('week', LDLevel.week(Date.now())); week.putInt('used', cap - 10); p.persistentData.put('ld_level_week', week);
        var totals = new NBT(); totals.putLong('engineering', cap - 10); p.persistentData.put('ld_level_weekly_totals', totals);
        give(p, daily[0]); tx(p, daily[0]); var first = total(p);
        give(p, daily[1]); tx(p, daily[1]); var second = total(p);
        checks['最后十点恰好到周上限'] = first === cap;
        checks['周上限后仍成交但角色经验不再加'] = second === cap && Number(p.persistentData.getCompound('ld_level_week').getInt('used')) === cap && LDShop.getLedger().players[String(p.uuid)].orders === 2;
        notes['周上限'] = {first: first, second: second, cap: cap};
      });
      run('委托菜单与全部交完', function() {
        var p = fresh('LDX1Menu', 20), daily = LDShop.todayOrders(p, date), g = open(p);
        checks['菜单只显示四张今日委托和交货报酬'] = name(g, 4, 0) === '委托' && daily.every((k, i) => name(g, 1 + i, 1) === cfg.orders[k].name && lore(g, 1 + i, 1).indexOf('未交') >= 0 && lore(g, 1 + i, 1).indexOf('交货：') >= 0 && lore(g, 1 + i, 1).indexOf('报酬：') >= 0) && g.getSlot(5, 1).getItem().isEmpty();
        p.doCloseContainer();
        give(p, daily[0]); tx(p, daily[0]); g = open(p);
        checks['交过的委托显示已交'] = lore(g, 1, 1).indexOf('已交') >= 0 && lore(g, 1, 1).indexOf('点击交货') < 0;
        p.doCloseContainer();
        for (var i = 1; i < daily.length; i++) { give(p, daily[i]); tx(p, daily[i]); }
        g = open(p);
        checks['四单交完显示明天换新'] = name(g, 4, 2) === '今日委托已完成' && lore(g, 4, 2).indexOf('明天零点换新') >= 0 && daily.every((k, i) => lore(g, 1 + i, 1).indexOf('已交') >= 0);
        checks['四单报酬不会超过日上限'] = LDShop.getLedger().players[String(p.uuid)].earned <= cfg.daily_copper;
      });
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      var left = LDTest.cleanup(server); if (left.length) notes['夹具清理'] = left;
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
