// PHASES: run
// F51 隔离机制：仅当首段 marker 存在时，真实 placeNewPlayer 载入同 UUID，并只读核晋升事务跨 JVM 读回。
var F51PromotionJvmReload = {
  uuid: '7b7a67b5-3a21-4ec2-a166-3a4f3f4a51b9',
  name: 'F51PromotionMech',
  marker: 'f51_promotion_jvm_mech_v1'
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server;
      var checks = {}, notes = {}, error = '', p = null;
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
      var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var rule = LDLevel.cfg.civilization.promotions['1'];
      var materials = [
        {id:'minecraft:iron_ingot', after:1},
        {id:'minecraft:copper_ingot', after:2},
        {id:'create:andesite_alloy', after:2},
        {id:'ars_nouveau:source_gem', after:1}
      ];
      var coins = [
        'lightmanscurrency:coin_copper',
        'lightmanscurrency:coin_iron',
        'lightmanscurrency:coin_gold',
        'lightmanscurrency:coin_emerald',
        'lightmanscurrency:coin_diamond',
        'lightmanscurrency:coin_netherite'
      ];
      function requireCheck(name, value) {
        checks[name] = !!value;
        if (!checks[name]) throw Error(name);
      }
      function countItem(id) {
        var total = 0;
        LDShop.snapshot(p).forEach(function (stack) {
          if (String(stack.id) === id) total += Number(stack.getCount());
        });
        return total;
      }
      function balance() {
        return Number(LDShop.balance(LDShop.snapshot(p)));
      }
      function inventoryRows() {
        var rows = [];
        LDShop.snapshot(p).forEach(function (stack, slot) {
          if (stack.isEmpty()) return;
          rows.push({
            slot: slot,
            id: String(stack.id),
            count: Number(stack.getCount()),
            stack: String(stack.save(server.registryAccess()))
          });
        });
        return JSON.stringify(rows);
      }
      function controlRows() {
        var ids = materials.map(function (row) { return row.id; }).concat(coins);
        var rows = [];
        LDShop.snapshot(p).forEach(function (stack, slot) {
          if (stack.isEmpty() || ids.indexOf(String(stack.id)) >= 0) return;
          rows.push({slot:slot, id:String(stack.id), count:Number(stack.getCount()), stack:String(stack.save(server.registryAccess()))});
        });
        return JSON.stringify(rows);
      }
      function materialCounts() {
        return materials.map(function (row) { return countItem(row.id); });
      }

      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        requireCheck('首段marker存在', server.persistentData.contains(F51PromotionJvmReload.marker));
        var marker = server.persistentData.getCompound(F51PromotionJvmReload.marker);
        requireCheck('marker版本类型与UUID匹配',
          marker.getInt('version') === 1 && String(marker.getString('kind')) === 'f51:promotion_jvm_mech' &&
          String(marker.getString('player')) === F51PromotionJvmReload.uuid);

        LDShop.load(server);
        var ledger = LDShop.getLedger();
        var pendingBefore = !!(ledger && ledger.pending && ledger.pending[F51PromotionJvmReload.uuid]);
        requireCheck('登录前无待恢复事务', !pendingBefore);
        var carrier = LDTest.online(server, {stayInWorld:true, tickConnection:true});
        var conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var gp = new GP(UUID.fromString(F51PromotionJvmReload.uuid), F51PromotionJvmReload.name);
        p = LDTest.player(server, F51PromotionJvmReload.name, gp);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));
        requireCheck('同UUID真实服务端生存玩家载入',
          p instanceof SP && !(p instanceof FakePlayer) && String(p.uuid) === F51PromotionJvmReload.uuid &&
          String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL' &&
          server.getPlayerList().getPlayers().contains(p));

        var progress = XHTrial.progress(p, 1);
        var evidence = p.persistentData.getCompound('ld_civilization_evidence').getCompound('1');
        var payment = evidence.getCompound('payment');
        var paidItems = payment.getCompound('items');
        var tx = String(p.persistentData.getString('liandong_shop_tx'));
        var receipt = String(payment.getString('receipt'));
        var actual = {
          level:Number(LDLevel.level(p)),
          xp:Number(LDLevel.xp(p)),
          stage:Number(LDLevel.stage(p)),
          verified:Number(p.persistentData.getCompound('ld_civilization').getInt('verified_max')),
          balance:balance(),
          materials:materialCounts(),
          bread:countItem('minecraft:bread'),
          inventory:inventoryRows(),
          control:controlRows(),
          pending:LDShop.hasPending(p),
          research:String(marker.getString('research')),
          researchOk:XHResearch.completed(p, String(marker.getString('research'))),
          trial:progress,
          tx:tx,
          receipt:receipt
        };
        notes.afterLogin = {
          level:actual.level, xp:actual.xp, stage:actual.stage, verified:actual.verified,
          balance:actual.balance, materials:actual.materials, bread:actual.bread,
          pending:actual.pending, research:actual.research, researchOk:actual.researchOk,
          trial:actual.trial, tx:actual.tx, receipt:actual.receipt
        };

        requireCheck('阶段与有效凭证跨JVM保留',
          actual.stage === 1 && actual.verified === Number(marker.getInt('verified_max')) &&
          LDLevel.validStageEvidence(p, 1));
        requireCheck('等级研究试炼跨JVM保留',
          actual.level === Number(marker.getInt('level')) && actual.xp === Number(marker.getLong('xp')) &&
          actual.researchOk && XHTrial.completed(p, 1) &&
          actual.trial.kills === 3 && actual.trial.exploration && actual.trial.completed);
        requireCheck('收据交易号跨JVM一致',
          actual.tx === String(marker.getString('tx')) && actual.receipt === String(marker.getString('receipt')) &&
          actual.tx === actual.receipt && payment.getBoolean('committed') &&
          String(evidence.getString('player')) === F51PromotionJvmReload.uuid &&
          String(evidence.getString('rule')) === String(rule.id) &&
          String(evidence.getString('research')) === String(marker.getString('research')) &&
          String(evidence.getString('trial')) === String(rule.trial) &&
          Number(payment.getLong('coins')) === 100 &&
          paidItems.getInt('minecraft:iron_ingot') === 16 &&
          paidItems.getInt('minecraft:copper_ingot') === 16 &&
          paidItems.getInt('create:andesite_alloy') === 8 &&
          paidItems.getInt('ars_nouveau:source_gem') === 4);
        requireCheck('资产与无关物品跨JVM一致',
          actual.balance === Number(marker.getLong('after_balance')) &&
          JSON.stringify(actual.materials) === String(marker.getString('after_materials')) &&
          actual.bread === 13 && actual.inventory === String(marker.getString('after_inventory')) &&
          actual.control === String(marker.getString('after_control')));
        requireCheck('登录前后均无待恢复事务', !pendingBefore && !actual.pending);

        var beforeMaterials = JSON.parse(String(marker.getString('before_materials')));
        var afterMaterials = JSON.parse(String(marker.getString('after_materials')));
        requireCheck('marker首晋扣费差额可核对',
          Number(marker.getLong('before_balance')) - Number(marker.getLong('after_balance')) === Number(rule.coins) &&
          materials.every(function (row, index) {
            return beforeMaterials[index] - afterMaterials[index] === Number(rule.items[index].count) &&
            afterMaterials[index] === row.after;
          }));

        var replayRejected = false;
        try {
          LDShop.transact(server, p, 'promotion', String(marker.getString('quote')));
        } catch (err) {
          replayRejected = true;
        }
        requireCheck('跨JVM旧报价重放被拒且不再扣费',
          replayRejected && Number(LDLevel.stage(p)) === 1 &&
          Number(LDShop.balance(LDShop.snapshot(p))) === Number(marker.getLong('after_balance')) &&
          inventoryRows() === String(marker.getString('after_inventory')) && !LDShop.hasPending(p));

        notes.boundary = '本次仅核隔离普通测试UUID的实际晋升事务经正常停服后在新Java进程读回；无自然战斗、自然资格、真实客户端、异常断电或长期体验结论。';
      } catch (err) {
        error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
        notes.stack = String(err && err.stack ? err.stack : err);
      } finally {
        try {
          if (p && Menus.containerId(p) !== 0) p.doCloseContainer();
        } catch (err) { notes.closeError = String(err); }
        try {
          if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        } catch (err) { notes.playerCleanupError = String(err); }
        try {
          var cleanup = LDTest.cleanup(server);
          checks['清理完成'] = cleanup.length === 0;
          if (cleanup.length) notes.cleanup = cleanup;
        } catch (err) {
          checks['清理完成'] = false;
          notes.cleanupError = String(err);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      return 1;
    }))));
