// PHASES: run
// X2：检查运行时配方替换与首领门的两份菜；本场景尚未运行。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      try {
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var manager = server.getRecipeManager();
        var pairs = [
          ['liandong:arcane_ingot', 'irons_spellbooks:arcane_ingot'],
          ['liandong:brew_epic_ink', 'irons_spellbooks:alchemist_cauldron/brew_epic_ink'],
          ['liandong:brew_legendary_ink', 'irons_spellbooks:alchemist_cauldron/brew_legendary_ink'],
          ['liandong:archmage_book_upgrade', 'ars_nouveau:archmage_book_upgrade'],
          ['liandong:cell_component_256k', 'ae2:network/cells/item_storage_components_cell_256k_part'],
          ['liandong:ignitium_template', 'cataclysm:ignitium_upgrade_smithing_template'],
          ['liandong:cursium_template', 'cataclysm:cursium_upgrade_smithing_template']
        ];
        pairs.forEach(function (pair) {
          checks['新配方/' + pair[0]] = manager.byKey(RL.parse(pair[0])).isPresent();
          checks['原配方已移除/' + pair[1]] = !manager.byKey(RL.parse(pair[1])).isPresent();
        });
        var foods = {
          boss_ignis: 'farmersdelight:steak_and_potatoes',
          boss_frostmaw: 'farmersdelight:pumpkin_soup',
          boss_maledictus: 'farmersdelight:baked_cod_stew',
          boss_remnant: 'farmersdelight:beef_stew',
          boss_monstrosity: 'farmersdelight:pasta_with_meatballs',
          boss_harbinger: 'farmersdelight:vegetable_soup'
        };
        Object.keys(foods).forEach(function (boss) {
          var found = manager.byKey(RL.parse('liandong:gateways/' + boss));
          checks['门配方已加载/' + boss] = found.isPresent();
          if (found.isPresent()) {
            var ingredients = found.get().value().getIngredients();
            checks['门配方两处菜品/' + boss] = ingredients.size() === 9 &&
              ingredients.get(6).test(Item.of(foods[boss])) && ingredients.get(8).test(Item.of(foods[boss]));
          }
        });
        notes['范围'] = '验证配方加载、原配方移除及首领门菜品；不验证游玩体验。';
      } catch (err) { error = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
