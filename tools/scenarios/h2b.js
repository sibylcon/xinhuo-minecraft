// PHASES: enter,wait:8,check
// H2b：拍卖师命令入口、等级留档、中央塔岛文字看板。市场界面效果属模组行为，不核界面。
// 运行由调度器负责：python3 tools/scripts/scenario.py h2b --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1
var H2b = {fakes: [], savedLevels: null, hadLevels: false};

function h2bLevel(server) {
  var found = null;
  server.getAllLevels().forEach(function (lv) { if (String(lv.dimension) === 'liandong:hub') found = lv; });
  return found;
}
function h2bFake(server, name, hub) {
  // 直接生在主城；无连接夹具禁止跨维度 teleportTo，也不能留在维度里 tick。
  var p = LDTest.player(server, name, null, hub), n = LDHub.cfg.npcs.filter(function (n) { return n.command === 'market'; })[0];
  H2b.fakes.push(p);
  p.setPos(n.x + 0.5, n.y, n.z + 2.5);
  return p;
}
function h2bDropFakes() {
  var reason = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason'), count = 0;
  H2b.fakes.forEach(function (p) {
    try {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      p.serverLevel().removePlayerImmediately(p, reason.DISCARDED);
      count++;
    } catch (err) {}
  });
  H2b.fakes = [];
  return count;
}
function h2bBoards(hub) {
  var out = [];
  hub.getAllEntities().forEach(function (en) {
    if (String(en.type) === 'minecraft:text_display' && en.getTags().contains('ld_hub_board')) out.push(en);
  });
  return out;
}
function h2bStand(hub, x, y, z) {
  var BP = Java.loadClass('net.minecraft.core.BlockPos');
  return {x: x, y: y, z: z, solid: !!hub.getBlockState(new BP(x, y - 1, z)).isSolid(),
    feet: String(hub.getBlock(x, y, z).id), head: String(hub.getBlock(x, y + 1, z).id)};
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    try {
      var hub = h2bLevel(server);
      if (!hub) throw Error('主城维度未加载');
      var auction = LDHub.cfg.npcs.filter(function (n) { return n.command === 'market'; });
      if (auction.length !== 1) throw Error('配置里拍卖师必须恰好一个');
      var n = auction[0], b = LDHub.cfg.board;
      if (phase === 'enter') {
        checks['主城维度已加载'] = hub != null;
        checks['市场命令入口已导出'] = typeof LDGui.run === 'function';
        server.runCommandSilent('execute in liandong:hub run forceload add ' + n.x + ' ' + n.z);
        server.runCommandSilent('execute in liandong:hub run forceload add ' + Math.floor(b.x) + ' ' + Math.floor(b.z));
        notes['首次补位数'] = Number(LDHub.ensureNpcs(server));
        // 只隔离临时世界中的榜单夹具，避免被复制进来的老玩家等级干扰名次；结束后原样恢复。
        H2b.hadLevels = !!server.persistentData.contains('ld_hub_levels');
        H2b.savedLevels = server.persistentData.getCompound('ld_hub_levels').copy();
        server.persistentData.put('ld_hub_levels', new (Java.loadClass('net.minecraft.nbt.CompoundTag'))());
        var a = h2bFake(server, 'LDH2bA', hub), bb = h2bFake(server, 'LDH2bB', hub);
        a.persistentData.putLong('ld_legacy_xp', Math.max(0, 12 * Number(LDLevel.cfg.xp_per_level) - Number(LDLevel.xp(a))));
        bb.persistentData.putLong('ld_legacy_xp', Math.max(0, 30 * Number(LDLevel.cfg.xp_per_level) - Number(LDLevel.xp(bb))));
        LDHub.noteLevel(a); LDHub.noteLevel(bb);
        var levels = server.persistentData.getCompound('ld_hub_levels');
        checks['等级记录12和30'] = Number(LDLevel.level(a)) === 12 && Number(LDLevel.level(bb)) === 30 &&
          Number(levels.getInt('LDH2bA')) === 12 && Number(levels.getInt('LDH2bB')) === 30;
        var ready = LDHub.refreshBoard(server);
        notes['首次看板刷新'] = ready;
        // forceload 刚登记时区块可能尚未可用；等区块和实体读入后再补一次，不强行在生产函数里加载区块。
        if (!ready) server.scheduleInTicks(40, function () {
          try { LDHub.ensureNpcs(server); H2b.boardRetry = LDHub.refreshBoard(server); }
          catch (err) { H2b.boardRetry = String(err); }
        });
      } else if (phase === 'check') {
        notes['延迟看板刷新'] = H2b.boardRetry === undefined ? '不需要' : H2b.boardRetry;
        notes['再次补位数'] = Number(LDHub.ensureNpcs(server));
        var npcs = [], shops = 0;
        hub.getAllEntities().forEach(function (en) {
          if (!en.getTags().contains('ld_hub_npc')) return;
          if (en.getTags().contains('ld_hub_page_shop')) shops++;
          if (en.getTags().contains('ld_hub_cmd_market') ||
              (en.getCustomName() && String(en.getCustomName().getString()) === '拍卖师')) npcs.push(en);
        });
        var npc = npcs.length === 1 ? npcs[0] : null;
        checks['拍卖师恰好一个且在位'] = npc != null && String(npc.type) === 'minecraft:villager' &&
          Math.abs(Number(npc.getX()) - n.x - 0.5) < 0.6 && Math.abs(Number(npc.getY()) - n.y) < 0.6 &&
          Math.abs(Number(npc.getZ()) - n.z - 0.5) < 0.6 && String(npc.getCustomName().getString()) === '拍卖师';
        checks['拍卖师只有命令标签没有菜单页'] = npc != null &&
          String(LDHub.npcCommand(npc)) === 'market' && LDHub.npcPage(npc) === null;
        checks['商人与拍卖师分别存在'] = npc != null && shops === 1;
        var stand = h2bStand(hub, n.x, n.y, n.z);
        notes['拍卖师站点'] = stand;
        notes['按卡顺序的候选站点'] = [[94, 117, 17], [92, 117, 19], [90, 117, 17], [92, 117, 15]].map(function (pos) {
          return h2bStand(hub, pos[0], pos[1], pos[2]);
        });
        checks['拍卖师站点脚下实心且脚头空气'] = stand.solid && stand.feet === 'minecraft:air' && stand.head === 'minecraft:air';
        if (npc) {
          var pA = h2bFake(server, 'LDH2bA', hub);
          checks['拍卖师交互走市场命令'] = String(LDHub.npcInteract(pA, npc)) === 'cmd:market';
        } else checks['拍卖师交互走市场命令'] = false;
        checks['拍卖师遥测'] = LDHub.telLog.some(function (line) { return String(line) === 'npc LDH2bA cmd:market'; });
        var lines = LDHub.boardLines(server);
        notes['看板各行'] = lines;
        checks['等级榜按等级降序'] = String(lines[0]) === '§6等级榜' &&
          String(lines[1]) === '§f1. LDH2bB §7Lv30' && String(lines[2]) === '§f2. LDH2bA §7Lv12';
        var owners = LDEpoch.owners(server).slice(0, 3), epochOk = String(lines[3]) === '' && String(lines[4]) === '§6纪元遗物首获';
        if (!owners.length) epochOk = epochOk && String(lines[5]) === '§7还没有人拿到' && lines.length === 6;
        else {
          epochOk = epochOk && lines.length === 5 + owners.length;
          owners.forEach(function (r, i) { if (String(lines[5 + i]) !== String(r.name) + ' · ' + String(r.date)) epochOk = false; });
        }
        checks['纪元首获按原记录显示最多三人'] = epochOk;
        var before = h2bBoards(hub);
        checks['主城文字看板恰好一个'] = before.length === 1;
        checks['加载区块看板可刷新'] = LDHub.refreshBoard(server) === true;
        var after = h2bBoards(hub);
        checks['重复刷新不增生看板'] = before.length === 1 && after.length === 1;
        var text = after.length === 1 ? String(after[0].nbt.getString('text')) : '';
        notes['实体看板文本'] = text;
        checks['实体文字含榜首'] = text.indexOf('LDH2bB') >= 0;
        checks['实体文字含第二名及纪元标题'] = text.indexOf('LDH2bA') >= 0 && text.indexOf('纪元遗物首获') >= 0;
        notes['市场界面效果'] = '未测：模组命令效果不属于本场景验收';
      } else throw Error('未知阶段：' + phase);
    } catch (err) {
      error = String(err);
    } finally {
      // 每条阶段命令结束前移除无连接玩家，不能把它留到下一 tick。
      notes['移除假玩家'] = h2bDropFakes();
      if (phase === 'check' || error) {
        if (H2b.savedLevels !== null) {
          if (H2b.hadLevels) server.persistentData.put('ld_hub_levels', H2b.savedLevels);
          else server.persistentData.remove('ld_hub_levels');
          H2b.savedLevels = null;
          try { LDHub.refreshBoard(server); } catch (err) { notes['恢复看板失败'] = String(err); }
        }
        notes['夹具清理'] = LDTest.cleanup(server);
      }
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
