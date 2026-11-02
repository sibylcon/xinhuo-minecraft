// E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
// E2b 原生任务/玩家/队伍；只部署到本地测试服，不进 pack。
ServerEvents.commandRegistry(e=>{
 ['initial','restart','final'].forEach(phase=>e.register(e.commands.literal('e2b-'+phase).requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server, report={phase:phase,time:Date.now(),checks:{},steps:[],scope:'对级：非联网原生ServerPlayer、FTB原生队伍和提交/领取接口；无图形客户端'}, state=JsonIO.read('kubejs/exported/e2b-state.json')||{};
 function check(k,v){report.checks[k]=!!v;if(!v)throw Error(k);}
 var finish=function(){report.failed=Object.keys(report.checks).filter(k=>!report.checks[k]);JsonIO.write('kubejs/exported/e2b-'+phase+'.json',report);console.info('E2B '+phase+' '+JSON.stringify({checks:report.checks,error:report.error}));};
 try{
  var UUID=Java.loadClass('java.util.UUID'),GP=Java.loadClass('com.mojang.authlib.GameProfile'),SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),CI=Java.loadClass('net.minecraft.server.level.ClientInformation');
  var file=Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE,mgr=Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager();
  var Summary=Java.loadClass('dev.ftb.mods.ftbquests.util.PlayerInventorySummary'), Long=Java.loadClass('java.lang.Long'),TK=Java.loadClass('dev.ftb.mods.ftbquests.quest.translation.TranslationKey');
  var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'),IO=Java.loadClass('net.minecraft.nbt.NbtIo'),NA=Java.loadClass('net.minecraft.nbt.NbtAccounter');
  var fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(s.overworld(),new GP(UUID.randomUUID(),'E2BConnection'));
  var player=function(key,name){if(!state[key])state[key]=String(UUID.randomUUID());var p=new SP(s,s.overworld(),new GP(UUID.fromString(state[key]),name),CI.createDefault());p.connection=fake.connection;if(phase!=='initial')p.load(IO.readCompressed('kubejs/exported/e2b-'+key+'.dat',NA.unlimitedHeap()));return p;};
  var a=player('a','E2B_A'),b=player('b','E2B_B');
  if(phase==='initial'){
   mgr.playerLoggedIn(null,a.uuid,'E2B_A');mgr.playerLoggedIn(null,b.uuid,'E2B_B');
   var party=mgr.createParty(a.uuid,null,'E2B_'+String(a.uuid).substring(0,8),null,null);party.join(null,b.getGameProfile());state.team=String(party.id);
  }
  var td=file.getOrCreateTeamData(UUID.fromString(state.team));
  check('same_native_team',mgr.arePlayersInSameTeam(a.uuid,b.uuid));
  var q=function(id){var found=null;file.forAllQuests(x=>{if(String(x.getCodeString())===id)found=x;});if(!found)throw Error('unknown quest '+id);return found;};
  check('T2_completed_when_resumed',phase==='initial'||td.isCompleted(q('6200000000000005')));
  var bal=function(p){return LDShop.balance(LDShop.snapshot(p));};
  var points=function(p){return LDShop.category('farming').getPoints(p,Java.loadClass('net.minecraft.resources.ResourceLocation').parse('liandong:quest'));};
  var log=function(label){report.steps.push({label:label,a_copper:bal(a),b_copper:bal(b),a_points:points(a),b_points:points(b),p3_cooldown:Number(td.getMilliSecondsUntilRepeatable(q('62B0000000000008'))),team_nbt:String(td.serializeNBT())});};
  var submit=function(id,item){var quest=q(id),task=quest.getTasksAsList().get(0);a.getInventory().setStackInSlot(0,Item.of(item,1));Summary.build(a);if(td.canStartTasks(quest))file.withPlayerContext(a,()=>task.submitTask(td,a,Item.empty));return td.isCompleted(quest);};
  var claim=function(id,p){var quest=q(id);quest.getRewards().forEach(r=>{if(String(td.getClaimType(p.uuid,r))==='CAN_CLAIM')file.withPlayerContext(p,()=>td.claimReward(p,r,false));});};
  var t1='6200000000000002',p1='62B0000000000001',p2='62B0000000000005',t3='6200000000000008',p3='62B0000000000008';
  report.loaded={chapters:file.getAllChapters().size(),quests:[] ,fallback:String(file.getFallbackLocale()),default_consume:file.isDefaultTeamConsumeItems(),default_auto:String(file.getDefaultRewardAutoClaim())};file.getAllChapters().forEach(c=>report.loaded.quests.push({filename:String(c.getCodeString()),quests:c.getQuests().size()}));
  report.fallback_title=String(file.getTranslationManager().getStringTranslation(q(t1),'en_us',TK.TITLE).orElse(''));
  check('loaded_2_chapters',report.loaded.chapters===2);check('english_fallback_chinese',report.fallback_title==='准备公会时钟');
  var persist=function(){
  [a,b].forEach((p,i)=>IO.writeCompressed(p.saveWithoutId(new NBT()),'kubejs/exported/e2b-'+(i===0?'a':'b')+'.dat'));
  td.saveIfChanged();mgr.saveNow();JsonIO.write('kubejs/exported/e2b-state.json',state);
  };
  if(phase==='initial'){
   log('baseline');check('T1_submit',submit(t1,'minecraft:clock'));claim(t1,a);claim(t1,b);log('T1_claim');check('T1_each_10',bal(a)===10&&bal(b)===10);
   check('P1_submit',submit(p1,'minecraft:wheat'));claim(p1,a);claim(p1,b);log('P1_claim');check('P1_each_plus13',bal(a)===23&&bal(b)===23);
   check('P2_submit',submit(p2,'minecraft:carrot'));claim(p2,a);claim(p2,b);s.scheduleInTicks(2,()=>{try{log('P2_claim');check('P2_each_plus1',points(a)===1&&points(b)===1);
   report.points_get={a:s.getCommands().getDispatcher().execute('puffish_skills points get @s liandong:farming liandong:quest',a.createCommandSourceStack().withPermission(2)),b:s.getCommands().getDispatcher().execute('puffish_skills points get @s liandong:farming liandong:quest',b.createCommandSourceStack().withPermission(2))};check('native_points_get',report.points_get.a===1&&report.points_get.b===1);
   q('6200000000000005').getTasksAsList().get(0).submitTask(td,a,Item.empty);check('T2_checkmark',td.isCompleted(q('6200000000000005')));
   check('T3_submit',submit(t3,'minecraft:stone'));claim(t3,a);claim(t3,b);log('T3_A_then_B');check('T3_team_only1_reset',bal(a)===24&&bal(b)===23&&!td.isCompleted(q(t3)));check('T3_cooldown_block',!submit(t3,'minecraft:stone'));
   check('P3_submit',submit(p3,'minecraft:stone'));claim(p3,a);log('P3_first_claim');state.deadline=Date.now()+Number(td.getMilliSecondsUntilRepeatable(q(p3)));check('P3_cooldown_block',!submit(p3,'minecraft:stone'));check('P3_repeatable_key',String(td.serializeNBT()).indexOf('repeatable')>=0&&td.getMilliSecondsUntilRepeatable(q(p3))>0);
   persist();}catch(err){report.error=String(err);}finish();});return 1;
  }else if(phase==='restart'){
   log('after_restart');check('P3_restart_cooldown',td.getMilliSecondsUntilRepeatable(q(p3))>0);check('P3_restart_submit_blocked',!submit(p3,'minecraft:stone'));check('P3_restart_repeatable_key',String(td.serializeNBT()).indexOf('repeatable')>=0);
  }else{
   log('before_second_submit');check('P3_600s_elapsed',td.getMilliSecondsUntilRepeatable(q(p3))===0);var before=bal(a)+bal(b);check('P3_second_submit',submit(p3,'minecraft:stone'));claim(p3,b);log('P3_second_claim_by_B');check('P3_second_plus1',bal(a)+bal(b)===before+1);check('P3_new_cooldown',td.getMilliSecondsUntilRepeatable(q(p3))>0);
  }
  persist();
 }catch(err){report.error=String(err);console.error('E2B '+err);}
 finish();return 1;
 })));
});
