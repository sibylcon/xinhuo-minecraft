// PHASES: run
// K14：只读燃料注册表，验证本次发布覆盖已被模组解码加载。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var checks = {}, notes = {}, error = '';
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var key = RK.createRegistryKey(RL.parse('createdieselgenerators:fuel_type'));
      var reg = ctx.source.server.registryAccess().registryOrThrow(key);
      var expected = {diesel: {modular: [96,16384],huge: [256,49152]}, biodiesel: {modular: [96,12288],huge: [256,24576]}};
      for (var fuel in expected) {
        var value = reg.get(RL.parse('createdieselgenerators:' + fuel));
        if (!value) throw Error('燃料未加载：' + fuel);
        notes[fuel] = String(value);
        for (var size in expected[fuel]) {
          var props = size === 'modular' ? value.modular() : value.huge();
          checks[fuel + '.' + size + '.speed'] = Number(props.speed()) === expected[fuel][size][0];
          checks[fuel + '.' + size + '.strength'] = Number(props.strength()) === expected[fuel][size][1];
          checks[fuel + '.' + size + '.burn'] = Math.abs(Number(props.burn()) - 0.05) < 0.000001;
        }
        var original = JsonIO.read('kubejs/data/createdieselgenerators/createdieselgenerators/fuel_type/' + fuel + '.json');
        checks[fuel + '.normal不变'] = Number(value.normal().speed()) === Number(original.normal.speed) && Number(value.normal().strength()) === Number(original.normal.strength);
      }
    } catch (err) {error = String(err) + ' ' + (err.stack || '');}
    JsonIO.write('kubejs/exported/scenario.json', {checks:checks,notes:notes,error:error});
    return 1;
  }))));
