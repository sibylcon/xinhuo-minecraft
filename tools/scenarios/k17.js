// PHASES: open,wait:25,w1,wait:45,w2,wait:45,w3,wait:45,final
// K17 发布冒烟：真开终极门三连战（首领走生命归零的原生死亡，不模拟打法）、遗物装备效果、四类机器配方进运行时。
// 世界内 Create/Mekanism/Ars/蜂机器实际运转、Lootr 图形开箱不在本场景，记未测。
var K17 = {gate: null, online: null, seen: {}, pad: {x: 40, y: 200, z: 40}};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var phase = String(ctx.source.server && Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Living = Java.loadClass('net.minecraft.world.entity.LivingEntity');
    var GatewayEntity = Java.loadClass('dev.shadowsoffire.gateways.entity.GatewayEntity');
    var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
    var pad = K17.pad;
    var box = new AABB(pad.x - 48, pad.y - 16, pad.z - 48, pad.x + 48, pad.y + 32, pad.z + 48);
    function gates() { return world.getEntitiesOfClass(GatewayEntity, box); }
    function enemies() {
      var out = [];
      world.getEntitiesOfClass(Living, box).forEach(function (m) {
        var id = String(m.type);
        if (id.indexOf('cataclysm:') === 0) out.push(m);
      });
      return out;
    }
    function waveStep(n) {
      var list = gates();
      var g = list.size() ? list.get(0) : null;
      var ids = enemies().map(function (m) { return String(m.type); });
      notes['第' + n + '波'] = {门在: !!g, 波: g ? g.getWave() : -1, 进行中: g ? g.isWaveActive() : false, 剩余敌人: g ? g.getActiveEnemies() : -1, 实体: ids};
      checks['第' + n + '波门在且首领已出'] = !!g && ids.length > 0;
      ids.forEach(function (id) { K17.seen[id] = true; });
      enemies().forEach(function (m) { m.setHealth(0); m.die(world.damageSources().genericKill()); });
    }
    try {
      if (phase === 'open') {
        var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
        var Dir = Java.loadClass('net.minecraft.core.Direction');
        var BP = Java.loadClass('net.minecraft.core.BlockPos');
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var Curios = Java.loadClass('top.theillusivec4.curios.api.CuriosApi');
        var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
        var Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
        // 四类机器的火种配方都要被各自模组解析进运行时
        var names = ['imbue_gem', 'imbue_diamond', 'imbue_gold', 'react_dirt', 'react_cobble', 'react_sand', 'mix_brick', 'spin_comb_block', 'spin_wax'];
        var loaded = {};
        names.forEach(function (n) {
          var h = server.recipeManager.byKey(RL.parse('liandong:tinder/' + n));
          loaded[n] = h.isPresent() ? String(h.get().value()).split('@')[0] : null;
          checks['火种配方运行时可用 ' + n] = h.isPresent();
        });
        notes['火种配方类型'] = loaded;
        // 门珍珠取自合成配方产物，不另造
        var recipe = server.recipeManager.byKey(RL.parse('liandong:gateways/epoch_1'));
        checks['门配方运行时可用'] = recipe.isPresent();
        if (!recipe.isPresent()) throw Error('门配方缺失');
        var pearl = recipe.get().value().getResultItem(server.registryAccess()).copy();
        for (var cx = (pad.x - 32) >> 4; cx <= (pad.x + 32) >> 4; cx++)
          for (var cz = (pad.z - 32) >> 4; cz <= (pad.z + 32) >> 4; cz++) world.setChunkForced(cx, cz, true);
        for (var x = pad.x - 24; x <= pad.x + 24; x++)
          for (var z = pad.z - 24; z <= pad.z + 24; z++) world.setBlock(new BP(x, pad.y, z), Blocks.STONE.defaultBlockState(), 2);
        var p = LDTest.online(server, {stayInWorld: true});
        K17.online = p;
        p.teleportTo(pad.x + 0.5, pad.y + 1, pad.z + 12.5);
        // 遗物：放进真实 Curios 槽位，让 Curios 自己算属性
        var Gateways = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry');
        var Reward = Java.loadClass('dev.shadowsoffire.gateways.gate.Reward$StackReward');
        var relic = null;
        Gateways.INSTANCE.getValue(RL.parse('liandong:epoch_1')).rewards().forEach(function (r) {
          if (r instanceof Reward && String(r.stack().id) === 'kubejs:epoch_relic_1') relic = r.stack().copy();
        });
        checks['门奖励解析出遗物'] = relic != null && String(relic.id) === 'kubejs:epoch_relic_1';
        var attackBefore = p.getAttributeValue(Attr.ATTACK_DAMAGE), healthBefore = p.getAttributeValue(Attr.MAX_HEALTH);
        var handler = Curios.getCuriosInventory(p).get().getStacksHandler('epoch_relic');
        checks['遗物槽位存在'] = handler.isPresent();
        if (handler.isPresent()) {
          handler.get().getStacks().setStackInSlot(0, relic);
          K17.before = {attack: attackBefore, health: healthBefore};
        }
        p.setItemInHand(Hand.MAIN_HAND, pearl);
        var hit = new Hit(new Vec(pad.x + 0.5, pad.y + 1, pad.z + 0.5), Dir.UP, new BP(pad.x, pad.y, pad.z), false);
        var used = String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit));
        notes['开门'] = used;
        checks['珍珠右键被消耗'] = used === 'CONSUME';
      } else if (phase === 'w1') {
        // Curios 在服务器 tick 事件里结算属性，隔一阶段再读
        var A = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes'), q = K17.online;
        var att = q.getAttributeValue(A.ATTACK_DAMAGE), hp = q.getAttributeValue(A.MAX_HEALTH);
        notes['遗物属性'] = {攻击: [K17.before.attack, att], 生命: [K17.before.health, hp]};
        checks['遗物装备后攻击上升生命下降'] = att > K17.before.attack && hp < K17.before.health;
        waveStep(1);
      }
      else if (phase === 'w2') waveStep(2);
      else if (phase === 'w3') waveStep(3);
      else if (phase === 'final') {
        var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
        var drops = [];
        world.getEntitiesOfClass(ItemEntity, box).forEach(function (i) { drops.push(String(i.item.id)); });
        notes['掉落'] = drops;
        notes['三波首领'] = Object.keys(K17.seen);
        checks['三首领都出现'] = ['cataclysm:ancient_remnant', 'cataclysm:maledictus', 'cataclysm:ignis'].every(function (id) { return K17.seen[id]; });
        checks['打完门关闭'] = gates().size() === 0;
        checks['地上掉纪元遗物'] = drops.indexOf('kubejs:epoch_relic_1') >= 0;
        var left = LDTest.cleanup(server);
        if (left.length) notes['夹具清理'] = left;
      }
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
