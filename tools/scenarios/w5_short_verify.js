// PHASES: setup,wait:30,claim,wait:15,finish
// W5 确定性短测：区域几何、现有旅行服务、FTB 传送钩子和首区营地；不模拟自然战斗。
var W5Verify = {checks:{}, notes:{}, errors:[]};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(src => src.hasPermission(2)).executes(ctx => {
      var state = W5Verify, server = ctx.source.server, error = '';
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
      function ok(key,value,note) { state.checks[key] = !!value; if (note !== undefined) state.notes[key] = note; }
      function world(id) { var out = null; server.getAllLevels().forEach(lv => { if (String(lv.dimension) === id) out = lv; }); return out; }
      try {
        var hunt = world('liandong:hunting'), hub = world('liandong:hub'), resource = world('liandong:resource');
        if (!hunt || !hub || !resource) throw Error('维度缺失');
        if (phase === 'setup') {
          var P = Java.loadClass('net.minecraft.core.BlockPos');
          var samples = [[-800,0,'hunting_1'],[800,0,'hunting_2'],[0,-1800,'hunting_3'],[0,1800,'hunting_4'],
            [2400,0,'hunting_5'],[-2400,0,'hunting_6'],[0,-3400,'hunting_7'],
            [-1600,-1001,'hunting_3'],[1600,1001,'hunting_4'],[1601,-2600,'hunting_5'],[-1601,2600,'hunting_6']];
          var rows = samples.map(v => { var a = XHHunting.area(hunt,new P(v[0],64,v[1])); return {expected:v[2],actual:a ? a.id : null}; });
          ok('七区与角落连续坐标',rows.every(v => v.expected === v.actual),rows);
          var s = LDServices.cfg.services;
          ok('七个服务落点及价格',Object.keys(XHHunting.cfg.regions).every(id => {
            var r = XHHunting.cfg.regions[id], v = s[id]; return v && v.destination.x === r.landing.x && v.destination.z === r.landing.z && v.stage === r.stage;
          }) && s.hunting_7.base === 300 && s.hunting_7.stage === 7);
          ok('七区候选池已接线',Object.keys(XHHunting.cfg.regions).length === 7 && Object.keys(XHHunting.cfg.regions).every(id =>
            XHHunting.cfg.regions[id].sectors && XHHunting.cfg.regions[id].sectors.length > 0));
          ok('主城与猎场禁床',!hub.dimensionType().bedWorks() && !hunt.dimensionType().bedWorks());
          ok('三十名主城NPC配置',LDHub.cfg.npcs.length === 30);
          ok('十二栋分级价格',LDHub.plots.length === 12 && LDHub.plots.filter(p => p.grade === '甲' && p.price === 500 && p.stage === 2).length === 3 &&
            LDHub.plots.filter(p => p.grade === '乙' && p.price === 200 && p.stage === 1).length === 3 &&
            LDHub.plots.filter(p => p.grade === '丙' && p.price === 50 && p.stage === 0).length === 6);
          var p = LDTest.player(server,'W5HookProbe');
          var Key = Java.loadClass('net.minecraft.resources.ResourceKey'), RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          var Registries = Java.loadClass('net.minecraft.core.registries.Registries'), Opt = Java.loadClass('java.util.Optional');
          var Destination = Java.loadClass('dev.ftb.mods.ftbessentials.api.TeleportDestination');
          var Event = Java.loadClass('dev.ftb.mods.ftbessentials.api.event.TeleportImmediateEvent');
          var UUID = Java.loadClass('java.util.UUID');
          var makeDest = function (dim) { return new Destination(Key.create(Registries.DIMENSION,RL.parse(dim)),new P(0,100,0),Opt.empty(),Opt.empty(),UUID.randomUUID()); };
          ok('FTB 禁止免票传入猎场',Event.TELEPORT.invoker().teleport(p,makeDest('liandong:hunting')).isFalse());
          ok('FTB 可传往生存世界',!Event.TELEPORT.invoker().teleport(p,makeDest('minecraft:overworld')).isFalse());
          XHHunting.ensureCamp(hunt,'hunting_1');
          LDHub.preparePlot(hub,LDHub.plotById('P8'));
        } else if (phase === 'claim') {
          // 带真实玩家连接与玩家存档的隔离夹具；钱币仅用于临时副本。
          var player = LDTest.online(server,{stayInWorld:true});
          state.player = player;
          player.getInventory().clearContent();
          LDHub.toHub(player);
          var id = 'P8', before = Number(LDShop.totalBalance(player)), rejected = false;
          try { LDHub.claimPlot(player,id); } catch (err) { rejected = true; }
          ok('钱不足不登记产权',rejected && !LDHub.plotOwner(server,id) && Number(LDShop.totalBalance(player)) === before);
          player.getInventory().add(Item.of('lightmanscurrency:coin_gold',1));
          state.funded = Number(LDShop.totalBalance(player));
          LDHub.claimPlot(player,id);
          var owner = LDHub.plotOwner(server,id);
          ok('购铺扣款并登记',!!owner && owner.uuid === String(player.uuid) && Number(LDShop.totalBalance(player)) === state.funded - 50);
          LDHub.preparePlot(hub,LDHub.plotById(id));
        } else if (phase === 'finish') {
          var y = XHHunting.ensureCamp(hunt,'hunting_1'), home = XHHunting.landing('hunting_1');
          ok('首区营地已就绪',y !== null,{x:home.x,y:y,z:home.z});
          if (y !== null) {
            var Pos = Java.loadClass('net.minecraft.core.BlockPos');
            ok('首区石碑与铁砧已落地',String(hunt.getBlockState(new Pos(home.x+2,y,home.z-2)).getBlock().getId()) === 'minecraft:lodestone' &&
              String(hunt.getBlockState(new Pos(home.x-2,y,home.z+2)).getBlock().getId()) === 'minecraft:anvil');
          }
          var player = state.player;
          try {
            var message = LDHub.releasePlot(player,'P8');
            ok('退铺返还实付七成',!LDHub.plotOwner(server,'P8') && Number(LDShop.totalBalance(player)) === state.funded - 15,message);
          } finally {
            var cleanup = LDTest.cleanup(server);
            if (cleanup.length) throw Error('玩家清理失败: ' + cleanup.join(';'));
          }
        }
      } catch (err) { error = String(err); state.errors.push(phase + ':' + error); }
      var out = {checks:state.checks,notes:state.notes,error:error};
      if (state.errors.length) out.notes['错误列表'] = state.errors;
      JsonIO.write('kubejs/exported/scenario.json',out);
      return 1;
    }))));
