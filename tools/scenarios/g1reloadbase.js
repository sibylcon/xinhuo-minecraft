// PHASES: setup,wait:20,check
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
 .then(e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s=>s.hasPermission(2)).executes(ctx=>{
 var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
 if(phase==='setup') ctx.source.server.runCommandSilent('reload');
 JsonIO.write('kubejs/exported/scenario.json',{checks:{'重载对照场景运行':true},notes:{'范围':'重载是否完成及错误以日志为准'},error:''}); return 1;
 }))));
