// PHASES: setup,wait:4,run,finish
// W8 跨 JVM 回读与实作：新 JVM 玩家上线触发 FieldWaterIrrigation.step()，核验真实扣水润土与工坊助手等级保留。
var W8Reload = {p:null, soilPos:null, tankPos:null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var FarmBlock = Java.loadClass('net.minecraft.world.level.block.FarmBlock');
      var FluidStack = Java.loadClass('net.neoforged.neoforge.fluids.FluidStack');
      var Fluids = Java.loadClass('net.minecraft.world.level.material.Fluids');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }

      try {
        var w = server.overworld();
        var tankPos = new Pos(285, 80, 280);
        var soilPos = new Pos(284, 78, 280);
        if (phase === 'setup') {
          w.setChunkForced(17, 17, true);
          w.getChunk(17, 17);
          var tank = w.getBlockEntity(tankPos);
          if (tank) tank.getTankInventory().setFluid(new FluidStack(Fluids.WATER, 1000));
          w.setBlockAndUpdate(soilPos.above(), Blocks.AIR.defaultBlockState());
          w.setBlockAndUpdate(soilPos, Blocks.FARMLAND.defaultBlockState().setValue(FarmBlock.MOISTURE, Java.loadClass('java.lang.Integer').valueOf(0)));

          var carrier = LDTest.online(server, {stayInWorld:true, tickConnection:true});
          var conn = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var profile = new GP(UUID.fromString('f0b0d3a1-7d8a-4b3e-9e21-3d4b2d6c3f01'), 'W8WaveB');
          var p = LDTest.player(server, 'W8WaveB', profile);
          p.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(profile, false));
          p.persistentData.putBoolean('ld_hub_seen', true);
          p.setGameMode(GameType.SURVIVAL);
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, 284.5, 80, 282.5, 0, 0);
          W8Reload.p = p; W8Reload.soilPos = soilPos; W8Reload.tankPos = tankPos;
          req('W8 跨 JVM 玩家与干耕地就绪', Number(w.getBlockState(soilPos).getValue(FarmBlock.MOISTURE)) === 0);
        } else if (phase === 'run') {
          var sites = Java.loadClass('cn.xinhuo.compat.FieldWaterIrrigation').siteCount();
          var assistant = w.getBlockEntity(new Pos(282, 80, 280));
          var tank = w.getBlockEntity(tankPos);
          var waterAfter = tank ? Number(tank.getTankInventory().getFluid().getAmount()) : -1;
          var soilState = w.getBlockState(soilPos);
          var moistureAfter = soilState.getBlock() === Blocks.FARMLAND ? Number(soilState.getValue(FarmBlock.MOISTURE)) : -1;
          notes.sites = Number(sites);
          notes.assistantLevel = assistant ? Number(assistant.assistantLevel()) : -1;
          notes.waterAfter = waterAfter;
          notes.moistureAfter = moistureAfter;
          req('W8 跨 JVM 灌溉登记已加载', Number(sites) >= 1);
          req('W8 跨 JVM 工坊助手仍在且等级保留', !!assistant && Number(assistant.assistantLevel()) === 2);
          req('W8 跨 JVM 灌溉水罐真实扣水并润湿干耕地', !!tank && waterAfter < 1000 && moistureAfter === 7);
        } else if (phase === 'finish') {
          notes.cleanup = LDTest.cleanup(server);
          req('W8 跨 JVM 场景清理完成', notes.cleanup.length === 0);
        }
      } catch (err) { error = String(err) + '\n' + String(err.stack || ''); }
      JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      return 1;
    }))));
