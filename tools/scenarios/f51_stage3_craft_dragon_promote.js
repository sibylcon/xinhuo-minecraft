// PHASES: run
// 读取 1005 龙收据；预置合成原料和晋升钱料，真实工作台取件生成研究，不改龙收据或等级阶位。
var F51CraftDragonPromotion = {checks: {}, notes: {}};
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51CraftDragonPromotion.checks;
      var notes = F51CraftDragonPromotion.notes, error = '', player = null, table = null, world = null;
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
        var actions = player.persistentData.getCompound('xh7_research_actions');
        requireCheck('research_initially_absent', !XHResearch.completed(player, research) &&
          !actions.getBoolean('legacy_chest') && !actions.getBoolean('legacy_bookshelf'));
        world = player.serverLevel();
        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var Dir = Java.loadClass('net.minecraft.core.Direction');
        var BlockHit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var x = Math.floor(Number(player.getX())), y = Math.floor(Number(player.getY()));
        var z = Math.floor(Number(player.getZ()));
        for (var offset = 1; offset <= 3 && !table; offset++) {
          if (String(world.getBlock(x + offset, y, z).id) === 'minecraft:air') table = new Pos(x + offset, y, z);
        }
        requireCheck('air_for_local_table', !!table);
        world.getBlock(table.getX(), table.getY(), table.getZ()).set('minecraft:crafting_table');
        var hit = new BlockHit(new Vec(table.getX() + 0.5, table.getY() + 1, table.getZ() + 0.5), Dir.UP, table, false);
        player.gameMode.useItemOn(player, world, player.getMainHandItem(), Hand.MAIN_HAND, hit);
        requireCheck('opened_real_crafting_table', Number(Menus.slotCount(player)) === 46);
        var craft = function (inputs, output) {
          inputs.forEach(function (id, i) { player.containerMenu.getSlot(i + 1).set(Item.of(id)); });
          requireCheck('recipe_' + output, String(Menus.slotItem(player, 0).id) === 'minecraft:' + output);
          Menus.click(player, 0, 0, Click.PICKUP);
          var taken = Menus.carried(player);
          requireCheck('picked_' + output, String(taken.id) === 'minecraft:' + output);
          player.getInventory().placeItemBackInInventory(taken);
          player.containerMenu.setCarried(Item.of('minecraft:air'));
        };
        var obs = 'minecraft:obsidian', eye = 'minecraft:ender_eye';
        craft([obs, obs, obs, obs, eye, obs, obs, obs, obs], 'ender_chest');
        actions = player.persistentData.getCompound('xh7_research_actions');
        requireCheck('one_craft_not_enough', actions.getBoolean('legacy_chest') &&
          !actions.getBoolean('legacy_bookshelf') && !XHResearch.completed(player, research));
        var planks = 'minecraft:oak_planks', book = 'minecraft:book';
        craft([planks, planks, planks, book, book, book, planks, planks, planks], 'bookshelf');
        actions = player.persistentData.getCompound('xh7_research_actions');
        var proof = player.persistentData.getCompound('ld_research').getCompound(research);
        notes.research = {id: research, chest: actions.getBoolean('legacy_chest'),
          bookshelf: actions.getBoolean('legacy_bookshelf'), receipt: String(proof.getString('receipt')),
          snbt: String(proof)};
        requireCheck('two_real_crafts_issue_research', notes.research.chest && notes.research.bookshelf &&
          notes.research.receipt === 'xh7:legacy_workshop/' + playerId && XHResearch.completed(player, research));
        player.doCloseContainer();
        world.getBlock(table.getX(), table.getY(), table.getZ()).set('minecraft:air');
        table = null;
        rule.items.forEach(function (row) { give(row.id, Number(row.count)); });
        var copper = Number(rule.coins) + 50;
        give('lightmanscurrency:coin_gold', Math.floor(copper / 100));
        if (copper % 100) give('lightmanscurrency:coin_copper', copper % 100);
        var itemsBefore = {};
        rule.items.forEach(function (row) { itemsBefore[row.id] = count(row.id); });
        notes.before = {stage: Number(LDLevel.stage(player)), level: Number(LDLevel.level(player)),
          balance: balance(), items: itemsBefore, pending: LDShop.hasPending(player)};
        requireCheck('crafted_research_and_real_dragon_ready', XHPromotion.progress(player).ready && !notes.before.pending);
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
        if (player && table && server.getPlayerList().getPlayers().contains(player)) player.doCloseContainer();
        if (table && world) world.getBlock(table.getX(), table.getY(), table.getZ()).set('minecraft:air');
        if (player && server.getPlayerList().getPlayers().contains(player)) server.getPlayerList().remove(player);
        notes.cleanup = LDTest.cleanup(server);
        checks.cleanup = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理: ' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
