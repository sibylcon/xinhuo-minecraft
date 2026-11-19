// PHASES: setup,wait:5,recheck,wait:2,finish
// 跨 JVM 同 UUID 恢复核验：全新 Java 进程加载 --world xh12-stage-b9f-ok，
// 通过真实 placeNewPlayer 载入 XH12Natural (57f26225-4ce0-4331-9dfa-1208fc496ad3)，
// 核验跨进程等级/研究/技能/铜币/背包/基地箱/未达试炼门槛/离线凭证。
var XH12CrossJvm = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, ow = server.overworld();
      var checks = XH12CrossJvm.checks, notes = XH12CrossJvm.notes;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GT = Java.loadClass('net.minecraft.world.level.GameType');
      var UUID_STR = '57f26225-4ce0-4331-9dfa-1208fc496ad3';

      function itemCount(inv, id) {
        var n = 0;
        for (var i = 0; i < inv.getContainerSize(); i++) {
          var s = inv.getItem(i);
          if (String(s.id) === id) n += Number(s.getCount());
        }
        return n;
      }

      function chestItemCount(id) {
        var be = ow.getBlockEntity(new Pos(-878, 83, 190));
        if (!be) return -1;
        var n = 0;
        for (var i = 0; i < be.getContainerSize(); i++) {
          var s = be.getItem(i);
          if (String(s.id) === id) n += Number(s.getCount());
        }
        return n;
      }

      function cleanup() {
        var issues = [];
        try {
          if (XH12CrossJvm.p && server.getPlayerList().getPlayers().contains(XH12CrossJvm.p)) {
            server.getPlayerList().remove(XH12CrossJvm.p);
          }
        } catch (err) { issues.push(String(err)); }
        try {
          var res = LDTest.cleanup(server);
          res.forEach(function (x) { issues.push(String(x)); });
        } catch (err) { issues.push(String(err)); }
        notes['清理'] = issues;
        checks['清理完成'] = issues.length === 0;
      }

      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var conn = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var gp = new GP(UUID.fromString(UUID_STR), 'XH12Natural');
          var p = LDTest.player(server, 'XH12Natural', gp);
          server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));
          p.setGameMode(GT.SURVIVAL);
          XH12CrossJvm.p = p;

          var xp0 = Number(LDLevel.xp(p));
          var lv0 = Number(LDLevel.level(p));
          LDLevel.refresh(p);
          var xp1 = Number(LDLevel.xp(p));
          var lv1 = Number(LDLevel.level(p));
          var bal = Number(LDShop.balance(LDShop.snapshot(p)));
          var trial = XHTrial.progress(p, 1);
          var promo = XHPromotion.progress(p);
          var rWater = XHResearch.completed(p, 'xh1:research_water_wheel');
          var rGem = XHResearch.completed(p, 'xh1:research_source_gem');
          var sMining = Number(LDSkills.level(p, 'mining'));
          var sForage = Number(LDSkills.level(p, 'foraging'));
          var onlineAccess = XHMachineAccess.stageFor(server, UUID_STR);
          var gemsInv = itemCount(p.getInventory(), 'ars_nouveau:source_gem');
          var logsInv = itemCount(p.getInventory(), 'minecraft:birch_log');
          var chestIron = chestItemCount('minecraft:iron_ingot');
          var chestCopper = chestItemCount('minecraft:copper_ingot');
          var chestAlloy = chestItemCount('create:andesite_alloy');
          var stage0Awards = p.persistentData.getCompound('ld_level_awards');
          var expectedAwards = ['stone_furnace', 'metallurgy', 'workshop_craft', 'first_coin', 'second_research'];

          notes['新JVM恢复状态'] = {
            uuid: String(p.uuid),
            dim: String(p.serverLevel().dimension),
            stage: Number(LDLevel.stage(p)),
            level: lv1,
            xp: xp1,
            balance: bal,
            mining: sMining,
            foraging: sForage,
            rWater: rWater,
            rGem: rGem,
            trial: trial,
            promo: promo,
            onlineAccess: onlineAccess,
            gemsInv: gemsInv,
            logsInv: logsInv,
            stage0Awards: expectedAwards.filter(function (suffix) {
              return stage0Awards.getBoolean('liandong:stage0_' + suffix);
            }),
            chest: {iron: chestIron, copper: chestCopper, alloy: chestAlloy}
          };

          checks['同UUID加载真实进度并幂等补发方案②经验'] =
            String(p.uuid) === UUID_STR && xp0 === xp1 && lv0 === lv1 && xp1 === 1648 && lv1 === 9 &&
            notes['新JVM恢复状态'].stage0Awards.length === expectedAwards.length;
          checks['跨JVM研究凭证双项保留'] = !!rWater && !!rGem && !!promo.research;
          checks['跨JVM技能采矿与伐木Lv7保留'] = sMining === 7 && sForage === 7;
          checks['跨JVM铜币与晋升物资箱存完整保留'] = bal === 137 && gemsInv === 5 && logsInv >= 111 &&
            chestIron === 16 && chestCopper === 16 && chestAlloy === 8;
          checks['跨JVM在线设备资格同步'] = onlineAccess.status === 'ONLINE' && Number(onlineAccess.stage) === Number(LDLevel.stage(p));
          checks['未做猎场试炼与未达Lv10门槛均如实保持未通过'] = !LDShop.hasPending(p) && Number(LDLevel.stage(p)) === 0 &&
            !trial.completed && !promo.trial && !promo.ready;

          // 测试自然登出后生成离线凭证
          server.getPlayerList().remove(p);
        } else if (phase === 'recheck') {
          var offAccess = XHMachineAccess.stageFor(server, UUID_STR);
          var Disk = Java.loadClass('cn.xinhuo.compat.OfflineStageData');
          notes['下线后离线资格'] = offAccess;
          notes['离线诊断'] = {
            hasIntent: server.persistentData.getCompound('xh11_machine_certificate_intents_v1').contains(UUID_STR),
            hasCert: server.persistentData.getCompound('xh11_machine_certificates_v1').contains(UUID_STR),
            diskStatus: String(Disk.readOffline(server, UUID_STR).getString('status')),
            rule: XHMachineAccess.rule
          };
          checks['真实下线后签发离线凭证可核验'] = offAccess.status === 'OFFLINE_VERIFIED' && Number(offAccess.stage) === 0;
        } else if (phase === 'finish') {
          cleanup();
          notes['边界'] = '从 b9f-ok 的原版玩家存档读回方案②补发、Pufferfish技能、研究收据、基地箱子与机器凭证。无走图、刷币或送材料。试炼仍未做，晋升及其跨 JVM 恢复另验。';
        } else {
          throw Error('未知阶段 ' + phase);
        }
      } catch (err) {
        XH12CrossJvm.error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
      }
      if (phase === 'finish' || XH12CrossJvm.error) cleanup();
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: XH12CrossJvm.error});
      return 1;
    }))));
