// PHASES: setup
// G1 阶段归属探针；仅临时世界。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      try {
        var a = LDTest.online(server), b = LDTest.player(server, 'G1Second');
        var manager = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager();
        manager.playerLoggedIn(b, b.getGameProfile().getId(), 'G1Second');
        var team = manager.createPartyTeam(a, 'G1Probe', '', Java.loadClass('dev.ftb.mods.ftblibrary.icon.Color4I').WHITE);
        team.join(a, b.getGameProfile());
        var same = manager.arePlayersInSameTeam(a.getGameProfile().getId(), b.getGameProfile().getId());
        notes['同队'] = same;
        var personal = 'liandong:ld_stage_1', shared = 'liandong:ld_team_probe', global = 'liandong:ld_server_probe';
        notes['初始'] = {personalA: a.stages.has(personal), personalB: b.stages.has(personal), teamA: a.stages.has(shared), teamB: b.stages.has(shared), serverB: b.stages.has(global)};
        a.stages.add(personal);
        checks['a2同队个人阶段隔离'] = same && a.stages.has(personal) && !b.stages.has(personal);
        a.stages.add(shared);
        checks['a3同队阶段共享'] = same && a.stages.has(shared) && b.stages.has(shared);
        a.stages.add(global);
        checks['a4全服阶段共享'] = a.stages.has(global) && b.stages.has(global);
        notes['授予后'] = {personalA: a.stages.has(personal), personalB: b.stages.has(personal), teamA: a.stages.has(shared), teamB: b.stages.has(shared), serverA: a.stages.has(global), serverB: b.stages.has(global)};
        server.getCommands().performPrefixedCommand(ctx.source, 'stage explain scope test-mock-player liandong:ld_stage_1');
        server.getCommands().performPrefixedCommand(ctx.source, 'stage explain scope test-mock-player liandong:ld_team_probe');
      } catch (err) { error = String(err); }
      finally { LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
