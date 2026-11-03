// PHASES: run
// G8a：隔离临时世界，复用原生玩家、真实箱子菜单点击和原生 NBT 存读。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', tracked = [];
    var oldReady = LDLevel.snapshot.ready;
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var food = LDMuseum.cfg.categories[0], fish = LDMuseum.cfg.categories[1];
    var minimum = LDLevel.cfg.stages[LDMuseum.cfg.min_stage];
    checks['场景执行完成'] = false;
    function run(label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
    function fresh(name, level, profile) {
      var p = LDTest.player(server, name, profile);
      tracked.push(p);
      p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
      LDSkills.CATS.forEach(c => API.getCategory(RL.parse('liandong:' + c)).get().unlock(p));
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      p.persistentData.putInt('liandong_level_claimed', 10000);
      p.persistentData.putLong('ld_legacy_xp', level * LDLevel.cfg.xp_per_level);
      p.getInventory().clearContent();
      LDLevel.refresh(p);
      return p;
    }
    function stock(p) {
      p.getInventory().setItem(0, Item.of('minecraft:nether_star').withCustomName(Text.gold('联动菜单')));
      p.getInventory().setItem(10, Item.of(food.items[0], 3));
      p.getInventory().setItem(35, Item.of(fish.items[0], 2));
      p.getInventory().setItem(9, Item.of(food.items[0], 2));
      p.getInventory().setItem(36, Item.of(food.items[1])); // 非主背包，不能登记。
      p.getInventory().setItem(40, Item.of(fish.items[1])); // 副手不能登记。
    }
    function snapshot(p) {
      var out = []; for (var i = 0; i < 41; i++) out.push(p.getInventory().getItem(i).copy()); return out;
    }
    function unchanged(p, before) { return before.every((s, i) => Stack.matches(s, p.getInventory().getItem(i))); }
    function open(p, page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成典藏菜单');
      return p.containerMenu.data;
    }
    function item(g, x, y) { return g.getSlot(x, y).getItem(); }
    function name(g, x, y) { return String(item(g, x, y).getHoverName().getString()); }
    function lore(g, x, y) {
      var lines = [], v = item(g, x, y).get(Components.LORE);
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) lines.push(String(it.next().getString())); }
      return lines.join('\n');
    }
    function click(p, x, y) { p.containerMenu.clicked(y * 9 + x, 0, Click.PICKUP, p); }
    try {
      LDLevel.snapshot.ready = true;
      run('清单与经验配置', function () {
        var seen = {}, valid = true, total = 0, budget = 0;
        LDMuseum.cfg.categories.forEach(c => {
          valid = valid && c.items.length >= 30 && c.items.length <= 100;
          c.items.forEach((id, i) => {
            var a = LDLevel.cfg.awards[LDMuseum.awardId(c.id, i)];
            valid = valid && !seen[id] && Reg.ITEM.containsKey(RL.parse(id)) && !!a && a.source === 'museum' &&
              a.period === 'once' && a.direction === c.direction;
            seen[id] = true; total++; budget += a ? Number(a.xp) : 0;
          });
        });
        checks['五类物品真实注册且无重复凭证正确'] = valid && LDMuseum.cfg.categories.length === 5;
        checks['经验单价按3800预算向下取整'] = budget === total * Math.max(1, Math.floor(3800 / total));
        notes['配置'] = {total: total, xp: budget, minStage: LDMuseum.cfg.min_stage, minimumLevel: minimum};
      });
      run('低阶保护与入口', function () {
        var p = fresh('LDG8aLocked', minimum - 1); stock(p);
        var before = snapshot(p), xp = LDLevel.xp(p), awards = String(p.persistentData.getCompound('ld_level_awards'));
        checks['阶不足直接登记零新增零经验不写凭证'] = LDMuseum.register(p).length === 0 && LDLevel.xp(p) === xp &&
          String(p.persistentData.getCompound('ld_level_awards')) === awards && unchanged(p, before);
        var g = open(p, 'main');
        var enderChest = name(g, 2, 2) === '末影箱';
        g = open(p, 'atlas');
        checks['图鉴入口显示差一级且主页保留末影箱'] = name(g, 6, 2) === '典藏' && lore(g, 6, 2).indexOf('还差 1 级') >= 0 && enderChest;
        click(p, 6, 2);
        checks['低阶可查看典藏而登记按钮锁定'] = name(g, 4, 0) === '典藏' && String(item(g, 4, 3).id) === 'minecraft:barrier';
        click(p, 4, 3);
        checks['点击锁定按钮不发经验不扣物'] = LDLevel.xp(p) === xp && unchanged(p, before);
        p.doCloseContainer();
      });
      run('真实菜单登记与重进', function () {
        var p = fresh('LDG8aRegister', minimum); stock(p);
        var before = snapshot(p), ledger = JSON.stringify(LDShop.getLedger()), xp = LDLevel.xp(p);
        var expected = LDLevel.cfg.awards[LDMuseum.awardId(food.id, 0)].xp + LDLevel.cfg.awards[LDMuseum.awardId(fish.id, 0)].xp;
        var g = open(p, 'museum');
        click(p, 4, 3);
        var rows = LDMuseum.status(p);
        checks['阶够真实点击登记两种得对应经验'] = LDLevel.xp(p) - xp === expected && rows[0].registered === 1 && rows[1].registered === 1;
        checks['登记结果明确显示两种及对应经验'] = lore(g, 4, 5).indexOf('新登记 2 种，获得 ' + expected + ' 角色经验') >= 0;
        checks['登记不依赖主手且41槽含数量组件不变'] = unchanged(p, before) && LDGui.isMenu(p.getMainHandItem());
        checks['只扫描主背包不读盔甲副手'] = rows[0].missing.indexOf(food.items[1]) >= 0 && rows[1].missing.indexOf(fish.items[1]) >= 0;
        checks['菜单分类实时显示登记数量'] = lore(g, 1, 1).indexOf('已登记 1/' + food.items.length) >= 0;
        var after = LDLevel.xp(p);
        click(p, 4, 3);
        checks['重复点击和直接登记都零新增零经验'] = LDMuseum.register(p).length === 0 && LDLevel.xp(p) === after && unchanged(p, before);
        click(p, 1, 1);
        var expectedMissing = rows[0].missing;
        checks['未登记页显示正确物品和已登记总数'] = expectedMissing.slice(0, 21).every((id, i) =>
          String(item(g, 1 + i % 7, 1 + Math.floor(i / 7)).id) === id) && lore(g, 4, 0).indexOf('已登记 1/' + food.items.length) >= 0;
        click(p, 7, 4);
        checks['未登记物可翻下一页'] = String(item(g, 1, 1).id) === expectedMissing[21];
        click(p, 1, 4);
        checks['上一页和返回典藏正确'] = String(item(g, 1, 1).id) === expectedMissing[0];
        click(p, 0, 5);
        checks['返回分类主页'] = name(g, 4, 0) === '典藏';
        p.doCloseContainer();
        checks['关菜单后物品仍原样'] = unchanged(p, before);
        var path = 'scenario-tmp/g8a-player.dat';
        IO.writeCompressed(p.saveWithoutId(new NBT()), path);
        p.getAdvancements().stopListening();
        var q = fresh('LDG8aRegister', 0, p.getGameProfile());
        q.load(IO.readCompressed(path, Acc.unlimitedHeap())); LDLevel.refresh(q);
        checks['原生存盘重建玩家后记录经验物品都保留'] = LDLevel.xp(q) === after && unchanged(q, before) &&
          JSON.stringify(LDMuseum.status(q)) === JSON.stringify(rows);
        checks['重进后无法重复领奖'] = LDMuseum.register(q).length === 0 && LDLevel.xp(q) === after;
        checks['旧账本完全不变'] = JSON.stringify(LDShop.getLedger()) === ledger;
        notes['登记'] = {expectedXp: expected, actualXp: after - xp, status: rows.map(r => ({id: r.id, registered: r.registered, total: r.total}))};
      });
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      tracked.forEach(p => { try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); p.getAdvancements().stopListening(); } catch (err) { notes['玩家清理'] = String(err); } });
      LDLevel.snapshot.ready = oldReady;
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
