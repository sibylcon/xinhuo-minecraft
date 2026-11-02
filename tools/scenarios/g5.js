// PHASES: run
// G5：等级便利、个人家权限、菜单模板与推荐数据。只在临时世界内存放行 snapshot.ready。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld();
    var checks = {}, notes = {}, error = '', tracked = [], oldReady = LDLevel.snapshot.ready;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var GP = Java.loadClass('com.mojang.authlib.GameProfile');
    var UUID = Java.loadClass('java.util.UUID');
    var GameType = Java.loadClass('net.minecraft.world.level.GameType');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var FTBEData = Java.loadClass('dev.ftb.mods.ftbessentials.util.FTBEPlayerData');
    var TeleportPos = Java.loadClass('dev.ftb.mods.ftbessentials.util.TeleportPos');
    var Stats = Java.loadClass('net.minecraft.stats.Stats');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var Ranks = Java.loadClass('dev.ftb.mods.ftbranks.api.FTBRanksAPI');
    var HOME_PERMISSION = 'ftbessentials.home.max';

    function run(label, fn) {
      console.info('[场景G5] ' + label);
      try { fn(); }
      catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
    function pile(p, key) { return p.persistentData.getCompound(key); }
    function fresh(name, xp) {
      var p = LDTest.player(server, name, new GP(UUID.randomUUID(), name));
      p.setGameMode(GameType.SURVIVAL);
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      p.persistentData.putLong('ld_legacy_xp', Number(xp));
      p.persistentData.putInt('liandong_level_claimed', 20);
      tracked.push(p);
      LDLevel.refresh(p);
      return p;
    }
    function savePlayer(p, path) {
      NbtIo.writeCompressed(p.saveWithoutId(new NBT()), path);
    }
    function lore(stack) {
      var out = [], v = stack.get(Components.LORE);
      if (!v) return out;
      var it = v.lines().iterator();
      while (it.hasNext()) out.push(String(it.next().getString()));
      return out;
    }
    function menuItem(gui, x, y) { return gui.getSlot(x, y).getItem(); }
    function openPage(p, page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu || !p.containerMenu.data) throw Error('没有生成真实菜单：' + page);
      return p.containerMenu.data;
    }
    function parse(dispatcher, cmd, source) {
      var r = dispatcher.parse(cmd, source), x = r.getContext();
      while (x.getChild() !== null) x = x.getChild();
      return r.getExceptions().isEmpty() && !r.getReader().canRead() && x.getCommand() !== null;
    }
    function rank(name, max, power) {
      var manager = Ranks.manager(), opt = manager.getRank(name), r;
      if (opt.isPresent()) r = opt.get();
      else r = manager.createRank(name, name, power || 30);
      r.setPermission(HOME_PERMISSION, Ranks.getInstance().parsePermissionValue(String(max)));
      return r;
    }
    function addHome(p, name) {
      var opt = FTBEData.getOrCreate(p);
      if (!opt.isPresent()) throw Error('FTB Essentials未创建玩家数据');
      opt.get().homeManager().addDestination(name, new TeleportPos(p), p);
    }
    try {
      if (ctx.getArgument('phase', Java.loadClass('java.lang.String')) !== 'run') throw Error('未知阶段');
      LDLevel.snapshot.ready = true;
      if (!server.getScoreboard().getObjective('ld_level')) {
        var ObjectiveCriteria = Java.loadClass('net.minecraft.world.scores.criteria.ObjectiveCriteria');
        var RenderType = Java.loadClass('net.minecraft.world.scores.criteria.ObjectiveCriteria$RenderType');
        server.getScoreboard().addObjective('ld_level', ObjectiveCriteria.DUMMY, Text.of('联动等级'), RenderType.INTEGER, false, null);
      }
      LDLevel.setup(server);

      run('等级边界与个人家权限', function() {
        var lv2 = fresh('LDG5Lv2', 250), lv3 = fresh('LDG5Lv3', 300);
        var lv14 = fresh('LDG5Lv14', 1400), lv15 = fresh('LDG5Lv15', 1500);
        checks['Lv2仅有原始1家'] = LDLevel.level(lv2) === 2 && LDLevel.homeLimit(lv2) === 1 && LDLevel.conveniences(lv2).earnedHomes === 0;
        checks['Lv3获得2家'] = LDLevel.level(lv3) === 3 && LDLevel.homeLimit(lv3) >= 2 && LDLevel.conveniences(lv3).earnedHomes === 2;
        checks['Lv14仍为2家'] = LDLevel.level(lv14) === 14 && LDLevel.homeLimit(lv14) >= 2 && LDLevel.homeLimit(lv14) < 3;
        checks['Lv15获得3家'] = LDLevel.level(lv15) === 15 && LDLevel.homeLimit(lv15) >= 3 && LDLevel.conveniences(lv15).earnedHomes === 3;
        checks['跨两档只按真实等级授予'] = LDLevel.homeLimit(lv15) >= 3 && LDLevel.homeLimit(lv15) < 4;
        notes['等级家权限'] = {
          lv2: LDLevel.homeLimit(lv2), lv3: LDLevel.homeLimit(lv3),
          lv14: LDLevel.homeLimit(lv14), lv15: LDLevel.homeLimit(lv15),
          ranks: ['liandong_home_2', 'liandong_home_3'].map(function(n) {
            var o = Ranks.manager().getRank(n); return {id: n, present: o.isPresent(), addedLv3: o.isPresent() && o.get().isAdded(lv3)};
          })
        };
      });

      run('共享阶段下限不抬个人便利', function() {
        var p = fresh('LDG5Floor', 200), f = pile(p, 'ld_dir_floor');
        p.persistentData.putInt('ld_stage_floor', 4);
        f.putInt('combat', 25); p.persistentData.put('ld_dir_floor', f);
        LDLevel.refresh(p);
        checks['共享stage_floor不把等级2抬成3家'] = LDLevel.level(p) === 2 && LDLevel.stage(p) === 4 && LDLevel.homeLimit(p) === 1 && LDLevel.conveniences(p).earnedHomes === 0;
        checks['方向floor只保留使用权'] = LDLevel.directions(p).combat.useLevel === 25 && LDLevel.directions(p).combat.level === 0;
        notes['共享下限'] = {level: LDLevel.level(p), stage: LDLevel.stage(p), homes: LDLevel.homeLimit(p), combat: LDLevel.directions(p).combat};
      });

      run('高权限与已有具名家保留', function() {
        var p = fresh('LDG5High', 1500), r = rank('g5_existing_home_4', 4, 35);
        if (!r.isAdded(p)) r.add(p.getGameProfile());
        var beforeLimit = LDLevel.homeLimit(p), saved = false, namesBefore = [];
        try { addHome(p, 'legacy_keep'); saved = true; }
        catch (err) { notes['具名家命令'] = 'sethome未能运行：' + String(err); }
        var before = LDGui.homeData(p); namesBefore = before.rows.map(function(x) { return x.name; });
        var oldRow = before.rows.filter(function(x) { return x.name === 'legacy_keep'; })[0] || null;
        LDLevel.refresh(p); LDLevel.refreshConveniences(p); LDLevel.refreshConveniences(p);
        var after = LDGui.homeData(p), afterRow = after.rows.filter(function(x) { return x.name === 'legacy_keep'; })[0] || null;
        checks['已有home.max=4不被降到3'] = beforeLimit >= 4 && LDLevel.homeLimit(p) >= 4;
        checks['高权限rank保留且不重复授予'] = r.isAdded(p) && LDLevel.homeLimit(p) >= 4 && Number(p.persistentData.getInt('ld_home_notified')) <= 4;
        checks['已有具名家记录保留'] = saved && !!oldRow && !!afterRow && namesBefore.indexOf('legacy_keep') >= 0 && afterRow.name === oldRow.name && JSON.stringify(afterRow.point) === JSON.stringify(oldRow.point);
        checks['刷新不改旧领奖键'] = p.persistentData.getInt('liandong_level_claimed') === 20;
        notes['高权限家记录'] = {beforeLimit: beforeLimit, afterLimit: LDLevel.homeLimit(p), before: before.rows, after: after.rows, saved: saved};
      });

      run('个人rank存读与幂等', function() {
        var p = fresh('LDG5Persist', 300), profile = p.getGameProfile();
        var notified = Number(p.persistentData.getInt('ld_home_notified')), path = 'scenario-tmp/g5-player.dat';
        savePlayer(p, path);
        var q = LDTest.player(server, 'LDG5Persist', profile); q.load(NbtIo.readCompressed(path, Acc.unlimitedHeap()));
        tracked.push(q); LDLevel.refresh(q); LDLevel.refresh(q); LDLevel.refreshConveniences(q); LDLevel.refreshConveniences(q);
        checks['玩家NBT重读后等级3与2家仍在'] = LDLevel.level(q) === 3 && LDLevel.homeLimit(q) >= 2;
        checks['重复登录刷新不重复授予或改通知'] = LDLevel.homeLimit(q) >= 2 && Number(q.persistentData.getInt('ld_home_notified')) === notified;
        checks['生产事件挂钩函数可重复调用'] = LDLevel.refreshConveniences(q).homes >= 2 && Number(q.persistentData.getInt('ld_home_notified')) === notified;
        notes['存读'] = {path: path, level: LDLevel.level(q), homes: LDLevel.homeLimit(q), notified: Number(q.persistentData.getInt('ld_home_notified'))};
      });

      run('菜单命令模板与非法家名', function() {
        var p = fresh('LDG5Commands', 300), dispatcher = server.getCommands().getDispatcher();
        var wrapped = LDGui.commands(p, 'other-player', 'home_safe'), own = p.createCommandSourceStack().withSuppressedOutput(), elevated = LDGui.commandSource(p);
        var tools = wrapped.elevated.filter(function(c) { return String(c).indexOf(' run open ') >= 0; });
        var toolText = [], ti;
        for (ti = 0; ti < tools.length; ti++) toolText.push(String(tools[ti]));
        var toolJoined = toolText.join('|');
        var ownHome = wrapped.own.filter(function(c) { return String(c) === 'home home_safe' || String(c) === 'sethome home_safe'; });
        checks['工具四项均固定本人提权'] = toolText.length === 4 &&
          ['run open crafting', 'run open stonecutter', 'run open anvil', 'run open smithing'].every(function(k) {
            return toolJoined.indexOf(k) >= 0;
          });
        checks['家命令走本人来源且目标不是他人'] = ownHome.length === 2 && ownHome.every(function(c) { return parse(dispatcher, c, own); }) && ownHome.every(function(c) { return String(c).indexOf('other-player') < 0; });
        var invalid = false;
        try { LDGui.commands(p, 'other-player', 'bad name'); } catch (err) { invalid = true; }
        checks['非法家名拒绝生成命令'] = invalid && LDGui.validHomeName('bad name') === false && LDGui.validHomeName('safe_home') === true;
        checks['菜单来源仅白名单命令'] = wrapped.elevated.every(function(c) { return /^execute as LDG5Commands at LDG5Commands run (open |open-patchouli-book |guideme open )/.test(String(c)); });
        notes['菜单命令'] = wrapped; notes['工具命令检查'] = {length: toolText.length, values: toolText};
      });

      run('档案差额与推荐数据', function() {
        var p = fresh('LDG5Profile', 250), g = openPage(p, 'profile'), profileText = lore(menuItem(g, 4, 1)).join('|');
        checks['Lv2档案显示到Lv3还差50'] = profileText.indexOf('联动等级 2') >= 0 && profileText.indexOf('下一级还差 50') >= 0 && profileText.indexOf('Lv3 可保存2个家') >= 0;
        var rec = LDGui.recommendations(p);
        checks['档案有三条真实推荐'] = rec.length === 3 && rec.every(function(r) { return r.title && r.page && r.lines && r.lines.length >= 2; });
        checks['推荐含真实差额与角色经验'] = rec.every(function(r) { return r.full || (Number(r.next) > Number(r.count) && Number(r.missing) === Number(r.next) - Number(r.count) && Number(r.roleXp) > 0); });
        notes['Lv2档案文字'] = profileText; notes['未满推荐'] = rec;
        var full = fresh('LDG5Full', 0), harvest = pile(full, 'liandong_col_harvest'), deposit = pile(full, 'liandong_col_deposit');
        harvest.putInt('wheat', 8000); deposit.putInt('andesite_alloy', 8000); deposit.putInt('source_gem', 2000);
        full.persistentData.put('liandong_col_harvest', harvest); full.persistentData.put('liandong_col_deposit', deposit);
        full.getStats().add(Stats.BLOCK_MINED.get(Reg.BLOCK.get(RL.parse('minecraft:stone'))), 15000);
        full.getStats().add(Stats.BLOCK_MINED.get(Reg.BLOCK.get(RL.parse('minecraft:oak_log'))), 8000);
        var fullRec = LDGui.recommendations(full);
        checks['收藏满档后改为查看技能或指南'] = fullRec.length === 3 && fullRec.every(function(r) { return r.full === true && (r.page === 'skills' || r.page === 'books'); });
        notes['满档推荐'] = fullRec;
        p.doCloseContainer();
      });

      run('家覆盖确认只执行一次', function() {
        var p = fresh('LDG5Confirm', 1500), r = rank('g5_confirm_home_4', 4, 36);
        if (!r.isAdded(p)) r.add(p.getGameProfile());
        addHome(p, 'confirm_home');
        var before = LDGui.homeData(p).rows.filter(function(x) { return x.name === 'confirm_home'; })[0];
        var req = LDGui.prepareHomeSave(p, 'confirm_home'), beforeCount = LDGui.homeData(p).used;
        checks['覆盖前只读旧位置未改家数量'] = !!before && !!req.old && LDGui.homeData(p).used === beforeCount && JSON.stringify(req.old) === JSON.stringify(before.point);
        var saved = false, rejected = false;
        try { LDGui.saveHome(p, req); saved = true; } catch (err) { notes['确认保存异常'] = String(err); }
        try { LDGui.saveHome(p, req); } catch (err) { rejected = true; }
        checks['确认后保存一次且重复确认拒绝'] = saved && rejected && LDGui.homeData(p).used === beforeCount;
        notes['覆盖确认'] = {before: before.point, after: LDGui.homeData(p).rows.filter(function(x) { return x.name === 'confirm_home'; })[0]};
      });
    } catch (err) { error = String(err); }
    finally {
      LDLevel.snapshot.ready = oldReady;
      notes['清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
