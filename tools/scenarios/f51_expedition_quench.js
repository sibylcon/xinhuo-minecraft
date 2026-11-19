// PHASES: setup,wait:2,quench_check,wait:2,exp_open,wait:1,exp_click,wait:2,exp_after_sample,wait:1,finish
// F51 补证（隔离环境局部高风险自有交互）：
// 1. 二阶铁匠台真实潜行右键淬炼：首次预览 -> 背包改动拦截回滚/重预览 -> 二次确认真实扣石扣铜升级；魔法专精写标签；
// 2. 远征整备真实公会胸箱界面操作：选目标 -> 调数/换口粮/换侧重 -> 点关屏采样真实读取36+1库存与精确门珠/隐形I组件 -> 重开核对读数与清除。
var F51ExpQuench = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld();
      var checks = F51ExpQuench.checks, notes = F51ExpQuench.notes;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var GT = Java.loadClass('net.minecraft.world.level.GameType');
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Objects = Java.loadClass('dev.shadowsoffire.gateways.GatewayObjects');
      var SpellReg = Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry');
      var ISpellContainer = Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
      var CombatRules = Java.loadClass('cn.xinhuo.compat.CombatRules');
      var IronCombatAccess = Java.loadClass('cn.xinhuo.compat.IronCombatAccess');

      function setStage(player, st) {
        var reqXp = LDLevel.requiredXp(LDLevel.cfg.stages[st]);
        player.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        player.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        player.persistentData.putLong('ld_growth_xp', reqXp);
        player.persistentData.putLong('ld_growth_retained_xp', reqXp);
        var civ = new NBT();
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', st);
        civ.putInt('verified_max', st);
        player.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(player);
      }

      function coinCount(p) {
        return Number(LDShop.balance(LDShop.snapshot(p)));
      }

      function enchLevel(stack, id) {
        var h = server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
          .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse(id)));
        return Number(stack.getEnchantments().getLevel(h));
      }

      function makeGatePearl(id) {
        var s = Item.of('gateways:gate_pearl[gateways:gateway="' + id + '"]');
        var holder = s.get(Objects.GATEWAY_COMPONENT);
        if (!holder || !holder.isBound()) throw Error('未找到门珠定义 ' + id);
        return s;
      }

      function makeScroll(spellId, lv) {
        var s = Item.of('irons_spellbooks:scroll');
        var spell = SpellReg['getSpell(java.lang.String)'](spellId);
        if (!spell) throw Error('未找到法术 ' + spellId);
        ISpellContainer.createScrollContainer(spell, lv, s);
        return s;
      }

      function cleanup() {
        var issues = [];
        try { if (F51ExpQuench.p) F51ExpQuench.p.doCloseContainer(); } catch (e) { issues.push(String(e)); }
        try {
          if (F51ExpQuench.tablePos) world.getBlock(F51ExpQuench.tablePos).set('minecraft:air');
        } catch (e) { issues.push(String(e)); }
        try {
          if (F51ExpQuench.forced) world.setChunkForced(F51ExpQuench.cx, F51ExpQuench.cz, false);
        } catch (e) { issues.push(String(e)); }
        try {
          var res = LDTest.cleanup(server);
          res.forEach(function (x) { issues.push(String(x)); });
        } catch (e) { issues.push(String(e)); }
        notes['清理'] = issues;
        checks['夹具清理无异常'] = issues.length === 0;
      }

      try {
        if (phase === 'setup') {
          var sp = world.getSharedSpawnPos();
          F51ExpQuench.cx = Number(sp.x) >> 4;
          F51ExpQuench.cz = Number(sp.z) >> 4;
          var x = F51ExpQuench.cx * 16 + 6, y = 218, z = F51ExpQuench.cz * 16 + 6;
          F51ExpQuench.forced = Boolean(world.setChunkForced(F51ExpQuench.cx, F51ExpQuench.cz, true));
          for (var dx = -2; dx <= 2; dx++) {
            for (var dz = -2; dz <= 2; dz++) {
              world.getBlock(x + dx, y - 1, z + dz).set('minecraft:stone');
              world.getBlock(x + dx, y, z + dz).set('minecraft:air');
              world.getBlock(x + dx, y + 1, z + dz).set('minecraft:air');
            }
          }
          F51ExpQuench.tablePos = new Pos(x, y, z + 1);
          world.getBlock(F51ExpQuench.tablePos).set('minecraft:smithing_table');
          var p = LDTest.relogin(server, LDTest.online(server, {stayInWorld: true, tickConnection: true}));
          p.setGameMode(GT.SURVIVAL);
          p.setPos(x + 0.5, y, z + 0.2);
          p.getInventory().clearContent();
          setStage(p, 2);
          F51ExpQuench.p = p;
          notes['环境'] = {stage: Number(LDLevel.stage(p)), quenchLimit: Number(CombatRules.quenchLimit(p)),
            ironVer: Number(IronCombatAccess.enhancementVersion()),
            commitClass: String(Java.loadClass('cn.xinhuo.compat.EnhancementCommit'))};
          checks['二阶淬炼上限与魔法消费者就绪'] = Number(CombatRules.quenchLimit(p)) >= 2 && Number(IronCombatAccess.enhancementVersion()) === 1;

          // 准备武器 + 攻击强化石I×2 + 铜币10
          var inv = p.getInventory();
          inv.setItem(0, Item.of('minecraft:diamond_sword'));
          inv.setItem(40, Item.of('kubejs:enhancement_attack_1', 2));
          inv.setItem(9, Item.of('lightmanscurrency:coin_copper', 10));
          inv.selected = 0;
          p.setShiftKeyDown(true);
          // 第1次潜行右键：预览
          var hit = new Hit(new Vec3(x + 0.5, y + 1.0, z + 1.5), Dir.UP, F51ExpQuench.tablePos, false);
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
          var afterPreviewCoins = coinCount(p);
          var afterPreviewStones = Number(p.getOffHandItem().getCount());
          var afterPreviewLv = enchLevel(p.getMainHandItem(), 'liandong:quench_weapon');
          checks['首次潜行右键铁匠台仅预览不扣钱料'] = afterPreviewCoins === 10 && afterPreviewStones === 2 && afterPreviewLv === 0;

          // 改动背包（取出1铜币放到另一格再清空原格），再潜行右键应拒绝旧预览并重预览，仍不扣钱料
          inv.setItem(10, Item.of('lightmanscurrency:coin_copper', 1));
          inv.setItem(9, Item.of('lightmanscurrency:coin_copper', 9));
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
          checks['背包变动使旧预览失效且不扣钱料'] = coinCount(p) === 10 && Number(p.getOffHandItem().getCount()) === 2 &&
            enchLevel(p.getMainHandItem(), 'liandong:quench_weapon') === 0;
        } else if (phase === 'quench_check') {
          var p = F51ExpQuench.p;
          var hit = new Hit(new Vec3(F51ExpQuench.tablePos.x + 0.5, F51ExpQuench.tablePos.y + 1.0, F51ExpQuench.tablePos.z + 0.5),
            Dir.UP, F51ExpQuench.tablePos, false);
          p.setShiftKeyDown(true);
          // 保持未动确认攻击淬炼 0 -> +1（100%成功率，手续费2铜）
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
          var sword = p.getMainHandItem();
          var tag = sword.getCustomData();
          var atkLv = enchLevel(sword, 'liandong:quench_weapon');
          var coinsAfterAtk = coinCount(p);
          var stonesAfterAtk = Number(p.getOffHandItem().getCount());
          notes['攻击淬炼结果'] = {lv: atkLv, coins: coinsAfterAtk, offhand: stonesAfterAtk,
            branch: String(tag.getString('liandong:enhancement_branch_v1')),
            peak: Number(tag.getInt('liandong:quench_peak'))};
          checks['二次确认真实完成攻击淬炼且扣2铜1石'] = atkLv === 1 && coinsAfterAtk === 8 && stonesAfterAtk === 1 &&
            String(tag.getString('liandong:enhancement_branch_v1')) === 'attack' && Number(tag.getInt('liandong:quench_peak')) === 1;

          // 换入下一等级所需材料后再次右键，必须先预览，不能复用刚完成的确认。
          p.getInventory().setItem(40, Item.of('kubejs:enhancement_attack_2', 1));
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
          notes['成功后再次右键'] = {coins: coinCount(p), stone: String(p.getOffHandItem().id),
            count: Number(p.getOffHandItem().getCount()), level: enchLevel(p.getMainHandItem(), 'liandong:quench_weapon')};
          checks['成功后再次右键仅预览且不重复扣料升级'] = coinCount(p) === 8 &&
            String(p.getOffHandItem().id) === 'kubejs:enhancement_attack_2' && Number(p.getOffHandItem().getCount()) === 1 &&
            enchLevel(p.getMainHandItem(), 'liandong:quench_weapon') === 1;

          // 再测试魔法专精分支（第2把无冲突新剑 + 魔法石1）：预览并确认
          var inv = p.getInventory();
          inv.setItem(1, Item.of('minecraft:diamond_sword'));
          inv.setItem(40, Item.of('kubejs:enhancement_magic_1', 1));
          inv.selected = 1;
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit); // 预览
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit); // 确认
          var mSword = p.getMainHandItem(), mTag = mSword.getCustomData();
          notes['魔法淬炼结果'] = {coins: coinCount(p), offhandEmpty: p.getOffHandItem().isEmpty(),
            branch: String(mTag.getString('liandong:enhancement_branch_v1')),
            magicLv: Number(mTag.getInt('liandong:enhancement_level_v1')),
            quenchEnch: enchLevel(mSword, 'liandong:quench_weapon')};
          checks['魔法专精预览确认扣2铜1石且不混附魔'] = coinCount(p) === 6 && p.getOffHandItem().isEmpty() &&
            String(mTag.getString('liandong:enhancement_branch_v1')) === 'magic' &&
            Number(mTag.getInt('liandong:enhancement_level_v1')) === 1 &&
            enchLevel(mSword, 'liandong:quench_weapon') === 0;
          p.setShiftKeyDown(false);
        } else if (phase === 'exp_open') {
          var p = F51ExpQuench.p, inv = p.getInventory();
          inv.clearContent();
          // 放入精确组件物品：暮境迷阵门珠×1 + 高压门珠×1(混淆项不应计入) + 隐形I卷轴×1(副手) + 治疗I卷轴×1(混淆项) + 鳕鱼卷×2 + 铁镐×1 + 普通箭×16
          inv.setItem(0, makeGatePearl('liandong:expedition_advanced_labyrinth'));
          inv.setItem(1, makeGatePearl('liandong:expedition_high_pressure'));
          inv.setItem(2, makeScroll('irons_spellbooks:heal', 1));
          inv.setItem(3, Item.of('farmersdelight:cod_roll', 2));
          inv.setItem(4, Item.of('minecraft:iron_pickaxe', 1));
          inv.setItem(5, Item.of('minecraft:arrow', 16));
          inv.setItem(40, makeScroll('irons_spellbooks:invisibility', 1));
          LDGui.open(p, 'expedition_preparation');
          checks['成功打开远征整备真菜单'] = Number(Menus.containerId(p)) !== 0 && Number(Menus.slotCount(p)) === 90;
        } else if (phase === 'exp_click') {
          var p = F51ExpQuench.p;
          // 槽13 (x=4,y=1): 选目标 labyrinth
          Menus.click(p, 13, 0, Click.PICKUP);
          // 槽37 (x=1,y=4): 切换口粮为鳕鱼卷 (chicken -> cod)
          Menus.click(p, 37, 0, Click.PICKUP);
          // 槽39 (x=3,y=4): 切换侧重 ranged -> tools (arrow默认16, pick默认1)
          Menus.click(p, 39, 0, Click.PICKUP);
          // 槽32 (x=5,y=3): scroll +1 -> need=1
          Menus.click(p, 32, 0, Click.PICKUP);
          var vBeforeRead = XHExpeditionPreparation.view(p);
          checks['真菜单点击选择目标与切换生效'] = !!vBeforeRead && vBeforeRead.target.id === 'labyrinth' &&
            vBeforeRead.meal === 'cod' && vBeforeRead.focus === 'tools' && vBeforeRead.at === null;
          // 槽41 (x=5,y=4): 点击“关闭菜单并刷新本人携带”，2 tick后异步读取36+1背包
          Menus.click(p, 41, 0, Click.PICKUP);
          checks['点击关屏采样后容器已关闭'] = Number(Menus.containerId(p)) === 0;
        } else if (phase === 'exp_after_sample') {
          var p = F51ExpQuench.p;
          LDGui.open(p, 'expedition_preparation');
          var v = XHExpeditionPreparation.view(p);
          var byKey = {};
          if (v && v.rows) v.rows.forEach(function (r) { byKey[r.key] = {count: r.count, need: r.need, missing: r.missing}; });
          notes['远征整备采样视图'] = {at: v ? v.at : null, message: v ? v.message : null, rows: byKey};
          checks['关屏后真实采样读取36加1且精确区分组件'] = !!v && v.at !== null &&
            byKey.cod && byKey.cod.count === 2 && byKey.cod.missing === 2 &&
            byKey.arrow && byKey.arrow.count === 16 && byKey.arrow.missing === 0 &&
            byKey.pick && byKey.pick.count === 1 && byKey.pick.missing === 0 &&
            byKey.scroll && byKey.scroll.count === 1 && byKey.scroll.missing === 0 &&
            byKey.gate_labyrinth && byKey.gate_labyrinth.count === 1 && byKey.gate_labyrinth.missing === 0;
          // 槽43 (x=7,y=4): 点击清除本次计划
          Menus.click(p, 43, 0, Click.PICKUP);
          checks['点击清除按钮清空临时整备'] = XHExpeditionPreparation.view(p) === null;
        } else if (phase === 'finish') {
          cleanup();
          notes['边界'] = '阶段/货币/强化石/门珠/卷轴为隔离夹具准备，验证的是真实铁匠台交互扣费升级链与真实公会菜单点击+关屏36+1采样及组件精确识别；未验证45_quench外未使用类EnhancementCommit及完整多波次远征战斗。';
        } else {
          throw Error('未知阶段 ' + phase);
        }
      } catch (err) {
        F51ExpQuench.error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
      }
      if (phase === 'finish' || F51ExpQuench.error) cleanup();
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: F51ExpQuench.error});
      return 1;
    }))));
