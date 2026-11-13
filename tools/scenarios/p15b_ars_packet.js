// PHASES: run
// 模拟客户端发送的 PacketCastSpell 并调用原生服务端收包路径；并非图形客户端实测。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(s => s.hasPermission(2)).executes(ctx => {
  var server=ctx.source.server, world=server.overworld(), checks={}, notes={}, error='', listeners=[];
  var bus=Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
  try {
   var Hand=Java.loadClass('net.minecraft.world.InteractionHand');
   var Spell=Java.loadClass('com.hollingsworth.arsnouveau.api.spell.Spell');
   var list=new (Java.loadClass('java.util.ArrayList'))();
   list.add(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.method.MethodSelf').INSTANCE);
   list.add(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal').INSTANCE);
   var spell=new Spell().setRecipe(list);
   notes['准备']={valid:spell.isValid(),size:spell.size(),cost:spell.getCost()};
   checks['单签名路径构造有效法术']=spell.isValid() && spell.size()===2;
   var book=Item.of('ars_nouveau:archmage_spell_book');
   book.getItem().getSpellCaster(book).setSpell(spell).saveToStack(book);
   var p=LDTest.online(server,{stayInWorld:true}); p.setHealth(1); p.setItemInHand(Hand.MAIN_HAND,book);
   var mana=Java.loadClass('com.hollingsworth.arsnouveau.setup.registry.CapabilityRegistry').getMana(p);
   mana.setMaxMana(1000); mana.setMana(1000);
   var Event=Java.loadClass('com.hollingsworth.arsnouveau.api.event.SpellCastEvent');
   var Priority=Java.loadClass('net.neoforged.bus.api.EventPriority');
   var Consumer=Java.loadClass('java.util.function.Consumer');
   var count=0, cancel=true;
   var obs=new Consumer({accept:function(ev){if(ev.getEntity()===p){count++; if(cancel) ev.setCanceled(true);}}});
   bus.addListener(Priority.HIGHEST,Event,obs); listeners.push(obs);
   var send=function(){
    var buf=p.connection.getConnection().channel().alloc().buffer();
    var rb=new (Java.loadClass('net.minecraft.network.RegistryFriendlyByteBuf'))(buf,server.registryAccess());
    rb.writeInt(0); rb.writeFloat(0); rb.writeFloat(0); rb.writeEnum(Hand.MAIN_HAND); rb.writeBoolean(false);
    var packet=new (Java.loadClass('com.hollingsworth.arsnouveau.common.network.PacketCastSpell'))(rb);
    try {packet.onServerReceived(server,p);} finally {buf.release();}
   };
   var before={hp:Number(p.getHealth()),mana:Number(mana.getCurrentMana())}; send();
   var canceled={hp:Number(p.getHealth()),mana:Number(mana.getCurrentMana()),events:count};
   checks['取消收包施法无效果且不扣魔力']=count===1 && canceled.hp===before.hp && canceled.mana===before.mana;
   cancel=false; send();
   var after={hp:Number(p.getHealth()),mana:Number(mana.getCurrentMana()),events:count,creative:p.isCreative()};
   checks['放行收包施法产生治疗']=count===2 && after.hp>canceled.hp;
   checks['放行收包施法消耗魔力']=after.mana<canceled.mana;
   notes['观测']={before:before,canceled:canceled,after:after};
   notes['限制']='模拟协议字节并直接调用原生收包处理器；不是图形客户端真实操作，仅自我治疗。';
  } catch(err){error=String(err);}
  finally {listeners.forEach(c=>bus.unregister(c)); LDTest.cleanup(server);}
  JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
 })
)));
