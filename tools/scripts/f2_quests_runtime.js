// E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
// F2 对级：真实 ItemTask.test，三种物品的原源/原生格式并列检查；无玩家数据写入。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('f2-match').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var r={checks:{},items:[],empty_rewards:[]},check=function(k,v){r.checks[k]=!!v;if(!v)throw Error(k);};
 try{
 var s=ctx.source.server,file=Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE;
 var Stack=Java.loadClass('net.minecraft.world.item.ItemStack'),Task=Java.loadClass('dev.ftb.mods.ftbquests.quest.task.ItemTask'),Tag=Java.loadClass('net.minecraft.nbt.CompoundTag'),Parser=Java.loadClass('net.minecraft.nbt.TagParser'),ISC=Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer');
 var ids=['2B37484C4A60382E','1C0C05C21B4455A8','66E3540F80CD3C7F'],empty=['23EF9A7BE3EF2276','777F31EF268F7C4B','0A273CA74BC43899','2637C7229C30BEE8','7303EFABF0FEFD9B','250AC8E5B79B76E8','056A6C0819AC7CB6','6143F32D029846AE','256CDEE9AB1DD801'];
 file.forAllQuests(q=>{var id=String(q.getCodeString());if(empty.indexOf(id)>=0){check(id+'_empty_rewards',q.getRewards().isEmpty());r.empty_rewards.push(id);}if(ids.indexOf(id)<0)return;
 var task=q.getTasks().get(0),nbt=new Tag();task.writeData(nbt,s.registryAccess());nbt.getCompound('item').remove('components');var original=new Task(2,q);original.readData(nbt,s.registryAccess());
 var row={quest:id,target:String(task.getItemStack().save(s.registryAccess())),variants:[]};r.items.push(row);
 var run=function(label,stack){var a=!!original.test(stack),b=!!task.test(stack);row.variants.push({label:label,stack:String(stack.save(s.registryAccess())),source:a,native:b});check(id+'_'+label,a&&b);};
 check(id+'_wrong_item_rejected',!original.test(Item.of('minecraft:stone'))&&!task.test(Item.of('minecraft:stone')));
 if(id===ids[0]){var values=[];for(var i=0;i<8;i++){var stack=new Stack(task.getItemStack().getItem());var value=Number(stack.getItem().getStatComponent(stack,'slots','charm').initialValue());values.push(value);run('random_'+i,stack);}check(id+'_random_values_differ',values.some(v=>v!==values[0]));}
 else{var stack=new Stack(task.getItemStack().getItem());stack.getItem().initializeSpellContainer(stack);check(id+'_empty_native_container',ISC.get(stack).isEmpty());run('empty_book',stack);
 var tag=stack.save(s.registryAccess()),comp=tag.getCompound('components').getCompound('irons_spellbooks:spell_container');comp.put('data',Parser.parseTag('{data:[{id:"irons_spellbooks:firebolt",index:0,level:1,locked:0b}]}').getList('data',10));var filled=Stack.parseOptional(s.registryAccess(),tag);check(id+'_spell_really_installed',!filled.isEmpty()&&ISC.get(filled).getActiveSpellCount()===1);run('installed_firebolt',filled);}
 });check('all_three_items',r.items.length===3);check('all_nine_empty_rewards',r.empty_rewards.length===9);
 }catch(err){r.error=String(err);}
 r.failed=Object.keys(r.checks).filter(k=>!r.checks[k]);JsonIO.write('kubejs/exported/f2-match.json',r);console.info('F2 '+JSON.stringify({failed:r.failed,error:r.error,items:r.items.length}));return r.error?0:1;
})));
