// PHASES: setup,wait:15,check
// K28：附魔工业注魔器（神化附魔联动版）放下后跑 tick 不崩服（旧 2.4.2 配神化附魔 1.6.4 会 NoSuchMethodError）。
// 注魔器须架在工作盆上（InfuserBlock.canSurvive），周围摆书架，让它重算附魔台属性（崩溃点 InfuserBlockEntity.updateInfusionStats）。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
 .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
  var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
  var server = ctx.source.server;
  var lvl = server.overworld();
  var BP = Java.loadClass('net.minecraft.core.BlockPos');
  var x = 8, y = 200, z = 8;
  if (phase === 'setup') {
    // 只用代码放方块：runCommandSilent 发的 fill 会晚于后面代码执行，曾把注魔器抹成空气（k28-1109-1429）
    var err = '';
    try {
      lvl.setChunkForced(0, 0, true);
      lvl.getChunk(0, 0);
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var BR = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var blk = BR.BLOCK.get(RL.parse('create_enchantment_industry:infuser'));
      for (var i = 6; i <= 10; i++) for (var j = 6; j <= 10; j++) if (i === 6 || i === 10 || j === 6 || j === 10)
        for (var k = 200; k <= 201; k++) lvl.setBlock(new BP(i, k, j), BR.BLOCK.get(RL.parse('minecraft:bookshelf')).defaultBlockState(), 3);
      for (var a = 4; a <= 12; a++) for (var b = 4; b <= 12; b++) lvl.setBlock(new BP(a, 199, b), BR.BLOCK.get(RL.parse('minecraft:stone')).defaultBlockState(), 3);
      for (var c = 7; c <= 9; c++) for (var d = 7; d <= 9; d++) for (var h = 200; h <= 201; h++) lvl.setBlock(new BP(c, h, d), BR.BLOCK.get(RL.parse('minecraft:air')).defaultBlockState(), 3);
      lvl.setBlock(new BP(x, y - 1, z), BR.BLOCK.get(RL.parse('create:basin')).defaultBlockState(), 3);
      lvl.setBlock(new BP(x, y, z), blk.defaultBlockState(), 3);
    } catch (e2) { err = String(e2); }
    var st = String(lvl.getBlockState(new BP(x, y, z)));
    JsonIO.write('kubejs/exported/scenario.json', {checks: {'注魔器已放下': st.indexOf('infuser') >= 0}, notes: {'方块': st}, error: err});
    return 1;
  }
  var checks = {}, notes = {}, error = '';
  try {
    var pos = new BP(x, y, z);
    var state = String(lvl.getBlockState(pos));
    var be = lvl.getBlockEntity(pos);
    notes['方块'] = state;
    notes['方块实体'] = be ? String(be) : 'null';
    notes['下方'] = String(lvl.getBlockState(new BP(x, y - 1, z)));
    notes['书架'] = String(lvl.getBlockState(new BP(6, 200, 6)));
    notes['区块强制加载'] = String(lvl.getForcedChunks());
    checks['注魔器在原位'] = state.indexOf('create_enchantment_industry:infuser') >= 0;
    checks['是神化附魔联动版注魔器'] = !!be && String(be).indexOf('apothic_enchanting') >= 0;
    checks['跑过 15 秒 服务器仍在'] = server.isRunning();
  } catch (err) { error = String(err); }
  JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
  return 1;
}))));
