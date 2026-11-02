// E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
// E10 本地专用：原生 ServerPlayer/FTB 队伍/提交/领奖；不部署 pack。
ServerEvents.commandRegistry(e=>{
 ['initial','restart','final'].forEach(phase=>e.register(e.commands.literal('e10-'+phase).requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,report={phase:phase,time:Date.now(),checks:{},steps:[],scope:'对级：非联网原生ServerPlayer；物品走submitTask，讨伐走KillTask.kill；仅前置用forceProgress，不代替真人/自然击杀'},state=JsonIO.read('kubejs/exported/e10-state.json')||{};
 function check(k,v){report.checks[k]=!!v;if(!v)throw Error(k);}
 try{
 var UUID=Java.loadClass('java.util.UUID'),GP=Java.loadClass('com.mojang.authlib.GameProfile'),SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),CI=Java.loadClass('net.minecraft.server.level.ClientInformation');
 var file=Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE,mgr=Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager(),Summary=Java.loadClass('dev.ftb.mods.ftbquests.util.PlayerInventorySummary');
 var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'),IO=Java.loadClass('net.minecraft.nbt.NbtIo'),NA=Java.loadClass('net.minecraft.nbt.NbtAccounter');
 var fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(s.overworld(),new GP(UUID.randomUUID(),'E10Connection'));
 var createPlayer=function(key,name){if(!state[key])state[key]=String(UUID.randomUUID());var p=new SP(s,s.overworld(),new GP(UUID.fromString(state[key]),name),CI.createDefault());p.connection=fake.connection;if(phase!=='initial')p.load(IO.readCompressed('kubejs/exported/e10-'+key+'.dat',NA.unlimitedHeap()));return p;}
 var a=createPlayer('a','E10_A'),b=createPlayer('b','E10_B');
 if(phase==='initial'){mgr.playerLoggedIn(null,a.uuid,'E10_A');mgr.playerLoggedIn(null,b.uuid,'E10_B');var party=mgr.createParty(a.uuid,null,'E10_'+String(a.uuid).substring(0,8),null,null);party.join(null,b.getGameProfile());state.team=String(party.id);}
 var td=file.getOrCreateTeamData(UUID.fromString(state.team)),input=JsonIO.read('kubejs/exported/e10-input.json');
 var q=function(id){var found=null;file.forAllQuests(x=>{if(String(x.getCodeString())===id)found=x;});if(!found)throw Error('unknown '+id);return found;}
 var bal=function(p){return LDShop.balance(LDShop.snapshot(p));}
 var inventory=function(p){var r=[];for(var i=0;i<36;i++){var it=p.getInventory().getItem(i);if(!it.isEmpty())r.push({slot:i,id:String(it.id),count:Number(it.count)});}return r;}
 var log=function(label,quest){var progress=[];quest.getTasksAsList().forEach(t=>progress.push(Number(td.getProgress(t))));report.steps.push({label:label,quest:String(quest.getCodeString()),a_copper:bal(a),b_copper:bal(b),a_inventory:inventory(a),b_inventory:inventory(b),completed:td.isCompleted(quest),progress:progress,cooldown_ms:Number(td.getMilliSecondsUntilRepeatable(quest)),team_nbt:String(td.serializeNBT())});}
 var claim=function(quest,p){var claimed=0;quest.getRewards().forEach(r=>{if(String(td.getClaimType(p.uuid,r))==='CAN_CLAIM'){file.withPlayerContext(p,()=>td.claimReward(p,r,false));claimed++;}});return claimed;}
 var submit=function(spec,p){var quest=q(spec.id);var slot=30;spec.tasks.forEach(t=>{if(t.type==='item')p.getInventory().setStackInSlot(slot++,Item.of(t.item.id,t.count));});Summary.build(p);log('prepared_'+String(p.username),quest);if(td.canStartTasks(quest)){
 var ti=0;quest.getTasksAsList().forEach(task=>{var i=ti++;if(spec.tasks[i].type==='item')file.withPlayerContext(p,()=>task.submitTask(td,p,Item.empty));else{var E=Java.loadClass('net.minecraft.world.entity.EntityType'),entity=(i===0?E.ZOMBIE:E.SKELETON).create(s.overworld());for(var k=0;k<20;k++)task.kill(td,entity);}});
 }log('submitted_'+String(p.username),quest);return td.isCompleted(quest);}
 check('same_native_team',mgr.arePlayersInSameTeam(a.uuid,b.uuid));
 report.loaded_chapters=Number(file.getAllChapters().size());check('eight_chapters_loaded',report.loaded_chapters===8);
 if(phase==='initial'){
 // 仅解锁依赖；悬赏的完成及冷却测试均走正常入口。
 var PC=Java.loadClass('dev.ftb.mods.ftbquests.util.ProgressChange');q('78EDA39B7DE4E26B').forceProgress(td,new PC(q('78EDA39B7DE4E26B'),a.uuid).setReset(false));
 check('pioneer_end_unlocked',td.isCompleted(q('78EDA39B7DE4E26B')));
 var ix=0;input.quests.forEach(spec=>{var index=ix++;var quest=q(spec.id),prefix='q'+index+'_';check(prefix+'submit',submit(spec,a));if(index<3)check(prefix+'items_consumed',a.getInventory().getItem(30).isEmpty()&&a.getInventory().getItem(31).isEmpty());
 var before=bal(a);log('before_A_claim',quest);check(prefix+'A_claimed',claim(quest,a)===1);log('after_A_claim',quest);check(prefix+'paid_15',bal(a)===before+15);check(prefix+'team_reset',!td.isCompleted(quest));check(prefix+'B_cannot_claim',claim(quest,b)===0&&bal(b)===0);log('after_B_attempt',quest);check(prefix+'cooldown_blocks',!submit(spec,a));check(prefix+'repeatable_key',String(td.serializeNBT()).indexOf('repeatable')>=0&&td.getMilliSecondsUntilRepeatable(quest)>0);});
 state.deadline=Date.now()+600000;check('first_total_60',bal(a)===60&&bal(b)===0);
 }else if(phase==='restart'){
 var ix=0;input.quests.forEach(spec=>{var index=ix++;var quest=q(spec.id);log('after_restart',quest);check('q'+index+'_cooldown_persisted',td.getMilliSecondsUntilRepeatable(quest)>0);check('q'+index+'_repeatable_key',String(td.serializeNBT()).indexOf('repeatable')>=0);check('q'+index+'_restart_blocks_submit',!submit(spec,a));});
 }else{
 var before=bal(a)+bal(b);var ix=0;input.quests.forEach(spec=>{var index=ix++;var quest=q(spec.id);log('before_second_round',quest);check('q'+index+'_600s_elapsed',td.getMilliSecondsUntilRepeatable(quest)===0);check('q'+index+'_second_submit',submit(spec,b));check('q'+index+'_B_claim',claim(quest,b)===1);log('second_claim_by_B',quest);check('q'+index+'_new_cooldown',td.getMilliSecondsUntilRepeatable(quest)>0);});check('second_total_plus60',bal(a)+bal(b)===before+60&&bal(a)===60&&bal(b)===60);
 }
 [a,b].forEach((p,i)=>IO.writeCompressed(p.saveWithoutId(new NBT()),'kubejs/exported/e10-'+(i===0?'a':'b')+'.dat'));td.saveIfChanged();mgr.saveNow();JsonIO.write('kubejs/exported/e10-state.json',state);
 }catch(err){report.error=String(err);console.error('E10 '+err);}
 report.failed=Object.keys(report.checks).filter(k=>!report.checks[k]);JsonIO.write('kubejs/exported/e10-'+phase+'.json',report);console.info('E10 '+phase+' '+JSON.stringify({checks:report.checks,error:report.error}));return 1;
 })));
});
