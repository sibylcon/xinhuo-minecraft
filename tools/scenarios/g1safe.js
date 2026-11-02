// PHASES: setup,wait:60,check
// G1 全服授权及旧物保留；只在临时世界操作。
var G1Safe = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks = {}, notes = {}, error = '';
      try {
        if (phase === 'setup') {
          var a = LDTest.online(server), b = LDTest.player(server, 'G1Other');
          G1Safe.a = a; G1Safe.b = b; G1Safe.startTick = server.getTickCount();
          var id = 'liandong:ld_server_probe';
          notes['a4初始'] = {a: a.stages.has(id), b: b.stages.has(id)};
          a.stages.add(id);
          checks['a4全服授权所有玩家可见'] = a.stages.has(id) && b.stages.has(id);
          a.getInventory().clearContent();
          a.getInventory().setItem(5, Item.of('ae2:controller'));
          a.getInventory().setItem(6, Item.of('minecraft:netherite_chestplate'));
          checks['a9预放物品成功'] = a.getInventory().getItem(5).getCount() === 1 && a.getInventory().getItem(6).getCount() === 1;
        } else {
          var p = G1Safe.a;
          var elapsed = server.getTickCount() - G1Safe.startTick;
          notes['a9经过tick'] = elapsed;
          checks['a9至少经过200tick'] = elapsed >= 200;
          var first = p.getInventory().getItem(5), second = p.getInventory().getItem(6);
          notes['a9等待后物品'] = {controller: String(first.id), controllerCount: first.getCount(), armor: String(second.id), armorCount: second.getCount()};
          checks['a9等待200tick后物品保留'] = String(first.id) === 'ae2:controller' && first.getCount() === 1 && String(second.id) === 'minecraft:netherite_chestplate' && second.getCount() === 1;
        }
      } catch (err) { error = String(err); }
      finally { if (phase !== 'setup' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
