// PHASES: setup
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var result = ctx.source.server.getCommands().performPrefixedCommand(ctx.source, 'progressivestages validate');
      JsonIO.write('kubejs/exported/scenario.json', {checks: {'已调用校验命令（结果见日志）': true}, notes: {'命令返回值': String(result)}, error: ''});
      return 1;
    }))));
