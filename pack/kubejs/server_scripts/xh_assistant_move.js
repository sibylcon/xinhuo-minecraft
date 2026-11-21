// W8：六步 /assistant_move 与 /assistant_move_cancel 已废止，改为空手或持扳手潜行右键空炉直接打包回收。
ServerEvents.commandRegistry(e=>{
  var Move=Java.loadClass('cn.xinhuo.region.WorkshopAssistantMove');
  e.register(e.commands.literal('assistant_sites').executes(c=>Move.sites(c.source.getPlayerOrException())));
  var Int=Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType'), C=e.commands;
  e.register(C.literal('assistant_reconcile').then(C.argument('x',Int.integer(-30000000,30000000))
    .then(C.argument('y',Int.integer(-2048,2047)).then(C.argument('z',Int.integer(-30000000,30000000))
      .executes(c=>Move.reconcile(c.source.getPlayerOrException(),Int.getInteger(c,'x'),Int.getInteger(c,'y'),Int.getInteger(c,'z')))))));
});
