// PHASES: run
// F51 阶段1A 跨JVM复核：全新 JVM 载入自然晋升保留副本的同 UUID XH12Natural，
// 核实二阶「开拓」阶位、等级、余额、材料、试炼凭证、收据与二阶猎场准入全部持久化保留。
var F51Stage1AReload = {
  uuid: '57f26225-4ce0-4331-9dfa-1208fc496ad3',
  name: 'XH12Natural'
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');

      function countItem(id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount());
        }
        return n;
      }
      try {
        LDShop.load(server);
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var gp = new GP(UUID.fromString(F51Stage1AReload.uuid), F51Stage1AReload.name);
        p = LDTest.player(server, F51Stage1AReload.name, gp);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));

        var trial = XHTrial.progress(p, 1);
        var ledger = server.persistentData.getCompound('xh7_trial_hunting_1_v1').getCompound(F51Stage1AReload.uuid);
        notes.creditedKills = [];
        ledger.getCompound('kills').getAllKeys().forEach(id => notes.creditedKills.push(String(id)));
        notes.creditedKills.sort();
        var evidence = p.persistentData.getCompound('ld_civilization_evidence').getCompound('1');
        var payment = evidence.getCompound('payment');
        var research = String(evidence.getString('research'));
        var bal = Number(LDShop.balance(LDShop.snapshot(p)));
        var stage = Number(LDLevel.stage(p));
        var lv = Number(LDLevel.level(p));
        var xp = Number(LDLevel.xp(p));
        var h2Rule = XHHunting.cfg.regions['hunting_2'];

        notes.state = {
          uuid: String(p.uuid), dim: String(p.serverLevel().dimension),
          level: lv, xp: xp, stage: stage, balance: bal,
          gems: countItem('ars_nouveau:source_gem'),
          iron: countItem('minecraft:iron_ingot'),
          copper: countItem('minecraft:copper_ingot'),
          alloy: countItem('create:andesite_alloy'),
          trial: trial,
          research: research,
          researchReceipt: String(p.persistentData.getCompound('ld_research').getCompound(research).getString('receipt')),
          receipt: String(payment.getString('receipt')),
          committed: payment.getBoolean('committed'),
          pending: LDShop.hasPending(p)
        };

        checks['新JVM同UUID生存玩家载入'] = String(p.uuid) === F51Stage1AReload.uuid && !p.isCreative() && !p.isSpectator() && p.isAlive();
        checks['二阶开拓与凭证跨JVM持久保留'] = stage === 1 && LDLevel.validStageEvidence(p, 1) && payment.getBoolean('committed') && String(payment.getString('receipt')).length > 0;
        checks['等级余额材料与无待核事务一致'] = lv >= 10 && bal === 5 && countItem('ars_nouveau:source_gem') === 1 && !LDShop.hasPending(p);
        checks['自然试炼探索与三杀跨JVM保留'] = trial.completed && trial.exploration && trial.kills >= 3;
        checks['晋升所用本人研究凭证保留'] = XHResearch.completed(p, research) && notes.state.researchReceipt.length > 0;
        checks['二阶猎场II准入已解锁'] = !!h2Rule && XHHunting.allowed(p, {id: 'hunting_2', rule: h2Rule});
        Object.keys(checks).forEach(function (k) { if (!checks[k]) throw Error('新JVM校验未过: ' + k); });

        // 跨JVM再次点击晋升不重复扣费
        LDGui.open(p, 'promotion');
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        var afterPayment = p.persistentData.getCompound('ld_civilization_evidence').getCompound('1').getCompound('payment');
        checks['新JVM重复点击晋升不扣费'] = Number(LDLevel.stage(p)) === 1 && Number(LDShop.balance(LDShop.snapshot(p))) === bal &&
          countItem('minecraft:iron_ingot') === notes.state.iron && countItem('minecraft:copper_ingot') === notes.state.copper &&
          countItem('create:andesite_alloy') === notes.state.alloy && countItem('ars_nouveau:source_gem') === notes.state.gems &&
          String(afterPayment.getString('receipt')) === notes.state.receipt && afterPayment.getBoolean('committed') && !LDShop.hasPending(p);
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }
      try {
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes.cleanup = LDTest.cleanup(server);
        checks['清理干净'] = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理:' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
