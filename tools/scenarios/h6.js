// PHASES: load,wait:8,enter,wait:8,check,wait:8,verify
// H6 分房开铺：12 栋楼的地块与位图、房管页领楼、一人一栋、门牌浮字、楼内保护（放/拆/开箱/莱特曼）、
// 退房前拆干净、回铺子、摆渡页逛铺子、[ldtel] hub plot_* 遥测。
// 运行：python3 tools/scripts/scenario.py h6 --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1
// 跨阶段的东西：mock（有完整连接，跨维度传送只用它）、房主的固定 UUID（无连接假玩家每阶段重建，靠 UUID 认人）、
// 门牌浮字与 kill 都要等下一 tick 才在实体表里生效，所以「领楼/退房」和「门牌在不在」分成不同阶段。
var H6 = {mock: null, fakes: [], uuidA: 'd1e6a000-0000-4000-8000-000000000001'};
// LDTest.player 没有真连接：一旦传进别的维度就会被该维度 tick，模组发包时 Connection.channel 空指针崩服
// （h2-1103-2304）。这里登记下来，同一条命令结束前从所在维度移除，不让它活到下一 tick。
function fake(server, name, lv, uuid) {
  var GP = Java.loadClass('com.mojang.authlib.GameProfile'), UUID = Java.loadClass('java.util.UUID');
  var profile = uuid ? new GP(UUID.fromString(uuid), name) : null;
  var p = LDTest.player(server, name, profile, lv);
  H6.fakes.push(p);
  return p;
}
function owner(server, lv) { return fake(server, 'LDH6A', lv, H6.uuidA); }
function dropFakes() {
  var R = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason'), n = 0;
  H6.fakes.forEach(function (p) { try { p.serverLevel().removePlayerImmediately(p, R.DISCARDED); n++; } catch (err) {} });
  H6.fakes = [];
  return n;
}
function h6Level(server) {
  var found = null;
  server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') found = l; });
  return found;
}
function at(p, x, y, z) {
  return Math.abs(p.getX() - x) < 0.6 && Math.abs(p.getY() - y) < 0.6 && Math.abs(p.getZ() - z) < 0.6;
}
function telHas(prefix) {
  return LDHub.telLog.some(function (line) { return String(line).indexOf(prefix) === 0; });
}
function telCount(prefix) {
  return LDHub.telLog.filter(function (line) { return String(line).indexOf(prefix) === 0; }).length;
}
function bid(lv, x, y, z) { return String(lv.getBlock(x, y, z).id); }
function bp(x, y, z) { return new (Java.loadClass('net.minecraft.core.BlockPos'))(x, y, z); }
// 摆放方块：照 h2.js 的写法走原生 gameMode，事件链才算数（站两格开外，朝上摆在脚下那块实心方块上）。
function placeAt(pl, lv, x, y, z, item) {
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
  var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Dir = Java.loadClass('net.minecraft.core.Direction');
  pl.setPos(x + 2.5, y, z + 0.5);
  pl.setItemInHand(Hand.MAIN_HAND, Item.of(item));
  var hit = new BHR(new Vec(x + 0.5, y, z + 0.5), Dir.UP, bp(x, y - 1, z), false);
  pl.gameMode.useItemOn(pl, lv, pl.getMainHandItem(), Hand.MAIN_HAND, hit);
}
function openPage(pl, page) {
  if (pl.containerMenu !== pl.inventoryMenu) pl.doCloseContainer();
  LDGui.open(pl, page);
  return pl.containerMenu.data;
}
function slotName(data, x, y) { return String(data.getSlot(x, y).getItem().getHoverName().getString()); }
function labelTextOf(en) {
  return String(en.saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()).getString('text'));
}
function labelOf(hub, plotId) {
  var out = null;
  hub.getAllEntities().forEach(function (en) {
    if (!out && en.getTags().contains('ld_hub_plot_label_' + plotId)) out = en;
  });
  return out;
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    try {
      var hub = h6Level(server), ow = server.overworld(), plots = LDHub.plots;
      if (phase === 'load') {
        // 站位、楼内方块、门牌所在的区块都要经原生 tick 加载；不预加载的话下一阶段读不到实体与方块。
        plots.forEach(function (plot) {
          var s = plot.stand;
          server.runCommandSilent('execute in liandong:hub run forceload add ' + s[0] + ' ' + s[2]);
        });
        server.runCommandSilent('execute in liandong:hub run forceload add 5 3');
        notes['预加载楼数'] = plots.length;
      } else if (phase === 'enter') {
        LDHub.cfg.npcs.forEach(function (n) {
          server.runCommandSilent('execute in liandong:hub run forceload add ' + n.x + ' ' + n.z);
        });
        LDHub.ensureNpcs(server);
        // 1 地块表与位图：12 栋、落脚点站得住、位图与当前原建筑一致
        checks['地块12栋'] = plots.length === 12;
        var standBad = [], total = 0, dirty = [];
        plots.forEach(function (plot) {
          var s = plot.stand, b = plot.box;
          var below = bid(hub, s[0], s[1] - 1, s[2]), feet = bid(hub, s[0], s[1], s[2]), head = bid(hub, s[0], s[1] + 1, s[2]);
          if (below === 'minecraft:air' || feet !== 'minecraft:air' || head !== 'minecraft:air') standBad.push(plot.id + ':' + below + '/' + feet + '/' + head);
          for (var y = b[1]; y <= b[4]; y++) for (var z = b[2]; z <= b[5]; z++) for (var x = b[0]; x <= b[3]; x++) {
            if (LDHub.isOriginal(plot, x, y, z)) total++;
          }
          var left = LDHub.leftover(hub, plot);
          if (left) dirty.push(plot.id + ':' + left);
        });
        checks['12栋落脚点站得住'] = standBad.length === 0;
        notes['落脚点问题'] = standBad;
        var expectedMasks = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub_plot_mask.json'))).plots;
        var expectedTotal = Object.keys(expectedMasks).reduce(function (n, id) { return n + expectedMasks[id].count; }, 0);
        checks['位图原建筑格数匹配生成结果'] = total === expectedTotal;
        notes['位图原建筑格数'] = total;
        checks['位图与当前原建筑一致'] = dirty.length === 0;
        notes['位图差额'] = dirty;
        // 2 房管页（NPC 实体下一 tick 才进实体表，站位与右键放到 check 阶段）
        var pA = owner(server, hub), pB = fake(server, 'LDH6B', hub), pOut = fake(server, 'LDH6Out', ow);
        checks['房管已补位'] = telHas('npc_add 房管');
        var page = openPage(pA, 'hub_plot');
        var listed = 0;
        plots.forEach(function (plot, i) {
          if (slotName(page, 1 + i % 7, 1 + Math.floor(i / 7)).indexOf(plot.name) >= 0) listed++;
        });
        checks['房管页12格都是楼名'] = listed === 12;
        if (pA.containerMenu !== pA.inventoryMenu) pA.doCloseContainer();
        // 3 领楼：一人一栋、被占的领不了、城外领不了
        var mock = LDTest.online(server);
        H6.mock = mock;
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, 5.5, 100, 3.5, 0, 0);
        notes['领P8'] = String(LDHub.claimPlot(pA, 'P8'));
        notes['领P9'] = String(LDHub.claimPlot(pB, 'P9'));
        notes['领P10'] = String(LDHub.claimPlot(mock, 'P10'));
        var o8 = LDHub.plotOwner(server, 'P8');
        checks['三栋都领到且记进存档'] = !!o8 && o8.name === 'LDH6A' && o8.uuid === H6.uuidA &&
          LDHub.plotOwner(server, 'P9').name === 'LDH6B' && LDHub.plotOwner(server, 'P10').name === 'test-mock-player';
        checks['一人一栋'] = String(LDHub.claimPlot(pB, 'P11')).indexOf('每人只能领一栋') >= 0 && !LDHub.plotOwner(server, 'P11');
        var pC = fake(server, 'LDH6C', hub);
        checks['被占的楼领不了'] = String(LDHub.claimPlot(pC, 'P8')).indexOf('已经有人') >= 0;
        checks['城外领不了'] = String(LDHub.claimPlot(pOut, 'P11')).indexOf('只有在主城') >= 0;
        var minePage = openPage(pA, 'hub_plot'), cell = {};
        plots.forEach(function (plot, i) { cell[plot.id] = [1 + i % 7, 1 + Math.floor(i / 7)]; });
        checks['房管页标出我的楼'] = slotName(minePage, cell.P8[0], cell.P8[1]).indexOf('你的铺子') >= 0 &&
          slotName(minePage, cell.P9[0], cell.P9[1]).indexOf('已开张') >= 0;
        if (pA.containerMenu !== pA.inventoryMenu) pA.doCloseContainer();
      } else if (phase === 'check') {
        var mock = H6.mock, pA = owner(server, hub), pB = fake(server, 'LDH6B2', hub), pOut = fake(server, 'LDH6Out', ow);
        // 3b 房管：广场站位、右键开页
        var keeper = null;
        hub.getAllEntities().forEach(function (en) {
          if (!keeper && en.getTags().contains('ld_hub_page_hub_plot')) keeper = en;
        });
        checks['房管在广场站位'] = !!keeper && at(keeper, 5.5, 100, 3.5) &&
          String(keeper.getCustomName().getString()) === '房管';
        if (keeper) {
          LDHub.npcInteract(pA, keeper);
          checks['右键房管开页'] = pA.containerMenu !== pA.inventoryMenu && slotName(pA.containerMenu.data, 4, 0) === '房管 · 十二栋楼';
        }
        if (pA.containerMenu !== pA.inventoryMenu) pA.doCloseContainer();
        // 4 门牌浮字（上一阶段领楼时生成，隔了 8 秒才在实体表里）
        var l8 = labelOf(hub, 'P8'), l9 = labelOf(hub, 'P9');
        var p8 = LDHub.plotById('P8');
        checks['门牌浮字在楼上方'] = !!l8 && Math.abs(l8.getX() - (p8.stand[0] + 0.5)) < 0.1 &&
          Math.abs(l8.getY() - (p8.stand[1] + 3)) < 0.1 && Math.abs(l8.getZ() - (p8.stand[2] + 0.5)) < 0.1;
        checks['门牌写着房主名字'] = !!l8 && labelTextOf(l8).indexOf('LDH6A') >= 0 && labelTextOf(l8).indexOf('南街一号') >= 0;
        checks['每栋开张的楼各一块门牌'] = !!l8 && !!l9 && labelOf(hub, 'P10') !== null;
        notes['门牌文字'] = l8 ? labelTextOf(l8) : '';
        // 5 回铺子 / 逛铺子（跨维度传送要用有完整连接的 mock）
        mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](ow, 12.5, 70, 24.5, 0, 0);
        var pox = pOut.getX(), poy = pOut.getY(), poz = pOut.getZ();
        checks['没楼的人点我的铺子有指路'] = String(LDHub.plotBack(pOut)).indexOf('还没有铺子') >= 0 &&
          pOut.getX() === pox && pOut.getY() === poy && pOut.getZ() === poz;
        notes['回铺子提示'] = String(LDHub.plotBack(mock));
        checks['城外点我的铺子回楼里'] = String(mock.serverLevel().dimension) === 'liandong:hub' && at(mock, 41.5, 85, 138.5);
        checks['回铺子后能回野外'] = String(LDHub.fromHub(mock)) === '回到进城前的地方' &&
          String(mock.serverLevel().dimension) === 'minecraft:overworld' && at(mock, 12.5, 70, 24.5);
        checks['逛没开张的楼被拒'] = String(LDHub.plotVisit(mock, 'P11')).indexOf('还没开张') >= 0;
        notes['逛铺子提示'] = String(LDHub.plotVisit(mock, 'P9'));
        checks['点别人的铺子到楼里'] = String(mock.serverLevel().dimension) === 'liandong:hub' && at(mock, 29.5, 96, 138.5);
        // 6 楼内保护：房主能放能拆自己放的，原建筑拆不动，外人放/拆/开箱都不行
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Dir = Java.loadClass('net.minecraft.core.Direction');
        var SX = -21, SY = 85, SZ = 135;   // P8 落脚格与它头顶那格
        checks['落脚格起始是空气'] = bid(hub, SX, SY, SZ) === 'minecraft:air' && bid(hub, SX, SY + 1, SZ) === 'minecraft:air';
        placeAt(pA, hub, SX, SY, SZ, 'minecraft:dirt');
        checks['房主能在自己楼里放'] = bid(hub, SX, SY, SZ) === 'minecraft:dirt';
        checks['首次摆放遥测'] = telHas('plot_place LDH6A P8');
        placeAt(pB, hub, SX, SY + 1, SZ, 'minecraft:dirt');
        checks['外人放不了'] = bid(hub, SX, SY + 1, SZ) === 'minecraft:air' && telHas('protect LDH6B2 plot_place');
        pA.setPos(SX + 2.5, SY, SZ + 0.5);
        pA.gameMode.destroyBlock(bp(SX, SY - 1, SZ));
        checks['原建筑拆不动'] = bid(hub, SX, SY - 1, SZ) !== 'minecraft:air' && telHas('protect LDH6A plot_original');
        pB.setPos(SX + 2.5, SY, SZ + 0.5);
        pB.gameMode.destroyBlock(bp(SX, SY, SZ));
        checks['外人拆不了房主的方块'] = bid(hub, SX, SY, SZ) === 'minecraft:dirt' && telHas('protect LDH6B2 plot_break');
        pA.setPos(SX + 2.5, SY, SZ + 0.5);
        pA.gameMode.destroyBlock(bp(SX, SY, SZ));
        checks['房主能拆自己放的'] = bid(hub, SX, SY, SZ) === 'minecraft:air';
        // 7 箱子：房主能开，别人开不了；莱特曼的方块别人能用
        placeAt(pA, hub, SX, SY, SZ, 'minecraft:chest');
        checks['房主摆上箱子'] = bid(hub, SX, SY, SZ) === 'minecraft:chest';
        var chestBlock = hub.getBlock(SX, SY, SZ);
        checks['房主开箱放行'] = LDHub.onPlotUse({level: hub, player: pA, hand: 'MAIN_HAND', block: chestBlock}) === false;
        checks['外人开箱被拦'] = LDHub.onPlotUse({level: hub, player: pB, hand: 'MAIN_HAND', block: chestBlock}) === true &&
          telHas('protect LDH6B2 plot_open P8');
        var openNote = 'ok';
        try {
          pB.setPos(SX + 2.5, SY, SZ + 0.5);
          pB.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:air'));
          if (pB.containerMenu !== pB.inventoryMenu) pB.doCloseContainer();
          var hit = new BHR(new Vec(SX + 0.5, SY + 0.5, SZ + 1), Dir.NORTH, bp(SX, SY, SZ), false);
          pB.gameMode.useItemOn(pB, hub, pB.getMainHandItem(), Hand.MAIN_HAND, hit);
          openNote = pB.containerMenu === pB.inventoryMenu ? '没开' : '开出来了';
        } catch (err) { openNote = '抛错 ' + err; }
        checks['外人真去点箱子没开'] = openNote === '没开';
        notes['外人点箱子'] = openNote;
        pA.setPos(SX + 2.5, SY, SZ + 0.5);
        pA.gameMode.destroyBlock(bp(SX, SY, SZ));
        placeAt(pA, hub, SX, SY, SZ, 'lightmanscurrency:vending_machine');
        var vendorId = bid(hub, SX, SY, SZ);
        checks['房主摆上莱特曼售货机'] = vendorId.indexOf('lightmanscurrency:') === 0;
        checks['莱特曼方块外人能用'] = LDHub.onPlotUse({level: hub, player: pB, hand: 'MAIN_HAND', block: hub.getBlock(SX, SY, SZ)}) === false;
        notes['售货机'] = vendorId;
        // 真客户端这条路只核「没被我们的保护拦下」；售货机没摆货时开不开界面是模组自己的事。
        var useNote = 'ok', openTel = telCount('protect test-mock-player plot_open');
        try {
          mock['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hub, SX + 2.5, SY, SZ + 0.5, 0, 0);
          if (mock.containerMenu !== mock.inventoryMenu) mock.doCloseContainer();
          var hit2 = new BHR(new Vec(SX + 0.5, SY + 0.5, SZ + 1), Dir.NORTH, bp(SX, SY, SZ), false);
          mock.gameMode.useItemOn(mock, hub, mock.getMainHandItem(), Hand.MAIN_HAND, hit2);
          useNote = mock.containerMenu === mock.inventoryMenu ? '没开界面' : '开了售货界面';
        } catch (err) { useNote = '抛错 ' + err; }
        checks['真点售货机没被保护拦'] = telCount('protect test-mock-player plot_open') === openTel;
        notes['点售货机'] = useNote;
        if (mock.containerMenu !== mock.inventoryMenu) mock.doCloseContainer();
        // 8 退房：要先拆干净自己放的
        checks['有剩方块退不了'] = String(LDHub.releasePlot(pA, 'P8')).indexOf('还有') >= 0 && !!LDHub.plotOwner(server, 'P8');
        pA.setPos(SX + 2.5, SY, SZ + 0.5);
        pA.gameMode.destroyBlock(bp(SX, SY, SZ));
        checks['拆干净后能退'] = String(LDHub.releasePlot(pA, 'P8')).indexOf('退了') >= 0 && !LDHub.plotOwner(server, 'P8');
        // H6b：从生成器记录寻找真实草格，不固定坐标；只在临时世界改动。
        var masks = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub_plot_mask.json'))).plots;
        var grassPlot = null, grassPos = null;
        plots.forEach(function (plot) {
          if (grassPlot) return;
          var row = masks[plot.id], b = plot.box, dx = b[3]-b[0]+1, dz = b[5]-b[2]+1;
          Object.keys(row.replaceable || {}).forEach(function (key) {
            if (grassPlot || row.replaceable[key] !== 'minecraft:short_grass') return;
            var i = Number(key);
            grassPlot = plot; grassPos = [b[0]+i%dx, b[1]+Math.floor(i/(dx*dz)), b[2]+Math.floor(i/dx)%dz];
          });
        });
        if (!grassPlot) throw Error('原地图没有可测矮草');
        LDHub.claimPlot(pA, grassPlot.id);
        var gx=grassPos[0], gy=grassPos[1], gz=grassPos[2];
        pA.setPos(gx+2.5, gy, gz+0.5);
        pA.gameMode.destroyBlock(bp(gx,gy,gz));
        checks['房主能清掉原有矮草'] = bid(hub,gx,gy,gz) === 'minecraft:air';
        placeAt(pA,hub,gx,gy,gz,'minecraft:oak_planks');
        checks['原草格放置成功'] = bid(hub,gx,gy,gz) === 'minecraft:oak_planks';
        checks['原草格有房主方块退不了房'] = String(LDHub.releasePlot(pA,grassPlot.id)).indexOf('还有') >= 0;
        pA.gameMode.destroyBlock(bp(gx,gy,gz));
        checks['原草格摆下后能拆回'] = bid(hub,gx,gy,gz) === 'minecraft:air';
        // 还原原草，保留其余原草：退房不得把天然可替换格计为遗留物。
        hub.getBlock(gx,gy,gz).set('minecraft:short_grass');
        checks['只有原有草丛也能退房'] = String(LDHub.releasePlot(pA,grassPlot.id)).indexOf('退了') >= 0;
        var stackPlot = null, stackPos = null;
        plots.forEach(function (plot) {
          if (stackPlot || LDHub.plotOwner(server,plot.id)) return;
          var b=plot.box;
          for(var y=b[1];y<=b[4];y++) for(var z=b[2];z<=b[5];z++) for(var x=b[0];x<=b[3];x++) {
            if (!stackPlot && bid(hub,x,y,z)==='minecraft:sea_pickle') { stackPlot=plot; stackPos=[x,y,z]; }
          }
        });
        if (!stackPlot) throw Error('原地图没有可测海泡菜');
        LDHub.claimPlot(pA,stackPlot.id);
        var tx=stackPos[0],ty=stackPos[1],tz=stackPos[2];
        // 将原建筑测试格调为可叠放数量，位置仍须来自原地图且在保护位。
        hub.getBlock(tx,ty,tz).set('minecraft:sea_pickle',{pickles:'1',waterlogged:'false'});
        var beforeState=String(hub.getBlockState(bp(tx,ty,tz)));
        pA.setPos(tx+2.5,ty,tz+0.5);
        pA.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:sea_pickle',2));
        var stackHit=new BHR(new Vec(tx+0.5,ty+0.5,tz+0.5),Dir.UP,bp(tx,ty,tz),false);
        pA.gameMode.useItemOn(pA,hub,pA.getMainHandItem(),Hand.MAIN_HAND,stackHit);
        checks['原建筑叠放被拦且物品保留'] = LDHub.isOriginal(stackPlot,tx,ty,tz) &&
          String(hub.getBlockState(bp(tx,ty,tz)))===beforeState && pA.getMainHandItem().getCount()===2;
        LDHub.releasePlot(pA,stackPlot.id);
        // 9 摆渡页的铺子行、传送页的我的铺子
        var warpPage = openPage(mock, 'hub_warp');
        var shopCells = [slotName(warpPage, 1, 3), slotName(warpPage, 2, 3), slotName(warpPage, 3, 3)];
        checks['摆渡页列出开张的铺子'] = shopCells[0].indexOf('LDH6B 的铺子') >= 0 && shopCells[1].indexOf('test-mock-player 的铺子') >= 0;
        notes['摆渡页铺子格'] = shopCells;
        if (mock.containerMenu !== mock.inventoryMenu) mock.doCloseContainer();
        var travelPage = openPage(mock, 'travel');
        checks['传送页有我的铺子'] = slotName(travelPage, 3, 1) === '我的铺子';
        if (mock.containerMenu !== mock.inventoryMenu) mock.doCloseContainer();
        // 10 遥测
        checks['遥测齐全'] = telHas('plot_claim LDH6A P8') && telHas('plot_claim test-mock-player P10') &&
          telHas('plot_back test-mock-player P10') && telHas('plot_visit test-mock-player P9') &&
          telHas('plot_retire LDH6A P8') && telHas('plot_label P8 LDH6A');
        notes['遥测'] = LDHub.telLog.slice(-30);
      } else if (phase === 'verify') {
        // 11 退房后门牌要跟着撤，别人的门牌不受影响
        checks['退房门牌一起撤'] = labelOf(hub, 'P8') === null;
        checks['别人的门牌还在'] = labelOf(hub, 'P9') !== null;
        var shops = LDHub.shops(server).map(function (s) { return s.id; });
        checks['退掉的楼不再挂铺子'] = shops.indexOf('P8') < 0 && shops.indexOf('P9') >= 0 && shops.indexOf('P10') >= 0;
        notes['开张的铺子'] = shops;
      } else throw Error('未知阶段：' + phase);
    } catch (err) {
      error = String(err);
    }
    if (phase === 'verify' || error) {
      LDHub.plots.forEach(function (plot) {
        var s = plot.stand;
        server.runCommandSilent('execute in liandong:hub run forceload remove ' + s[0] + ' ' + s[2]);
      });
      notes['移除假玩家'] = dropFakes();
      notes['夹具清理'] = LDTest.cleanup(server);
    } else {
      notes['移除假玩家'] = dropFakes();
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
