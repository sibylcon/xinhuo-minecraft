// PHASES: run,wait:6,check
// 只读探测 Rhino 可见的时钟，两次读取核对递增。
var LDT4aProbe = null;
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var s = ctx.source.server, l = s.overworld(), vals = {};
    function read(name, fn) { try { vals[name] = Number(fn()); } catch (err) { vals[name] = String(err); } }
    read('server_getTickCount', () => s.getTickCount());
    read('server_tickCount', () => s.tickCount);
    read('level_gameTime', () => l.gameTime);
    read('level_data_gameTime', () => l.getLevelData().getGameTime());
    read('level_dayTime', () => l.getDayTime());
    var checks = {};
    if (phase === 'run') LDT4aProbe = vals;
    else {
      Object.keys(vals).forEach(k => { checks[k + '_advances'] = typeof vals[k] === 'number' && isFinite(vals[k]) && vals[k] > LDT4aProbe[k]; });
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: {values: vals}, error: ''});
    return 1;
  }))));
