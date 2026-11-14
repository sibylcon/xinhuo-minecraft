// PHASES: setup,wait:3,ready,wait:2,run,wait:2,death,wait:2,deathcheck
// 权威状态使用隔离玩家夹具构造；菜单通过服务端当前容器真实槽点击，不代表自然研究、试炼或晋升。
var XH9Test = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server=ctx.source.server, phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
      var p=XH9Test.player, checks={}, notes={}, error='';
      var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'), Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus'), Components=Java.loadClass('net.minecraft.core.component.DataComponents');
      function click(slot) { Menus.click(p,slot,0,Click.PICKUP); }
      function stack(slot) { return Menus.slotItem(p,slot); }
      function name(slot) { var s=stack(slot); return s.isEmpty()?'':String(s.getHoverName().getString()); }
      function lore(slot) { var s=stack(slot), l=s.get(Components.LORE), out=[]; if(l) { var it=l.lines().iterator(); while(it.hasNext()) out.push(String(it.next().getString())); } return out.join('|'); }
      function text(slot) { return name(slot)+'|'+lore(slot); }
      function has(slot,s) { return text(slot).indexOf(s)>=0; }
      function open(page) { p.doCloseContainer(); LDGui.open(p,page); if(Number(Menus.containerId(p))<=0) throw Error('菜单未打开:'+page); }
      function fixture() {
        p.doCloseContainer(); p.getInventory().clearContent();
        p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
        p.persistentData.putLong('ld_growth_retained_xp',0);
        p.persistentData.putInt('ld_migration_version',LDLevel.cfg.migration.version);
        p.persistentData.putInt('liandong_level_claimed',LDLevel.cfg.civilization.promotions['1'].level);
        var civ=new NBT(); civ.putInt('version',LDLevel.cfg.civilization.version); civ.putInt('stage',0); civ.putInt('verified_max',0);
        p.persistentData.put('ld_civilization',civ); p.persistentData.remove('ld_research');
        var root=server.persistentData.getCompound('xh7_trial_hunting_1_v1'); root.remove(String(p.uuid)); server.persistentData.put('xh7_trial_hunting_1_v1',root);
      }
      function setLevel() { p.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(LDLevel.cfg.civilization.promotions['1'].level)); }
      function research(id) {
        var root=new NBT(), proof=new NBT(); proof.putInt('version',LDLevel.cfg.civilization.version); proof.putBoolean('completed',true);
        proof.putString('player',String(p.uuid)); proof.putString('research',id); proof.putString('kind',LDLevel.cfg.growth.evidence_kind);
        proof.putString('receipt','xh7:handbook_fixture/'+String(p.uuid)); root.put(id,proof); p.persistentData.put('ld_research',root);
      }
      function fill() { LDLevel.cfg.civilization.promotions['1'].items.forEach(function(row,i) { p.getInventory().setItem(i,Item.of(row.id,row.count)); }); }
      try {
        if(phase==='setup') { XH9Test.player=LDTest.online(server,{stayInWorld:true,tickConnection:true}); checks['隔离玩家连接'] = true; }
        else if(phase==='ready') { p=LDTest.relogin(server,p); XH9Test.player=p; p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL); checks['真实生存服务端玩家'] = String(p.gameMode.getGameModeForPlayer())==='SURVIVAL'; }
        else if(phase==='run') {
          fixture(); var rule=LDLevel.cfg.civilization.promotions['1'];
          var recs=LDGui.recommendations(p), tech=recs.filter(function(r){return r.id==='andesite_alloy';})[0];
          checks['低阶科技收藏不推荐受限石磨']=!!tech && tech.lines.join('|').indexOf('石磨')<0 && tech.lines.join('|').indexOf('合金')>=0;
          var steps=LDGui.nextSteps(p); checks['新人三类目标不重复'] = steps.length===3 && steps[0].id==='level' && steps[0].page!==steps[1].page && steps[1].page!==steps[2].page && steps[0].page!==steps[2].page;
          open('main'); checks['主菜单提供下一步入口'] = name(11)==='下一步'; click(11); checks['点击主菜单进入三类目标'] = name(4)==='下一步' && name(20).indexOf('眼前')===0 && name(22).indexOf('随手')===0 && name(24).indexOf('长期')===0;
          click(20); checks['眼前目标真实点击进入技能页'] = name(4)==='技能';
          open('next'); checks['死亡回归提供历史与遗体说明'] = has(40,'死亡历史') && has(40,'遗体'); click(40); checks['死亡回归实际点击进入旅行页'] = name(4)==='传送';
          open('promotion'); checks['新人晋升展示实时等级研究试炼和钱'] = has(13,'Lv'+rule.level) && has(13,'本人研究尚未完成') && has(13,'本人试炼尚未完成') && has(13,String(rule.coins));
          click(19); checks['晋升入口点击打开两路研究'] = name(4)==='本人研究'; click(20); checks['科技路线点击进入水轮研究'] = name(4)==='水轮动力' && has(20,'安山岩') && has(24,'本人放置');
          click(45); click(24); checks['魔法路线点击进入灌注研究'] = name(4)==='基础灌注' && has(20,'奥术木板') && has(24,'青金石');
          open('promotion'); click(23); checks['材料入口可点击'] = name(4)==='晋升材料';
          var missing=XHPromotion.progress(p).items;
          checks['四种材料展示实际缺口'] = missing.length===4 && missing.every((r,i)=>has(19+i*2,'还差 '+r.missing));
          // 隔离构造已核过的手工路线数量；只验证菜单动态提示，不冒充自然获得。
          p.getInventory().setItem(0,Item.of('minecraft:iron_ingot',4));
          p.getInventory().setItem(1,Item.of('minecraft:copper_ingot',16));
          p.getInventory().setItem(2,Item.of('create:andesite_alloy',2));
          p.getInventory().setItem(3,Item.of('minecraft:iron_nugget',5));
          p.getInventory().setItem(4,Item.of('minecraft:coal',1));
          open('handbook_materials');
          checks['材料页分开交付差额与加工净需求'] = has(13,'仅为直接交付差额') && has(23,'安山岩另缺 12') && has(23,'铁粒另缺 7');
          checks['材料页按该库存算粗矿与燃料'] = has(19,'粗铁另缺 13') && has(25,'粗金1锭另缺 2') && has(13,'合计 15 次') && has(13,'另缺 1');
          checks['灌注室仅条件新造且额外费用明确'] = has(25,'若附近无可用室') && has(13,'工具、空烧') && has(13,'研究及收藏另计');
          open('collections');
          checks['收藏交后晋升缺口与手工留料提示'] = has(19,'首晋交付材料还差') && has(19,'还差 8') && has(19,'不会自动预留') && has(19,'移出主背包');
          p.getInventory().clearContent(); open('handbook_materials');
          click(19); checks['铁锭来路点击有熔炉'] = name(4)==='材料来路' && has(22,'熔炉'); click(40); checks['材料来路可进入实际收藏页'] = name(4)==='收藏 · 采矿';
          open('handbook_materials'); click(23); checks['安山合金来路可进入科技路线'] = name(4)==='材料来路' && has(22,'安山岩'); click(40); checks['材料可点击到本人科技路线'] = name(4)==='水轮动力';
          open('handbook_materials'); click(25); checks['魔源宝石来路可进入魔法路线'] = name(4)==='材料来路' && has(22,'灌注室'); click(40); checks['材料可点击到本人魔法路线'] = name(4)==='基础灌注';
          setLevel(); checks['达到等级后转向本人研究'] = LDGui.nextSteps(p)[0].id==='research';
          research(String(rule.research_any[0])); checks['科技本人研究夹具被权威接口识别'] = XHPromotion.progress(p).research===String(rule.research_any[0]);
          checks['缺钱料时推荐材料页'] = LDGui.nextSteps(p)[0].id==='materials';
          p.getInventory().setItem(0,Item.of(rule.items[0].id,Number(rule.items[0].count)-1));
          open('handbook_materials'); checks['材料页按权威接口显示精确差一'] = has(19,'还差 1');
          fill(); checks['材料备齐但缺钱时转向委托'] = LDGui.nextSteps(p)[0].id==='coins';
          p.getInventory().setItem(7,Item.of('lightmanscurrency:coin_gold',1));
          open('handbook_trial'); var t=XHTrial.progress(p), offer=LDServices.preview(p,'hunting_1');
          checks['试炼页读取本人权威进度'] = has(13,'自然僵尸：'+t.kills+'/'+t.required) && has(13,t.exploration?'已完成':'未完成');
          checks['猎场关闭时无报价点击'] = offer.available || (has(13,'当前未开放') && name(42).indexOf('查看旅行报价')<0 && LDGui.nextSteps(p)[0].id==='trial_wait');
          var service=LDServices.cfg.services.hunting_1, oldEnabled=service.enabled, oldBase=service.base;
          try { service.enabled=true; service.base=300; var testCost=LDServices.preview(p,'hunting_1').cost; checks['开放但路费不足时推荐赚钱而非猎场']=testCost>XHPromotion.progress(p).balance && LDGui.nextSteps(p)[0].id==='travel_coins'; } finally { service.enabled=oldEnabled; service.base=oldBase; }
          open('promotion'); checks['钱料就绪仍未伪造试炼资格'] = !XHPromotion.progress(p).trial && has(13,'本人试炼尚未完成');
          checks['试炼缺失不能交付'] = !XHPromotion.progress(p).ready && name(29)==='条件尚未齐备';
          research(String(rule.research_any[1])); checks['魔法本人研究夹具被权威接口识别'] = XHPromotion.progress(p).research===String(rule.research_any[1]);
          var ledger=server.persistentData.getCompound('xh7_trial_hunting_1_v1'), entry=new NBT(), kills=new NBT();
          for(var i=0;i<Number(rule.trial_criteria.kills);i++) kills.putBoolean('fixture_'+i,true);
          entry.put('kills',kills); entry.putBoolean('exploration',true); entry.putString('exploration_rule','xh6:walk_v1'); ledger.put(String(p.uuid),entry); server.persistentData.put('xh7_trial_hunting_1_v1',ledger);
          checks['全部夹具条件就绪后推荐确认晋升'] = XHPromotion.progress(p).ready && LDGui.nextSteps(p)[0].id==='ready';
          open('promotion'); checks['就绪时可见原晋升确认按钮'] = name(29)==='确认材料金币交付并晋升';
          var enabled=rule.enabled; try { rule.enabled=false; checks['晋升未开放时不误推荐直接办理'] = !XHPromotion.progress(p).ready && LDGui.nextSteps(p)[0].id==='blocked'; } finally { rule.enabled=enabled; }
          var civ=p.persistentData.getCompound('ld_civilization'); civ.putInt('stage',1); civ.putInt('verified_max',1); p.persistentData.put('ld_civilization',civ);
          var tech2=LDGui.recommendations(p).filter(function(r){return r.id==='andesite_alloy';})[0];
          checks['已解锁时保留既有科技收藏建议']=!!tech2 && LDAccess.allowed(p,LDAccess.itemStage(Item.of('create:millstone'))) && tech2.lines.join('|').indexOf('石磨')>=0;
          var after=LDGui.nextSteps(p); checks['二阶夹具不再推荐首段研究或晋升'] = LDLevel.stage(p)===1 && after[0].id==='stage_done' && after.every(x=>['handbook_research','promotion','handbook_trial'].indexOf(String(x.page))<0);
          open('next'); click(20); checks['二阶眼前目标进入档案'] = name(4)==='我的档案';
          ledger.remove(String(p.uuid)); server.persistentData.put('xh7_trial_hunting_1_v1',ledger);
          notes['边界']='等级、本人研究、完整试炼、已升二阶均为隔离夹具准备，仅验证菜单显示与点击；未完成真实研究或自然试炼，未执行晋升交易或自然路线。';
          notes['核对']={level:LDLevel.level(p),trial:t,offer:offer,progress:XHPromotion.progress(p),steps:LDGui.nextSteps(p).map(x=>({id:x.id,page:x.page}))};
        } else if(phase==='death') {
          fixture(); p.doCloseContainer(); p.getInventory().clearContent(); p.getInventory().setItem(0,Item.of('minecraft:iron_pickaxe'));
          var sp=server.overworld().getSharedSpawnPos(); p.setPos(Number(sp.x)+8.5,Number(sp.y)+8,Number(sp.z)+8.5);
          XH9Test.where={x:Number(p.getX()),y:Number(p.getY()),z:Number(p.getZ())}; XH9Test.who=String(p.uuid);
          p.setHealth(0); p.die(server.overworld().damageSources().genericKill());
          checks['原生死亡已触发']=p.isDeadOrDying();
          p=LDTest.respawn(server,p); XH9Test.player=p; checks['玩家通过原生重生回到服务端']=p.isAlive();
        } else if(phase==='deathcheck') {
          var Corpse=Java.loadClass('de.maxhenkel.corpse.entities.CorpseEntity'), AABB=Java.loadClass('net.minecraft.world.phys.AABB');
          var Hand=Java.loadClass('net.minecraft.world.InteractionHand'), d=XH9Test.where;
          var found=server.overworld().getEntitiesOfClass(Corpse,new AABB(d.x-4,d.y-8,d.z-4,d.x+4,d.y+8,d.z+4)), corpse=null;
          found.forEach(function(c){var id=c.getCorpseUUID(); if(id.isPresent() && String(id.get())===XH9Test.who) corpse=c;});
          checks['真实死亡产生本人遗体']=!!corpse;
          checks['死亡后零余额仍能打开手册']=Number(LDShop.balance(LDShop.snapshot(p)))===0; open('next');
          checks['重生后可点击死亡回家入口']=has(40,'遗体'); click(40); checks['重生后能查看原旅行页']=name(4)==='传送' && name(14)==='回到上一个位置';
          p.doCloseContainer(); var itemSlot=-1;
          if(corpse) {
            p.setPos(Number(corpse.getX())+1,Number(corpse.getY()),Number(corpse.getZ()));
            checks['夹具将玩家放在遗体交互范围内']=Number(p.distanceToSqr(corpse))<9;
            var r=p.interactOn(corpse,Hand.MAIN_HAND); notes['遗体互动结果']=String(r);
            var size=Number(Menus.slotCount(p)); for(var i=0;i<size;i++) if(String(stack(i).id)==='minecraft:iron_pickaxe') { itemSlot=i; break; }
            checks['本人原生右键遗体打开含装备的菜单']=Number(Menus.containerId(p))>0 && itemSlot>=0;
            if(itemSlot>=0) Menus.click(p,itemSlot,0,Click.QUICK_MOVE);
            checks['本人真实快捷槽点击取回铁镐']=LDShop.snapshot(p).some(function(s){return String(s.id)==='minecraft:iron_pickaxe';});
            p.doCloseContainer();
          } else { checks['本人原生右键遗体打开含装备的菜单']=false; checks['本人真实快捷槽点击取回铁镐']=false; }
          notes['边界']='人工布置死亡位置、铁镐及重生后靠近遗体，直接触发原生死亡和重生；真实本人遗体右键及槽点击，不证明自然死亡成因、客户端或各维度持久性。未操作旅行传送。';
        }
      } catch(err) { error=String(err); notes['堆栈']=String(err.stack); }
      finally { if(phase==='deathcheck'||error||Object.keys(checks).some(k=>checks[k]!==true)) {
        try { if(p) p.doCloseContainer(); } catch(err) { checks['关菜单成功']=false; notes['关闭异常']=String(err); }
        try { var clean=LDTest.cleanup(server); if(clean.length) { checks['清理成功']=false; notes['清理异常']=String(clean); } } catch(err) { checks['清理成功']=false; notes['清理异常']=String(err); }
      }}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
    })
)));
