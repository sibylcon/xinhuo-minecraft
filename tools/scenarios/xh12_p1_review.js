// PHASES: setup,wait:1,check,wait:1,relogin,wait:1,finish
// STATUS_PROTOCOL: 1
// P1 独立复核：只读取已完成档，走本人命令重复交付并原生退出重登。
var XH12P1Review = {sequence: 0, checks: {}, notes: {}};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, r = XH12P1Review;
      var uuid = '57f26225-4ce0-4331-9dfa-1208fc496ad3';
      function signal(state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {version:1,run_id:LDScenarioRun.id,
          sequence:++r.sequence,state:state,failure:r.failure || null});
      }
      function snapshot(p) {
        var inv = [];
        for (var i=0;i<36;i++) {
          var item=p.getInventory().getItem(i);
          inv.push({id:String(item.id),count:Number(item.getCount()),damage:Number(item.getDamageValue()),components:String(item.getComponents())});
        }
        var ledger=LDShop.getLedger();
        return {uuid:String(p.uuid),online:server.getPlayerList().getPlayers().contains(p),
          creative:!!p.isCreative(),spectator:!!p.isSpectator(),
          fake:p instanceof Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer'),
          op:!!server.getPlayerList().isOp(p.getGameProfile()),permission1:!!p.hasPermissions(1),
          balance:Number(LDShop.balance(LDShop.snapshot(p))),xp:Number(LDLevel.xp(p)),
          level:Number(LDLevel.level(p)),stage:Number(LDLevel.stage(p)),
          water:!!XHResearch.completed(p,'xh1:research_water_wheel'),
          magic:!!XHResearch.completed(p,'xh1:research_source_gem'),inventory:inv,
          ledger:JSON.parse(JSON.stringify(ledger.players[uuid] || null)),pending:!!ledger.pending[uuid],
          date:String(LDShop.today())};
      }
      function stable(a,b) {
        return a.uuid===b.uuid && a.balance===b.balance && a.xp===b.xp && a.level===b.level &&
          a.stage===b.stage && a.water===b.water && a.magic===b.magic &&
          JSON.stringify(a.inventory)===JSON.stringify(b.inventory) &&
          JSON.stringify(a.ledger)===JSON.stringify(b.ledger) && !a.pending && !b.pending;
      }
      function cleanup() {
        var errors=[];
        try { if(r.p && server.getPlayerList().getPlayers().contains(r.p)) server.getPlayerList().remove(r.p); }
        catch(err) { errors.push('移除玩家 '+String(err)); }
        try { errors=errors.concat(LDTest.cleanup(server)); } catch(err) { errors.push('清理连接 '+String(err)); }
        return errors;
      }
      function fail(err) {
        if(r.failure) return;
        r.failure={message:String(err),tick:Number(server.tickCount),time:Date.now()};
        var f={version:1,run_id:LDScenarioRun.id,failure:r.failure,checks:r.checks,notes:r.notes};
        try { if(r.p) f.player=snapshot(r.p); } catch(x) { f.snapshotError=String(x); }
        try { if(r.p) r.p.doCloseContainer(); } catch(x) { f.closeError=String(x); }
        f.cleanup=cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json',f); signal('failed');
      }
      try {
        if(phase==='setup') {
          signal('running');
          var carrier=LDTest.online(server,{stayInWorld:true,tickConnection:true});
          r.conn=carrier.connection.getConnection();
          var UUID=Java.loadClass('java.util.UUID'), Profile=Java.loadClass('com.mojang.authlib.GameProfile');
          var p=LDTest.player(server,'XH12Natural',new Profile(UUID.fromString(uuid),'XH12Natural'));
          server.getPlayerList().remove(carrier);
          r.p=p;
          var Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          server.getPlayerList().placeNewPlayer(r.conn,p,Cookie.createInitial(p.getGameProfile(),false));
        } else if(phase==='check') {
          var before=snapshot(r.p); r.notes.before=before;
          var count=function(id) { return before.inventory.reduce((n,it)=>n+(it.id===id?it.count:0),0); };
          r.checks['同UUID普通生存在线']=before.uuid===uuid && before.online && !before.creative && !before.spectator && !before.fake && !before.op && !before.permission1 && r.conn.isConnected();
          r.checks['主报告钱包与等级经验一致']=before.balance===23 && before.xp===115 && before.level===1 && count('lightmanscurrency:coin_iron')===2 && count('lightmanscurrency:coin_copper')===3;
          r.checks['主报告留料与铁镐一致']=count('minecraft:iron_ingot')===4 && count('minecraft:copper_ingot')===16 && count('create:andesite_alloy')===2 && count('minecraft:raw_copper')===24 && count('minecraft:cobblestone')===121 && count('minecraft:coal')===1 && count('create:shaft')===7 && before.inventory.some(it=>it.id==='minecraft:iron_pickaxe' && it.count===1 && it.damage===187);
          r.checks['水轮研究与一阶']=before.water && !before.magic && before.stage===0;
          r.checks['当天建设单已交一次无待处理事务']=!!before.ledger && before.date==='2026-11-14' && before.ledger.day===before.date && before.ledger.earned===16 && before.ledger.orders===1 && !!before.ledger.used && before.ledger.used.building===1 && !!before.ledger.trained && before.ledger.trained.engineering===true && !before.pending;
          if(Object.keys(r.checks).some(k=>!r.checks[k])) throw Error('读取完成档前置核验失败');
          r.notes.commandResult=Number(server.getCommands().getDispatcher().execute('guild sell building',r.p.createCommandSourceStack()));
          var after=snapshot(r.p); r.notes.afterCommand=after;
          r.checks['正常注册命令拒绝已交委托']=r.notes.commandResult===0;
          r.checks['重复请求钱包库存经验账本不变']=stable(before,after);
          if(!r.checks['正常注册命令拒绝已交委托'] || !r.checks['重复请求钱包库存经验账本不变']) throw Error('重复交付反证失败');
        } else if(phase==='relogin') {
          r.p=LDTest.relogin(server,r.p);
        } else if(phase==='finish') {
          var reloaded=snapshot(r.p); r.notes.afterRelogin=reloaded;
          r.checks['原生退出重登数据连续']=reloaded.online && stable(r.notes.afterCommand,reloaded);
          r.notes.cleanup=cleanup();
          r.checks['清理玩家及连接']=r.notes.cleanup.length===0 && !server.getConnection().getConnections().contains(r.conn) && !server.getPlayerList().getPlayers().contains(r.p);
          if(Object.keys(r.checks).some(k=>!r.checks[k])) throw Error('独立复核失败');
          signal('completed');
        }
      } catch(err) { fail(err); }
      JsonIO.write('kubejs/exported/scenario.json',{checks:r.checks,notes:r.notes,error:r.failure ? r.failure.message : ''});
      return 1;
    })
)));
