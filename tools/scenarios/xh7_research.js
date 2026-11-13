// PHASES: setup,wait:3,begin,wait:3,interfere,wait:3,observed,wait:72,finish
// 原料与场地由夹具提供；所有放置、合成、投料和检查均走真实玩家动作。
var LDXH7ResearchTest = {checks: {}, notes: {}, players: [], forced: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
  var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), server = ctx.source.server, world = server.overworld();
  var s = LDXH7ResearchTest, checks = s.checks, notes = s.notes;
  var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
  var Dir = Java.loadClass('net.minecraft.core.Direction'), Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
  function run(label, fn) { try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); } }
  function fresh(name) { var p = LDTest.player(server, name); p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL); p.initInventoryMenu(); LDLevel.refresh(p); s.players.push(p); return p; }
  function right(p, pos) { p.setPos(pos.x + 0.5, pos.y, pos.z + 2.5); return p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, new Hit(new Vec(pos.x + 0.5, pos.y + 1, pos.z + 0.5), Dir.UP, pos, false)); }
  function place(p, pos, id) { world.getBlock(pos.x, pos.y - 1, pos.z).set('minecraft:stone'); world.getBlock(pos.x, pos.y, pos.z).set('minecraft:air'); p.setItemInHand(Hand.MAIN_HAND, Item.of(id)); right(p, pos.below()); return String(world.getBlock(pos.x, pos.y, pos.z).id) === id; }
  function craft(p, ingredients, expected) {
    var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu'), Access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess');
    world.getBlock(s.table.x, s.table.y, s.table.z).set('minecraft:crafting_table'); p.containerMenu = new Menu(37, p.getInventory(), Access.create(world, s.table));
    ingredients.forEach((id, i) => { if (id) p.containerMenu.getSlot(i + 1).set(Item.of(id)); });
    if (String(p.containerMenu.getSlot(0).getItem().id) !== expected) throw Error('配方结果不符');
    p.containerMenu.clicked(0, 0, Click.PICKUP, p); var result = p.containerMenu.getCarried();
    if (String(result.id) !== expected) throw Error('取件失败'); p.getInventory().placeItemBackInInventory(result); p.containerMenu.setCarried(Item.empty); p.doCloseContainer();
  }
  function alloy(p) { craft(p, ['minecraft:iron_nugget', 'minecraft:andesite', null, 'minecraft:andesite', 'minecraft:iron_nugget'], 'create:andesite_alloy'); }
  function shaft(p) { craft(p, ['create:andesite_alloy', null, null, 'create:andesite_alloy'], 'create:shaft'); }
  function inject(p, pos) { p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:lapis_lazuli')); right(p, pos); }
  try {
   if (phase === 'setup') {
    var sp = world.getSharedSpawnPos(), x = sp.x + 64, y = 220, z = sp.z + 64;
    s.table = new Pos(x + 4, y, z); s.wheel = new Pos(x + 8, y, z); s.chamber = new Pos(x + 16, y, z); s.other = new Pos(x + 24, y, z); s.replace = new Pos(x + 32, y, z); s.offline = new Pos(x + 40, y, z); s.retryWheel = new Pos(x + 48, y, z); s.instantReplace = new Pos(x + 56, y, z); s.cancelled = new Pos(x + 64, y, z);
    for (var cx = (x - 16) >> 4; cx <= (x + 80) >> 4; cx++) for (var cz = (z - 16) >> 4; cz <= (z + 16) >> 4; cz++) { world.setChunkForced(cx, cz, true); s.forced.push([cx, cz]); }
    s.eng = LDTest.relogin(server, LDTest.online(server, {stayInWorld: true})); s.eng.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL); s.eng.initInventoryMenu(); LDLevel.refresh(s.eng); s.players.push(s.eng); s.mage = fresh('LDXH7Mage'); s.otherP = fresh('LDXH7Other'); s.replaceP = fresh('LDXH7Replace'); s.retry = fresh('LDXH7Retry'); s.instantP = fresh('LDXH7InstantReplace'); s.cancelP = fresh('LDXH7Cancelled');
    run('真实合成与放置', () => {
      alloy(s.eng); shaft(s.eng); checks['真实合金与轴尚不能替代动力'] = !XHResearch.completed(s.eng, 'xh1:research_water_wheel');
      checks['本人真实放水轮'] = place(s.eng, s.wheel, 'create:water_wheel');
      checks['本人真实放灌注室'] = place(s.mage, s.chamber, 'ars_nouveau:imbuement_chamber');
      s.mageBefore = LDLevel.xp(s.mage); s.magicBefore = LDLevel.directions(s.mage).magic.xp;
      inject(s.mage, s.chamber);
      checks['同tick本人放置灌注室并真实投入'] = String(world.getBlockEntity(s.chamber).getItem(0).id) === 'minecraft:lapis_lazuli';
      checks['反例设备真实放置'] = place(s.otherP, s.other, 'ars_nouveau:imbuement_chamber') && place(s.replaceP, s.replace, 'ars_nouveau:imbuement_chamber') && place(s.eng, s.offline, 'ars_nouveau:imbuement_chamber');
      checks['同tick替换反例真实放置'] = place(s.instantP, s.instantReplace, 'ars_nouveau:imbuement_chamber');
      inject(s.instantP, s.instantReplace);
      world.getBlock(s.instantReplace.x, s.instantReplace.y, s.instantReplace.z).set('minecraft:air');
      world.getBlock(s.instantReplace.x, s.instantReplace.y, s.instantReplace.z).set('ars_nouveau:imbuement_chamber');
      world.getBlockEntity(s.instantReplace).setItem(0, Item.of('minecraft:lapis_lazuli'));
      alloy(s.retry); shaft(s.retry); checks['重试夹具真实放水轮'] = place(s.retry, s.retryWheel, 'create:water_wheel');
      world.getBlock(s.retryWheel.x, s.retryWheel.y, s.retryWheel.z).set('create:water_wheel', {facing: 'east'});
      world.getBlock(s.retryWheel.x, s.retryWheel.y + 2, s.retryWheel.z + 1).set('minecraft:water');
      world.getBlock(s.wheel.x, s.wheel.y, s.wheel.z).set('create:water_wheel', {facing: 'east'});
      world.getBlock(s.wheel.x, s.wheel.y + 2, s.wheel.z + 1).set('minecraft:water');
    });
    run('购买他人产物与旧测试凭证', () => {
      var p = fresh('LDXH7Buyer'); p.getInventory().add(Item.of('create:andesite_alloy', 8)); p.getInventory().add(Item.of('create:shaft', 8)); p.getInventory().add(Item.of('ars_nouveau:source_gem', 4));
      var id = 'xh1:research_water_wheel', root = p.persistentData.getCompound('ld_research'), proof = root.getCompound(id);
      proof.putInt('version', LDLevel.cfg.civilization.version); proof.putBoolean('completed', true); proof.putString('player', String(p.uuid)); proof.putString('research', id); proof.putString('kind', LDLevel.cfg.growth.evidence_kind); proof.putString('receipt', 'xh4:fixture'); root.put(id, proof); p.persistentData.put('ld_research', root);
      checks['外来合金轴宝石和旧接口夹具不能冒充本人研究'] = !XHResearch.completed(p, id) && !XHResearch.completed(p, 'xh1:research_source_gem');
      var lines = LDGui.levelData(p).lines.join(' ');
      checks['档案显示两路缺口与留料'] = lines.indexOf('本人研究') >= 0 && lines.indexOf('未完成') >= 0 && lines.indexOf('安山合金×8') >= 0;
    });
    run('原生取消放置反证', () => {
      var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
      var Ev = Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$EntityPlaceEvent');
      var Consumer = Java.loadClass('java.util.function.Consumer'), seen = false;
      var listener = new Consumer({accept: function(ev) {
        if (ev.getEntity() && String(ev.getEntity().uuid) === String(s.cancelP.uuid) && ev.getPos().equals(s.cancelled)) {
          seen = true; ev.setCanceled(true);
        }
      }});
      bus.addListener(Priority.LOWEST, Ev, listener);
      var placed;
      try { placed = place(s.cancelP, s.cancelled, 'ars_nouveau:imbuement_chamber'); }
      finally { bus.unregister(listener); }
      checks['原生放置事件确实被取消回滚'] = seen && !placed;
      world.getBlock(s.cancelled.x, s.cancelled.y, s.cancelled.z).set('ars_nouveau:imbuement_chamber');
      inject(s.cancelP, s.cancelled);
    });
   } else if (phase === 'begin') {
    run('动力与真实投入', () => {
      var be = world.getBlockEntity(s.wheel); notes['水轮状态'] = {state: String(world.getBlockState(s.wheel)), speed: Number(be.getSpeed()), flow: Number(be.flowScore)};
      var before = LDLevel.xp(s.eng), dirBefore = LDLevel.directions(s.eng).engineering.xp;
      s.eng.setItemInHand(Hand.MAIN_HAND, Item.empty); right(s.eng, s.wheel);
      checks['通水动力签本人科技'] = Number(be.getSpeed()) !== 0 && Number(be.flowScore) !== 0 && XHResearch.completed(s.eng, 'xh1:research_water_wheel');
      checks['科技首次奖励经验与方向精确'] = LDLevel.xp(s.eng) - before === LDLevel.cfg.growth.research_xp && LDLevel.directions(s.eng).engineering.xp - dirBefore === LDLevel.cfg.growth.research_xp;
      s.otherP.setItemInHand(Hand.MAIN_HAND, Item.empty); right(s.otherP, s.wheel); checks['他人动力不计本人'] = !XHResearch.completed(s.otherP, 'xh1:research_water_wheel');
      inject(s.otherP, s.other); inject(s.replaceP, s.replace);
      inject(s.eng, s.offline); s.eng = LDTest.relogin(server, s.eng);
      checks['真实投入青金石'] = [s.chamber,s.other,s.replace].every(pos => String(world.getBlockEntity(pos).getItem(0).id) === 'minecraft:lapis_lazuli');
      var originalVersion = s.retry.persistentData.getInt('ld_growth_version'), retryBefore = LDLevel.xp(s.retry);
      s.retry.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version + 1);
      s.retry.setItemInHand(Hand.MAIN_HAND, Item.empty); right(s.retry, s.retryWheel);
      checks['迁移异常后本人凭证保留而奖励未发'] = XHResearch.completed(s.retry, 'xh1:research_water_wheel') && !s.retry.persistentData.getCompound('ld_level_awards').getBoolean(LDLevel.cfg.growth.research_award);
      s.retry.persistentData.putInt('ld_growth_version', originalVersion); right(s.retry, s.retryWheel);
      checks['异常恢复后真实操作补发一次'] = LDLevel.xp(s.retry) - retryBefore === LDLevel.cfg.growth.research_xp && LDLevel.directions(s.retry).engineering.xp === LDLevel.cfg.growth.research_xp;
      right(s.retry, s.retryWheel); checks['异常恢复重复操作不多发'] = LDLevel.xp(s.retry) - retryBefore === LDLevel.cfg.growth.research_xp;
    });
   } else if (phase === 'interfere') {
    run('他人产物及拆换反证', () => {
      world.getBlock(s.other.x + 1, s.other.y, s.other.z).set('ars_nouveau:arcane_pedestal');
      world.getBlockEntity(s.other.east()).setItem(0, Item.of('minecraft:torch'));
      world.getBlock(s.other.x, s.other.y - 1, s.other.z).set('minecraft:hopper', {facing: 'down'});
      world.getBlock(s.other.x, s.other.y + 1, s.other.z).set('minecraft:hopper', {facing: 'down'});
      world.getBlockEntity(s.other.above()).setItem(0, Item.of('ars_nouveau:source_gem'));
      world.getBlock(s.replace.x, s.replace.y, s.replace.z).set('minecraft:air'); world.getBlock(s.replace.x, s.replace.y, s.replace.z).set('ars_nouveau:imbuement_chamber');
      world.getBlockEntity(s.replace).setItem(0, Item.of('ars_nouveau:source_gem'));
    });
   } else if (phase === 'observed') {
    run('原生漏斗干预确实发生', () => {
      var lower = world.getBlockEntity(s.other.below()), upper = world.getBlockEntity(s.other.above());
      var lowerItems = []; for (var i = 0; i < lower.getContainerSize(); i++) lowerItems.push(String(lower.getItem(i).id));
      notes['漏斗转移后状态'] = {chamber: String(world.getBlockEntity(s.other).getItem(0).id), lower: lowerItems, upper: String(upper.getItem(0).id)};
      checks['漏斗确实抽走原投入'] = String(lower.getItem(0).id) === 'minecraft:lapis_lazuli';
      checks['漏斗宝石确实经过灌注室'] = upper.getItem(0).isEmpty() && (String(world.getBlockEntity(s.other).getItem(0).id) === 'ars_nouveau:source_gem' || lowerItems.indexOf('ars_nouveau:source_gem') >= 0);
      checks['漏斗干预后不签研究'] = !XHResearch.completed(s.otherP, 'xh1:research_source_gem');
    });
   } else if (phase === 'finish') {
    run('灌注自然完成与反证', () => {
      var be = world.getBlockEntity(s.chamber), id = 'xh1:research_source_gem';
      notes['灌注产物'] = String(be.getItem(0).id);
      checks['真实自然灌注签本人魔法'] = String(be.getItem(0).id) === 'ars_nouveau:source_gem' && XHResearch.completed(s.mage, id);
      checks['魔法首次奖励经验与方向精确'] = LDLevel.xp(s.mage) - s.mageBefore === LDLevel.cfg.growth.research_xp && LDLevel.directions(s.mage).magic.xp - s.magicBefore === LDLevel.cfg.growth.research_xp;
      notes['漏斗抽入实况'] = {chamber: String(world.getBlockEntity(s.other).getItem(0).id), lower: String(world.getBlockEntity(s.other.below()).getItem(0).id), upper: String(world.getBlockEntity(s.other.above()).getItem(0).id)};
      checks['漏斗转移物品不签'] = !XHResearch.completed(s.otherP, id);
      checks['拆机同位置替换不签'] = !XHResearch.completed(s.replaceP, id);
      checks['放置投料同tick被替换的旧实体不签'] = !XHResearch.completed(s.instantP, id);
      checks['取消放置后同位置他人设备不签'] = !XHResearch.completed(s.cancelP, id);
      checks['投料后真实重登旧任务不补签'] = !XHResearch.completed(s.eng, id);
      var xp = LDLevel.xp(s.eng), mp = LDLevel.xp(s.mage); s.eng.setItemInHand(Hand.MAIN_HAND, Item.empty); right(s.eng, s.wheel);
      checks['重复操作不发第二次经验'] = LDLevel.xp(s.eng) === xp && LDLevel.xp(s.mage) === mp && LDLevel.research(s.eng, 'xh1:research_water_wheel') === 0 && LDLevel.research(s.mage, id) === 0;
      var clone = LDTest.relogin(server, s.eng); s.eng = clone;
      checks['真实重登保留凭证并去重'] = XHResearch.completed(clone, 'xh1:research_water_wheel') && LDLevel.xp(clone) === xp && LDLevel.research(clone, 'xh1:research_water_wheel') === 0;
    });
    notes['范围'] = '原料和场地夹具准备；本人动作由真实服务端玩家对象与原生 tick 执行；外来产物通过模拟入包及原生漏斗反证，非真实商店交易。端、人、久、自然耗时及完整晋升未测。';
    s.forced.forEach(c => world.setChunkForced(c[0], c[1], false)); notes['夹具清理'] = LDTest.cleanup(server);
   }
  } catch (err) { checks['场景流程'] = false; notes['场景异常'] = String(err); }
  JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''}); return 1;
 })
)));
