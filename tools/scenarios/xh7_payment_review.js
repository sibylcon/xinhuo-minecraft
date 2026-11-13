// PHASES: setup,wait:3,ready,wait:2,run
// 独立复核真实服务端菜单和事务；试炼资格仅夹具内存桩，不代表真实试炼或自然晋升。
var XH7PR = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag'), IO = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Size = Java.loadClass('net.minecraft.nbt.NbtAccounter'), Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType'), GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var p = XH7PR.player, checks = {}, notes = {}, error = '';
      var inputs = [
        {id:'minecraft:iron_ingot', count:17, after:1},
        {id:'minecraft:copper_ingot', count:18, after:2},
        {id:'create:andesite_alloy', count:10, after:2},
        {id:'ars_nouveau:source_gem', count:5, after:1}
      ];
      function counts(id) { var n=0; LDShop.snapshot(p).forEach(s => { if (String(s.id) === id) n += Number(s.getCount()); }); return n; }
      function balance() { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function inventory() { return JSON.stringify(LDShop.snapshot(p).map(s => String(s))); }
      function close() { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); }
      function diskPath() { return String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat'; }
      function save() { IO.writeCompressed(p.saveWithoutId(new NBT()), diskPath()); }
      function loadDisk() { return IO.readCompressed(diskPath(), Size.unlimitedHeap()); }
      function fixture() {
        close(); p.getInventory().clearContent();
        inputs.forEach((v,i) => p.getInventory().setItem(i,Item.of(v.id,v.count)));
        p.getInventory().setItem(7,Item.of('lightmanscurrency:coin_gold',3));
        p.getInventory().setItem(8,Item.of('minecraft:bread',13));
        var rule = LDLevel.cfg.civilization.promotions['1'];
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(rule.level));
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putInt('liandong_level_claimed', rule.level);
        var awards = p.persistentData.getCompound('ld_level_awards'); awards.putBoolean(LDLevel.cfg.growth.research_award,true); p.persistentData.put('ld_level_awards',awards);
        var civ = new NBT(); civ.putInt('version',LDLevel.cfg.civilization.version); civ.putInt('stage',0); civ.putInt('verified_max',0);
        p.persistentData.put('ld_civilization',civ); p.persistentData.remove('ld_civilization_evidence');
        var research = new NBT(), proof = new NBT(), id = String(rule.research_any[0]);
        proof.putInt('version',LDLevel.cfg.civilization.version); proof.putBoolean('completed',true);
        proof.putString('player',String(p.uuid)); proof.putString('research',id);
        proof.putString('kind',LDLevel.cfg.growth.evidence_kind); proof.putString('receipt','xh7:independent_fixture/' + p.uuid);
        research.put(id,proof); p.persistentData.put('ld_research',research); XH7PR.trial = true;
      }
      function unchanged(before) { return inventory() === before && LDLevel.stage(p) === 0 && !LDShop.getLedger().pending[String(p.uuid)] && !LDLevel.validStageEvidence(p,1); }
      function openPage() {
        LDGui.open(p,'profile');
        if (p.containerMenu === p.inventoryMenu) throw Error('档案菜单未打开');
        p.containerMenu.clicked(16,0,Click.PICKUP,p);
        if (p.containerMenu === p.inventoryMenu) throw Error('晋升菜单未打开');
      }
      function tryMissing(label, change) {
        fixture(); change(); var state=XHPromotion.progress(p), beforeBalance=balance();
        var beforeAmounts=inputs.map(row=>counts(row.id)), beforeMenu=counts('kubejs:server_menu');
        openPage(); var before=inventory(), menuAfterOpen=counts('kubejs:server_menu');
        var openedPreserved = beforeBalance===balance() && inputs.every((row,i)=>counts(row.id)===beforeAmounts[i]);
        p.containerMenu.clicked(29,0,Click.PICKUP,p);
        var detail={ready:state.ready, inventorySame:inventory()===before, stage:LDLevel.stage(p),
          pending:!!LDShop.getLedger().pending[String(p.uuid)], evidence:LDLevel.validStageEvidence(p,1),
          balanceBefore:beforeBalance, balanceAfter:balance(), materialsBefore:beforeAmounts,
          materialsAfter:inputs.map(row=>counts(row.id)), menuBefore:beforeMenu, menuAfterOpen:menuAfterOpen};
        checks[label + '开页和点击均不扣钱料'] = openedPreserved && beforeBalance===balance() && inputs.every((row,i)=>counts(row.id)===beforeAmounts[i]);
        checks[label + '点击拒绝且不改其余库存或阶位凭证'] = !state.ready && unchanged(before);
        notes[label + '证据'] = {missing:state.missing, detail:detail};
        close();
      }
      function faultAttempt(when) {
        fixture(); save(); var before=loadDisk(), offered=XHPromotion.quote(p), captured='';
        try { LDShop.transact(server,p,'promotion',offered.id,null,() => {
          if (when === 'after') save(); throw Error('xh7_review_' + when);
        }); } catch (err) { captured=String(err); }
        var pending=!!LDShop.getLedger().pending[String(p.uuid)], fromDisk=loadDisk();
        p.load(fromDisk); LDShop.recover(p);
        return {captured:captured,pending:pending,before:before,disk:fromDisk};
      }
      try {
        if (phase === 'setup') {
          XH7PR.player=LDTest.online(server,{stayInWorld:true}); checks['在线模拟连接准备'] = true;
        } else if (phase === 'ready') {
          p=LDTest.relogin(server,p); XH7PR.player=p; p.setGameMode(GameType.SURVIVAL); p.initInventoryMenu();
          checks['独立玩家真实服务端生存模式'] = String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL' && server.getPlayerList().getPlayers().contains(p);
        } else {
          var rule=LDLevel.cfg.civilization.promotions['1'];
          checks['对照输入与首段四种材料金币规则一致'] = Number(rule.coins) === 100 && rule.items.length === 4 &&
            rule.items.every((row,i) => String(row.id) === inputs[i].id && Number(row.count) === inputs[i].count-inputs[i].after);
          XH7PR.originalTrial=XHTrial.completed;
          XHTrial.completed = who => String(who.uuid) === String(p.uuid) && XH7PR.trial;
          tryMissing('缺等级', () => p.persistentData.putLong('ld_growth_retained_xp',0));
          tryMissing('缺本人研究', () => p.persistentData.remove('ld_research'));
          tryMissing('缺本人试炼', () => { XH7PR.trial=false; });
          tryMissing('缺材料', () => p.getInventory().setItem(0,Item.of('minecraft:iron_ingot',15)));
          tryMissing('缺金币', () => p.getInventory().setItem(7,Item.empty));
          fixture(); p.persistentData.getCompound('ld_civilization').putInt('version',LDLevel.cfg.civilization.version+1);
          var oldBalance=balance(), oldAmounts=inputs.map(row=>counts(row.id)); openPage(); var old=inventory();
          p.containerMenu.clicked(29,0,Click.PICKUP,p);
          checks['未来版本阶位经菜单拒绝且无损'] = unchanged(old) && balance()===oldBalance && inputs.every((row,i)=>counts(row.id)===oldAmounts[i]); close();
          fixture(); var q=XHPromotion.quote(p), original=rule.coins, rejected=false;
          try { rule.coins=original+1; try { LDShop.transact(server,p,'promotion',q.id,null,save); } catch(err) { rejected=true; } }
          finally { rule.coins=original; }
          checks['条件改动令旧报价拒绝且不扣费'] = rejected && balance()===300 && LDLevel.stage(p)===0;
          fixture(); openPage(); var before=balance(); p.containerMenu.clicked(29,0,Click.PICKUP,p);
          checks['本人菜单真实确认后阶位和支付证据生效'] = LDLevel.stage(p)===1 && LDLevel.validStageEvidence(p,1);
          checks['确认实际只扣100铜且保留其他铜值'] = before===300 && balance()===200;
          checks['每种材料只扣规定数量且其他物品无损'] = inputs.every(row => counts(row.id)===row.after) && counts('minecraft:bread')===13;
          var after=inventory(); p.containerMenu.clicked(29,0,Click.PICKUP,p);
          checks['相同页面再次点击不重复扣费'] = inventory()===after && balance()===200 && LDLevel.stage(p)===1;
          var saved=loadDisk().getCompound('KubeJSPersistentData'), payment=saved.getCompound('ld_civilization_evidence').getCompound('1').getCompound('payment');
          checks['真实玩家磁盘同时记录阶位和付款凭证'] = saved.getCompound('ld_civilization').getInt('stage')===1 && payment.getBoolean('committed') && Number(payment.getLong('coins'))===100;
          close(); var pre=faultAttempt('before');
          checks['写玩家盘之前故障留下待恢复记录'] = pre.pending && pre.captured.indexOf('xh7_review_before')>=0;
          checks['读取故障前真实旧盘后恢复不扣钱料不晋升'] = LDLevel.stage(p)===0 && balance()===300 && inputs.every(v => counts(v.id)===v.count) && !LDShop.getLedger().pending[String(p.uuid)] && !LDLevel.validStageEvidence(p,1);
          var retry=XHPromotion.quote(p); LDShop.transact(server,p,'promotion',retry.id,null,save);
          checks['旧盘恢复后重新提交只交付一次'] = LDLevel.stage(p)===1 && balance()===200 && inputs.every(v => counts(v.id)===v.after);
          var post=faultAttempt('after');
          checks['写玩家盘之后故障留下待恢复记录'] = post.pending && post.captured.indexOf('xh7_review_after')>=0;
          checks['读取实际新盘后恢复保留一次交付'] = LDLevel.stage(p)===1 && balance()===200 && inputs.every(v => counts(v.id)===v.after) && LDLevel.validStageEvidence(p,1) && !LDShop.getLedger().pending[String(p.uuid)];
          var afterRecovery=inventory(), rejectedAgain=false;
          try { LDShop.transact(server,p,'promotion',XHPromotion.quote(p).id,null,save); } catch(err) { rejectedAgain=true; }
          checks['提交后恢复再次请求不扣费'] = rejectedAgain && inventory()===afterRecovery && balance()===200;
          notes['边界'] = '研究、等级、金币和材料均是夹具准备，试炼completed只对该玩家临时桩true且finally恢复；这是事务和服务端菜单验证，不证明真实探索、自然试炼或自然晋升。故障恢复是读取实际保存的玩家NBT并调用recover，非真实进程断电。';
        }
      } catch(err) { error=String(err); notes['堆栈']=String(err.stack); }
      finally {
        if (phase === 'run' || error || Object.keys(checks).some(k=>checks[k]!==true)) {
          try { if (XH7PR.originalTrial) XHTrial.completed=XH7PR.originalTrial; } catch(err) { notes['桩恢复异常']=String(err); checks['桩恢复成功']=false; }
          try { if(p) close(); } catch(err) { notes['关菜单异常']=String(err); checks['关菜单成功']=false; }
          try { LDTest.cleanup(server); } catch(err) { notes['夹具清理异常']=String(err); checks['夹具清理成功']=false; }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
