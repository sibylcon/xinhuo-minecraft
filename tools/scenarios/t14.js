// 11-02 已被 g4.js 取代：本文件断言 G4 前的经验表（工程五级50、首杀40、满额4430、gate_advancements），不再维护；等级逻辑看 g4 场景，发布回归不跑本场景。
// PHASES: run,wait:2,check
// T14：仅隔离临时世界；原生玩家读技能、统计、进度、NBT和真实菜单。10-29 原生场景21/21通过，肉眼效果未测。
var LDT14 = {checks: {}, notes: {}, tracked: [], error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = LDT14.checks, notes = LDT14.notes;
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var Stats = Java.loadClass('net.minecraft.stats.Stats');
    var Slot = Java.loadClass('net.minecraft.world.scores.DisplaySlot');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var cat = id => API.getCategory(RL.parse('liandong:' + id)).get();
    var xp = id => cat(id).getExperience().get();
    var name = p => String(p.getGameProfile().getName());
    var score = p => LDLevel.stored(server, name(p));
    var count = function(p, id) {
      var n = 0;
      for (var i = 0; i < 36; i++) {
        var stack = p.getInventory().getItem(i);
        if (String(stack.id) === id) n += Number(stack.getCount());
      }
      return n;
    };
    var fresh = function(label, profile) {
      var p = LDTest.player(server, label, profile);
      LDSkills.CATS.forEach(id => cat(id).unlock(p));
      LDT14.tracked.push(p);
      return p;
    };
    // LDTest.player 不广播全模组登录（公用夹具边界）；调用与登录钩子相同的生产函数。
    var login = p => LDLevel.refresh(p);
    var run = function(label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LDT14.error});
    };
    var award = function(p, id) {
      var adv = server.getAdvancements().get(RL.parse(id));
      if (!adv) throw Error('缺进度 ' + id);
      var todo = [], it = p.getAdvancements().getOrStartProgress(adv).getRemainingCriteria().iterator();
      while (it.hasNext()) todo.push(String(it.next()));
      todo.forEach(key => p.getAdvancements().award(adv, key));
      return p.getAdvancements().getOrStartProgress(adv).isDone();
    };
    var lore = function(stack) {
      var lines = [], value = stack.get(Components.LORE);
      if (value) { var it = value.lines().iterator(); while (it.hasNext()) lines.push(String(it.next().getString())); }
      return lines;
    };
    try {
      if (phase === 'run') {
        run('计分板与首次初始化', function() {
          var p = fresh('LDT14New'); LDT14.first = p;
          var first = login(p), board = server.getScoreboard(), obj = board.getObjective('ld_level');
          checks['新玩家等级为零且首次旧值为空'] = first.old === null && score(p) === 0;
          var list = board.getDisplayObjective(Slot.LIST), below = board.getDisplayObjective(Slot.BELOW_NAME);
          checks['计分板存在且显示在Tab与头顶'] = obj !== null && list !== null && below !== null &&
            String(list.getName()) === 'ld_level' && String(below.getName()) === 'ld_level';
          notes['首次提示边界'] = '首次old为null，生产refresh的升级提示分支不进入；文字、音效肉眼效果交K6。登录调用生产函数，不宣称客户端握手已测。';
        });
        run('工程升级触发总等级', function() {
          var p = LDT14.first;
          xp('engineering').setLevel(p, 5);
          LDSkills.onLevel(p, 'engineering', 0, 5);
          checks['工程五级得到五十经验与总等级一'] = LDLevel.xp(p) === 50 && score(p) === 1;
          checks['十级奖励没有提前发'] = count(p, 'apotheosis:gem_dust') === 0 &&
            p.persistentData.getInt('liandong_level_claimed') === 0;
        });
        run('原生进度授予与事件刷新', function() {
          var p = LDT14.first, ok = award(p, 'liandong:gates/deep_10');
          checks['深层十波原生进度完成'] = ok;
          checks['门进度事件计三十经验并升二级'] = LDLevel.xp(p) === 80 && score(p) === 2;
          award(p, 'liandong:gates/deep_10');
          checks['重复完成同进度不重复计经验'] = LDLevel.xp(p) === 80;
        });
        run('收藏上交刷新', function() {
          var p = fresh('LDT14Collection'); login(p);
          p.getInventory().setItem(0, Item.of('create:andesite_alloy', 64));
          LDCollections.deposit(p);
          var parts = LDLevel.parts(p);
          checks['上交安山合金收藏贡献八经验'] = parts[1].got === 8;
          checks['上交后计分板与现算等级一致'] = score(p) === LDLevel.level(p);
        });
        run('首领统计仅算首杀', function() {
          var p = fresh('LDT14Boss'); login(p);
          var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
          var type = Reg.ENTITY_TYPE.get(RL.parse(cfg.bosses[0]));
          p.getStats().add(Stats.ENTITY_KILLED.get(type), 1); LDLevel.refresh(p);
          checks['首领首杀四十经验一级'] = LDLevel.parts(p)[2].got === 40 && score(p) === 1;
          p.getStats().add(Stats.ENTITY_KILLED.get(type), 1); LDLevel.refresh(p);
          checks['同种首领再杀不加总等级经验'] = LDLevel.parts(p)[2].got === 40 && score(p) === 1;
          notes['首领事件边界'] = '此项构造原生击杀统计并调用生产refresh；death挂钩下一tick读统计仍需读源复核或K6真实首杀冒烟。';
        });
        run('十级发奖与存档重进', function() {
          var p = fresh('LDT14Reward'); login(p);
          xp('engineering').setLevel(p, 20); LDSkills.onLevel(p, 'engineering', 0, 20);
          xp('mining').setLevel(p, 20); LDSkills.onLevel(p, 'mining', 0, 20);
          checks['四百经验达到十级'] = LDLevel.xp(p) === 400 && score(p) === 10;
          checks['十级发十六宝石粉且仅领一档'] = count(p, 'apotheosis:gem_dust') === 16 &&
            p.persistentData.getInt('liandong_level_claimed') === 10;
          var path = String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat';
          NbtIo.writeCompressed(p.saveWithoutId(new NBT()), path);
          var q = fresh('LDT14Rejoin', p.getGameProfile());
          q.load(NbtIo.readCompressed(path, Acc.unlimitedHeap())); login(q); LDLevel.refresh(q);
          checks['存档重进与重复刷新不重复发奖'] = count(q, 'apotheosis:gem_dust') === 16 &&
            q.persistentData.getInt('liandong_level_claimed') === 10 && score(q) === 10;
          LDT14.reward = q;
        });
        run('真实档案与离线排行榜', function() {
          var p = LDT14.reward;
          LDGui.open(p, 'profile'); var gui = p.containerMenu.data;
          var lines = lore(gui.getSlot(4, 1).getItem());
          checks['档案顶部有等级差额四来源及下档奖励'] =
            lines[0].indexOf('火候 10 / 100 · 下一级还差 40') >= 0 &&
            ['技能 400/1200', '收藏 0/1640', '首领 0/1080', '讨伐门 0/510', '下档奖励 20 级'].every(s => lines.some(line => line.indexOf(s) >= 0));
          notes['档案实际悬浮文字'] = lines;
          p.doCloseContainer(); LDGui.open(p, 'top'); gui = p.containerMenu.data;
          checks['排行有火候且第五名未盖返回'] =
            String(gui.getSlot(1, 0).getItem().getHoverName().getString()) === '火候' &&
            String(gui.getSlot(0, 5).getItem().getHoverName().getString()) === '返回';
          var names = [];
          for (var y = 1; y <= 5; y++) names.push(String(gui.getSlot(1, y).getItem().getHoverName().getString()));
          checks['不在在线列表的奖励玩家仍能上等级榜'] = names.some(s => s.indexOf(name(p)) >= 0);
          notes['等级排行榜名称'] = names; p.doCloseContainer();
        });
        run('满额与终点封顶', function() {
          var p = fresh('LDT14Max'); login(p);
          LDSkills.CATS.forEach(id => xp(id).setLevel(p, 20));
          var col = p.persistentData.getCompound('liandong_col_claimed');
          LDCollections.cfg.collections.forEach(c => col.putInt(c.id, c.tiers.length));
          p.persistentData.put('liandong_col_claimed', col);
          var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
          cfg.bosses.forEach(id => p.getStats().add(Stats.ENTITY_KILLED.get(Reg.ENTITY_TYPE.get(RL.parse(id))), 1));
          LDLevel.cfg.gate_advancements.forEach(id => award(p, id));
          LDLevel.refresh(p);
          checks['四来源满额四千四百三十且封顶一百'] = LDLevel.xp(p) === 4430 && score(p) === 100 && LDLevel.toNext(p) === 0;
          checks['跨档补发直至一百级'] = p.persistentData.getInt('liandong_level_claimed') === 100 && count(p, 'minecraft:nether_star') === 1;
          LDLevel.refresh(p);
          checks['满级重复刷新不重发终点奖励'] = count(p, 'minecraft:nether_star') === 1;
          notes['满级夹具'] = '构造原系统已完成状态，验证总等级折算与封顶；不宣称通关耗时或好玩已验证。';
        });
      } else if (phase === 'check') {
        checks['原生tick后计分板未回退'] = LDT14.first && score(LDT14.first) === 2;
        LDT14.tracked.forEach(p => { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); });
        notes['夹具清理'] = LDTest.cleanup(server);
      }
    } catch (err) { LDT14.error = String(err); }
    // 不序列化原生玩家对象；跨阶段只在内存保存它们。
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LDT14.error});
    return 1;
  }))));
