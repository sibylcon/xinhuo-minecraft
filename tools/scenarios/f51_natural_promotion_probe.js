// PHASES: run
// 从独立复制的自然档只读取同 UUID 的位置、库存、四炉、建设委托和账本；不交易或修改方块。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      try {
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var conn = carrier.connection.getConnection(); server.getPlayerList().remove(carrier);
        var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var gp = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
        p = LDTest.player(server, 'XH12Natural', gp);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));
        var w = p.serverLevel(), inv = [], counts = {}, empty = 0;
        for (var i = 0; i < 36; i++) {
          var stack = p.getInventory().getItem(i);
          if (stack.isEmpty()) { empty++; continue; }
          var id = String(stack.id), n = Number(stack.getCount());
          inv.push({slot:i,id:id,count:n}); counts[id] = (counts[id] || 0) + n;
        }
        var contents = function(pos) {
          var be = w.getBlockEntity(pos), out = [];
          if (!be) return null;
          for (var j = 0; j < be.getContainerSize(); j++) {
            var s = be.getItem(j); if (!s.isEmpty()) out.push({slot:j,id:String(s.id),count:Number(s.getCount())});
          }
          return out;
        };
        var coords = [[-878,83,192],[-881,83,192],[-881,83,193],[-880,83,194]];
        var furnaces = coords.map(function(a){var pos = new Pos(a[0],a[1],a[2]); return {pos:a,block:String(w.getBlock(a[0],a[1],a[2]).id),items:contents(pos)};});
        var chest = contents(new Pos(-878,83,190)), ledger = LDShop.getLedger();
        var row = ledger.players[String(p.uuid)] || {}, today = LDShop.today(), orders = LDShop.todayOrders(p), quota = LDShop.quota(p);
        notes.state = {uuid:String(p.uuid),dim:String(w.dimension),position:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],health:Number(p.getHealth()),level:Number(LDLevel.level(p)),xp:Number(LDLevel.xp(p)),stage:Number(LDLevel.stage(p)),balance:Number(LDShop.balance(LDShop.snapshot(p))),trial:XHTrial.progress(p,1),researchWater:!!XHResearch.completed(p,'xh1:research_water_wheel'),researchGem:!!XHResearch.completed(p,'xh1:research_source_gem'),inventory:inv,emptySlots:empty,chest:chest,furnaces:furnaces,today:today,orders:orders,building:LDShop.cfg.orders.building,quota:quota,ledger:row,pending:LDShop.hasPending(p)};
        checks['原档生存连续'] = String(p.uuid)==='57f26225-4ce0-4331-9dfa-1208fc496ad3' && !p.isCreative() && !p.isSpectator() && p.isAlive() && Number(LDLevel.level(p))===9 && Number(LDLevel.xp(p))===1648 && Number(LDShop.balance(LDShop.snapshot(p)))===137;
        checks['建设委托当日未用且额度足够'] = orders.indexOf('building')>=0 && !LDShop.hasPending(p) && (String(row.day)!==today || (Number(row.orders||0)<Number(quota.daily_orders) && Number(row.earned||0)+16<=Number(quota.daily_copper) && !(row.used||{}).building));
        checks['四炉与燃料存在'] = furnaces.every(function(f){return f.block==='minecraft:furnace' && f.items && f.items.length===0;}) && (counts['minecraft:birch_planks']||0)>=44 && (counts['minecraft:cobblestone']||0)>=64;
        checks['宝石和箱存存在'] = (counts['ars_nouveau:source_gem']||0)===5 && chest && chest.some(function(x){return x.id==='minecraft:iron_ingot'&&x.count===16;}) && chest.some(function(x){return x.id==='minecraft:copper_ingot'&&x.count===16;}) && chest.some(function(x){return x.id==='create:andesite_alloy'&&x.count===8;});
      } catch (err) { error=String(err)+'\n'+String(err.stack||''); }
      try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); notes.cleanup=LDTest.cleanup(server); } catch (err) { error += '\n清理: '+String(err); }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
    }))));
