// 仅复制到本地测试服；不打进分发包，不在真实服创建测试玩家。
ServerEvents.commandRegistry(e=>{
 e.register(e.commands.literal('stage4b-test').requires(s=>s.hasPermission(2)).executes(ctx=>{
  try {
  var srv=ctx.source.server,checks={};
  var check=function(n,v){checks[n]=!!v;if(!v)throw Error('校验失败 '+n);};
  var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Skills=Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var UUID=Java.loadClass('java.util.UUID');
  var Profile=Java.loadClass('com.mojang.authlib.GameProfile');
  var Factory=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
  var p=Factory.get(srv.overworld(),new Profile(UUID.fromString('b699a398-9e31-4189-a77a-000000004b01'),'LD4BTest'));
  var id=String(p.uuid),players=srv.getPlayerList().getPlayers();
  var original=LDShop.snapshot(p);
  var added=false;
  try {
   LDShop.load(srv);var ledger=LDShop.getLedger();
   // 独立测试UUID，在本地保留测试存档供下次启动读取。
   var NativeIo=Java.loadClass('net.minecraft.nbt.NbtIo');
   var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
   var LevelRes=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
   var saveFake=function(pl){NativeIo.writeCompressed(pl.saveWithoutId(new NBT()),String(srv.getWorldPath(LevelRes.PLAYER_DATA_DIR))+'/'+id+'.dat');};
   var tx=function(kind,key,date){return LDShop.transact(srv,p,kind,key,date,saveFake);};
   p.getInventory().clearContent();
   delete ledger.players[id];delete ledger.pending[id];LDShop.persist();
   LDShop.cats.forEach(cat=>{var c=LDShop.category(cat);c.erase(p);check('category/'+cat,c.streamSkills().count()===6);});
   var CoinVal=Java.loadClass('io.github.lightman314.lightmanscurrency.api.money.value.builtin.CoinValue');
   ['copper','iron','gold','emerald','diamond','netherite'].forEach((c,i)=>check('LC/'+c,CoinVal.fromItemOrValue(Item.of('lightmanscurrency:coin_'+c).getItem(),1,0).getCoreValue()===Math.pow(10,i)));
   Object.keys(LDShop.cfg.orders).forEach(k=>check('item/'+k,!Item.of(LDShop.cfg.orders[k].item).isEmpty()));
   Object.keys(LDShop.cfg.goods).forEach(k=>check('goods/'+k,!Item.of(LDShop.cfg.goods[k].item).isEmpty()));
   p.getInventory().setItem(0,Item.of('minecraft:wheat',64));
   var sell=()=>tx('sell','grain','2026-10-25');
   sell();check('sell_exact',p.getInventory().getItem(0).getCount()===32&&LDShop.balance(LDShop.snapshot(p))===20);
   check('practice_first',LDShop.category('farming').getPoints(p,RL.parse('liandong:practice'))===1);
   sell();check('second_sale',LDShop.balance(LDShop.snapshot(p))===40);
   check('practice_once_daily',LDShop.category('farming').getPoints(p,RL.parse('liandong:practice'))===1);
   p.getInventory().add(Item.of('minecraft:wheat',64));
   var rejected=false;try{sell();}catch(err){rejected=true;}check('per_order_cap',rejected&&p.getInventory().countItem(Item.of('minecraft:wheat').getItem())===64);
   LDShop.load(srv);check('ledger_reload',LDShop.getLedger().players[id].orders===2);
   p.getInventory().setItem(2,Item.of('minecraft:raw_iron',32));
   tx('sell','mineral','2026-10-25');tx('sell','mineral','2026-10-25');
   check('daily_four',LDShop.getLedger().players[id].orders===4&&LDShop.balance(LDShop.snapshot(p))===100);
   rejected=false;try{sell();}catch(err){rejected=true;}check('daily_reject_no_payment',rejected&&LDShop.balance(LDShop.snapshot(p))===100);
   tx('sell','grain','2026-10-26');check('next_day',LDShop.getLedger().players[id].orders===1);
   tx('sell','grain','2026-10-25');check('clock_rollback_no_reset',LDShop.getLedger().players[id].orders===2);
   var inv=LDShop.snapshot(p);LDShop.money(inv,5000);LDShop.apply(p,inv);
   var before=LDShop.balance(LDShop.snapshot(p));tx('buy','fiery_blood');
   check('boss_purchase_exact',LDShop.balance(LDShop.snapshot(p))===before-LDShop.cfg.goods.fiery_blood.cost);
   check('boss_delivered',p.getInventory().countItem(Item.of('twilightforest:fiery_blood').getItem())===1);
   rejected=false;try{tx('sell','fiery_blood');}catch(err){rejected=true;}check('boss_no_buyback',rejected);
   tx('buy','fiery_tears');tx('buy','ignitium');
   check('all_catalysts',p.getInventory().countItem(Item.of('cataclysm:ignitium_ingot').getItem())===1);
   var c=LDShop.category('combat');c.addPoints(p,RL.parse('liandong:quest'),12);
   c.getSkill('node_1').get().unlock(p);check('skill_effect',p.getMaxHealth()>=21);
   var pts=c.getPointsLeft(p);var cash=LDShop.balance(LDShop.snapshot(p));
   tx('reset','combat');check('reset_refund',c.getSpentPoints(p)===0&&c.getPointsLeft(p)===pts+1&&p.getMaxHealth()<21&&LDShop.balance(LDShop.snapshot(p))===cash-LDShop.cfg.reset_cost);
   tx('study','combat');tx('study','combat');
   rejected=false;try{tx('study','combat');}catch(err){rejected=true;}check('study_cap',rejected&&c.getPoints(p,RL.parse('liandong:study'))===2);
   // LC原生FTB领地购买：独立本地测试个人队伍，核对扣款与额度。
   var Teams=Java.loadClass('dev.ftb.mods.ftbteams.data.TeamManagerImpl');
   Teams.INSTANCE.playerLoggedIn(null,p.uuid,'LD4BTest');
   var Chunks=Java.loadClass('dev.ftb.mods.ftbchunks.data.ClaimedChunkManagerImpl').getInstance();
   var personal=Chunks.getOrCreateData(Teams.INSTANCE.getPersonalTeamForPlayerID(p.uuid));
   check('claim_personal_data',personal!==null);
   personal.setExtraClaimChunks(0);
   var runHeadless=function(action){try{return action();}catch(err){if(String(err).indexOf('Channel.attr')<0)throw err;console.info('[测试边界] FakePlayer没有客户端Channel；原生额度/扣币仍单独检查');return 0;}};
   var Wallet=Java.loadClass('io.github.lightman314.lightmanscurrency.common.attachments.WalletHandler').get(p);
   runHeadless(()=>Wallet.setWallet(Item.of('lightmanscurrency:wallet_iron')));
   runHeadless(()=>Wallet.insertMoney(CoinVal.fromNumber('main',1000),false));
   var Money=Java.loadClass('io.github.lightman314.lightmanscurrency.api.money.MoneyAPI').getApi().GetPlayersMoneyHandler(p);
   check('wallet_funded',Money.extractMoney(CoinVal.fromNumber('main',1000),true).isEmpty());
   var dispatcher=srv.getCommands().getDispatcher();
   var runNative=function(command){return runHeadless(()=>dispatcher.execute(command,p.createCommandSourceStack()));};
   runNative('lcclaims buy claim');
   check('claim_purchase',personal.getExtraClaimChunks()===1&&Money.extractMoney(CoinVal.fromNumber('main',800),true).isEmpty()&&!Money.extractMoney(CoinVal.fromNumber('main',801),true).isEmpty());
   var loadBefore=personal.getExtraForceLoadChunks();
   runNative('lcclaims buy forceload');
   check('forceload_purchase_disabled',personal.getExtraForceLoadChunks()===loadBefore&&Money.extractMoney(CoinVal.fromNumber('main',800),true).isEmpty());
   personal.setExtraClaimChunks(64);runNative('lcclaims buy claim');
   check('claim_cap',personal.getExtraClaimChunks()===64&&Money.extractMoney(CoinVal.fromNumber('main',800),true).isEmpty());
   personal.markDirty();Teams.INSTANCE.saveNow();
   // 实践封顶、每日120铜总预算、缺货与缺币拒绝。
   p.getInventory().clearContent();p.getInventory().setItem(0,Item.of('minecraft:wheat',32));
   var farmingCat=LDShop.category('farming');farmingCat.setPoints(p,RL.parse('liandong:practice'),8);
   tx('sell','grain','2026-10-27');check('practice_cap',farmingCat.getPoints(p,RL.parse('liandong:practice'))===8);
   p.getInventory().clearContent();p.getInventory().setItem(0,Item.of('minecraft:raw_iron',32));p.getInventory().setItem(1,Item.of('create:large_cogwheel',16));
   tx('sell','mineral','2026-10-28');tx('sell','mineral','2026-10-28');tx('sell','engineering','2026-10-28');tx('sell','engineering','2026-10-28');
   check('daily_budget_120',LDShop.balance(LDShop.snapshot(p))===120&&LDShop.getLedger().players[id].earned===120);
   p.getInventory().clearContent();
   rejected=false;try{tx('sell','fish','2026-10-29');}catch(err){rejected=true;}check('missing_item_atomic',rejected&&LDShop.balance(LDShop.snapshot(p))===0&&LDShop.getLedger().players[id].earned===120);
   rejected=false;try{tx('buy','fiery_blood');}catch(err){rejected=true;}check('missing_money_atomic',rejected&&LDShop.balance(LDShop.snapshot(p))===0);
   var named=Item.of('minecraft:wheat',32);named.set(Java.loadClass('net.minecraft.core.component.DataComponents').CUSTOM_NAME,Text.of('改名物品'));
   p.getInventory().setItem(0,named);rejected=false;try{tx('sell','grain','2026-10-29');}catch(err){rejected=true;}
   check('custom_components_rejected',rejected&&p.getInventory().getItem(0).getCount()===32);
   // 满背包：新币/商品无处放必须整笔拒绝，原币不减少。
   for(var i=0;i<36;i++)p.getInventory().setItem(i,Item.of('minecraft:cobblestone',64));
   p.getInventory().setItem(0,Item.of('lightmanscurrency:coin_gold',10));
   rejected=false;try{tx('buy','fiery_blood');}catch(err){rejected=true;}check('full_inventory_atomic',rejected&&LDShop.balance(LDShop.snapshot(p))===1000);
   // 待提交日志：无玩家标记回滚额度；有标记保留已付款的额度。
   var l=LDShop.getLedger(),b=JSON.parse(JSON.stringify(l.players[id]));
   l.players[id].orders=4;l.pending[id]={tx:'not-saved',before:b};LDShop.persist();LDShop.recover(p);
   check('recover_uncommitted',LDShop.getLedger().players[id].orders===b.orders);
   l.players[id].orders=4;l.pending[id]={tx:String(p.getPersistentData().getString('liandong_shop_tx')),before:b};LDShop.persist();LDShop.recover(p);
   check('recover_committed',LDShop.getLedger().players[id].orders===4);
   // 原生技能数据序列化往返，全部节点效果和重置。
   var saved=new NBT();Skills.exportPlayerData(p,saved);
   LDShop.cats.forEach(cat=>{var c=LDShop.category(cat);c.addPoints(p,RL.parse('liandong:test'),20);for(var i=1;i<=6;i++)c.getSkill('node_'+i).get().unlock(p);check('unlock_all/'+cat,c.getSpentPoints(p)===12);});
   Skills.importPlayerData(p,saved);check('skills_roundtrip',LDShop.category('combat').getSpentPoints(p)===0);
   LDShop.menu(p);check('menu_runs',true);
   // 重启复查使用真实玩家文件；保留已确认事务及库存。
   saveFake(p);
   LDShop.persist();LDShop.persist();
   var base=String(srv.getWorldPath(LevelRes.ROOT))+'/data/liandong_economy';
   var slotA=JsonIO.read(base+'.0.json'),slotB=JsonIO.read(base+'.1.json');
   JsonIO.write(base+'.'+(slotA.generation>slotB.generation?'0':'1')+'.json',{checksum:'damaged',payload:'partial'});
   var prior=JSON.stringify(LDShop.getLedger().players[id]);LDShop.load(srv);
   check('torn_slot_fallback',JSON.stringify(LDShop.getLedger().players[id])===prior);
   var finalLedger=LDShop.getLedger(),undo=JSON.parse(prior);undo.orders=0;
   finalLedger.pending[id]={tx:String(p.getPersistentData().getString('liandong_shop_tx')),before:undo};
   finalLedger.players['b699a398-9e31-4189-a77a-000000004b02']={day:'2026-10-28',orders:4};
   finalLedger.pending['b699a398-9e31-4189-a77a-000000004b02']={tx:'uncommitted-restart',before:{day:'2026-10-28',orders:0}};
   LDShop.persist();
   // 保存技能后、保存玩家库存前中断：下一次真正启动必须撤销未付费研习。
   var q=Factory.get(srv.overworld(),new Profile(UUID.fromString('b699a398-9e31-4189-a77a-000000004b03'),'LD4BSkillRollback'));
   q.getInventory().clearContent();q.getInventory().setItem(0,Item.of('lightmanscurrency:coin_gold',5));
   LDShop.category('fishing').erase(q);
   NativeIo.writeCompressed(q.saveWithoutId(new NBT()),String(srv.getWorldPath(LevelRes.PLAYER_DATA_DIR))+'/'+String(q.uuid)+'.dat');
   try{LDShop.transact(srv,q,'study','fishing','2026-10-28',()=>{throw Error('测试模拟玩家写入前中断');});}catch(err){check('interrupted_after_skill_save',String(err).indexOf('测试模拟')>=0);}
   JsonIO.write('kubejs/exported/stage4b-test.json',{checks:checks,failed:[],uuid:id,ledger:LDShop.getLedger().players[id],marker:String(p.getPersistentData().getString('liandong_shop_tx'))});
   console.info('[4B实测] 全部通过 '+Object.keys(checks).length+'项');
  } catch(err) {console.error('[4B实测] '+err);JsonIO.write('kubejs/exported/stage4b-test.json',{checks:checks,error:String(err)});}
  finally {if(added)players.remove(p);}
  } catch(err){console.error(err);}
  return 1;
 }));
});
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4b-restart-check').requires(s=>s.hasPermission(2)).executes(ctx=>{
 try {
  var srv=ctx.source.server,checks={},expected=JsonIO.read('kubejs/exported/stage4b-test.json');
  var UUID=Java.loadClass('java.util.UUID'),Profile=Java.loadClass('com.mojang.authlib.GameProfile');
  var p=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(srv.overworld(),new Profile(UUID.fromString(expected.uuid),'LD4BTest'));
  srv.getPlayerList().load(p);LDShop.load(srv);LDShop.recover(p);
  var second=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(srv.overworld(),new Profile(UUID.fromString('b699a398-9e31-4189-a77a-000000004b02'),'LD4BRestart'));
  LDShop.recover(second);
  checks.uncommitted_rollback=LDShop.getLedger().players[String(second.uuid)].orders===0;
  var q=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(srv.overworld(),new Profile(UUID.fromString('b699a398-9e31-4189-a77a-000000004b03'),'LD4BSkillRollback'));
  srv.getPlayerList().load(q);LDShop.recover(q);
  checks.skill_rollback=LDShop.category('fishing').getPoints(q,Java.loadClass('net.minecraft.resources.ResourceLocation').parse('liandong:study'))===0;
  checks.unpaid_inventory=LDShop.balance(LDShop.snapshot(q))===500;
  checks.pending_cleared=Object.keys(LDShop.getLedger().pending).length===0;
  var actual=LDShop.getLedger().players[expected.uuid],want=expected.ledger;
  checks.ledger=String(actual.day)===String(want.day)&&actual.orders===Number(want.orders)&&actual.earned===Number(want.earned)&&Object.keys(actual.used).length===Object.keys(want.used).length&&Object.keys(actual.used).every(k=>actual.used[k]===Number(want.used[k]))&&Object.keys(actual.trained).length===Object.keys(want.trained).length;
  checks.player_marker=String(p.getPersistentData().getString('liandong_shop_tx'))===expected.marker;
  checks.inventory=LDShop.balance(LDShop.snapshot(p))===1000;
  checks.study_points=LDShop.category('combat').getPoints(p,Java.loadClass('net.minecraft.resources.ResourceLocation').parse('liandong:study'))===2;
  var personal=Java.loadClass('dev.ftb.mods.ftbchunks.data.ClaimedChunkManagerImpl').getInstance().getPersonalData(p.uuid);
  checks.claim_persistence=personal!==null&&personal.getExtraClaimChunks()===64;
  var failed=Object.keys(checks).filter(k=>!checks[k]);
  JsonIO.write('kubejs/exported/stage4b-restart.json',{checks:checks,failed:failed});console.info('[4B重启] '+JSON.stringify(checks));
 }catch(err){console.error('[4B重启] '+err);}
 return 1;
})));
