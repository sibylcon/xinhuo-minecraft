// PHASES: run
// P15 只读能力探测。只改隔离场景世界，不改生产配置。
var LDP15 = {spawns: []};
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent'), event => {
  var mob = event.getEntity();
  if (Math.abs(mob.getX() - 8.5) > 1 || Math.abs(mob.getZ() - 8.5) > 1) return;
  var player = event.getLevel().getNearestPlayer(event.getX(), event.getY(), event.getZ(), -1, false);
  if (!player) return;
  var GenContext = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.GenContext');
  LDP15.spawns.push({player: String(player.getGameProfile().getName()), tier: String(GenContext.forPlayerAtPos(event.getLevel().getRandom(), player, mob.blockPosition()).tier())});
});
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario')
  .then(event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(source => source.hasPermission(2)).executes(context => {
    var server = context.source.server, world = server.overworld();
    var checks = {}, notes = {}, errors = [], players = [], mobs = [];
    function probe(name, action) {
      try { action(); } catch (error) { checks[name] = false; errors.push(name + ' ' + String(error)); }
    }
    try {
      probe('双玩家神化选档', () => {
        var Tier = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
        var Attachments = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Attachments');
        var GenContext = Java.loadClass('dev.shadowsoffire.apotheosis.tiers.GenContext');
        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
        var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
        var low = LDTest.player(server, 'LDP15Low'), high = LDTest.player(server, 'LDP15High');
        players.push(low, high);
        low.setPos(9, 90, 8); high.setPos(30, 90, 8);
        low.setData(Attachments.WORLD_TIER, Tier.HAVEN);
        high.setData(Attachments.WORLD_TIER, Tier.PINNACLE);
        world.addNewPlayer(low); world.addNewPlayer(high);
        checks['两个原生玩家同时在同世界'] = world.players.contains(low) && world.players.contains(high);
        checks['低高玩家档位各自保存'] = String(Tier.getTier(low)) === 'HAVEN' && String(Tier.getTier(high)) === 'PINNACLE';
        var pos = new Pos(8, 90, 8);
        var first = Type.ZOMBIE.spawn(world, pos, Spawn.NATURAL);
        if (first) mobs.push(first);
        low.setPos(30, 90, 8); high.setPos(9, 90, 8);
        var second = Type.ZOMBIE.spawn(world, pos, Spawn.NATURAL);
        if (second) mobs.push(second);
        notes['原生生成事件'] = LDP15.spawns;
        checks['原生生成事件随最近玩家选档'] = LDP15.spawns.length === 2 && LDP15.spawns[0].tier === 'HAVEN' && LDP15.spawns[1].tier === 'PINNACLE';
        // 探测服务器写档 API。准备状态不作为玩家操作证据。
        Tier.setTier(low, Tier.ASCENT);
        checks['服务器写档API生效'] = String(Tier.getTier(low)) === 'ASCENT' && String(GenContext.forPlayer(low).tier()) === 'ASCENT';
      });
      probe('铁魔法取消施法', () => {
        var player = LDTest.player(server, 'LDP15Spell');
        var Spell = Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry').getSpell('irons_spellbooks:heal');
        var Source = Java.loadClass('io.redspace.ironsspellbooks.api.spells.CastSource');
        var Pre = Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellPreCastEvent');
        var Cast = Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellOnCastEvent');
        var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
        var Consumer = Java.loadClass('java.util.function.Consumer');
        var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
        var before = 0, after = 0;
        var cancel = new Consumer({accept: function(e) { if (e.getEntity() === player) { before++; e.setCanceled(true); } }});
        var observe = new Consumer({accept: function(e) { if (e.getEntity() === player) after++; }});
        bus.addListener(Priority.HIGHEST, Pre, cancel);
        bus.addListener(Priority.LOWEST, Cast, observe);
        player.setHealth(1);
        try {
          var result = Spell.attemptInitiateCast(Item.of('minecraft:stick'), 1, world, player, Source.SCROLL, false, 'p15');
          checks['正常施法入口被前置取消'] = result === false && before === 1 && after === 0;
          before = 0; after = 0;
          Spell.castSpell(world, 1, player, Source.SPELLBOOK, false);
          checks['低层castSpell绕过前置事件'] = before === 0 && after === 1;
        }
        finally { bus.unregister(cancel); bus.unregister(observe); }
        notes['铁魔法事件计数'] = {pre: before, cast: after};
        notes['施法边界'] = 'attemptInitiateCast与低层castSpell分别核验，调用API属于原生对象探测，玩家右键施法未测。';
      });
      probe('运行时机器接口', () => {
        var Config = Java.loadClass('dev.shadowsoffire.apotheosis.AdventureConfig');
        notes['当前神化允许手动换档'] = Config.enableManualWorldTierChanges;
        notes['说明'] = '双玩家是LDTest原生ServerPlayer，生成走EntityType.spawn；未测真人联网、掉落分布、机器停产、护甲封印与新维度性能。';
        checks['运行时读取神化开关'] = typeof Config.enableManualWorldTierChanges === 'boolean';
      });
    } finally {
      mobs.forEach(mob => mob.discard());
      players.forEach(player => world.removePlayerImmediately(player, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
      LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: errors.join('\n')});
    return 1;
  }))));
