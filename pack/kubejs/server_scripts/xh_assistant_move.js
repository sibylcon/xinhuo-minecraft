// 助手搬迁不创建物品；需先在原设备空仓确认。
// 与本地兼容JAR同批接入；实际游戏运行仍须另验。
ServerEvents.commandRegistry(e=>{
  var Move=Java.loadClass('cn.xinhuo.region.WorkshopAssistantMove');
  e.register(e.commands.literal('assistant_move').executes(c=>Move.resume(c.source.getPlayerOrException())));
  e.register(e.commands.literal('assistant_move_cancel').executes(c=>Move.cancel(c.source.getPlayerOrException())));
  e.register(e.commands.literal('assistant_sites').executes(c=>Move.sites(c.source.getPlayerOrException())));
  var Int=Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType'), C=e.commands;
  e.register(C.literal('assistant_reconcile').then(C.argument('x',Int.integer(-30000000,30000000))
    .then(C.argument('y',Int.integer(-2048,2047)).then(C.argument('z',Int.integer(-30000000,30000000))
      .executes(c=>Move.reconcile(c.source.getPlayerOrException(),Int.getInteger(c,'x'),Int.getInteger(c,'y'),Int.getInteger(c,'z')))))));
});
