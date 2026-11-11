// PHASES: load,wait:8,enter,wait:8,check
var H5 = {mock: null, fakes: []};
// LDTest.player 没有真连接：一旦传进别的维度就会被该维度 tick，模组发包时 Connection.channel 空指针崩服
// （h2-1103-2304）。这里登记下来，同一条命令结束前从所在维度移除，不让它活到下一 tick。
function fake(server, name, lv) { var p = LDTest.player(server, name, null, lv); H5.fakes.push(p); return p; }
function dropFakes() {
  var R = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason'), n = 0;
  H5.fakes.forEach(function (p) { try { p.serverLevel().removePlayerImmediately(p, R.DISCARDED); n++; } catch (err) {} });
  H5.fakes = [];
  return n;
}

function h5Level(server) {
  var found = null;
  server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') found = l; });
  return found;
}
function at(p, x, y, z) {
  return Math.abs(p.getX() - x) < 0.6 && Math.abs(p.getY() - y) < 0.6 && Math.abs(p.getZ() - z) < 0.6;
}
function telHas(LDHub, prefix) {
  return LDHub.telLog.some(function (line) { return String(line).indexOf(prefix) === 0; });
}
// 浮字缩放在实体 transformation.scale 里（F27）：读回真实实体 NBT，不给默认值兜底。
function labelScale(en) {
  var tag = en.saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))());
  var list = tag.getCompound('transformation').getList('scale', 5);
  return list.size() === 3 ? [list.getFloat(0), list.getFloat(1), list.getFloat(2)] : null;
}
function labelAlignment(en) {
  return String(en.saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()).getString('alignment'));
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    try {
      var hub = h5Level(server), ow = server.overworld(), warps = LDHub.cfg.warps;
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      if (phase === 'load') {
        // 方块同步读取不代表实体已异步加载；先让全部目标区块经过原生 tick。
        warps.forEach(w => server.runCommandSilent('execute in liandong:hub run forceload add '+w.x+' '+w.z));
        notes['预加载岛数']=warps.length;
      } else if (phase === 'enter') {
        checks['摆渡配置14岛'] = warps.length === 14;
        warps.forEach(function(w) {
          var pos = new BP(w.x, w.y - 1, w.z), feet = new BP(w.x,w.y,w.z), head = new BP(w.x,w.y+1,w.z);
          checks['落脚点_' + w.id] = !hub.getBlockState(pos).getCollisionShape(hub,pos).isEmpty() &&
            hub.getBlockState(feet).getCollisionShape(hub,feet).isEmpty() && hub.getBlockState(head).getCollisionShape(hub,head).isEmpty();
          notes['落脚方块_' + w.id] = [String(hub.getBlock(w.x,w.y-1,w.z).id),String(hub.getBlock(w.x,w.y,w.z).id),String(hub.getBlock(w.x,w.y+1,w.z).id)];
        });
        var m = LDTest.online(server), east = warps.filter(w => w.id === 'east')[0];
        m['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, 0.5, 200, 175.5, 0, 0);
        LDHub.warp(m,'east');
        checks['东岛传送读配置坐标'] = at(m,east.x+0.5,east.y,east.z+0.5);
        checks['摆渡遥测'] = LDHub.telLog.some(function(line) {
          var text = String(line);
          return text.indexOf('warp ') === 0 && text.slice(-5) === ' east';
        });
        m['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](ow, 10.5, 70, 20.5, 0, 0);
        var p = fake(server,'H5A',hub);
        checks['无效岛拒绝'] = String(LDHub.warp(p,'nope')).indexOf('没有这座岛') >= 0;
        var out = fake(server,'H5B',ow), x=out.getX(), y=out.getY(), z=out.getZ();
        checks['城外拒绝且不移动'] = String(LDHub.warp(out,'east')).indexOf('只有在主城') >= 0 && at(out,x,y,z) && String(out.serverLevel().dimension)==='minecraft:overworld';
        warps.forEach(w => server.runCommandSilent('execute in liandong:hub run forceload add '+w.x+' '+w.z));
        LDHub.ensureNpcs(server);
      } else if (phase === 'check') {
        LDHub.ensureNpcs(server);
        var ferries=0, labels=[], eastText='', ferryPositions=[], labelPositions=[];
        hub.getAllEntities().forEach(function(en) {
          if(en.getTags().contains('ld_hub_npc') && en.getTags().contains('ld_hub_page_hub_warp')) { ferries++; ferryPositions.push([String(en.name),en.getX(),en.getY(),en.getZ()]); }
          if(en.getTags().contains('ld_hub_label') && String(en.type)==='minecraft:text_display') { labels.push(en); labelPositions.push([en.getX(),en.getY(),en.getZ()]); }
        });
        var east = warps.filter(w => w.id === 'east')[0];
        labels.forEach(function(en) {
          if(at(en,east.x+0.5,east.y+4,east.z+0.5)) eastText=String(en.saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()).getString('text'));
        });
        checks['摆渡人14位'] = ferries>=14;
        checks['岛名浮字14块'] = labels.length===14;
        checks['东岛浮字内容'] = eastText.indexOf('东岛·商铺')>=0;
        var labelScales = labels.map(function (en) { return labelScale(en); });
        checks['岛名浮字缩放2.5'] = labels.length===14 && labelScales.every(function (s) {
          return !!s && Math.abs(s[0]-2.5)<0.001 && Math.abs(s[1]-2.5)<0.001 && Math.abs(s[2]-2.5)<0.001;
        });
        notes['浮字缩放'] = labelScales;
        notes['浮字对齐'] = labels.map(function (en) { return labelAlignment(en); });
        notes['摆渡人位置']=ferryPositions; notes['浮字位置']=labelPositions;
        notes['逐岛加载']=warps.map(w => ({id:w.id,loaded:hub.getChunkSource().hasChunk(w.x>>4,w.z>>4),marked:server.persistentData.getBoolean('ld_hub_label_'+w.id)}));
        notes['实体数量'] = {ferries:ferries,labels:labels.length}; notes['东岛文字']=eastText;
        var mock = LDTest.online(server);
        LDGui.open(mock,'hub_warp');
        checks['摆渡菜单打开不抛错'] = true;
        if(mock.containerMenu!==mock.inventoryMenu) mock.doCloseContainer();
      } else throw Error('未知阶段：'+phase);
    } catch(err) {error=String(err);console.error('[h5] '+phase+' '+err+' '+err.stack);}
    notes['移除假玩家']=dropFakes();
    if(phase==='check'||error) {
      LDHub.cfg.warps.forEach(w => server.runCommandSilent('execute in liandong:hub run forceload remove '+w.x+' '+w.z));
      notes['夹具清理']=LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
    return 1;
  }))));
