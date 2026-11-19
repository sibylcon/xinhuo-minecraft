// PHASES: run
// F51 隔离机制：普通测试 UUID、真实菜单点击、真实晋升事务；产出供全新 JVM 读取的独立世界 marker。
// 等级、研究、试炼、钱料均为夹具准备，不证明自然资格或自然战斗。
var F51PromotionJvmCommit = {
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
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
      var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      var rule = LDLevel.cfg.civilization.promotions['1'];
      var materials = [
        {id:'minecraft:iron_ingot', before:17, after:1},
        {id:'minecraft:copper_ingot', before:18, after:2},
        {id:'create:andesite_alloy', before:10, after:2},
        {id:'ars_nouveau:source_gem', before:5, after:1}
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
      function close() {
        if (p && Menus.containerId(p) !== 0) p.doCloseContainer();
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
      function cite(proof, payment) {
        return {
          tx: String(p.persistentData.getString('liandong_shop_tx')),
          receipt: String(payment.getString('receipt')),
          committed: payment.getBoolean('committed'),
          proof: String(proof),
          payment: String(payment)
        };
      }

      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        var worldName = String(server.getWorldData().getLevelName());
        requireCheck('隔离世界未使用自然冻结档',
          worldName.indexOf('xh12-stage') < 0 && worldName.indexOf('f51-natural') < 0);
        requireCheck('现行首晋规则与夹具一致',
          Number(rule.coins) === 100 && rule.items.length === materials.length &&
          materials.every(function (row, index) {
            return String(rule.items[index].id) === row.id &&
              Number(rule.items[index].count) === row.before - row.after;
          }));
        requireCheck('首段marker不存在', !server.persistentData.contains(F51PromotionJvmCommit.marker));

        var carrier = LDTest.online(server, {stayInWorld:true, tickConnection:true});
        var conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var gp = new GP(UUID.fromString(F51PromotionJvmCommit.uuid), F51PromotionJvmCommit.name);
        p = LDTest.player(server, F51PromotionJvmCommit.name, gp);
        p.persistentData.putBoolean('ld_hub_seen', true);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));
        p.setGameMode(GameType.SURVIVAL);
        p.initInventoryMenu();
        p.persistentData.putBoolean('ld_hub_seen', true);
        requireCheck('真实服务端生存玩家',
          p instanceof SP && !(p instanceof FakePlayer) && String(p.uuid) === F51PromotionJvmCommit.uuid &&
          String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL' && server.getPlayerList().getPlayers().contains(p));

        close();
        p.getInventory().clearContent();
        materials.forEach(function (row, slot) {
          p.getInventory().setItem(slot, Item.of(row.id, row.before));
        });
        p.getInventory().setItem(7, Item.of('lightmanscurrency:coin_gold', 3));
        p.getInventory().setItem(8, Item.of('minecraft:bread', 13));

        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(Number(rule.level)));
        p.persistentData.putLong('ld_legacy_xp', 0);
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putInt('liandong_level_claimed', Number(rule.level));
        var awards = p.persistentData.getCompound('ld_level_awards');
        awards.putBoolean(LDLevel.cfg.growth.research_award, true);
        awards.putBoolean('liandong:stage0_workshop_craft', true);
        awards.putBoolean('liandong:stage0_hunting_explore', true);
        awards.putBoolean('liandong:stage0_hunting_trial', true);
        p.persistentData.put('ld_level_awards', awards);

        var civ = new NBT();
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', 0);
        civ.putInt('verified_max', 0);
        p.persistentData.put('ld_civilization', civ);
        p.persistentData.remove('ld_civilization_evidence');
        p.persistentData.remove('liandong_shop_tx');

        var researchId = String(rule.research_any[0]);
        var research = new NBT(), proof = new NBT();
        proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putBoolean('completed', true);
        proof.putString('player', F51PromotionJvmCommit.uuid);
        proof.putString('research', researchId);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
        proof.putString('receipt', 'xh7:promotion_jvm_fixture/' + F51PromotionJvmCommit.uuid);
        research.put(researchId, proof);
        p.persistentData.put('ld_research', research);

        var hunting = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json')));
        var ledger = server.persistentData.getCompound('xh7_trial_hunting_1_v1');
        var trial = new NBT(), kills = new NBT();
        for (var i = 0; i < Number(rule.trial_criteria.kills); i++) kills.putBoolean(String(UUID.randomUUID()), true);
        trial.put('kills', kills);
        trial.putBoolean('exploration', true);
        trial.putString('exploration_rule', String(hunting.exploration_rule));
        trial.putString('exploration_region', String(rule.trial_criteria.region));
        ledger.put(F51PromotionJvmCommit.uuid, trial);
        server.persistentData.put('xh7_trial_hunting_1_v1', ledger);

        LDLevel.refresh(p);
        var progress = XHPromotion.progress(p);
        requireCheck('预置资格经现行晋升规则就绪',
          Number(LDLevel.level(p)) >= Number(rule.level) && Number(LDLevel.stage(p)) === 0 &&
          XHResearch.completed(p, researchId) && XHTrial.completed(p, 1) && progress.ready && !LDShop.hasPending(p));
        requireCheck('维护模式明确关闭', XHMaintenance.isDisabled(XHMaintenance.token()));

        var quoteId = '', originalQuote = XHPromotion.quote;
        try {
          XHPromotion.quote = function (who) {
            var quote = originalQuote(who);
            if (String(who.uuid) === F51PromotionJvmCommit.uuid) quoteId = String(quote.id);
            return quote;
          };
          LDGui.open(p, 'promotion');
        } finally {
          XHPromotion.quote = originalQuote;
        }
        var confirm = Menus.slotItem(p, 29);
        requireCheck('晋升页槽29为确认按钮', String(confirm.id) === 'minecraft:lime_dye');
        requireCheck('真实晋升报价已签发', quoteId.length > 0);
        notes.confirm = {slot:29, id:String(confirm.id), name:String(confirm.getHoverName().getString())};

        // 快照必须落在真实菜单已打开、支付点击之前；首开补发的公会菜单属于合法交互，不计入晋升差额。
        var before = {
          level:Number(LDLevel.level(p)), xp:Number(LDLevel.xp(p)), stage:Number(LDLevel.stage(p)),
          balance:balance(), materials:materialCounts(), bread:countItem('minecraft:bread'),
          inventory:inventoryRows(), control:controlRows()
        };
        notes.before = before;
        notes.fixture = {
          uuid:F51PromotionJvmCommit.uuid,
          research:researchId,
          trial:XHTrial.progress(p, 1),
          rule:rule.id,
          boundary:'等级、研究、试炼账本、钱料与无关物品均为隔离夹具；不是自然研究、自然战斗或自然晋升。'
        };

        Menus.click(p, 29, 0, Click.PICKUP);
        close();

        var tx = String(p.persistentData.getString('liandong_shop_tx'));
        var evidence = p.persistentData.getCompound('ld_civilization_evidence').getCompound('1');
        var payment = evidence.getCompound('payment');
        var receipt = String(payment.getString('receipt'));
        var paidItems = payment.getCompound('items');
        var after = {
          level:Number(LDLevel.level(p)), xp:Number(LDLevel.xp(p)), stage:Number(LDLevel.stage(p)),
          verified:Number(p.persistentData.getCompound('ld_civilization').getInt('verified_max')),
          balance:balance(), materials:materialCounts(), bread:countItem('minecraft:bread'),
          inventory:inventoryRows(), control:controlRows(), pending:LDShop.hasPending(p)
        };
        notes.after = after;
        notes.citation = cite(evidence, payment);

        requireCheck('真实菜单点击完成晋升', after.stage === 1 && LDLevel.validStageEvidence(p, 1));
        requireCheck('四种材料和100铜精确扣除',
          after.balance === before.balance - Number(rule.coins) &&
          materials.every(function (row, index) { return after.materials[index] === row.after; }) &&
          paidItems.getInt('minecraft:iron_ingot') === 16 &&
          paidItems.getInt('minecraft:copper_ingot') === 16 &&
          paidItems.getInt('create:andesite_alloy') === 8 &&
          paidItems.getInt('ars_nouveau:source_gem') === 4);
        requireCheck('收据提交标记和实际事务号一致',
          tx.length > 0 && receipt === tx && payment.getBoolean('committed') && Number(payment.getLong('coins')) === 100 &&
          String(evidence.getString('rule')) === String(rule.id) && String(evidence.getString('research')) === researchId &&
          String(evidence.getString('trial')) === String(rule.trial));
        requireCheck('无关库存与主背包余量未变',
          after.bread === before.bread && after.control === before.control);
        requireCheck('晋升后无待恢复事务', !after.pending);

        var marker = new NBT();
        marker.putInt('version', 1);
        marker.putString('kind', 'f51:promotion_jvm_mech');
        marker.putString('player', F51PromotionJvmCommit.uuid);
        marker.putString('name', F51PromotionJvmCommit.name);
        marker.putString('rule', String(rule.id));
        marker.putString('research', researchId);
        marker.putString('tx', tx);
        marker.putString('receipt', receipt);
        marker.putString('quote', quoteId);
        marker.putInt('level', after.level);
        marker.putLong('xp', after.xp);
        marker.putInt('stage', after.stage);
        marker.putInt('verified_max', after.verified);
        marker.putLong('before_balance', before.balance);
        marker.putLong('after_balance', after.balance);
        marker.putString('before_materials', JSON.stringify(before.materials));
        marker.putString('after_materials', JSON.stringify(after.materials));
        marker.putString('before_inventory', before.inventory);
        marker.putString('after_inventory', after.inventory);
        marker.putString('before_control', before.control);
        marker.putString('after_control', after.control);
        server.persistentData.put(F51PromotionJvmCommit.marker, marker);
        server.overworld().getDataStorage().save();
        requireCheck('跨JVM验证marker已写入隔离世界',
          server.persistentData.contains(F51PromotionJvmCommit.marker) &&
          String(server.persistentData.getCompound(F51PromotionJvmCommit.marker).getString('tx')) === tx);
        notes.marker = String(server.persistentData.getCompound(F51PromotionJvmCommit.marker));
        notes.boundary = '本场景只证明隔离玩家经真实服务端菜单与现行事务提交后，同 UUID 的新 JVM 可核读；不证明自然试炼、自然资格、真实客户端、异常断电或长期体验。';
      } catch (err) {
        error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
        notes.stack = String(err && err.stack ? err.stack : err);
      } finally {
        try { close(); } catch (err) { notes.closeError = String(err); }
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
