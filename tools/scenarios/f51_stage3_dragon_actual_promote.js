// PHASES: run
// 读取 1005 隔离存档的真实龙收据；仅预置研究、晋升钱料，不改龙收据或玩家等级阶位。
var F51ActualDragonPromotion = {checks: {}, notes: {}};
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51ActualDragonPromotion.checks;
      var notes = F51ActualDragonPromotion.notes, error = '', player = null;
      var playerId = '60521ad6-2d8d-48b5-8d63-4fd125f79e6c';
      var dragonId = 'f62c9811-2859-4c28-bc8a-f5c218c35281';
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      function requireCheck(name, ok) { checks[name] = !!ok; if (!ok) throw Error(name); }
      function count(id) {
        var result = 0;
        for (var i = 0; i < 36; i++) {
          var stack = player.getInventory().getItem(i);
          if (!stack.isEmpty() && String(stack.id) === id) result += Number(stack.getCount());
        }
        return result;
      }
      function give(id, n) {
        var left = Number(n);
        while (left > 0) {
          var take = Math.min(64, left);
          if (!player.getInventory().add(Item.of(id, take))) throw Error('预置物品未进入背包: ' + id);
          left -= take;
        }
      }
      function receipt() {
        var tag = server.persistentData.getCompound('xh_stage9_dragon_trial_v1').getCompound(playerId);
        return {version: Number(tag.getInt('version')), rule: String(tag.getString('rule')),
          player: String(tag.getString('player')), dragon: tag.hasUUID('dragon') ? String(tag.getUUID('dragon')) : '',
          damage: Number(tag.getDouble('damage')), maxHealth: Number(tag.getDouble('max_health')),
          snbt: String(tag)};
      }
      function balance() { return Number(LDShop.balance(LDShop.snapshot(player))); }
      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        LDShop.load(server);
        var UUID = Java.loadClass('java.util.UUID');
        var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new Profile(UUID.fromString(playerId), 'DragonReceipt');
        player = LDTest.player(server, 'DragonReceipt', profile);
        server.getPlayerList().placeNewPlayer(connection, player, Cookie.createInitial(profile, false));
        var rule = LDLevel.cfg.civilization.promotions['9'];
        notes.initial = {uuid: String(player.uuid), stage: Number(LDLevel.stage(player)),
          level: Number(LDLevel.level(player)), dragon: receipt()};
        requireCheck('same_player_and_saved_stage', notes.initial.uuid === playerId && notes.initial.stage === 8 &&
          notes.initial.level >= Number(rule.level) && !player.isCreative() && !player.isSpectator());
        var d = notes.initial.dragon;
        requireCheck('real_saved_dragon_receipt', d.version === 1 && d.rule === 'xh_stage9:trial_dragon_melee_v1' &&
          d.player === playerId && d.dragon === dragonId && d.maxHealth === 200 &&
          Math.abs(d.damage - 223.9999918937683) < 0.000001);
        requireCheck('real_receipt_accepted_for_target9', XHTrial.progress(player, 9).completed);

        var research = rule.research_any[0];
        var root = player.persistentData.getCompound('ld_research'), proof = root.getCompound(research);
        proof.putBoolean('completed', true);
        proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putString('player', playerId);
        proof.putString('research', research);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
        proof.putString('receipt', 'xh7:f51_actual_dragon_preset_research');
        root.put(research, proof);
        player.persistentData.put('ld_research', root);
        rule.items.forEach(function (row) { give(row.id, Number(row.count)); });
        var copper = Number(rule.coins) + 50;
        give('lightmanscurrency:coin_gold', Math.floor(copper / 100));
        if (copper % 100) give('lightmanscurrency:coin_copper', copper % 100);
        var itemsBefore = {};
        rule.items.forEach(function (row) { itemsBefore[row.id] = count(row.id); });
        notes.before = {stage: Number(LDLevel.stage(player)), level: Number(LDLevel.level(player)),
          balance: balance(), items: itemsBefore, pending: LDShop.hasPending(player)};
        requireCheck('preset_conditions_ready', XHPromotion.progress(player).ready && !notes.before.pending);
        LDGui.open(player, 'promotion');
        requireCheck('real_promotion_button', String(Menus.slotItem(player, 29).id) === 'minecraft:lime_dye');
        Menus.click(player, 29, 0, Click.PICKUP);
        player.doCloseContainer();
        var itemsAfter = {};
        rule.items.forEach(function (row) { itemsAfter[row.id] = count(row.id); });
        var payment = player.persistentData.getCompound('ld_civilization_evidence').getCompound('9').getCompound('payment');
        notes.after = {stage: Number(LDLevel.stage(player)), level: Number(LDLevel.level(player)),
          balance: balance(), items: itemsAfter, pending: LDShop.hasPending(player),
          payment: {committed: payment.getBoolean('committed'), receipt: String(payment.getString('receipt')),
            coins: Number(payment.getLong('coins'))}, dragon: receipt()};
        requireCheck('promoted_to_target9', notes.after.stage === 9 && notes.after.level === notes.before.level);
        requireCheck('coins_deducted_once', notes.after.balance === notes.before.balance - Number(rule.coins));
        requireCheck('materials_deducted_once', rule.items.every(function (row) {
          return itemsAfter[row.id] === itemsBefore[row.id] - Number(row.count);
        }));
        requireCheck('payment_and_stage_evidence', notes.after.payment.committed &&
          notes.after.payment.receipt.length > 0 && notes.after.payment.coins === Number(rule.coins) &&
          LDLevel.validStageEvidence(player, 9) && !notes.after.pending);
        requireCheck('dragon_receipt_unchanged', notes.after.dragon.snbt === notes.initial.dragon.snbt &&
          XHTrial.progress(player, 9).completed);
        LDGui.open(player, 'promotion');
        Menus.click(player, 29, 0, Click.PICKUP);
        player.doCloseContainer();
        requireCheck('repeat_click_no_second_payment', Number(LDLevel.stage(player)) === 9 &&
          balance() === notes.after.balance && rule.items.every(function (row) { return count(row.id) === itemsAfter[row.id]; }));
      } catch (err) { error = String(err) + '\n' + String(err.stack || ''); }
      try {
        if (player && server.getPlayerList().getPlayers().contains(player)) server.getPlayerList().remove(player);
        notes.cleanup = LDTest.cleanup(server);
        checks.cleanup = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理: ' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
