// PHASES: run
// W4 隔离机制：仅当首段 marker 存在时，真实 placeNewPlayer 载入同 UUID，并只读核晋升事务跨 JVM 读回。
var W4PromotionJvmReload = {
  uuid: 'b141341c-c37f-412a-b7c2-42002c7af4ad',
  name: 'W4PromotionMech',
  marker: 'w4_promotion_jvm_mech_v1'
};

ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server;
      var checks = {}, notes = {}, error = '', player = null;
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
      var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var levelCfg = LDLevel.cfg;
      var rule = levelCfg.civilization.promotions['1'];
      var baseMaterials = rule.items;
      var mechanicalResearch = String(rule.research_any[0]);
      var mechanicalBranch = rule.items_by_research[mechanicalResearch];
      var materialIds = baseMaterials.map(row => String(row.id)).concat(mechanicalBranch.map(row => String(row.id)));
      var coinIds = [
        'lightmanscurrency:coin_copper',
        'lightmanscurrency:coin_iron',
        'lightmanscurrency:coin_gold',
        'lightmanscurrency:coin_emerald',
        'lightmanscurrency:coin_diamond',
        'lightmanscurrency:coin_netherite'
      ];
      var giftIds = ['kubejs:enhancement_attack_1', 'kubejs:enhancement_defense_1'];

      function requireCheck(name, value) {
        checks[name] = !!value;
        if (!checks[name]) throw Error(name);
      }
      function countItem(target, id) {
        var total = 0;
        LDShop.snapshot(target).forEach(stack => {
          if (String(stack.id) === id) total += Number(stack.getCount());
        });
        return total;
      }
      function itemCounts(target, ids) {
        return ids.map(id => countItem(target, id));
      }
      function balance(target) {
        return Number(LDShop.balance(LDShop.snapshot(target)));
      }
      function inventoryRows(target) {
        var rows = [];
        LDShop.snapshot(target).forEach((stack, slot) => {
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
      function controlRows(target) {
        var excluded = materialIds.concat(coinIds).concat(giftIds).concat(['minecraft:bread']);
        var rows = [];
        LDShop.snapshot(target).forEach((stack, slot) => {
          if (stack.isEmpty() || excluded.indexOf(String(stack.id)) >= 0) return;
          rows.push({slot: slot, id: String(stack.id), count: Number(stack.getCount()), stack: String(stack.save(server.registryAccess()))});
        });
        return JSON.stringify(rows);
      }
      function attrAmount(target, attr, modifierId) {
        try {
          var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          var Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
          var holder = Registries.ATTRIBUTE.getHolder(RL.parse(attr));
          if (!holder.isPresent()) return null;
          var instance = target.getAttribute(holder.get());
          if (!instance) return null;
          var modifier = instance.getModifier(RL.parse(modifierId));
          var value = modifier ? Number(modifier.amount) : null;
          return value !== null && isFinite(value) ? value : null;
        } catch (err) {
          notes['属性读取异常'] = String(err);
          return null;
        }
      }

      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        requireCheck('首段marker存在', server.persistentData.contains(W4PromotionJvmReload.marker));
        var marker = server.persistentData.getCompound(W4PromotionJvmReload.marker);
        requireCheck('marker版本类型与UUID匹配',
          marker.getInt('version') === 1 && String(marker.getString('kind')) === 'w4:promotion_jvm_mech' &&
          String(marker.getString('player')) === W4PromotionJvmReload.uuid);

        LDShop.load(server);
        var ledger = LDShop.getLedger();
        var pendingBefore = !!(ledger && ledger.pending && ledger.pending[W4PromotionJvmReload.uuid]);
        requireCheck('登录前无待恢复事务', !pendingBefore);
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new GP(UUID.fromString(W4PromotionJvmReload.uuid), W4PromotionJvmReload.name);
        player = LDTest.player(server, W4PromotionJvmReload.name, profile);
        server.getPlayerList().placeNewPlayer(connection, player, Cookie.createInitial(profile, false));
        requireCheck('同UUID真实服务端生存玩家载入',
          player instanceof SP && !(player instanceof FakePlayer) && String(player.uuid) === W4PromotionJvmReload.uuid &&
          String(player.gameMode.getGameModeForPlayer()) === 'SURVIVAL' &&
          server.getPlayerList().getPlayers().contains(player));

        var progress = XHTrial.progress(player, 1);
        var nextPromotion = XHPromotion.progress(player);
        var evidence = player.persistentData.getCompound('ld_civilization_evidence').getCompound('1');
        var payment = evidence.getCompound('payment');
        var paidItems = payment.getCompound('items');
        var tx = String(player.persistentData.getString('liandong_shop_tx'));
        var receipt = String(payment.getString('receipt'));
        var actual = {
          level: Number(LDLevel.level(player)),
          xp: Number(LDLevel.xp(player)),
          stage: Number(LDLevel.stage(player)),
          verified: Number(player.persistentData.getCompound('ld_civilization').getInt('verified_max')),
          balance: balance(player),
          materials: itemCounts(player, materialIds),
          bread: countItem(player, 'minecraft:bread'),
          gifts: itemCounts(player, giftIds),
          inventory: inventoryRows(player),
          control: controlRows(player),
          pending: LDShop.hasPending(player),
          research: mechanicalResearch,
          researchOk: XHResearch.completed(player, mechanicalResearch),
          trial: progress,
          tx: tx,
          receipt: receipt,
          skillEffective: Number(LDSkills.info(player, 'enchanting').effective),
          skillAttr: attrAmount(player, 'apothic_attributes:experience_gained', 'liandong:skill_enchanting_l0')
        };
        notes.afterLogin = {
          level: actual.level, xp: actual.xp, stage: actual.stage, verified: actual.verified,
          balance: actual.balance, materials: actual.materials, bread: actual.bread, gifts: actual.gifts,
          pending: actual.pending, research: actual.research, researchOk: actual.researchOk,
          trial: actual.trial, tx: actual.tx, receipt: actual.receipt,
          skillEffective: actual.skillEffective, skillAttr: actual.skillAttr,
          nextPromotion: {target: nextPromotion.target, rule: nextPromotion.rule && nextPromotion.rule.id, available: nextPromotion.available}
        };

        requireCheck('阶段与有效凭证跨JVM保留',
          actual.stage === 1 && actual.verified === Number(marker.getInt('verified_max')) &&
          LDLevel.validStageEvidence(player, 1));
        requireCheck('等级研究试炼跨JVM保留',
          actual.level === Number(marker.getInt('level')) && actual.xp === Number(marker.getLong('xp')) &&
          actual.researchOk && XHTrial.completed(player, 1) &&
          actual.trial.kills === 5 && actual.trial.exploration && actual.trial.completed);
        requireCheck('收据交易号跨JVM一致',
          actual.tx === String(marker.getString('tx')) && actual.receipt === String(marker.getString('receipt')) &&
          actual.tx === actual.receipt && payment.getBoolean('committed') &&
          String(evidence.getString('player')) === W4PromotionJvmReload.uuid &&
          String(evidence.getString('rule')) === String(rule.id) &&
          String(evidence.getString('research')) === mechanicalResearch &&
          String(evidence.getString('trial')) === String(rule.trial) &&
          Number(payment.getLong('coins')) === 80 &&
          paidItems.getInt('minecraft:iron_ingot') === 12 &&
          paidItems.getInt('minecraft:copper_ingot') === 12 &&
          paidItems.getInt('create:andesite_alloy') === 8 &&
          paidItems.getInt('create:shaft') === 8);
        requireCheck('资产材料礼物与无关物品跨JVM一致',
          actual.balance === Number(marker.getLong('after_balance')) &&
          JSON.stringify(actual.materials) === String(marker.getString('after_materials')) &&
          actual.bread === Number(marker.getInt('bread_after')) &&
          actual.gifts[0] === Number(marker.getInt('gift_attack')) &&
          actual.gifts[1] === Number(marker.getInt('gift_defense')) &&
          actual.inventory === String(marker.getString('after_inventory')) &&
          actual.control === String(marker.getString('after_control')));
        requireCheck('登录前后均无待恢复事务', !pendingBefore && !actual.pending);
        requireCheck('技能上限释放跨JVM保留',
          actual.skillEffective === Number(marker.getInt('skill_after')) &&
          (String(marker.getString('attr_after')) === 'null' || actual.skillAttr === null ||
            Number(actual.skillAttr) === Number(marker.getString('attr_after'))));
        requireCheck('晋升后下一阶为三阶双研究',
          nextPromotion.available && nextPromotion.target === 2 &&
          String(nextPromotion.rule.id) === 'xh14:promotion_3_v2');

        var beforeMaterials = JSON.parse(String(marker.getString('before_materials')));
        var afterMaterials = JSON.parse(String(marker.getString('after_materials')));
        requireCheck('marker首晋扣费差额可核对',
          Number(marker.getLong('before_balance')) - Number(marker.getLong('after_balance')) === 30 &&
          materialIds.every((id, index) => beforeMaterials[index] - afterMaterials[index] ===
            (index < baseMaterials.length ? Number(baseMaterials[index].count) : Number(mechanicalBranch[index - baseMaterials.length].count))));

        var replayRejected = false;
        try {
          LDShop.transact(server, player, 'promotion', String(marker.getString('quote')));
        } catch (err) {
          replayRejected = true;
        }
        requireCheck('跨JVM旧报价重放被拒且不再扣费',
          replayRejected && Number(LDLevel.stage(player)) === 1 &&
          Number(LDShop.balance(LDShop.snapshot(player))) === Number(marker.getLong('after_balance')) &&
          inventoryRows(player) === String(marker.getString('after_inventory')) && !LDShop.hasPending(player));

        notes.boundary = '本次仅核隔离普通测试UUID的实际晋升事务经正常停服后在新Java进程读回；无自然战斗、自然资格、真实客户端、异常断电或长期体验结论。';
      } catch (err) {
        error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
        notes.stack = String(err && err.stack ? err.stack : err);
      } finally {
        try {
          if (player && Menus.containerId(player) !== 0) player.doCloseContainer();
        } catch (err) {
          notes.closeError = String(err);
        }
        try {
          if (player && server.getPlayerList().getPlayers().contains(player)) server.getPlayerList().remove(player);
        } catch (err) {
          notes.playerCleanupError = String(err);
        }
        try {
          var cleanup = LDTest.cleanup(server);
          checks['清理完成'] = cleanup.length === 0;
          if (cleanup.length) notes.cleanup = cleanup;
        } catch (err) {
          checks['清理完成'] = false;
          notes.cleanupError = String(err);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
