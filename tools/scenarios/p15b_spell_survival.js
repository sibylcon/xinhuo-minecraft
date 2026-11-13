// PHASES: cancel,wait:8,control,wait:8,verify
// 生存 ServerPlayer 借用在线模拟玩家已协商连接，加入世界玩家列表，由原生 tick 驱动卷轴。
var P15Spell = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var checks = {}, notes = {}, error = '';
      var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      try {
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var Magic = Java.loadClass('io.redspace.ironsspellbooks.api.magic.MagicData');
        var Container = Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer');
        var Pre = Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellPreCastEvent');
        var Cast = Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellOnCastEvent');
        var Consumer = Java.loadClass('java.util.function.Consumer');
        var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
        if (phase === 'cancel') {
          var carrier = LDTest.online(server, {stayInWorld: true});
          var p = LDTest.player(server, "LDP15bSurvival"); p.connection = carrier.connection; world.addNewPlayer(p);
          var data = Magic.getPlayerMagicData(p);
          data.setMana(100); p.setHealth(1);
          var scroll = Item.of('irons_spellbooks:scroll');
          Container.createScrollContainer(Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry').getSpell('irons_spellbooks:heal'), 1, scroll);
          p.setItemInHand(Hand.MAIN_HAND, scroll);
          P15Spell = {p:p, data:data, pre:0, casts:0, cancel:true, startTick:Number(server.getTickCount())};
          P15Spell.listener = new Consumer({accept:function(ev){if (ev.getEntity() === p) {P15Spell.pre++; if(P15Spell.cancel) ev.setCanceled(true);}}});
          P15Spell.observer = new Consumer({accept:function(ev){if (ev.getEntity() === p) P15Spell.casts++;}});
          bus.addListener(Priority.HIGHEST, Pre, P15Spell.listener);
          bus.addListener(Priority.LOWEST, Cast, P15Spell.observer);
          P15Spell.before = {hp:Number(p.getHealth()), mana:Number(data.getMana()), count:Number(p.getMainHandItem().getCount())};
          notes.result = String(p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND));
          checks['取消真实右键到达前置'] = P15Spell.pre === 1;
        } else if (phase === 'control') {
          var p = P15Spell.p, data = P15Spell.data;
          P15Spell.cancelAfter = {hp:Number(p.getHealth()), mana:Number(data.getMana()), count:Number(p.getMainHandItem().getCount()), casts:P15Spell.casts, tick:Number(server.getTickCount())};
          checks['跨tick取消后无效果及资源变化'] = P15Spell.cancelAfter.hp === P15Spell.before.hp && P15Spell.cancelAfter.mana === P15Spell.before.mana && P15Spell.cancelAfter.count === P15Spell.before.count && P15Spell.casts === 0;
          P15Spell.cancel = false;
          P15Spell.controlBefore = {hp:Number(p.getHealth()), mana:Number(data.getMana()), count:Number(p.getMainHandItem().getCount())};
          notes.result = String(p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND));
          notes['取消前后'] = [P15Spell.before, P15Spell.cancelAfter];
        } else if (phase === 'verify') {
          var p = P15Spell.p, data = P15Spell.data;
          var after = {hp:Number(p.getHealth()), mana:Number(data.getMana()), count:Number(p.getMainHandItem().getCount()), casts:P15Spell.casts, pre:P15Spell.pre, tick:Number(server.getTickCount()), casting:data.isCasting(), creative:p.isCreative()};
          checks['放行后完整治疗效果'] = P15Spell.casts > 0 && after.hp > P15Spell.controlBefore.hp && !after.casting;
          checks['放行后卷轴或法力消耗'] = after.count < P15Spell.controlBefore.count || after.mana < P15Spell.controlBefore.mana;
          notes['放行前后'] = [P15Spell.controlBefore, after];
          notes['限制'] = '生存 ServerPlayer 借用已协商模拟连接并加入世界玩家列表；非图形客户端。';
        }
      } catch (err) { error=String(err); }
      if (phase === 'verify' || error) {
        if (P15Spell.listener) bus.unregister(P15Spell.listener);
        if (P15Spell.observer) bus.unregister(P15Spell.observer);
        if (P15Spell.p) world.removePlayerImmediately(P15Spell.p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED);
        LDTest.cleanup(server);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      return 1;
    })
)));
