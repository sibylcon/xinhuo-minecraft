// 只读验收；真实服不生成测试玩家或奖励。
function ldAudit(srv) {
 var checks={},attributes={};
 var CoinVal=Java.loadClass('io.github.lightman314.lightmanscurrency.api.money.value.builtin.CoinValue');
 LDShop.load(srv);
 LDShop.cats.forEach(cat=>{
   checks['category/'+cat]=LDShop.category(cat).streamSkills().count()===0;
 });
 checks['skills/config']=LDSkills.cfg.version===1;
 checks['market/k']=Number(LDShop.cfg.system.market_k)>0;
 checks['market/featured_mult']=Number(LDShop.cfg.system.featured_mult)>=1 && Number(LDShop.cfg.system.featured_mult)<=2;
 checks['market/featured_count']=Number(LDShop.cfg.system.featured_count)===3 && LDShop.featured().length===3;
 Object.keys(LDShop.cfg.orders).forEach(k=>checks['order/'+k]=!Item.of(LDShop.cfg.orders[k].item).isEmpty());
 Object.keys(LDShop.cfg.goods).forEach(k=>checks['goods/'+k]=!Item.of(LDShop.cfg.goods[k].item).isEmpty());
 ['copper','iron','gold','emerald','diamond','netherite'].forEach((c,i)=>checks['currency/'+c]=CoinVal.fromItemOrValue(Item.of('lightmanscurrency:coin_'+c).getItem(),1,0).getCoreValue()===Math.pow(10,i));
 var LC=Java.loadClass('io.github.lightman314.lightmanscurrency.LCConfig');
 checks.claim_purchase_enabled=String(LC.SERVER.claimingAllowClaimPurchase.get())==='true';
 checks.claim_price=LC.SERVER.claimingClaimPrice.get().getCoreValue()===200;
 checks.claim_limit=Number(LC.SERVER.claimingMaxClaimCount.get())===64;
 checks.forceload_disabled=String(LC.SERVER.claimingAllowForceloadPurchase.get())==='false';
 checks.interest_disabled=Number(LC.SERVER.bankAccountInterestRate.get())===0;
 checks.native_terminal=String(LC.SERVER.openTerminalCommand.get())==='true';
 checks.mint_config_disabled=String(LC.COMMON.coinMintCanMint.get())==='false';
 checks.melt_config_disabled=String(LC.COMMON.coinMintCanMelt.get())==='false';
 checks.mob_money_disabled=String(LC.COMMON.enableEntityDrops.get())==='false';
 var commands=srv.getCommands().getDispatcher().getRoot();
 ['guild','lcclaims','lcterminal','puffish_skills'].forEach(c=>checks['command/'+c]=commands.getChild(c)!==null);
 var failed=Object.keys(checks).filter(k=>!checks[k]);
 var result={checks:checks,failed:failed,attributes:attributes};
 JsonIO.write('kubejs/exported/liandong-economy-audit.json',result);
 console.info('[4B验收] '+Object.keys(checks).length+'项，失败 '+failed.length);
 return failed.length===0?1:0;
}
ServerEvents.loaded(e=>e.server.scheduleInTicks(40,()=>ldAudit(e.server)));
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('guild-audit').requires(s=>s.hasPermission(2)).executes(c=>ldAudit(c.source.server))));
ServerEvents.afterRecipes(e=>{
 var checks={mint_disabled:e.countRecipes({type:'lightmanscurrency:coin_mint'})===0};
 JsonIO.write('kubejs/exported/liandong-currency-recipes.json',checks);
 if(!checks.mint_disabled)console.error('[4B验收] 铸币旁路仍存在');
});
