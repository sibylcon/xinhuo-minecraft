// PHASES: setup,wait:5,check
// G1 无阶段玩家跨维度探针；只在临时世界操作。
var G1Dim = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks = {}, notes = {}, error = '';
      try {
        if (phase === 'setup') {
          var p = LDTest.online(server); G1Dim.p = p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          notes['初始阶段'] = p.stages.has('liandong:ld_stage_1');
          checks['初始无阶段'] = !p.stages.has('liandong:ld_stage_1');
          notes['指令返回'] = server.runCommandSilent('execute in minecraft:the_nether run tp test-mock-player 0 100 0');
          notes['指令后维度'] = String(p.level.dimension);
        } else {
          var p2 = G1Dim.p;
          var dim = String(p2.level.dimension);
          notes['等待后维度'] = dim;
          checks['无阶段不留在下界'] = dim.indexOf('minecraft:the_nether') < 0;
        }
      } catch (err) { error = String(err); }
      finally { if (phase !== 'setup' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
