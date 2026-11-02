// PHASES: setup,wait:5,check
// G1：原生 changeDimension 和无奖励阶段重复授予，临时世界。
var G1Transition = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks = {}, notes = {}, error = '';
      try {
        if (phase === 'setup') {
          var p = LDTest.online(server), id = 'liandong:ld_stage_1'; G1Transition.p = p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          checks['转换前无阶段'] = !p.stages.has(id);
          var level = null; server.getAllLevels().forEach(w => { if (String(w.dimension).indexOf('minecraft:the_nether') >= 0) level = w; });
          if (!level) throw '下界未找到';
          var DT = Java.loadClass('net.minecraft.world.level.portal.DimensionTransition');
          var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
          var transition = new DT(level, new Vec(0, 100, 0), new Vec(0, 0, 0), 0, 0, DT.DO_NOTHING);
          var result = p.changeDimension(transition);
          notes['转换返回'] = String(result);
        } else {
          var p2 = G1Transition.p, id2 = 'liandong:ld_stage_1';
          notes['等待后维度'] = String(p2.level.dimension);
          checks['原生转换未留在下界'] = String(p2.level.dimension).indexOf('minecraft:the_nether') < 0;
          var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
          var counts = {change: 0, actor: 0, bulk: 0};
          var Consumer = Java.loadClass('java.util.function.Consumer');
          var listeners = [];
          ['StageChangeEvent', 'StageActorChangeEvent', 'StagesBulkChangedEvent'].forEach((name, i) => {
            var cb = new Consumer({accept: function(ev) { counts[['change', 'actor', 'bulk'][i]]++; }});
            bus.addListener(Java.loadClass('net.neoforged.bus.api.EventPriority').NORMAL, Java.loadClass('com.enviouse.progressivestages.common.api.' + name), cb);
            listeners.push(cb);
          });
          var first = p2.stages.add(id2), repeats = [];
          var afterFirst = JSON.stringify(counts);
          for (var i = 0; i < 10; i++) repeats.push(p2.stages.add(id2));
          notes['授予返回'] = {first: String(first), repeats: repeats.map(String), firstEvents: afterFirst, finalEvents: JSON.stringify(counts)};
          checks['重复授予不增加阶段事件'] = afterFirst === JSON.stringify(counts);
          listeners.forEach(cb => bus.unregister(cb));
          checks['重复授予均无变化且阶段保留'] = first === true && repeats.every(x => x === false) && p2.stages.has(id2);
        }
      } catch (err) { error = String(err); }
      finally { if (phase !== 'setup' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
