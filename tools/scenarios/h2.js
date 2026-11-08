// PHASES: load,wait:8,enter,wait:8,check
// H2：主城脚本全链路——首次上线进城、老玩家不强拉、菜单回主城/回野外、掉下浮岛接住、
// 主城保护（挖/放/倒桶/爆炸）、功能点 NPC 与 [ldtel] hub 遥测。
// 运行：python3 tools/scripts/scenario.py h2 --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1
var H2 = {mock: null, fakes: []};
// LDTest.player 没有真连接：一旦传进别的维度就会被该维度 tick，模组发包时 Connection.channel 空指针崩服
// （h2-1103-2304）。这里登记下来，同一条命令结束前从所在维度移除，不让它活到下一 tick。
function fake(server, name, lv) { var p = LDTest.player(server, name, null, lv); H2.fakes.push(p); return p; }
function dropFakes() {
  var R = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason'), n = 0;
  H2.fakes.forEach(function (p) { try { p.serverLevel().removePlayerImmediately(p, R.DISCARDED); n++; } catch (err) {} });
  H2.fakes = [];
  return n;
}

function h2Level(server) {
  var found = null;
  server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') found = l; });
  return found;
}
function at(p, x, y, z) {
  return Math.abs(p.getX() - x) < 0.6 && Math.abs(p.getY() - y) < 0.6 && Math.abs(p.getZ() - z) < 0.6;
}
function telHas(LDHub, prefix) {
  return LDHub.telLog.some(function (line) { return String(line).indexOf(prefix) === 0; });
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    try {
      // LDHub 是 server_scripts/50_hub.js 的顶层 var，server 脚本共享作用域（同 LDGui）。
      var hub = h2Level(server), ow = server.overworld();
      if (phase === 'load') {
        // 先把全部 NPC 与出生点区块强制加载并跑几秒原生 tick：方块同步可读不代表实体已异步载入，
        // 远岛摆渡人在 enter 同一 tick 里数不全（H5 11-08 同因，h2-1108-1617 hub_warp 12/14）。
        LDHub.cfg.npcs.forEach(function (n) {
          server.runCommandSilent('execute in liandong:hub run forceload add ' + n.x + ' ' + n.z);
        });
        server.runCommandSilent('execute in liandong:hub run forceload add ' + LDHub.cfg.spawn.x + ' ' + LDHub.cfg.spawn.z);
        notes['预加载NPC数'] = LDHub.cfg.npcs.length;
      } else if (phase === 'enter') {
        checks['LDHub已加载'] = !!LDHub && !!LDHub.cfg && LDHub.cfg.npcs.length >= 6;
        checks['主城维度已加载'] = hub != null;
        var mock = LDTest.online(server);
        H2.mock = mock;
        // mock 默认权限 0；主城保护放行管理员，把 mock 设为 op 充当管理员（临时世界，跑完即弃）。
        server.getPlayerList().op(mock.getGameProfile());
        LDHub.onLogin(mock);
        checks['首次上线打标记'] = mock.persistentData.getBoolean('ld_hub_seen') === true;
        LDHub.cfg.npcs.forEach(function (n) {
          server.runCommandSilent('execute in liandong:hub run forceload add ' + n.x + ' ' + n.z);
        });
        var s0 = LDHub.cfg.spawn;
        // 出生点区块也强制加载：冷启动卡顿时 mock 刚传送、区块未就绪，TNT 会被静默吞掉（11-04 H3 第1轮）。
        server.runCommandSilent('execute in liandong:hub run forceload add ' + s0.x + ' ' + s0.z);
        var sg = LDHub.cfg.sign;
        server.runCommandSilent('execute in liandong:hub run forceload add ' + Math.floor(sg.x) + ' ' + Math.floor(sg.z));
        H2.ground = String(hub.getBlock(s0.x, s0.y - 1, s0.z).id);
        // TNT 放在出生点旁 2 格：若主城保护没生效会直接炸到脚下地面，check 阶段拿 H2.ground 对出来。
        server.runCommandSilent('execute in liandong:hub run summon minecraft:tnt ' + (s0.x + 2).toFixed(1) + ' ' +
          (s0.y + 1).toFixed(1) + ' ' + s0.z.toFixed(1) + ' {fuse:1s}');
      } else if (phase === 'check') {
        var mock = H2.mock, s = LDHub.cfg.spawn, sg = LDHub.cfg.sign;
        // 1 首次上线进主城出生点
        checks['首次上线进主城出生点'] = String(mock.serverLevel().dimension) === 'liandong:hub' &&
          at(mock, s.x + 0.5, s.y, s.z + 0.5);
        // 2 到过主城的人不再强拉
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, 0.5, 200, 175.5, 0, 0);
        LDHub.onLogin(mock);
        checks['到过主城不再强拉'] = Number(mock.getY()) === 200;
        // 3 老玩家（有时长、无标记）登录不强拉
        var pOld = fake(server, 'LDH2Old');
        // wrapStat 只认注册表里的同一个 ResourceLocation 实例（CUSTOM_STAT 的 byValue 是 IdentityHashMap）：
        // 传字符串会 parse 出新实例，getKey 找不到 → Stat 构造里 locationToKey(null) → p_12866_ NPE。
        pOld.getStats().set(pOld.getStats().wrapStat(Java.loadClass('net.minecraft.stats.Stats').PLAY_TIME), 72000);
        checks['在线时长判老玩家'] = LDHub.isNew(pOld) === false;
        var ox = pOld.getX(), oy = pOld.getY(), oz = pOld.getZ();
        LDHub.onLogin(pOld);
        checks['老玩家不被拉进主城'] = !pOld.persistentData.getBoolean('ld_hub_seen') &&
          pOld.getX() === ox && pOld.getY() === oy && pOld.getZ() === oz && String(pOld.serverLevel().dimension) !== 'liandong:hub';
        // 4 回野外目标：床 > 世界出生点
        var BP = Java.loadClass('net.minecraft.core.BlockPos');
        var pBed = fake(server, 'LDH2Bed');
        pBed.setRespawnPosition(Java.loadClass('net.minecraft.world.level.Level').OVERWORLD, new BP(12, 80, 34), 0, false, false);
        var t = LDHub.backTarget(pBed);
        checks['无进城记录回床'] = t && t.kind === 'bed' && t.dim === 'minecraft:overworld' &&
          t.x === 12 && t.y === 80 && t.z === 34;
        var pSpawn = fake(server, 'LDH2Spawn');
        var t2 = LDHub.backTarget(pSpawn), sp = ow.getSharedSpawnPos();
        checks['无床无记录回世界出生点'] = t2 && t2.kind === 'spawn' && t2.dim === 'minecraft:overworld' &&
          t2.x === sp.getX() && t2.y === sp.getY() && t2.z === sp.getZ();
        // 5 掉下浮岛：虚空伤害被取消并传回出生点
        // 无连接假玩家的同维度传送包会被吞掉，接住要看真位置，用有完整连接的 mock（虚空伤害无视创造无敌）。
        // 首次进城是跨维度传送，真客户端确认到达前 isChangingDimension 为真、伤害一律无视；这里代客户端确认。
        mock.hasChangedDimension();
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, 0.5, -70, 0.5, 0, 0);
        var hp = Number(mock.getHealth());
        mock.attack(hub.damageSources().fellOutOfWorld(), 4.0);
        checks['虚空伤害被取消'] = Number(mock.getHealth()) === hp;
        checks['掉出主城传回出生点'] = String(mock.serverLevel().dimension) === 'liandong:hub' &&
          at(mock, s.x + 0.5, s.y, s.z + 0.5);
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, 0.5, 200, 175.5, 0, 0);  // 让开出生点，否则下面放方块会被它挡住
        // 6 保护：非管理员不能挖、放、倒桶；爆炸不毁方块
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3'),
          Dir = Java.loadClass('net.minecraft.core.Direction');
        var ground = new BP(s.x, s.y - 1, s.z);
        var groundId = String(hub.getBlock(ground.getX(), ground.getY(), ground.getZ()).id);
        var above = String(hub.getBlock(s.x, s.y, s.z).id);
        notes['出生点地面'] = groundId + ' / 上方 ' + above;
        checks['出生点上方是空气'] = above === 'minecraft:air';
        // enter 阶段在出生点旁引爆过 TNT（fuse 1s）；地面若被炸开这里就对不上 enter 时的快照。
        checks['爆炸不毁方块'] = H2.ground !== undefined &&
          String(hub.getBlock(ground.getX(), ground.getY(), ground.getZ()).id) === H2.ground;
        var pBreak = fake(server, 'LDH2Break', hub);
        pBreak.setPos(s.x + 0.5, s.y, s.z + 0.5);
        checks['夹具玩家不是管理员'] = LDHub.isAdmin(pBreak) === false && LDHub.isAdmin(mock) === true;
        pBreak.gameMode.destroyBlock(ground);
        checks['主城不能挖'] = String(hub.getBlock(ground.getX(), ground.getY(), ground.getZ()).id) === groundId;
        var hit = new BHR(new Vec(s.x + 0.5, s.y - 1 + 1, s.z + 0.5), Dir.UP, ground, false);
        var pPlace = fake(server, 'LDH2Place', hub);
        pPlace.setPos(s.x + 2.5, s.y, s.z + 0.5);
        pPlace.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:dirt'));
        pPlace.gameMode.useItemOn(pPlace, hub, pPlace.getMainHandItem(), Hand.MAIN_HAND, hit);
        checks['主城不能放'] = String(hub.getBlock(s.x, s.y, s.z).id) === 'minecraft:air';
        var pBucket = fake(server, 'LDH2Bucket', hub);
        pBucket.setPos(s.x + 2.5, s.y, s.z + 0.5);
        pBucket.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:water_bucket'));
        pBucket.gameMode.useItemOn(pBucket, hub, pBucket.getMainHandItem(), Hand.MAIN_HAND, hit);
        checks['主城不能倒桶'] = String(hub.getBlock(s.x, s.y, s.z).id) === 'minecraft:air' &&
          String(hub.getBlock(ground.getX(), ground.getY(), ground.getZ()).id) === groundId &&
          String(pBucket.getMainHandItem().id) === 'minecraft:water_bucket';
        // 真客户端对方块倒桶时 useItemOn 返回 PASS，接着走 bucket.use()（右键物品），这条也要拦。
                pBucket.gameMode.useItem(pBucket, hub, pBucket.getMainHandItem(), Hand.MAIN_HAND);
        // 两条路各被拦一次：遥测里 bucket 拦截恰好 2 条（方块路＋物品路），桶还在手上。
        var bucketTel = LDHub.telLog.filter(function (l) { return String(l) === 'protect LDH2Bucket bucket'; }).length;
        notes['倒桶拦截次数'] = bucketTel;
        checks['主城右键物品也倒不了桶'] = bucketTel === 2 && String(hub.getBlock(s.x, s.y, s.z).id) === 'minecraft:air' &&
          String(pBucket.getMainHandItem().id) === 'minecraft:water_bucket';
        // 7 NPC：五个菜单入口加拍卖师，无重复；菜单 NPC 继续核在位和属性，命令 NPC 只核存在与解析。
        notes['补位数'] = LDHub.ensureNpcs(server);
        var byPage = {}, all = hub.getAllEntities(), npcCount = 0;
        all.forEach(function (en) {
          if (!en.getTags().contains('ld_hub_npc')) return;
          npcCount++;
          var page = LDHub.npcPage(en);
          if (page) byPage[page] = (byPage[page] || 0) + 1;
        });
        notes['NPC页分布'] = byPage;
        checks['NPC无重复'] = npcCount === LDHub.cfg.npcs.length;
        var allNpc = true;
        LDHub.cfg.npcs.forEach(function (n) {
          if (!n.page) return;
          var en = null;
          all.forEach(function (e2) {
            if (en || !e2.getTags().contains('ld_hub_page_' + n.page)) return;
            if (at(e2, n.x + 0.5, n.y, n.z)) en = e2;
          });
          if (!en) { allNpc = false; return; }
          if (!en.isNoAi() || !en.isInvulnerable() || !en.isCustomNameVisible() ||
            String(en.getCustomName().getString()) !== String(n.name)) allNpc = false;
        });
        checks['五个NPC在位且属性正确'] = allNpc;
        // 站点能站人：脚下实心、脚和头是空气；且不占新玩家出生点。
        var standOk = true, bad = [];
        LDHub.cfg.npcs.forEach(function (n) {
          if (!n.page) return;
          var below = hub.getBlockState(new BP(n.x, n.y - 1, n.z)), feet = String(hub.getBlock(n.x, n.y, n.z).id),
            head = String(hub.getBlock(n.x, n.y + 1, n.z).id);
          if (!below.isSolid() || feet !== 'minecraft:air' || head !== 'minecraft:air' ||
            (n.x === s.x && n.y === s.y && n.z === s.z)) { standOk = false; bad.push(n.name + ':' + feet + '/' + head); }
        });
        notes['NPC站点问题'] = bad;
        checks['NPC站点站得住且不占出生点'] = standOk;
        // 8 NPC 右键打开菜单同一页（用 LDTest.player 夹具开界面，online 夹具开模组界面不可靠，见 _lib.js）
        var pNpc = fake(server, 'LDH2Npc', hub);
        pNpc.setPos(s.x + 0.5, s.y, s.z + 0.5);
        var expect = {next: '下一步', orders: '委托', atlas: '图鉴', shop: '系统商店 · 买', bosses: '首领录'};
        var openOk = true;
        LDHub.cfg.npcs.forEach(function (n) {
          if (!n.page) return;
          var en = null;
          all.forEach(function (e2) { if (!en && e2.getTags().contains('ld_hub_page_' + n.page)) en = e2; });
          if (pNpc.containerMenu !== pNpc.inventoryMenu) pNpc.doCloseContainer();
          var got = LDHub.npcInteract(pNpc, en);
          if (got !== n.page || pNpc.containerMenu === pNpc.inventoryMenu) { openOk = false; return; }
          var g = pNpc.containerMenu.data, it = g.getSlot(4, 0).getItem();
          // 只核 H2 自己的五页标题；后加的 NPC 页（H8b 师傅、H5 摆渡）只核能打开，标题由各自场景管。
          if (expect[n.page] && String(it.getHoverName().getString()) !== expect[n.page]) openOk = false;
          pNpc.doCloseContainer();
        });
        checks['NPC右键打开对应菜单页'] = openOk;
        var commandOk = true, commandNotes = [], ownCommands = LDGui.commands(pNpc).own;
        LDHub.cfg.npcs.forEach(function (n) {
          if (!n.command) return;
          var count = 0;
          all.forEach(function (en) {
            if (en.getTags().contains('ld_hub_npc') && en.getTags().contains('ld_hub_cmd_' + n.command)) count++;
          });
          // 对照 LDGui 的公开命令模板；仅解析，不让无连接夹具执行模组开屏命令。
          var command = n.command === 'market' ? 'lcterminal' : null;
          var parsed = command ? server.getCommands().getDispatcher().parse(command, pNpc.createCommandSourceStack()) : null;
          var parseOk = !!parsed && !parsed.getReader().canRead() && parsed.getExceptions().isEmpty();
          if (count !== 1 || !command || ownCommands.indexOf(command) < 0 || !parseOk) commandOk = false;
          commandNotes.push({name: String(n.name), key: String(n.command), count: count, command: command, parsed: parseOk});
        });
        notes['命令NPC'] = commandNotes;
        checks['命令NPC存在且命令可解析'] = commandOk;
        // 走真事件：原生 interactOn 触发 EntityInteract → ItemEvents.entityInteracted → 开向导页。
        var guide = null;
        all.forEach(function (e2) { if (!guide && e2.getTags().contains('ld_hub_page_next')) guide = e2; });
        if (pNpc.containerMenu !== pNpc.inventoryMenu) pNpc.doCloseContainer();
        pNpc.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:air'));
        pNpc.interactOn(guide, Hand.MAIN_HAND);
        checks['右键村民事件开页'] = pNpc.containerMenu !== pNpc.inventoryMenu &&
          String(pNpc.containerMenu.data.getSlot(4, 0).getItem().getHoverName().getString()) === expect.next;
        if (pNpc.containerMenu !== pNpc.inventoryMenu) pNpc.doCloseContainer();
        // 9 管理员可以正常施工（站在 2 格外放上出生点上方一格，随后拆掉还原）
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, s.x + 2.5, s.y, s.z + 0.5, 0, 0);
        mock.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:dirt'));
        mock.gameMode.useItemOn(mock, hub, mock.getMainHandItem(), Hand.MAIN_HAND, hit);
        var placed = String(hub.getBlock(s.x, s.y, s.z).id) === 'minecraft:dirt';
        mock.gameMode.destroyBlock(new BP(s.x, s.y, s.z));
        checks['管理员可施工并还原'] = placed && String(hub.getBlock(s.x, s.y, s.z).id) === 'minecraft:air';
        // 10 回主城/回野外：真跨维度传送只能用有完整连接的 mock（无连接假玩家跨维度会让模组发包空指针）；
        // 菜单格的文字用两个假玩家分别生在城外、城里核对，格子点击只转调 LDHub.toHub/fromHub（22_guild_ui.js:663，记「静」）。
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](ow, 10.5, 70, 20.5, 0, 0);
        checks['城外回主城进主城'] = LDHub.toHub(mock) === '欢迎来到主城' &&
          String(mock.serverLevel().dimension) === 'liandong:hub' && at(mock, s.x + 0.5, s.y, s.z + 0.5);
        var prev = LDHub.prevOf(mock);
        checks['记下进城前位置'] = prev && prev.dim === 'minecraft:overworld' && prev.x === 10 && prev.y === 70 && prev.z === 20;
        LDHub.fromHub(mock);
        checks['城里回到进城前位置'] = !!prev && String(mock.serverLevel().dimension) === prev.dim &&
          at(mock, prev.x + 0.5, prev.y, prev.z + 0.5);
        // 10b 取消生存世界出生点：死后床没起作用就进主城；床生效、从末地回来照原版。
        var OW = Java.loadClass('net.minecraft.world.level.Level').OVERWORLD;
        checks['末地回来不进城'] = LDHub.onRespawn(mock, true) === false;
        mock.setRespawnPosition(OW, new BP(10, 70, 20), 0, true, false);
        checks['床边重生不进城'] = LDHub.respawnedAtHome(mock) === true && LDHub.onRespawn(mock, false) === false;
        mock.setRespawnPosition(OW, null, 0, false, false);
        checks['无床重生进主城'] = LDHub.onRespawn(mock, false) === true && LDHub.prevOf(mock) === null;
        // 北墙大字：首次进城时已生成（遥测 sign_add），再调用不重复；读回 NBT 核对字、大小、朝向。
        var signAgain = LDHub.ensureSign(server), signs = [];
        hub.getAllEntities().forEach(function (en) { if (en.getTags().contains('ld_hub_sign')) signs.push(en); });
        var signNbt = signs.length ? signs[0].saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()) : null;
        notes['北墙大字'] = signNbt ? String(signNbt.toString()).substring(0, 600) : '无';
        checks['北墙大字生成一次'] = signAgain === false && signs.length === 1 && telHas(LDHub, 'sign_add ') &&
          Math.abs(signs[0].getX() - sg.x) < 0.01 && Math.abs(signs[0].getZ() - sg.z) < 0.01;
        checks['北墙大字内容与大小'] = !!signNbt && String(signNbt.getString('text')).indexOf(String(sg.text)) >= 0 &&
          String(signNbt.getCompound('transformation').toString()).indexOf('scale:[' + sg.scale + '.0f') >= 0 &&
          String(signNbt.getString('billboard')) === 'fixed';
        var openTravel = function (pl) {
          if (pl.containerMenu !== pl.inventoryMenu) pl.doCloseContainer();
          LDGui.open(pl, 'travel');
          return pl.containerMenu.data;
        };
        var pOut = fake(server, 'LDH2Out'), pIn = fake(server, 'LDH2In', hub);
        pIn.setPos(s.x + 0.5, s.y, s.z + 0.5);
        checks['城外传送页有回主城'] = String(openTravel(pOut).getSlot(4, 1).getItem().getHoverName().getString()) === '回主城';
        checks['城里传送页是回野外'] = String(openTravel(pIn).getSlot(4, 1).getItem().getHoverName().getString()) === '回野外';
        pOut.doCloseContainer(); pIn.doCloseContainer();
        // 11 遥测
        checks['遥测齐全'] = telHas(LDHub, 'first_join test-mock-player') && telHas(LDHub, 'to_hub test-mock-player') &&
          telHas(LDHub, 'from_hub test-mock-player') && telHas(LDHub, 'catch test-mock-player') &&
          telHas(LDHub, 'protect LDH2Break break') && telHas(LDHub, 'protect LDH2Place place') &&
          telHas(LDHub, 'protect LDH2Bucket bucket') && telHas(LDHub, 'protect ? explosion') &&
          telHas(LDHub, 'npc LDH2Npc ') && telHas(LDHub, 'npc_add ');
        notes['遥测'] = LDHub.telLog.slice(0, 40);
      } else {
        throw Error('未知阶段：' + phase);
      }
    } catch (err) {
      error = String(err);
    }
    if (phase === 'check' || error) { notes['移除假玩家'] = dropFakes(); notes['夹具清理'] = LDTest.cleanup(server); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
