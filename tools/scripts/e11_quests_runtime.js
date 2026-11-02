// E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
// E11 本地对级探针。开服用生产9脚本；开服后复制本文件并reload，测完删除副本。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('e11-claims').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,report={time:Date.now(),scope:'非联网原生ServerPlayer，真实change_progress命令、CAN_CLAIM与原生tick；不代表自然完成或图形客户端',checks:{},claims:[]};
 var check=function(k,v){report.checks[k]=!!v;if(!v)throw Error(k);};
 var finish=function(){report.failed=Object.keys(report.checks).filter(k=>!report.checks[k]);JsonIO.write('kubejs/exported/e11-claims.json',report);console.info('E11 '+JSON.stringify({failed:report.failed,error:report.error,claims:report.claims.length}));};
 try{
 var UUID=Java.loadClass('java.util.UUID'),GP=Java.loadClass('com.mojang.authlib.GameProfile'),SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),CI=Java.loadClass('net.minecraft.server.level.ClientInformation');
 var file=Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE,mgr=Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager(),TK=Java.loadClass('dev.ftb.mods.ftbquests.quest.translation.TranslationKey');
 var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'),IO=Java.loadClass('net.minecraft.nbt.NbtIo');
 var fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').get(s.overworld(),new GP(UUID.randomUUID(),'E11Connection'));
 var p=new SP(s,s.overworld(),new GP(UUID.randomUUID(),'E11_A'),CI.createDefault());p.connection=fake.connection;
 mgr.playerLoggedIn(null,p.uuid,'E11_A');var party=mgr.createParty(p.uuid,null,'E11_'+String(p.uuid).substring(0,8),null,null);var td=file.getOrCreateTeamData(party.id);
 report.player=String(p.uuid);report.team=String(party.id);report.loaded={chapters:Number(file.getAllChapters().size()),quests:0,by_chapter:[]};file.getAllChapters().forEach(c=>{var n=Number(c.getQuests().size());report.loaded.quests+=n;report.loaded.by_chapter.push({id:String(c.getCodeString()),count:n});});check('loaded_8_151',report.loaded.chapters===8&&report.loaded.quests===151);
 var cats=['combat','mining','farming','fishing','husbandry','engineering'];
 var command=function(cmd){return Number(s.getCommands().getDispatcher().execute(cmd,p.createCommandSourceStack().withPermission(2)));};
 var snapshot=function(){var inv={},points={};for(var i=0;i<36;i++){var it=p.getInventory().getItem(i);if(!it.isEmpty()){var id=String(it.id);inv[id]=(inv[id]||0)+Number(it.count);}}cats.forEach(c=>points[c]=command('puffish_skills points get @s liandong:'+c+' liandong:quest'));return {copper:Number(LDShop.balance(LDShop.snapshot(p))),items:inv,points:points};};
 var input=JsonIO.read('kubejs/exported/e11-input.json'),ix=0;
 var run=function(){try{
 if(ix>=input.quests.length){IO.writeCompressed(p.saveWithoutId(new NBT()),'kubejs/exported/e11-a.dat');td.saveIfChanged();mgr.saveNow();check('all_15_sampled',report.claims.length===15);finish();return;}
 var spec=input.quests[ix++],quest=null;file.forAllQuests(q=>{if(String(q.getCodeString())===spec.id)quest=q;});check(spec.id+'_exists',quest!==null);
 var row={chapter:spec.chapter,id:spec.id,title:spec.title,expected_rewards:spec.rewards,before:snapshot(),claimed:[]};report.claims.push(row);
 row.zh_title=String(file.getTranslationManager().getStringTranslation(quest,'zh_cn',TK.TITLE).orElse(''));row.zh_desc=[];file.getTranslationManager().getStringListTranslation(quest,'zh_cn',TK.QUEST_DESC).get().forEach(line=>row.zh_desc.push(String(line)));
 var sourceDesc=[];spec.desc.forEach(line=>sourceDesc.push(String(line)));row.source_desc=sourceDesc;
 check(spec.id+'_title',row.zh_title.length>0&&row.zh_title===spec.title);check(spec.id+'_desc',row.zh_desc.length>0&&JSON.stringify(row.zh_desc)===JSON.stringify(sourceDesc));
 row.complete_command='ftbquests change_progress @s complete '+spec.id;row.command_result=command(row.complete_command);check(spec.id+'_completed',td.isCompleted(quest));
 quest.getRewards().forEach(r=>{check(spec.id+'_'+String(r.getCodeString())+'_claimable',String(td.getClaimType(p.uuid,r))==='CAN_CLAIM');file.withPlayerContext(p,()=>td.claimReward(p,r,false));row.claimed.push(String(r.getCodeString()));});
 s.scheduleInTicks(3,()=>{try{row.after=snapshot();var expectedItems={},expectedPoints={},copper=0;cats.forEach(c=>expectedPoints[c]=0);spec.rewards.forEach(r=>{if(r.type==='item'){var id=String(r.item.id),count=Number(r.count||r.item.count||1);expectedItems[id]=(expectedItems[id]||0)+count;if(id==='lightmanscurrency:coin_copper')copper+=count;}else{var m=String(r.command).match(/liandong:([a-z_]+) (\d+) liandong:quest/);if(!m)throw Error('unknown command '+r.command);expectedPoints[m[1]]+=Number(m[2]);}});
 row.delta={copper:row.after.copper-row.before.copper,items:{},points:{}};var ids={};Object.keys(row.before.items).concat(Object.keys(row.after.items)).forEach(id=>ids[id]=true);Object.keys(ids).forEach(id=>{var delta=(row.after.items[id]||0)-(row.before.items[id]||0);if(delta)row.delta.items[id]=delta;});cats.forEach(c=>row.delta.points[c]=row.after.points[c]-row.before.points[c]);
 check(spec.id+'_copper',row.delta.copper===copper);Object.keys(ids).concat(Object.keys(expectedItems)).forEach(id=>check(spec.id+'_item_'+id,(row.delta.items[id]||0)===(expectedItems[id]||0)));cats.forEach(c=>check(spec.id+'_points_'+c,row.delta.points[c]===expectedPoints[c]));row.ok=true;run();}catch(err){report.error=String(err);finish();}});
 }catch(err){report.error=String(err);finish();}};
 run();return 1;
 }catch(err){report.error=String(err);finish();return 0;}
})));
