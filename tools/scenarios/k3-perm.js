// PHASES: run
// K3 复核（Claude）：菜单命令来源权限。只解析不执行；比较服务器来源与玩家自身来源。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var o = LDTest.online(server), dispatcher = server.getCommands().getDispatcher();
      var menuSrc = LDGui.commandSource(o), own = o.createCommandSourceStack().withSuppressedOutput();
      notes['菜单来源hasPermission2'] = menuSrc.hasPermission(2);
      notes['玩家自身来源hasPermission2'] = own.hasPermission(2);
      var parse = function(c, src) {
        var r = dispatcher.parse(c, src);
        return r.getExceptions().isEmpty() && !r.getReader().canRead() && r.getContext().build(c).getCommand() !== null;
      };
      var exe = function(c, src) { var r = dispatcher.parse(c, src), x = r.getContext(); while (x.getChild() !== null) x = x.getChild(); return x.getCommand() !== null; };
      var teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager();
      var wrapped = LDGui.commands(o, 'test-mock-player'), rows = [];
      var bare = wrapped.map(c => String(c).replace(/^execute as \S+ at \S+ run /, ''));
      var party = c => /ftbteams party (invite|leave)/.test(c);
      bare.filter(c => !party(c)).forEach(c => rows.push({cmd: c, own: parse(c, own), menu: parse('execute as test-mock-player at test-mock-player run ' + c, menuSrc), exec: exe('execute as test-mock-player at test-mock-player run ' + c, menuSrc)}));
      teams.createPartyTeam(o, 'LDK3权限', '', Java.loadClass('dev.ftb.mods.ftblibrary.icon.Color4I').WHITE);
      bare.filter(party).forEach(c => rows.push({cmd: c, own: parse(c, own), menu: parse('execute as test-mock-player at test-mock-player run ' + c, menuSrc), exec: exe('execute as test-mock-player at test-mock-player run ' + c, menuSrc)}));
      notes['逐条'] = rows;
      notes['玩家自身来源能解析execute'] = parse('execute as test-mock-player run spawn', own);
      checks['23条已解析'] = rows.length === 23;
    } catch (err) { error = String(err); }
    finally { var left = LDTest.cleanup(server); if (left.length) notes['夹具清理'] = left; }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
