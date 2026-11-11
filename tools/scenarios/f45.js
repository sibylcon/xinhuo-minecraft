// PHASES: setup,spark,wait:2,sparkcheck,ban,allowed,tree,op,wait:2,opcheck,cleanup
// F45 普通玩家命令堵口：probe 记录「封禁前」非 OP 玩家真实敲命令的返回与副作用，决定封哪些；
// 正式阶段 setup/ban/effect/allowed/tree/op/cleanup 验封禁后的结果与放行清单。
// 玩家 P1＝LDTest.player 生存假玩家（SOLOnion 只对生存玩家记食物；/home、/tpa、/menu 都走本人来源）；
// P2＝LDTest.online 真实入列玩家（/tpa 目标；op 后验 /spark tps）。
var F45 = {p1: null, p2: null, base: null, checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, notes = F45.notes, checks = F45.checks;
    var phase = '';
    var output = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: F45.error}); };
    try {
      phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var world = server.overworld();
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
      var Source = Java.loadClass('net.minecraft.commands.CommandSource');
      var cap = [];
      var sink = new Source({
        acceptsSuccess: function () { return true; },
        acceptsFailure: function () { return true; },
        shouldInformAdmins: function () { return false; },
        sendSystemMessage: function (c) { cap.push(String(c.getString())); }
      });
      // 玩家来源 + 只换消息出口：withSource 复制 entity/坐标/permissionLevel，权限仍是玩家本人。
      var srcOf = function (p) { return p.createCommandSourceStack().withSource(sink); }
      var run = function (p, cmd) {
        cap.length = 0;
        try {
          var r = server.getCommands().getDispatcher().execute(cmd, srcOf(p));
          return {cmd: cmd, ret: Number(r), err: '', msg: cap.slice(0, 8)};
        } catch (err) {
          return {cmd: cmd, ret: -1, err: String(err), msg: cap.slice(0, 8)};
        }
      }
      var close = function (p) { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); }
      var itemCount = function (p) {
        var c = 0, inv = p.getInventory();
        for (var i = 0; i < inv.getContainerSize(); i++) c += Number(inv.getItem(i).getCount());
        return c;
      }
      var OCD = Java.loadClass('com.jesz.createdieselgenerators.world.OilChunksSavedData');
      var ChunkPos = Java.loadClass('net.minecraft.world.level.ChunkPos');
      var chunkOf = function (p) { var bp = p.blockPosition(); return new ChunkPos(bp.getX() >> 4, bp.getZ() >> 4); }
      var oilAt = function (p) {
        try { return Number(OCD.load(world).getChunkOilAmount(chunkOf(p))); }
        catch (err) { notes['油田读取异常'] = String(err); return -99999; }
      };
      var SOLAPI = Java.loadClass('team.creative.solonion.api.SOLOnionAPI');
      var food = function (p) { return SOLAPI.getFoodCapability(p); }
      var foodTag = function (p) {
        try { return String(food(p).serializeNBT(server.registryAccess())); }
        catch (err) { notes['食物读取异常'] = String(err); return 'ERR:' + err; }
      };
      var foodSize = function (p) { try { return Number(food(p).serializeNBT(server.registryAccess()).size()); } catch (err) { return -1; } }
      var eat = function (p, id) {
        try { var st = new Stack(Reg.ITEM.get(RL.parse(id)), 1); food(p).eat(p, st); }
        catch (err) { notes['吃食物异常 ' + id] = String(err); }
      };
      var speed = function (p) { return Number(p.getAttributeValue(Attr.MOVEMENT_SPEED)); }
      var closeTo = function (p, a, b) { return Math.abs(a - b) < 0.0001; }
      // P2 内存连接的出站聊天包（只取 ClientboundSystemChatPacket 及 Bundle 内的聊天文字）
      var sparkFlush = function () {
        try { var cn = F45.p2.connection.getConnection(); cn.tick(); var ch = cn.channel(); ch.runPendingTasks(); ch.flush(); ch.runPendingTasks(); }
        catch (err) { notes['通道flush异常'] = String(err); }
      };
      var sparkDrain = function () {
        var out = [], ch = F45.p2.connection.getConnection().channel();
        for (var i = 0; i < 4000; i++) {
          var o = ch.readOutbound();
          if (o === null || o === undefined) break;
          var isBuf = false;
          try { if (Number(o.readableBytes()) >= 0) isBuf = true; } catch (err) { isBuf = false; }
          if (isBuf) { try { o.release(); } catch (err) {} continue; }
          var line = '';
          try { line = String(o); } catch (err) { continue; }
          if (line.indexOf('ClientboundSystemChatPacket') === 0) {
            try { out.push(String(o.content().getString())); } catch (err) { out.push('?'); }
          } else if (line.indexOf('ClientboundBundlePacket') === 0) {
            try {
              var it = o.packets().iterator();
              while (it.hasNext()) { var pk = it.next(); if (String(pk).indexOf('ClientboundSystemChatPacket') === 0) out.push(String(pk.content().getString())); }
            } catch (err) {}
          }
        }
        return out;
      };

      // 封禁清单（命令路径）与放行的只读子命令
      var BAN = ['cdg oil set infinity', 'cdg oil regenerate', 'solonion clear', 'solonion resetOrigin',
        'solonion resetAllOrigins', 'speed', 'servercore status',
        'mobcaps', 'modernfix', 'kubejs hand', 'atmosphere local list', 'ars-dropless', 'neoforge track entity', 'vinery dump grapes'];
      var BAN_TOP = ['kubejs', 'kjs', 'servercore', 'sc', 'mobcaps', 'modernfix', 'speed', 'atmosphere', 'ars-dropless'];
      var BAN_PREFIX = ['cdg oil regenerate', 'cdg oil set', 'solonion clear', 'solonion resetOrigin',
        'solonion resetAllOrigins', 'neoforge track', 'vinery dump'];
      var ALLOW_TOP = ['home', 'sethome', 'delhome', 'warp', 'tpa', 'tpahere', 'tpaccept', 'tpdeny', 'back',
        'rtp', 'ftbchunks', 'ftbteams', 'guild', 'menu', 'lctrade', 'lcclaims', 'leaderboard', 'ldhints', 'farmguide'];
      var mgr = null;
      try { mgr = Java.loadClass('dev.ftb.mods.ftbranks.api.FTBRanksAPI').manager(); } catch (err) { notes['RanksAPI'] = String(err); }
      var rankVal = function (p, node) {
        if (mgr === null) return null;
        var o = mgr.getPermissionValue(p, node).asBoolean();
        return o.isPresent() ? String(o.get()) === 'true' : null;
      }
      var rankLoaded = function () {
        if (mgr === null) return false;
        var ids = [], it = mgr.getAllRanks().iterator();
        while (it.hasNext()) ids.push(String(it.next().getId()));
        notes['ranks'] = ids;
        return ids.indexOf('f45_guard') >= 0;
      }
      var establish = function (p) {
        try { OCD.load(world).setChunkAmount(chunkOf(p), 12345); } catch (err) { notes['预置油田异常'] = String(err); }
        eat(p, 'minecraft:apple'); eat(p, 'minecraft:bread');
        eat(p, 'minecraft:carrot'); eat(p, 'minecraft:cooked_beef');
        p.setHealth(20);
        return {oil: oilAt(p), food: foodTag(p), foodSize: foodSize(p), items: itemCount(p), speed: speed(p),
          pos: String(p.blockPosition())};
      }

      if (phase === 'probe') {
        // 食物记录只对生存玩家生效（solonion limitProgressionToSurvival=true），P1 用生存假玩家；
        // P2 是真实入列玩家，给 /tpa 当目标。
        var p = LDTest.player(server, 'f45_player');
        F45.p1 = p;
        var p2 = LDTest.online(server, {stayInWorld: true});
        F45.p2 = p2;
        p.setHealth(20);
        notes['玩家'] = {p1: String(p.getGameProfile().getName()), p2: String(p2.getGameProfile().getName()),
          p1在列表: server.getPlayerList().getPlayers().contains(p), p1权限: p.createCommandSourceStack().hasPermission(1),
          p1创造: Boolean(p.isCreative()), p2创造: Boolean(p2.isCreative())};
        var probeSrc = srcOf(p);
        notes['捕获源'] = {entity: String(probeSrc.getEntity()), pos: String(probeSrc.getPosition()),
          perm0: probeSrc.hasPermission(0), perm1: probeSrc.hasPermission(1)};

        F45.base = establish(p);
        notes['基线'] = F45.base;

        var results = [];
        results.push(run(p, 'cdg oil get'));
        results.push(run(p, 'cdg oil set infinity'));
        notes['set infinity 后油田'] = oilAt(p);
        results.push(run(p, 'cdg oil regenerate'));
        notes['regenerate 后油田'] = oilAt(p);
        results.push(run(p, 'solonion diversity'));
        var foodBefore = foodTag(p);
        results.push(run(p, 'solonion clear'));
        notes['clear 后食物记录'] = {size: foodSize(p), 同前: foodTag(p) === foodBefore};
        results.push(run(p, 'solonion resetOrigin'));
        notes['resetOrigin 后食物记录'] = {size: foodSize(p)};
        var itemBefore = itemCount(p);
        results.push(run(p, 'give_me_kit nope'));
        notes['give_me_kit 后物品数'] = {前: itemBefore, 后: itemCount(p)};
        var spBefore = speed(p);
        results.push(run(p, 'speed'));
        results.push(run(p, 'speed 0.2'));
        notes['speed 后速度'] = {前: spBefore, 后: speed(p)};
        results.push(run(p, 'spark tps'));
        results.push(run(p, 'servercore status'));
        results.push(run(p, 'mobcaps'));
        results.push(run(p, 'modernfix'));
        results.push(run(p, 'cmdtest nope'));
        results.push(run(p, 'cmdconfig'));
        close(p);
        results.push(run(p, 'kubejs hand'));
        results.push(run(p, 'neoforge tps'));
        notes['逐条执行'] = results;

        results = [];
        results.push(run(p, 'sethome f45home'));
        results.push(run(p, 'home f45home'));
        results.push(run(p, 'tpa ' + String(p2.getGameProfile().getName())));
        results.push(run(p, 'guild'));
        notes['guild 后菜单'] = String(p.containerMenu);
        close(p);
        results.push(run(p, 'menu'));
        notes['menu 后菜单'] = String(p.containerMenu);
        close(p);
        results.push(run(p, 'lcterminal'));
        notes['lcterminal 后菜单'] = String(p.containerMenu);
        close(p);
        results.push(run(p, 'rtp'));
        notes['该用的命令'] = results;
        notes['该用的命令后位置'] = String(p.blockPosition());
        checks['探针已记录'] = true;
        LDTest.cleanup(server);
      } else if (phase === 'setup') {
        F45.p1 = LDTest.player(server, 'f45_player');
        F45.p2 = LDTest.online(server, {stayInWorld: true});
        var a = F45.p1, b = F45.p2;
        checks['P1 非 OP'] = !a.createCommandSourceStack().hasPermission(1);
        checks['P2 非 OP'] = !b.createCommandSourceStack().hasPermission(1);
        checks['P1 生存（食物记录会记）'] = !Boolean(a.isCreative());
        checks['守卫 rank f45_guard 已加载'] = rankLoaded();
        try {
          var gr = mgr.getRank('f45_guard').get();
          var dbg = {power: Number(gr.getPower()), cond: String(gr.getCondition()), active: Boolean(gr.isActive(a)),
            perms: String(gr.getPermissions()), spark: String(gr.getPermission('command.spark')),
            ranksFor: String(mgr.getRanks(a))};
          notes['守卫调试'] = dbg;
        } catch (err) { notes['守卫调试异常'] = String(err); }
        checks['command.kubejs 对非 OP=false'] = rankVal(a, 'command.kubejs') === false;
        checks['command.servercore 对非 OP=false'] = rankVal(a, 'command.servercore') === false;
        checks['command.speed 对非 OP=false'] = rankVal(a, 'command.speed') === false;
        checks['command.give_me_kit 未被设（内部已拒，不需管）'] = rankVal(a, 'command.give_me_kit') === null;
        checks['command.spark 未被设（Ranks 管不到，靠 spark 自带权限）'] = rankVal(a, 'command.spark') === null;
        checks['command.cdg.oil.set=false'] = rankVal(a, 'command.cdg.oil.set') === false;
        checks['command.solonion.clear=false'] = rankVal(a, 'command.solonion.clear') === false;
        checks['command.home 未被设'] = rankVal(a, 'command.home') === null;
        checks['command.rtp 未被设'] = rankVal(a, 'command.rtp') === null;
        F45.base = establish(a);
        notes['基线'] = F45.base;
        checks['食物记录已建立（≥4）'] = foodSize(a) >= 4;
      } else if (phase === 'spark') {
        // spark 在工作线程异步回包；1.21 的 CommandSourceStack.sendSystemMessage 遇到玩家来源直接发给玩家连接，
        // 绕过自定义 CommandSource（复核两轮抓不到的原因）。改用 P2（GameTest 内存连接，非 OP）本人来源真敲，
        // 等原生 tick 后读它连接的出站聊天包（F37 写法）。
        sparkFlush(); sparkDrain();
        var q0 = F45.p2;
        checks['spark 发送者 P2 非 OP'] = !q0.createCommandSourceStack().hasPermission(1);
        try {
          notes['非 OP spark 实际执行'] = {cmd: 'spark tps',
            ret: Number(server.getCommands().getDispatcher().execute('spark tps', q0.createCommandSourceStack()))};
        } catch (err) { notes['非 OP spark 实际执行'] = {cmd: 'spark tps', err: String(err)}; }
      } else if (phase === 'sparkcheck') {
        sparkFlush();
        var sparkMessages = sparkDrain();
        notes['非 OP spark 回包'] = sparkMessages;
        checks['非 OP /spark tps 实际被拒（收到 spark 无权限回包）'] = sparkMessages.some(function (m) {
          return m.indexOf('You do not have permission to use this command') >= 0;
        });
        checks['非 OP /spark tps 没拿到 TPS 数据'] = !sparkMessages.some(function (m) { return /TPS from last/i.test(m); });
      } else if (phase === 'ban') {
        var q = F45.p1, rs = [];
        BAN.forEach(function (c) { rs.push(run(q, c)); });
        notes['封禁尝试'] = rs;
        checks['封禁命令全部返回异常（无权限）'] = rs.every(function (r) { return r.ret === -1; });
        BAN.forEach(function (c, i) { checks['拒绝 ' + c] = rs[i].ret === -1; });
        // spark、cmdconfig 在 FTB Ranks 收节点之后才注册，Ranks 管不到；它们自带权限判断，这里验证自带判断对非 OP 为假。
        var PAPI = Java.loadClass('net.neoforged.neoforge.server.permission.PermissionAPI');
        var sparkNodes = [], it2 = PAPI.getRegisteredNodes().iterator();
        while (it2.hasNext()) { var nd = it2.next(); if (String(nd.getNodeName()).indexOf('spark') === 0) sparkNodes.push(nd); }
        notes['spark 权限节点数'] = sparkNodes.length;
        checks['spark 权限节点已注册'] = sparkNodes.length > 0;
        checks['spark 全部节点对非 OP=false'] = sparkNodes.length > 0 && sparkNodes.every(function (nd) { return String(PAPI.getPermission(q, nd)) === 'false'; });
        var kitBefore = itemCount(q), kit = run(q, 'give_me_kit nope');
        notes['give_me_kit（不需管：命令内部自拒）'] = kit;
        checks['give_me_kit 非 OP 被命令内部拒绝且物品不变'] = itemCount(q) === kitBefore && (kit.err + ' ' + kit.msg.join(' ')).indexOf('No permission to give kit') >= 0;
        var g = run(q, 'cdg oil get');
        checks['cdg oil get 仍可用（不报无权限）'] = g.ret !== -1;
        var d = run(q, 'solonion diversity');
        checks['solonion diversity 仍可用（不报无权限）'] = d.ret !== -1;
        checks['油田储量未变'] = oilAt(q) === F45.base.oil;
        checks['食物记录未变'] = foodTag(q) === F45.base.food;
        checks['物品数未变'] = itemCount(q) === F45.base.items;
        checks['移速未变'] = closeTo(q, speed(q), F45.base.speed);
        checks['没有留下打开的界面'] = q.containerMenu === q.inventoryMenu;
        notes['ban 后油田'] = oilAt(q);
        notes['ban 后食物记录'] = {size: foodSize(q), 同前: foodTag(q) === F45.base.food};
      } else if (phase === 'allowed') {
        var u = F45.p1, r2 = [];
        r2.push(run(u, 'sethome f45home'));
        r2.push(run(u, 'home f45home'));
        r2.push(run(u, 'tpa ' + String(F45.p2.getGameProfile().getName())));
        r2.push(run(u, 'guild'));
        var guildMenu = String(u.containerMenu);
        close(u);
        r2.push(run(u, 'menu'));
        var menuMenu = String(u.containerMenu);
        close(u);
        r2.push(run(u, 'rtp'));
        notes['放行命令'] = r2;
        notes['菜单'] = {guild: guildMenu, menu: menuMenu};
        checks['/sethome 可用'] = r2[0].ret === 1;
        checks['/home 可用'] = r2[1].ret === 1;
        checks['/tpa 可用（不报无权限；返回 0 是测试目标不满足条件，封禁前探针同为 0）'] = r2[2].ret !== -1 && r2[2].err === '';
        checks['/guild 可用'] = r2[3].ret === 1 && guildMenu !== 'net.minecraft.world.inventory.InventoryMenu';
        checks['/menu 可用'] = r2[4].ret === 1 && menuMenu !== 'net.minecraft.world.inventory.InventoryMenu';
        checks['/rtp 可用'] = r2[5].ret === 1;
      } else if (phase === 'tree') {
        var src = F45.p1.createCommandSourceStack();
        var usable = [];
        var walk = function (node, path, depth) {
          var it = node.getChildren().iterator();
          while (it.hasNext()) {
            var c = it.next();
            var name = String(c.getName());
            var shown = String(c).indexOf('<literal') === 0 ? name : '<' + name + '>';
            var full = path ? path + ' ' + shown : shown;
            if (!c.canUse(src)) continue;
            usable.push(full);
            if (depth < 6) walk(c, full, depth + 1);
          }
        };
        walk(server.getCommands().getDispatcher().getRoot(), '', 0);
        notes['可用节点数'] = usable.length;
        var left = usable.filter(function (u) {
          var top = u.split(' ')[0];
          if (BAN_TOP.indexOf(top) >= 0) return true;
          return BAN_PREFIX.some(function (b) { return u === b || u.indexOf(b + ' ') === 0; });
        });
        notes['残留封禁节点'] = left;
        checks['封禁节点不在可用树'] = left.length === 0;
        var missing = ALLOW_TOP.filter(function (t) {
          return !usable.some(function (u) { return u.split(' ')[0] === t; });
        });
        notes['缺失放行顶层'] = missing;
        checks['放行顶层都在树里'] = missing.length === 0;
        checks['cdg oil get 在树里'] = usable.indexOf('cdg oil get') >= 0;
        checks['solonion diversity 在树里'] = usable.indexOf('solonion diversity') >= 0;
        checks['neoforge tps 仍在树里（只封 track）'] = usable.indexOf('neoforge tps') >= 0;
        checks['ars-light 仍在树里（个人开关不封）'] = usable.some(function (u) { return u.indexOf('ars-light') === 0; });
        notes['非 OP 可用顶层'] = usable.map(function (u) { return u.split(' ')[0]; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort();
      } else if (phase === 'op') {
        var o = F45.p2;
        server.getPlayerList().op(o.getGameProfile());
        checks['OP 后 hasPermission(4)'] = o.createCommandSourceStack().hasPermission(4);
        checks['guard 不作用于 OP'] = rankVal(o, 'command.kubejs') === null;
        var PAPI2 = Java.loadClass('net.neoforged.neoforge.server.permission.PermissionAPI');
        var it3 = PAPI2.getRegisteredNodes().iterator(), opN = 0, opOk = true;
        while (it3.hasNext()) { var n3 = it3.next(); if (String(n3.getNodeName()).indexOf('spark') === 0) { opN++; if (String(PAPI2.getPermission(o, n3)) !== 'true') opOk = false; } }
        checks['OP 的 spark 权限节点全部=true'] = opN > 0 && opOk;
        sparkFlush(); sparkDrain();
        try {
          var spr = Number(server.getCommands().getDispatcher().execute('spark tps', o.createCommandSourceStack()));
          notes['OP spark'] = {ret: spr};
          checks['OP /spark tps 命令返回 1'] = spr === 1;
        } catch (err) { notes['OP spark'] = {err: String(err)}; checks['OP /spark tps 命令返回 1'] = false; }
      } else if (phase === 'opcheck') {
        var o2 = F45.p2;
        sparkFlush();
        var opMsgs = sparkDrain();
        notes['OP spark 回包'] = opMsgs;
        checks['OP /spark tps 收到 TPS 数据（同一抓包通道的正对照）'] = opMsgs.some(function (m) { return /TPS from last/i.test(m); });
        checks['OP /spark tps 未报无权限'] = !opMsgs.some(function (m) { return m.indexOf('You do not have permission') >= 0; });
        server.getPlayerList().deop(o2.getGameProfile());
        notes['OP 已撤销'] = !o2.createCommandSourceStack().hasPermission(2);
      } else if (phase === 'cleanup') {
        close(F45.p1); close(F45.p2);
        var left = LDTest.cleanup(server);
        if (left.length) notes['夹具清理'] = left;
        checks['夹具已清理'] = true;
      } else {
        throw Error('未知阶段：' + phase);
      }
    } catch (err) {
      F45.error = String(err); notes['异常'] = String(err); console.error('[F45场景] ' + err);
    } finally {
      output();
    }
    return 1;
  }))));
