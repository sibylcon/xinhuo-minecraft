// PHASES: setup
// G1 第一轮：仅探测阶段 API；其余 a 项尚未实现，不视为通过。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      try {
        var p = LDTest.player(server, 'G1Probe');
        var id = 'liandong:ld_stage_1';
        var before = p.stages.has(id);
        var first = p.stages.add(id);
        var after = p.stages.has(id);
        var repeat = p.stages.add(id);
        checks['a1初始无阶段且授予后有'] = !before && after;
        checks['a1重复授予返回未变化'] = repeat === false;
        notes['a1返回值'] = {before: String(before), first: String(first), after: String(after), repeat: String(repeat)};
        try {
          var unknown = p.stages.add('liandong:ld_undefined');
          notes['a12未定义阶段'] = {result: String(unknown), has: String(p.stages.has('liandong:ld_undefined'))};
        } catch (err) { notes['a12未定义阶段异常'] = String(err); }
      } catch (err) { error = String(err); }
      finally { LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
