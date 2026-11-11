// PHASES: dump
// V7：导出「普通玩家（非 OP、权限等级 0）」在指令树里能用的全部命令。只读，不改任何东西。
// 做法：造一个非 OP 的 LDTest 玩家，递归遍历 dispatcher 根节点，对每个节点调 canUse(玩家来源)，
// 记路径、节点类型、能否直接执行；同时记被拦下的顶层命令，供对账「只有管理员能用」。
var V7 = {checks: {}, notes: {}, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var write = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: V7.checks, notes: V7.notes, error: V7.error}); };
    try {
      if (phase === 'dump') {
        var p = LDTest.player(server, 'v7_player');
        var src = p.createCommandSourceStack();
        V7.checks['玩家非OP（hasPermission(1) 为假）'] = !src.hasPermission(1);
        var root = server.getCommands().getDispatcher().getRoot();
        var usable = [], blocked = [], total = 0;
        var walk = function (node, path, depth) {
          var it = node.getChildren().iterator();
          while (it.hasNext()) {
            var c = it.next();
            var name = String(c.getName());
            var kind = String(c).indexOf('<literal') === 0 ? 'L' : 'A';
            var shown = kind === 'L' ? name : '<' + name + '>';
            var full = path ? path + ' ' + shown : shown;
            total++;
            var ok = Boolean(c.canUse(src));
            if (!ok) { if (depth === 0) blocked.push(name); continue; }
            usable.push({p: full, k: kind, run: c.getCommand() != null, redirect: c.getRedirect() != null});
            if (depth < 5) walk(c, full, depth + 1);
          }
        };
        walk(root, '', 0);
        V7.notes['节点总数'] = total;
        V7.notes['玩家可用节点数'] = usable.length;
        V7.notes['被拦下的顶层命令'] = blocked.sort().join(' ');
        // 顶层可用命令清单；每条给出能直接执行的叶子数，方便对账。
        var tops = {};
        usable.forEach(function (u) {
          var t = u.p.split(' ')[0];
          tops[t] = tops[t] || {n: 0, run: 0};
          tops[t].n++;
          if (u.run) tops[t].run++;
        });
        V7.notes['顶层可用命令'] = tops;
        V7.checks['ld-scenario 无可执行节点（参数节点要 OP）'] = !tops['ld-scenario'] || tops['ld-scenario'].run === 0;
        // scenario.py 只带回 scenario.json，完整树也放进 notes（一行一节点：路径｜可执行｜重定向）。
        V7.notes['可用节点'] = usable.map(function (u) { return u.p + (u.run ? ' ｜可执行' : '') + (u.redirect ? ' ｜重定向' : ''); }).join('\n');
        LDTest.cleanup(server);
      }
    } catch (err) { V7.error = String(err); }
    write();
    return 1;
  }))));
