// PHASES: setup,wait:5,run,wait:4,finish
// 主线二 · 批次 2B 短平快真机点火：XH14-XH27（二至四阶连续/装备限制/研究）、CC1（能力预算）、HA1（能源护盾/伤害路径）、AI1（魔药/附魔/符文/淬炼）、BI1（配装对照采样）、TC1（暮色温控）、UG1（深暗之园与霜钢镶孔）
var Ignite2B = {error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Temperature = Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature');
      var Trait = Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature$Trait');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');

      try {
        if (phase === 'setup') {
          w.setChunkForced(-1000 >> 4, -1000 >> 4, true);
          var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
          w.setBlockAndUpdate(new Pos(-1001, 219, -1001), Blocks.STONE.defaultBlockState());
          w.setBlockAndUpdate(new Pos(-1000, 219, -1000), Blocks.STONE.defaultBlockState());
          var carrier = LDTest.online(server, {stayInWorld: true});
          var p = LDTest.player(server, 'Ignite2BP');
          p.connection = carrier.connection; p.setGameMode(GameType.SURVIVAL); p.setPos(-1000.5, 220, -1000.5); w.addNewPlayer(p);
          Ignite2B.p = p;
          checks['隔离生存玩家上线'] = !!p && !p.isCreative();
        } else if (phase === 'run') {
          var p = Ignite2B.p;

          // 1) XH14-XH27 & CC1：XHCombat / LDAccess / XHEquipment / 阶段 UI
          var summary = XHCombat.summary(p);
          var limit = Number(XHCombat.quenchLimit(p));
          XHCombat.refresh(p);
          var stageReq = Number(LDAccess.itemStage(Item.of('minecraft:diamond_sword')));
          ['civilization', 'civilization_stage', 'equipment_changes', 'handbook_gems', 'handbook_equipment'].forEach(function (pg) {
            LDGui.open(p, pg);
            p.doCloseContainer();
          });
          checks['XH14_27_CC1_能力预算与准入界面正常'] = !!summary && Number.isInteger(limit) && Number.isInteger(stageReq);
          notes['CC1'] = {limit: limit, stageReqDiamondSword: stageReq, summaryKeys: Object.keys(summary)};

          // 2) HA1：真实受伤事件路径无崩溃（能源甲/常规伤害兼容检查）
          var hpBefore = Number(p.getHealth());
          p.removeAllEffects();
          p.invulnerableTime = 0;
          p.attack(w.damageSources().fall(), 6.0);
          var hpAfter = Number(p.getHealth());
          p.setHealth(20);
          checks['HA1_伤害结算与防护钩子无异常'] = hpAfter < hpBefore;
          notes['HA1'] = {hpBefore: hpBefore, hpAfter: hpAfter};

          // 3) AI1：炼金/附魔/符文学习模块与淬炼系统就绪
          var hasStudies = typeof XHAlchemyStudy !== 'undefined' && typeof XHEnchantStudy !== 'undefined' && typeof XHRunecraftingStudy !== 'undefined';
          var quenchCfg = JsonIO.read('kubejs/config/liandong_quench.json');
          var canQuenchSword = Ingredient.of(quenchCfg.weapon_tag).test(Item.of('minecraft:iron_sword'));
          checks['AI1_专精研究模块与淬炼标签有效'] = hasStudies && canQuenchSword && Number(quenchCfg.max_level) > 0;
          notes['AI1'] = {maxQuench: Number(quenchCfg.max_level), canQuenchSword: canQuenchSword};

          // 4) BI1：配装对照只读采样 UI 打开与关闭后采样状态
          LDGui.open(p, 'build_compare');
          var bcSlots = Number(Menus.slotCount(p));
          p.doCloseContainer();
          checks['BI1_配装对照界面与采样闭环'] = bcSlots > 0;

          // 5) TC1：暮色维度与 ColdSweat 温度 API 兼容
          var tf = server.getLevel('twilightforest:twilight_forest');
          var bodyTemp = Number(Temperature.get(p, Trait.BODY));
          var worldTemp = Number(Temperature.get(p, Trait.WORLD));
          checks['TC1_暮色维度加载且温控API无异常'] = !!tf && Number.isFinite(bodyTemp) && Number.isFinite(worldTemp);
          notes['TC1'] = {bodyTemp: bodyTemp, worldTemp: worldTemp};

          // 6) UG1：深暗之园维度与霜钢镶孔物料/配方注册表
          var ug = server.getLevel('undergarden:undergarden');
          var froststeel = Item.of('undergarden:froststeel_ingot');
          var sigil = Item.of('apotheosis:sigil_of_socketing');
          var socketingRecipe = JsonIO.read('kubejs/data/liandong/recipe/undergarden_forge/socketing_imbuement.json');
          checks['UG1_深暗维度与霜钢镶孔配方物料有效'] = !!ug && !froststeel.isEmpty() && !sigil.isEmpty() && !!socketingRecipe;
        } else if (phase === 'finish') {
          notes['清理'] = LDTest.cleanup(server);
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));