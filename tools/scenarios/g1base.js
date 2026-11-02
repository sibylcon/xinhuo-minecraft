// PHASES: setup,wait:300,check
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      JsonIO.write('kubejs/exported/scenario.json', {checks: {'基线场景运行': true}, notes: {}, error: ''});
      return 1;
    }))));
