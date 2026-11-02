// PHASES: run
// K10：核 F12 的 max_stress 配置经 NeoForge 载入后真实生效。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var checks = {}, notes = {}, error = '';
    try {
      var value = Java.loadClass('com.mrh0.createaddition.config.CommonConfig').MAX_STRESS.get();
      notes['max_stress'] = String(value);
      checks['max_stress 载入为 4096'] = Number(value) === 4096;
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
