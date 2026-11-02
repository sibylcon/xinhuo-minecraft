// PHASES: run
// T15：只在 scenario.py 的临时世界运行；运行结果见tools/reports/t15/。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server=ctx.source.server, checks={}, notes={}, error='';
    var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo=Java.loadClass('net.minecraft.nbt.NbtIo');
    var NbtSize=Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var DateClass=Java.loadClass('java.time.LocalDate');
    var API=Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Components=Java.loadClass('net.minecraft.core.component.DataComponents');
    var ledger=LDShop.getLedger(), today=LDShop.today(), flesh=LDShop.cfg.system.sell.flesh, tracked=[];
    var path=p=>String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+p.uuid+'.dat';
    var save=p=>NbtIo.writeCompressed(p.saveWithoutId(new NBT()),path(p));
    var tx=(p,date,adapter)=>LDShop.transact(server,p,'syssell','flesh',date||today,adapter||save);
    var inv=p=>LDShop.snapshot(p).map(s=>String(s)).join('|');
    var balance=p=>LDShop.balance(LDShop.snapshot(p));
    var near=(a,b)=>Math.abs(Number(a)-b)<0.000001;
    var fresh=function(name,profile) {
      var p=LDTest.player(server,name,profile);
      LDSkills.CATS.forEach(id=>API.getCategory(RL.parse('liandong:'+id)).get().unlock(p));
      tracked.push(p);return p;
    };
    var reset=function(date,supply) {ledger.market={day:date||today,s:{flesh:supply||0}};};
    var rejoin=function(p) {
      var q=fresh('LDT15Rejoin',p.getGameProfile());
      q.load(NbtIo.readCompressed(path(p),NbtSize.unlimitedHeap()));
      LDShop.recover(q);return q;
    };
    var run=function(label,fn) {
      try{fn();}catch(err){checks[label]=false;notes[label+'异常']=String(err);}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
    };
    try {
      run('十次卖出与跨日回升',function() {
        reset();var p=fresh('LDT15Ten'), quotes=[], received=0;
        for(var i=0;i<5;i++)p.getInventory().setItem(i,Item.of(flesh.item,64));
        for(var i=0;i<10;i++) {
          var quote=LDShop.price('flesh',today);quotes.push(quote);received+=quote;
          var msg=tx(p);
          checks['第'+(i+1)+'次到账与报价一致']=balance(p)===received && msg.indexOf('得 '+quote+' 铜')>=0;
        }
        checks['十次价格单调不增']=quotes.every((v,i)=>i===0||v<=quotes[i-1]);
        checks['十次卖量为十']=near(ledger.market.s.flesh,10);
        notes['连续报价']=quotes;
        ledger.market.day=String(DateClass.parse(today).minusDays(3));
        var before=JSON.stringify(ledger.market), projected=LDShop.price('flesh',today);
        checks['跨日看价不改账本']=JSON.stringify(ledger.market)===before;
        p.getInventory().setItem(0,Item.of(flesh.item,32));var coins=balance(p);tx(p);
        checks['三天衰减到一点二五再加一']=near(ledger.market.s.flesh,2.25) && ledger.market.day===today;
        checks['跨日成交采用所见报价']=balance(p)===coins+projected;
      });
      run('存档写入前失败后恢复',function() {
        reset(today,5);var p=fresh('LDT15Fail');p.getInventory().setItem(0,Item.of(flesh.item,64));
        save(p);var before=inv(p), msg='';
        try{tx(p,today,function(){throw Error('故障注入：玩家存档写入失败');});}catch(err){msg=String(err);}
        checks['失败后保留事务以待确认']=msg.indexOf('故障注入')>=0 && !!ledger.pending[String(p.uuid)];
        var q=rejoin(p);
        checks['恢复后卖量回到卖前']=near(ledger.market.s.flesh,5);
        checks['恢复后背包原样且不多钱']=inv(q)===before && balance(q)===0 && !ledger.pending[String(q.uuid)];
      });
      run('恢复不抹其他玩家与跨日成交',function() {
        var old=String(DateClass.parse(today).minusDays(3));reset(old,5);
        var p=fresh('LDT15Pending');p.getInventory().setItem(0,Item.of(flesh.item,64));save(p);
        try{tx(p,old,function(){throw Error('故障注入：未保存');});}catch(err){}
        var other=fresh('LDT15Other');other.getInventory().setItem(0,Item.of(flesh.item,32));tx(other);
        var q=rejoin(p);
        checks['只扣回失败那批的八分之一']=near(ledger.market.s.flesh,5/8+1) && ledger.market.day===today;
        checks['其他玩家保留到账']=balance(other)>0 && balance(q)===0;
      });
      run('已保存但返回异常不重复回滚',function() {
        reset(today,5);var p=fresh('LDT15Saved');p.getInventory().setItem(0,Item.of(flesh.item,64));save(p);
        var quote=LDShop.price('flesh',today);
        try{tx(p,today,function(pl){save(pl);throw Error('故障注入：保存后返回异常');});}catch(err){}
        var q=rejoin(p);LDShop.recover(q);
        checks['有提交标记则保留卖量和到账']=near(ledger.market.s.flesh,6) && balance(q)===quote && !ledger.pending[String(q.uuid)];
      });
      run('高价轮换与零价拒收',function() {
        reset();var before=JSON.stringify(ledger), a=LDShop.featured(today), b=LDShop.featured(today);
        var next=LDShop.featured(String(DateClass.parse(today).plusDays(1)));
        checks['同日三样一致且次日轮换']=a.length===3 && a.every((v,i)=>a.indexOf(v)===i) && JSON.stringify(a)===JSON.stringify(b) && JSON.stringify(a)!==JSON.stringify(next);
        checks['查询高价不改账本']=JSON.stringify(ledger)===before;
        var dates=['2026-10-09','2026-10-29','2026-10-31','2026-12-31','2028-02-28','2028-02-29'];
        checks['跨十日月末年末闰日都轮换']=dates.every(function(date) {
          var nextDate=String(DateClass.parse(date).plusDays(1));
          return JSON.stringify(LDShop.featured(date))!==JSON.stringify(LDShop.featured(nextDate));
        });
        notes['今日高价']=a;notes['明日高价']=next;
        ledger.market.s.flesh=100000;var p=fresh('LDT15Zero');p.getInventory().setItem(0,Item.of(flesh.item,32));
        before=inv(p);var marketBefore=JSON.stringify(ledger.market), msg='';
        try{tx(p);}catch(err){msg=String(err);}
        checks['零价拒收且背包账本不变']=LDShop.price('flesh',today)===0 && msg.indexOf('最近收得太多了')>=0 && inv(p)===before && JSON.stringify(ledger.market)===marketBefore;
      });
      run('旧账本与卖页所见',function() {
        delete ledger.market;LDShop.persist();LDShop.load(server);ledger=LDShop.getLedger();
        checks['两槽读取旧版无市场账本']=ledger.version===1 && !ledger.market;
        var before=JSON.stringify(ledger);LDShop.price('flesh');LDShop.featured();
        checks['旧账本查询不创建市场']=JSON.stringify(ledger)===before && ledger.version===1;
        var p=fresh('LDT15Legacy');p.getInventory().setItem(0,Item.of(flesh.item,64));
        ledger.players[String(p.uuid)]={day:today,orders:0,earned:0,sold:120,used:{},trained:{}};
        tx(p);
        checks['旧sold字段保留但不限制收购']=ledger.players[String(p.uuid)].sold===120 && balance(p)>0;
        var marketBefore=JSON.stringify(ledger.market);LDGui.open(p,'shop_sell');var gui=p.containerMenu.data;
        var rows=Object.keys(LDShop.cfg.system.sell).map(function(k,i) {
          var g=LDShop.cfg.system.sell[k], stack=gui.getSlot(1+i%7,1+Math.floor(i/7)).getItem();
          var title=String(stack.getHoverName().getString()), price=LDShop.price(k), high=LDShop.featured().indexOf(k)>=0;
          return {物品:k,文字:title,符合:title.indexOf(g.name+' ×'+g.count+' → '+price+' 铜')>=0 && (title.indexOf('高价 ')===0)===high && (price===g.pay || title.indexOf(price>g.pay?'↑':'↓')>=0)};
        });
        checks['卖页二十二格价格标记一致']=rows.length===22 && rows.every(r=>r.符合);
        checks['打开卖页不改市场']=JSON.stringify(ledger.market)===marketBefore;
        var header=gui.getSlot(4,5).getItem(), lore=header.get(Components.LORE), it=lore.lines().iterator(), lines=[];
        while(it.hasNext())lines.push(String(it.next().getString()));
        checks['行情纸写回升与三样高价']=String(header.getHoverName().getString()).indexOf('每天回升一半')>=0 && lines.some(s=>s.indexOf('今日高价：')>=0);
        p.doCloseContainer();LDGui.open(p,'shop_sell');
        var coins=balance(p), quote=LDShop.price('flesh');
        // 夹具不在玩家列表，点击路径的 saveAll 不会保存它；这里只核面板所见，交易提交已由前面原生存盘覆盖。
        checks['重复打开仍按当前价格显示']=String(p.containerMenu.data.getSlot(1+Object.keys(LDShop.cfg.system.sell).indexOf('flesh')%7,1+Math.floor(Object.keys(LDShop.cfg.system.sell).indexOf('flesh')/7)).getItem().getHoverName().getString()).indexOf('→ '+quote+' 铜')>=0 && balance(p)===coins;
        notes['卖页逐格文字']=rows;
      });
    }catch(err){error=String(err);}
    finally {
      tracked.forEach(p=>{if(p.containerMenu!==p.inventoryMenu)p.doCloseContainer();});
      LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
  }))));
