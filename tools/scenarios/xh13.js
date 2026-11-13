// PHASES: setup,wait:3,start,wait:60,wait:15,finish
// 原料与场地均为隔离准备，真实采集/合成取件/菜单上交/右键灌注与自然动力加工。
var LDXH13 = {checks: {}, notes: {}, players: [], forced: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, world = server.overworld(), state = LDXH13, checks = state.checks, notes = state.notes;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction'), Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      function run(label, fn) { try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); } }
      function fresh(name) {
        var p = LDTest.player(server, name); p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        p.initInventoryMenu(); LDLevel.refresh(p); LDSkillFeedback.check(p); state.players.push(p); return p;
      }
      function row(p, id) { return LDCollections.info(p).filter(r => r.id === id)[0]; }
      function claimed(p, id) { return Number(p.persistentData.getCompound('liandong_col_claimed').getInt(id)); }
      function money(p) { return LDShop.balance(LDShop.snapshot(p)); }
      function xp(p, skill) { return Number(LDSkills.experience(skill).getTotal(p)); }
      function inventory(p, id) {
        var n = 0; for (var i = 0; i < 36; i++) { var item = p.getInventory().getItem(i); if (String(item.id) === id) n += Number(item.getCount()); } return n;
      }
      function open(p, page) { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); LDGui.open(p, page); return p.containerMenu.data; }
      function lore(stack) {
        var lines = [], data = stack.get(Java.loadClass('net.minecraft.core.component.DataComponents').LORE);
        if (data) data.lines().forEach(line => lines.push(String(line.getString()))); return lines.join('\n');
      }
      function deposit(p) {
        open(p, 'collections'); p.containerMenu.clicked(19, 0, Click.PICKUP, p); p.doCloseContainer();
      }
      function right(p, pos) {
        p.setPos(pos.x + 0.5, pos.y, pos.z + 2.5);
        return String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec(pos.x + 0.5, pos.y + 1, pos.z + 0.5), Dir.UP, pos, false)));
      }
      function place(p, pos, id) {
        world.getBlock(pos.x, pos.y - 1, pos.z).set('minecraft:stone');
        world.getBlock(pos.x, pos.y, pos.z).set('minecraft:air');
        p.setItemInHand(Hand.MAIN_HAND, Item.of(id)); right(p, pos.below());
        return String(world.getBlock(pos.x, pos.y, pos.z).id) === id;
      }
      function take(p, id, amount) {
        var left = amount;
        for (var i = 0; i < 36 && left > 0; i++) {
          var item = p.getInventory().getItem(i);
          if (String(item.id) !== id) continue;
          var moved = Math.min(left, Number(item.getCount())); item.shrink(moved); left -= moved;
        }
        return left === 0;
      }
      function craft(p, ingredients, expected, amount) {
        var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu');
        var Access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess');
        var pos = state.table; world.getBlock(pos.x, pos.y, pos.z).set('minecraft:crafting_table');
        p.containerMenu = new Menu(37, p.getInventory(), Access.create(world, pos));
        ingredients.forEach((id, i) => { if (id) { if (id === 'create:andesite_alloy' || id === 'create:shaft') { if (!take(p, id, 1)) throw Error('缺少先前亲制原料 ' + id); } p.containerMenu.getSlot(i + 1).set(Item.of(id)); } });
        var result = p.containerMenu.getSlot(0).getItem();
        if (String(result.id) !== expected || Number(result.getCount()) !== amount) throw Error('配方结果不符 ' + String(result));
        p.containerMenu.clicked(0, 0, Click.PICKUP, p);
        var taken = p.containerMenu.getCarried();
        if (String(taken.id) !== expected || Number(taken.getCount()) !== amount) throw Error('真实取件失败');
        p.getInventory().placeItemBackInInventory(taken); p.containerMenu.setCarried(Item.empty); p.doCloseContainer();
      }
      function milestone(p, id, skill) {
        var before = money(p), exp = xp(p, skill); LDCollections.check(p);
        checks[id + '首档实发5铜与10本系经验'] = claimed(p, id) === 1 && money(p) === before + 5 && xp(p, skill) === exp + 10;
        var once = money(p), onceXp = xp(p, skill); LDCollections.check(p);
        checks[id + '重复检查不重发'] = money(p) === once && xp(p, skill) === onceXp;
      }
      try {
        if (phase === 'setup') {
          var sp = world.getSharedSpawnPos(), x = sp.x + 32, y = 220, z = sp.z + 32;
          state.base = new Pos(x, y, z); state.table = new Pos(x + 6, y, z);
          for (var cx = (x - 16) >> 4; cx <= (x + 32) >> 4; cx++) for (var cz = (z - 16) >> 4; cz <= (z + 32) >> 4; cz++) {
            world.setChunkForced(cx, cz, true); state.forced.push([cx, cz]);
          }
          state.miner = fresh('LDXH13Miner'); state.farmer = fresh('LDXH13Farmer');
          state.engineer = fresh('LDXH13Engineer'); state.mage = fresh('LDXH13Mage');
          run('四组真实采集与首档', () => {
            var p = state.miner, pos = new Pos(x, y, z);
            p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
            var mined = true; for (var i = 0; i < 100; i++) { world.getBlock(x, y, z).set('minecraft:stone'); mined = p.gameMode.destroyBlock(pos) && mined; }
            checks['真实采石100计首档'] = mined && row(p, 'cobblestone').count === 100; milestone(p, 'cobblestone', 'mining');
            p = state.farmer; world.getBlock(x + 1, y - 1, z).set('minecraft:farmland');
            world.getBlock(x + 1, y, z).set('minecraft:wheat', {age: '3'}); p.gameMode.destroyBlock(new Pos(x + 1, y, z));
            checks['未熟小麦不计'] = row(p, 'wheat').count === 0;
            var harvested = true; for (var n = 0; n < 50; n++) { world.getBlock(x + 1, y, z).set('minecraft:wheat', {age: '7'}); harvested = p.gameMode.destroyBlock(new Pos(x + 1, y, z)) && harvested; }
            checks['真实收熟麦50计首档'] = harvested && row(p, 'wheat').count === 50; milestone(p, 'wheat', 'farming');
          });
          run('购买与接收物品不增加亲采', () => {
            var p = fresh('LDXH13Buyer'), a = LDShop.snapshot(p); LDShop.money(a, 20); LDShop.apply(p, a);
            LDShop.transact(server, p, 'sysbuy', 'log', null, player => {
              var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
              Java.loadClass('net.minecraft.nbt.NbtIo').writeCompressed(player.saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()),
                String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + player.uuid + '.dat');
            });
            checks['真实商店买原木不增加亲采收藏'] = inventory(p, 'minecraft:oak_log') === 16 && row(p, 'log').count === 0;
            p.getInventory().setItem(3, Item.of('minecraft:cobblestone', 64)); p.getInventory().setItem(4, Item.of('minecraft:wheat', 64));
            LDCollections.check(p);
            checks['背包取得石材小麦不伪装亲采'] = row(p, 'cobblestone').count === 0 && row(p, 'wheat').count === 0;
            notes['购买边界'] = '原木为真实系统商店交易，LDTest.player使用既有saveAdapter写原生NBT并由交易代码读回确认。石材与小麦为模拟外来入包，只证入包不计亲采。';
          });
          run('一阶Create亲手制造与水轮搭建', () => {
            var p = state.engineer;
            for (var i = 0; i < 74; i++) craft(p, ['minecraft:iron_nugget', 'minecraft:andesite', null, 'minecraft:andesite', 'minecraft:iron_nugget'], 'create:andesite_alloy', 1);
            craft(p, ['create:andesite_alloy', null, null, 'create:andesite_alloy'], 'create:shaft', 8);
            craft(p, ['minecraft:oak_planks', 'minecraft:oak_planks', 'minecraft:oak_planks', 'minecraft:oak_planks', 'create:shaft', 'minecraft:oak_planks', 'minecraft:oak_planks', 'minecraft:oak_planks', 'minecraft:oak_planks'], 'create:water_wheel', 1);
            // 每个合成都通过原生菜单取件；投入由夹具准备，单独保留晋升材料到副手。
            checks['一阶合金轴水轮均真实合成'] = LDLevel.stage(p) === 0 && inventory(p, 'create:andesite_alloy') === 72 && inventory(p, 'create:shaft') === 7 && inventory(p, 'create:water_wheel') === 1;
            take(p, 'create:andesite_alloy', 8); p.setItemInHand(Hand.OFF_HAND, Item.of('create:andesite_alloy', 8));
            var before = money(p), exp = xp(p, 'engineering'); deposit(p);
            checks['合金真实菜单上交64发首档并留副手晋升8'] = row(p, 'andesite_alloy').count === 64 && claimed(p, 'andesite_alloy') === 1 && inventory(p, 'create:andesite_alloy') === 0 && p.getOffHandItem().getCount() === 8 && money(p) === before + 5 && xp(p, 'engineering') === exp + 10;
            var paid = money(p); deposit(p); checks['重复菜单上交不重发'] = money(p) === paid && row(p, 'andesite_alloy').count === 64;
            state.wheel = new Pos(x + 12, y, z); checks['一阶真实右键放置水轮'] = place(p, state.wheel, 'create:water_wheel');
            // 控制水轮轴为X，沿Z侧自然下流水。夹具不写入任何转速、source或加工进度。
            world.getBlock(x + 12, y, z).set('create:water_wheel', {facing: 'east'});
            world.getBlock(x + 12, y + 2, z + 1).set('minecraft:water');
            state.chamber = new Pos(x + 20, y, z); checks['一阶真实右键放置灌注室'] = place(state.mage, state.chamber, 'ars_nouveau:imbuement_chamber');
            state.mage.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:lapis_lazuli')); right(state.mage, state.chamber);
            checks['真实右键青金石进入灌注室'] = String(world.getBlockEntity(state.chamber).getItem(0).id) === 'minecraft:lapis_lazuli';
            state.startedTick = Number(server.tickCount);
          });
          run('收藏指引与魔艺入口', () => {
            var p = state.mage, g = open(p, 'collections');
            checks['四组分类首段信息齐备'] = [1, 3, 2, 7].every(x => lore(g.getSlot(x, 1).getItem()).indexOf('首段 · ') >= 0);
            checks['分类入口无重复快捷格'] = [2, 3, 4, 5].every(x => String(g.getSlot(x, 3).getItem().id) !== 'minecraft:cobblestone' && String(g.getSlot(x, 3).getItem().id) !== 'minecraft:wheat' && String(g.getSlot(x, 3).getItem().id) !== 'create:andesite_alloy' && String(g.getSlot(x, 3).getItem().id) !== 'ars_nouveau:source_gem');
            notes['合金留料指引'] = lore(g.getSlot(2, 1).getItem()); notes['魔源留料指引'] = lore(g.getSlot(7, 1).getItem());
            checks['明确晋升留料8和4及上交消耗'] = notes['合金留料指引'].indexOf('安山合金×8') >= 0 && notes['魔源留料指引'].indexOf('魔源宝石×4') >= 0 && notes['魔源留料指引'].indexOf('扣光') >= 0;
            p.doCloseContainer(); g = open(p, 'col_sorcery');
            checks['魔源归魔艺且页面可见'] = row(p, 'source_gem').skill === 'sorcery' && String(g.getSlot(1, 1).getItem().id) === 'ars_nouveau:source_gem'; p.doCloseContainer();
          });
        } else if (phase === 'start') {
          run('二阶预设压制能力准备', () => {
            var p = fresh('LDXH13Press'), civ = p.persistentData.getCompound('ld_civilization');
            p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(10));
            p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version); civ.putInt('version', LDLevel.cfg.civilization.version);
            civ.putInt('stage', 1); civ.putInt('verified_max', 1); p.persistentData.put('ld_civilization', civ); LDLevel.refresh(p); state.presser = p;
            var b = state.base; state.press = new Pos(b.x + 13, b.y, b.z); state.depot = state.press.below(2);
            checks['预设二阶真实放机械压板'] = place(p, state.press, 'create:mechanical_press');
            world.getBlock(state.press.x, state.press.y, state.press.z).set('create:mechanical_press', {facing: 'east'});
            world.getBlock(state.press.x, state.press.y - 1, state.press.z).set('minecraft:air');
            checks['预设二阶真实放置物台'] = place(p, state.depot, 'create:depot');
            p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_ingot')); right(p, state.depot);
            checks['真实右键铁锭进入置物台'] = String(world.getBlockEntity(state.depot).getHeldItem().id) === 'minecraft:iron_ingot';
          });
        } else if (phase === 'finish') {
          run('原生tick水轮压制与灌注', () => {
            var wheel = world.getBlockEntity(state.wheel), chamber = world.getBlockEntity(state.chamber), depot = world.getBlockEntity(state.depot);
            notes['动力方块状态'] = {waterWheel: String(world.getBlockState(state.wheel)), press: String(world.getBlockState(state.press))};
            notes['自然生产'] = {ticks: Number(server.tickCount) - state.startedTick, wheelSpeed: Number(wheel.getSpeed()), flowScore: Number(wheel.flowScore), pressSpeed: Number(world.getBlockEntity(state.press).getSpeed()), pressProduct: String(depot.getHeldItem().id), chamberProduct: String(chamber.getItem(0).id)};
            checks['一阶水轮自然流水产生动力'] = Number(wheel.getSpeed()) !== 0 && Number(wheel.flowScore) !== 0 && LDLevel.stage(state.engineer) === 0;
            checks['预设二阶水轮压板原生tick产铁片'] = String(depot.getHeldItem().id) === 'create:iron_sheet' && LDLevel.stage(state.presser) === 1;
            checks['一阶无外部魔源原生tick灌注宝石'] = String(chamber.getItem(0).id) === 'ars_nouveau:source_gem' && LDLevel.stage(state.mage) === 0;
            var p = state.mage; p.setItemInHand(Hand.MAIN_HAND, Item.empty); right(p, state.chamber);
            world.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.item.ItemEntity'), p.getBoundingBox().inflate(2)).forEach(entity => {
              if (String(entity.getItem().id) === 'ars_nouveau:source_gem') entity.playerTouch(p);
            });
            checks['真实右键取出灌注产物'] = inventory(p, 'ars_nouveau:source_gem') === 1 && chamber.getItem(0).isEmpty();
            p.getInventory().add(Item.of('ars_nouveau:source_gem', 15)); p.setItemInHand(Hand.OFF_HAND, Item.of('ars_nouveau:source_gem', 4));
            var before = money(p), exp = xp(p, 'sorcery'), engineering = xp(p, 'engineering'); deposit(p);
            checks['魔源真实菜单上交16发魔艺首档并留副手晋升4'] = row(p, 'source_gem').count === 16 && claimed(p, 'source_gem') === 1 && p.getOffHandItem().getCount() === 4 && money(p) === before + 5 && xp(p, 'sorcery') === exp + 10 && xp(p, 'engineering') === engineering;
            var paid = money(p), total = xp(p, 'sorcery'); LDCollections.check(p); deposit(p);
            checks['魔源重复检查交付不重发'] = money(p) === paid && xp(p, 'sorcery') === total;
            checks['本人灌注签研究且未检查动力的科技未签'] = XHResearch.completed(p, 'xh1:research_source_gem') && !XHResearch.completed(state.engineer, 'xh1:research_water_wheel');
          });
          notes['证据边界'] = '石材100次与熟麦50次为真实破坏，合金/轴/水轮为真实取合成结果，原料和成熟地块均夹具准备；合金交付64来自真实手工，魔源实际自然灌注1次，另准备15个补足收藏阈值和4个验证副手留料；压制预设二阶，只证能力。未测自然资源获取、经济/首次晋升总耗时、科技研究完成及本人研究反证、多人持续授权、端/人/久与整卡。';
          state.players.forEach(p => { try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); LDSkillFeedback.forget(p); } catch (err) { notes['玩家清理异常'] = String(err); } });
          state.forced.forEach(c => world.setChunkForced(c[0], c[1], false)); notes['夹具清理'] = LDTest.cleanup(server);
        }
      } catch (err) { checks['场景流程'] = false; notes['场景异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''}); return 1;
    })
)));
