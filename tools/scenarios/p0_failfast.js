// PHASES: setup,wait:60,finish
// STATUS_PROTOCOL: 1
// P0预期失败探针，只写本轮证据文件，不创建玩家或改游戏资格。
var P0FailureProbe = {active:false,sequence:0};
ServerEvents.tick(event => {
  var s=P0FailureProbe;
  if (!s.active || Number(event.server.getTickCount())<s.startTick+5) return;
  s.active=false;
  var window={startEpochMs:s.startEpoch,endEpochMs:Date.now(),
    durationSeconds:(Date.now()-s.startEpoch)/1000,requestedSeconds:60,completed:false,
    startTick:s.startTick,lastCompleteTick:Number(event.server.getTickCount()),pendingPreTick:null};
  var cause={message:'P0预期异步故障',tick:Number(event.server.getTickCount())};
  JsonIO.write('kubejs/exported/scenario-failure.json',{
    version:1,run_id:LDScenarioRun.id,failure:cause,measurement_window:window,
    cleanup:{attempted:true,errors:[]},meaning:'协议短探针，完整QA负载另验'});
  JsonIO.write('kubejs/exported/scenario-status.json',{
    version:1,run_id:LDScenarioRun.id,sequence:++s.sequence,state:'failed',
    failure:cause,measurement_window:window});
});
ServerEvents.commandRegistry(event => event.register(
  event.commands.literal('ld-scenario').then(
    event.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
      .requires(src => src.hasPermission(2)).executes(ctx => {
        var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
        if (phase==='setup') {
          var s=P0FailureProbe;
          s.startTick=Number(ctx.source.server.getTickCount());
          s.startEpoch=Date.now();
          s.active=true;
          JsonIO.write('kubejs/exported/scenario-status.json',{
            version:1,run_id:LDScenarioRun.id,sequence:++s.sequence,state:'running',failure:null});
          JsonIO.write('kubejs/exported/scenario.json',{
            checks:{'短故障已布置':true},notes:{startTick:s.startTick,startEpoch:s.startEpoch},error:''});
        } else {
          JsonIO.write('kubejs/exported/scenario.json',{
            checks:{'失败后finish应被跳过':false},error:'runner未及时停止'});
        }
        return 1;
      })
  )
));
