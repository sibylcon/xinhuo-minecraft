// PHASES: run
// W4 隔离机制：普通测试 UUID、真实菜单两次点击、真实晋升事务；另以离线夹具核旧档凭证与提前研究补签。
// 等级、研究、试炼、钱料均为夹具准备，不证明自然资格、自然研究或自然战斗。
var W4PromotionJvmCommit = {
  uuid: 'b141341c-c37f-412a-b7c2-42002c7af4ad',
  name: 'W4PromotionMech',
  marker: 'w4_promotion_jvm_mech_v1',
  magicUuid: 'b075c6cd-49a3-4162-937e-22e520e3796e',
  magicName: 'W4MagicBranch',
  oldUuid: '1e4f2b81-b30c-4b5d-871a-e01cdd48d575',
  oldName: 'W4LegacySave',
  earlyUuid: 'd1ca1ee2-4a48-49af-98af-e6d52b9d2ba1',
  earlyName: 'W4EarlyResearch',
  compUuid: 'f6c76a7a-cb2a-4784-aee1-81408757f87b',
  compName: 'W4RepriceSave'
};

ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server;
      var checks = {}, notes = {}, error = '', player = null;
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
      var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      var levelCfg = LDLevel.cfg;
      var rule = levelCfg.civilization.promotions['1'];
      var baseMaterials = rule.items;
      var mechanicalResearch = String(rule.research_any[0]);
      var magicResearch = String(rule.research_any[1]);
      var mechanicalBranch = rule.items_by_research[mechanicalResearch];
      var magicBranch = rule.items_by_research[magicResearch];
      var coinIds = [
        'lightmanscurrency:coin_copper',
        'lightmanscurrency:coin_iron',
        'lightmanscurrency:coin_gold',
        'lightmanscurrency:coin_emerald',
        'lightmanscurrency:coin_diamond',
        'lightmanscurrency:coin_netherite'
      ];
      var giftIds = ['kubejs:enhancement_attack_1', 'kubejs:enhancement_defense_1'];
      var expectedCaps = [10, 15, 20, 25, 32, 40, 48, 54, 60, 60];
      var expectedSkillMax = { foraging: 60, enchanting: 60, alchemy: 50, hunting: 50, runecrafting: 50, dungeoneering: 50 };

      function requireCheck(name, value) {
        checks[name] = !!value;
        if (!checks[name]) throw Error(name);
      }
      function close(target) {
        if (target && Menus.containerId(target) !== 0) target.doCloseContainer();
      }
      function countItem(target, id) {
        var total = 0;
        LDShop.snapshot(target).forEach(stack => {
          if (String(stack.id) === id) total += Number(stack.getCount());
        });
        return total;
      }
      function itemCounts(target, ids) {
        return ids.map(id => countItem(target, id));
      }
      function balance(target) {
        return Number(LDShop.balance(LDShop.snapshot(target)));
      }
      function inventoryRows(target) {
        var rows = [];
        LDShop.snapshot(target).forEach((stack, slot) => {
          if (stack.isEmpty()) return;
          rows.push({
            slot: slot,
            id: String(stack.id),
            count: Number(stack.getCount()),
            stack: String(stack.save(server.registryAccess()))
          });
        });
        return JSON.stringify(rows);
      }
      function controlRows(target, materialIds) {
        var excluded = materialIds.concat(coinIds).concat(giftIds).concat(['minecraft:bread']);
        var rows = [];
        LDShop.snapshot(target).forEach((stack, slot) => {
          if (stack.isEmpty() || excluded.indexOf(String(stack.id)) >= 0) return;
          rows.push({slot: slot, id: String(stack.id), count: Number(stack.getCount()), stack: String(stack.save(server.registryAccess()))});
        });
        return JSON.stringify(rows);
      }
      function civ(target) {
        return target.persistentData.getCompound('ld_civilization');
      }
      function setCiv(target, stage, verified) {
        var record = new NBT();
        record.putInt('version', levelCfg.civilization.version);
        record.putInt('stage', Number(stage));
        record.putInt('verified_max', Number(verified));
        target.persistentData.put('ld_civilization', record);
      }
      function baseState(target, level) {
        target.persistentData.putBoolean('ld_hub_seen', true);
        target.setGameMode(GameType.SURVIVAL);
        target.persistentData.putInt('ld_growth_version', levelCfg.growth.version);
        target.persistentData.putInt('ld_migration_version', levelCfg.migration.version);
        target.persistentData.putLong('ld_growth_retained_xp', Number(LDLevel.requiredXp(level)));
        target.persistentData.putLong('ld_legacy_xp', 0);
        // 夹具只核首晋事务，旧领奖键抬高避免等级里程碑物品混入库存断言。
        target.persistentData.putInt('liandong_level_claimed', 300);
        target.persistentData.putInt('liandong_skill_version', Number(LDSkills.cfg.arcane_migration.version));
        target.persistentData.putBoolean('ld_w4_research_repriced', true);
        target.persistentData.putBoolean('ld_w4_pool_repriced', true);
        var awards = target.persistentData.getCompound('ld_level_awards');
        awards.putBoolean(levelCfg.growth.research_award, true);
        awards.putBoolean('liandong:stage0_workshop_craft', true);
        awards.putBoolean('liandong:stage0_hunting_explore', true);
        awards.putBoolean('liandong:stage0_hunting_trial', true);
        target.persistentData.put('ld_level_awards', awards);
      }
      function researchProof(target, researchId) {
        var proof = new NBT();
        proof.putInt('version', levelCfg.civilization.version);
        proof.putBoolean('completed', true);
        proof.putString('player', String(target.uuid));
        proof.putString('research', String(researchId));
        proof.putString('kind', levelCfg.growth.evidence_kind);
        proof.putString('receipt', 'xh7:fixture/' + String(target.uuid) + '/' + String(researchId));
        var research = new NBT();
        research.put(String(researchId), proof);
        target.persistentData.put('ld_research', research);
      }
      function trialLedger(target, targetStage, kills) {
        var hunting = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json')));
        var stageRule = levelCfg.civilization.promotions[String(targetStage)];
        var ledger = server.persistentData.getCompound('xh7_trial_hunting_1_v1');
        var trial = new NBT(), killTag = new NBT();
        for (var index = 0; index < Number(kills); index++) killTag.putBoolean(String(UUID.randomUUID()), true);
        trial.put('kills', killTag);
        trial.putBoolean('exploration', true);
        trial.putString('exploration_rule', String(hunting.exploration_rule));
        trial.putString('exploration_region', String(stageRule.trial_criteria.region));
        ledger.put(String(target.uuid), trial);
        server.persistentData.put('xh7_trial_hunting_1_v1', ledger);
      }
      function makeOffline(name, uuid) {
        var profile = new GP(UUID.fromString(uuid), name);
        var offline = LDTest.player(server, name, profile);
        offline.setGameMode(GameType.SURVIVAL);
        offline.persistentData.putBoolean('ld_hub_seen', true);
        return offline;
      }
      function attrAmount(target, attr, modifierId) {
        try {
          var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          var Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
          var holder = Registries.ATTRIBUTE.getHolder(RL.parse(attr));
          if (!holder.isPresent()) return null;
          var instance = target.getAttribute(holder.get());
          if (!instance) return null;
          var modifier = instance.getModifier(RL.parse(modifierId));
          var value = modifier ? Number(modifier.amount) : null;
          return value !== null && isFinite(value) ? value : null;
        } catch (err) {
          notes['属性读取异常'] = String(err);
          return null;
        }
      }
      function skillState(target) {
        LDSkills.apply(target);
        return {
          effective: Number(LDSkills.info(target, 'enchanting').effective),
          attr: attrAmount(target, 'apothic_attributes:experience_gained', 'liandong:skill_enchanting_l0')
        };
      }
      function state(target, materialIds) {
        return {
          level: Number(LDLevel.level(target)),
          xp: Number(LDLevel.xp(target)),
          stage: Number(LDLevel.stage(target)),
          verified: Number(civ(target).getInt('verified_max')),
          balance: balance(target),
          materials: itemCounts(target, materialIds),
          bread: countItem(target, 'minecraft:bread'),
          gifts: itemCounts(target, giftIds),
          inventory: inventoryRows(target),
          control: controlRows(target, materialIds),
          pending: LDShop.hasPending(target)
        };
      }
      function legacyEvidence(target, targetStage) {
        var legacy = levelCfg.civilization['legacy_promotion_' + String(targetStage)];
        var proof = new NBT(), payment = new NBT(), items = new NBT();
        proof.putInt('version', levelCfg.civilization.version);
        proof.putString('player', String(target.uuid));
        proof.putString('rule', String(legacy.id));
        proof.putInt('level', Number(legacy.level));
        proof.putString('research', String(legacy.research_any[0]));
        proof.putString('trial', String(legacy.trial));
        payment.putBoolean('committed', true);
        payment.putString('receipt', 'xh1:legacy/' + String(target.uuid) + '/' + String(targetStage));
        payment.putLong('coins', Number(legacy.coins));
        legacy.items.forEach(row => items.putInt(String(row.id), Number(row.count)));
        payment.put('items', items);
        proof.put('payment', payment);
        return proof;
      }

      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        requireCheck('隔离世界未误用自然冻结档',
          String(server.getWorldData().getLevelName()).indexOf('f51-natural') < 0 &&
          String(server.getWorldData().getLevelName()).indexOf('xh12-stage') < 0);
        requireCheck('首晋规则与W4设计一致',
          String(rule.id) === 'xh1:promotion_2_v3_choice' && Number(rule.level) === 8 && Number(rule.coins) === 80 &&
          rule.trial === 'xh1:trial_hunting_1' && baseMaterials.length === 2 &&
          Number(baseMaterials[0].count) === 12 && Number(baseMaterials[1].count) === 12);
        requireCheck('首晋机械与魔法分支材料已分开',
          mechanicalBranch && mechanicalBranch.length === 2 &&
          String(mechanicalBranch[0].id) === 'create:andesite_alloy' && Number(mechanicalBranch[0].count) === 8 &&
          String(mechanicalBranch[1].id) === 'create:shaft' && Number(mechanicalBranch[1].count) === 8 &&
          magicBranch && magicBranch.length === 2 &&
          String(magicBranch[0].id) === 'ars_nouveau:source_gem' && Number(magicBranch[0].count) === 6 &&
          String(magicBranch[1].id) === 'ars_nouveau:blue_archwood_log' && Number(magicBranch[1].count) === 16);
        requireCheck('六技能上限与十阶释放表已加载',
          JSON.stringify(LDSkills.cfg.reward_level_caps) === JSON.stringify(expectedCaps) &&
          Object.keys(expectedSkillMax).every(cat => Number(LDSkills.cfg.cats[cat].max_level) === Number(expectedSkillMax[cat])));
        requireCheck('三阶四阶九阶双研究路线已在配置中',
          String(levelCfg.civilization.promotions['3'].research_any.join('|')) === 'xh_stage4:research_processing|xh_stage5:research_source_workshop' &&
          String(levelCfg.civilization.promotions['4'].research_any.join('|')) === 'xh_stage5:research_biodiesel|xh_stage5:research_arcane_anvil' &&
          String(levelCfg.civilization.promotions['9'].research_any.join('|')) === 'xh_stage10:research_legacy_workshop|xh_stage10:research_epoch_key');
        requireCheck('五阶特产材料仍为血瓶三加魂鳞三',
          levelCfg.civilization.promotions['5'].items.some(row => String(row.id) === 'butchery:bottle_of_blood' && Number(row.count) === 3) &&
          levelCfg.civilization.promotions['5'].items.some(row => String(row.id) === 'tide:soulscale' && Number(row.count) === 3));
        requireCheck('首段marker不存在', !server.persistentData.contains(W4PromotionJvmCommit.marker));

        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new GP(UUID.fromString(W4PromotionJvmCommit.uuid), W4PromotionJvmCommit.name);
        player = LDTest.player(server, W4PromotionJvmCommit.name, profile);
        player.persistentData.putBoolean('ld_hub_seen', true);
        server.getPlayerList().placeNewPlayer(connection, player, Cookie.createInitial(profile, false));
        player.setGameMode(GameType.SURVIVAL);
        player.initInventoryMenu();
        player.persistentData.putBoolean('ld_hub_seen', true);
        requireCheck('真实服务端生存玩家',
          player instanceof SP && !(player instanceof FakePlayer) && String(player.uuid) === W4PromotionJvmCommit.uuid &&
          String(player.gameMode.getGameModeForPlayer()) === 'SURVIVAL' &&
          server.getPlayerList().getPlayers().contains(player));

        close(player);
        player.getInventory().clearContent();
        baseState(player, Number(rule.level));
        setCiv(player, 0, 0);
        player.persistentData.remove('ld_civilization_evidence');
        player.persistentData.remove('liandong_shop_tx');
        researchProof(player, mechanicalResearch);
        trialLedger(player, 1, Number(rule.trial_criteria.kills));

        player.getInventory().setItem(0, Item.of('minecraft:iron_ingot', 17));
        player.getInventory().setItem(1, Item.of('minecraft:copper_ingot', 18));
        player.getInventory().setItem(2, Item.of('create:andesite_alloy', 10));
        player.getInventory().setItem(3, Item.of('create:shaft', 10));
        player.getInventory().setItem(7, Item.of('lightmanscurrency:coin_gold', 3));
        player.getInventory().setItem(8, Item.of('minecraft:bread', 13));

        var enchantingXp = LDSkills.experience('enchanting');
        // 十二级累计 5660：只抬技能有效等级，不把综合火候推出首晋 Lv.8。
        enchantingXp.setTotal(player, 5660);
        var paidLevels = player.persistentData.getCompound('liandong_skill_reward_levels');
        paidLevels.putInt('enchanting', 60);
        player.persistentData.put('liandong_skill_reward_levels', paidLevels);

        // 提前制造只留动作，不提前签发研究收据；阶位达标后再补。
        var earlyActions = new NBT();
        earlyActions.putBoolean('processing_mixer', true);
        earlyActions.putBoolean('processing_fan', true);
        earlyActions.putBoolean('biodiesel_fermenter', true);
        earlyActions.putBoolean('epoch_key', true);
        player.persistentData.put('xh7_research_actions', earlyActions);

        LDLevel.refresh(player);
        LDSkills.apply(player);
        var progress = XHPromotion.progress(player);
        notes.progress = {
          level: Number(LDLevel.level(player)),
          xp: Number(LDLevel.xp(player)),
          stage: Number(LDLevel.stage(player)),
          research: XHResearch.completed(player, mechanicalResearch),
          trial: XHTrial.completed(player, 1),
          ready: progress.ready,
          progressResearch: progress.research,
          missing: progress.missing,
          balance: progress.balance,
          items: progress.items,
          levels: player.persistentData.getLong('ld_growth_retained_xp'),
          skillLevel: Number(LDSkills.level(player, 'enchanting'))
        };
        requireCheck('预置资格经现行首晋规则就绪',
          Number(LDLevel.level(player)) >= Number(rule.level) && Number(LDLevel.stage(player)) === 0 &&
          XHResearch.completed(player, mechanicalResearch) && XHTrial.completed(player, 1) &&
          progress.ready && progress.research === mechanicalResearch && !progress.missing.length);
        requireCheck('提前制造在零阶不签发后续研究',
          !XHResearch.completed(player, 'xh_stage4:research_processing') &&
          !XHResearch.completed(player, 'xh_stage5:research_biodiesel') &&
          !XHResearch.completed(player, 'xh_stage10:research_epoch_key'));
        requireCheck('维护模式明确关闭', XHMaintenance.isDisabled(XHMaintenance.token()));

        var confirmName = '', armedName = '', quoteId = '', originalQuote = XHPromotion.quote;
        try {
          XHPromotion.quote = function (who) {
            var quote = originalQuote(who);
            if (String(who.uuid) === W4PromotionJvmCommit.uuid) quoteId = String(quote.id);
            return quote;
          };
          LDGui.open(player, 'promotion');
        } finally {
          XHPromotion.quote = originalQuote;
        }
        var confirmSlot = -1, confirmId = '';
        for (var slotIndex = 0; slotIndex < 54; slotIndex++) {
          var candidate = Menus.slotItem(player, slotIndex);
          if (String(candidate.id) === 'minecraft:soul_campfire') {
            confirmSlot = slotIndex;
            confirmId = String(candidate.id);
            confirmName = String(candidate.getHoverName().getString());
            break;
          }
        }
        notes.confirmSlot = {slot: confirmSlot, id: confirmId, name: confirmName};
        requireCheck('晋升页火台确认按钮存在',
          confirmSlot >= 0 && confirmId === 'minecraft:soul_campfire' && confirmName.indexOf('点燃') >= 0);
        requireCheck('真实晋升报价已签发', quoteId.length > 0 && !LDShop.hasPending(player));
        notes.confirm = {slot: confirmSlot, id: confirmId, name: confirmName};

        var checkedIds = baseMaterials.map(row => String(row.id)).concat(mechanicalBranch.map(row => String(row.id)));
        var before = state(player, checkedIds);
        before.skill = skillState(player);
        notes.before = before;
        notes.fixture = {
          uuid: W4PromotionJvmCommit.uuid,
          research: mechanicalResearch,
          trial: XHTrial.progress(player, 1),
          rule: rule.id,
          boundary: '等级、研究、试炼账本、钱料与无关物品均为隔离夹具；不是自然研究、自然战斗或自然晋升。'
        };

        Menus.click(player, confirmSlot, 0, Click.PICKUP);
        armedName = String(Menus.slotItem(player, confirmSlot).getHoverName().getString());
        requireCheck('第一次点击只进入二次确认', armedName.indexOf('再次点击确认') >= 0);
        notes.armed = {name: armedName, quote: quoteId};

        Menus.click(player, confirmSlot, 0, Click.PICKUP);
        close(player);

        var after = state(player, checkedIds);
        after.skill = skillState(player);
        var tx = String(player.persistentData.getString('liandong_shop_tx'));
        var evidence = player.persistentData.getCompound('ld_civilization_evidence').getCompound('1');
        var payment = evidence.getCompound('payment');
        var receipt = String(payment.getString('receipt'));
        var paidItems = payment.getCompound('items');
        notes.after = after;
        notes.citation = {tx: tx, receipt: receipt, committed: payment.getBoolean('committed'), payment: String(payment)};

        requireCheck('真实菜单二次点击完成晋升', after.stage === 1 && after.verified === 1 && LDLevel.validStageEvidence(player, 1));
        requireCheck('八十铜扣除并直接返还五十铜',
          after.balance === before.balance - 30 && after.balance === 270);
        requireCheck('四类材料精确扣除且余量保留',
          after.materials[0] === 5 && after.materials[1] === 6 && after.materials[2] === 2 && after.materials[3] === 2 &&
          paidItems.getInt('minecraft:iron_ingot') === 12 && paidItems.getInt('minecraft:copper_ingot') === 12 &&
          paidItems.getInt('create:andesite_alloy') === 8 && paidItems.getInt('create:shaft') === 8);
        requireCheck('随机两件强化石已进入背包',
          after.gifts[0] + after.gifts[1] === 2);
        requireCheck('收据提交标记与实际事务号一致',
          tx.length > 0 && receipt === tx && payment.getBoolean('committed') &&
          Number(payment.getLong('coins')) === 80 &&
          String(evidence.getString('rule')) === String(rule.id) &&
          String(evidence.getString('research')) === mechanicalResearch &&
          String(evidence.getString('trial')) === String(rule.trial));
        requireCheck('无关库存与主背包余量未变',
          after.bread === before.bread && after.control === before.control);
        requireCheck('晋升后无待恢复事务', !after.pending);
        requireCheck('技能有效上限由十释放到十二',
          before.skill.effective === 10 && after.skill.effective === 12 &&
          (before.skill.attr === null || after.skill.attr === null || after.skill.attr > before.skill.attr));

        var magic = makeOffline(W4PromotionJvmCommit.magicName, W4PromotionJvmCommit.magicUuid);
        baseState(magic, Number(rule.level));
        setCiv(magic, 0, 0);
        magic.persistentData.remove('ld_civilization_evidence');
        magic.persistentData.remove('liandong_shop_tx');
        researchProof(magic, magicResearch);
        trialLedger(magic, 1, Number(rule.trial_criteria.kills));
        magic.getInventory().clearContent();
        magic.getInventory().setItem(0, Item.of('minecraft:iron_ingot', 20));
        magic.getInventory().setItem(1, Item.of('minecraft:copper_ingot', 20));
        magic.getInventory().setItem(2, Item.of('ars_nouveau:source_gem', 10));
        magic.getInventory().setItem(3, Item.of('ars_nouveau:blue_archwood_log', 20));
        magic.getInventory().setItem(7, Item.of('lightmanscurrency:coin_gold', 3));
        var magicProgress = XHPromotion.progress(magic);
        requireCheck('魔法分支同阶资格与材料就绪',
          magicProgress.ready && magicProgress.research === magicResearch &&
          magicProgress.items.some(row => String(row.id) === 'ars_nouveau:source_gem' && Number(row.required) === 6 && Number(row.missing) === 0) &&
          magicProgress.items.some(row => String(row.id) === 'ars_nouveau:blue_archwood_log' && Number(row.required) === 16 && Number(row.missing) === 0));
        notes.magic = {ready: magicProgress.ready, research: magicProgress.research, items: magicProgress.items, balance: magicProgress.balance};

        var legacy = makeOffline(W4PromotionJvmCommit.oldName, W4PromotionJvmCommit.oldUuid);
        var legacyCiv = new NBT();
        legacyCiv.putInt('version', 0);
        legacyCiv.putInt('stage', 9);
        legacyCiv.putInt('verified_max', 9);
        legacyCiv.putInt('legacy_stage', 7);
        legacyCiv.putInt('legacy_level', 300);
        legacy.persistentData.put('ld_civilization', legacyCiv);
        var oldEvidence = new NBT();
        for (var legacyStage = 1; legacyStage <= 9; legacyStage++) oldEvidence.put(String(legacyStage), legacyEvidence(legacy, legacyStage));
        legacy.persistentData.put('ld_civilization_evidence', oldEvidence);
        var growthMigration = new NBT();
        growthMigration.putInt('previous_level', 300);
        growthMigration.putInt('previous_stage', 9);
        legacy.persistentData.put('ld_growth_migration', growthMigration);
        legacy.persistentData.putInt('ld_growth_version', levelCfg.growth.version);
        legacy.persistentData.putInt('ld_migration_version', levelCfg.migration.version);
        legacy.persistentData.putLong('ld_growth_retained_xp', 0);
        legacy.persistentData.putLong('ld_legacy_xp', 0);
        legacy.persistentData.putInt('liandong_level_claimed', 300);
        legacy.persistentData.putInt('liandong_skill_version', Number(LDSkills.cfg.arcane_migration.version));
        legacy.persistentData.putBoolean('ld_w4_research_repriced', true);
        legacy.persistentData.putBoolean('ld_w4_pool_repriced', true);
        LDLevel.migrate(legacy);
        requireCheck('旧档九阶证据全部仍被现行兼容规则承认',
          Number(LDLevel.stage(legacy)) === 9 && Number(LDLevel.verifiedStage(legacy)) === 9 &&
          oldEvidence.getAllKeys().size() === 9 &&
          [1,2,3,4,5,6,7,8,9].every(stage => LDLevel.validStageEvidence(legacy, stage)));
        var legacyRecord = String(legacy.persistentData.getCompound('ld_civilization'));
        LDLevel.migrate(legacy);
        requireCheck('旧档迁移幂等且不降阶',
          Number(LDLevel.stage(legacy)) === 9 && String(legacy.persistentData.getCompound('ld_civilization')) === legacyRecord);
        notes.legacy = {
          stage: Number(LDLevel.stage(legacy)),
          verified: Number(LDLevel.verifiedStage(legacy)),
          ids: [1,2,3,4,5,6,7,8,9].map(stage => String(levelCfg.civilization['legacy_promotion_' + stage].id))
        };

        var early = makeOffline(W4PromotionJvmCommit.earlyName, W4PromotionJvmCommit.earlyUuid);
        baseState(early, 8);
        setCiv(early, 1, 1);
        early.persistentData.remove('liandong_shop_tx');
        var earlyTag = new NBT();
        earlyTag.putBoolean('processing_mixer', true);
        earlyTag.putBoolean('processing_fan', true);
        earlyTag.putBoolean('biodiesel_fermenter', true);
        earlyTag.putBoolean('epoch_key', true);
        early.persistentData.put('xh7_research_actions', earlyTag);
        var earlyErrors = [];
        var recoverEarly = function (label) {
          try { XHResearch.recover(early); }
          catch (err) { earlyErrors.push(label + ': ' + String(err)); }
        };
        recoverEarly('一阶');
        requireCheck('一阶不补签发二阶及以上研究',
          !XHResearch.completed(early, 'xh_stage4:research_processing') &&
          !XHResearch.completed(early, 'xh_stage5:research_biodiesel') &&
          !XHResearch.completed(early, 'xh_stage10:research_epoch_key'));
        setCiv(early, 2, 2);
        recoverEarly('三阶');
        requireCheck('三阶补签发搅拌器与鼓风机研究',
          XHResearch.completed(early, 'xh_stage4:research_processing') &&
          !XHResearch.completed(early, 'xh_stage5:research_biodiesel'));
        setCiv(early, 3, 3);
        recoverEarly('四阶');
        requireCheck('四阶补签发生物柴油设备研究',
          XHResearch.completed(early, 'xh_stage5:research_biodiesel') &&
          !XHResearch.completed(early, 'xh_stage10:research_epoch_key'));
        setCiv(early, 8, 8);
        recoverEarly('九阶');
        requireCheck('九阶补签发纪元钥匙研究',
          XHResearch.completed(early, 'xh_stage10:research_epoch_key'));
        notes.early = {
          processing: XHResearch.completed(early, 'xh_stage4:research_processing'),
          biodiesel: XHResearch.completed(early, 'xh_stage5:research_biodiesel'),
          epoch: XHResearch.completed(early, 'xh_stage10:research_epoch_key'),
          errors: earlyErrors
        };
        if (earlyErrors.length) notes.early.boundary = '补签发后刷新可能报错，收据已按顺序核读；错误原文保留，不当作通过。';

        var comp = makeOffline(W4PromotionJvmCommit.compName, W4PromotionJvmCommit.compUuid);
        comp.persistentData.putInt('ld_growth_version', levelCfg.growth.version);
        comp.persistentData.putInt('ld_migration_version', levelCfg.migration.version);
        comp.persistentData.putInt('liandong_skill_version', Number(LDSkills.cfg.arcane_migration.version));
        comp.persistentData.putLong('ld_growth_retained_xp', 0);
        comp.persistentData.putLong('ld_legacy_xp', 0);
        comp.persistentData.remove('ld_w4_research_repriced');
        comp.persistentData.remove('ld_w4_pool_repriced');
        var compAwards = comp.persistentData.getCompound('ld_level_awards');
        compAwards.putBoolean(levelCfg.growth.research_award, true);
        comp.persistentData.put('ld_level_awards', compAwards);
        var collection = LDCollections.cfg.collections[0];
        var claimed = new NBT();
        claimed.putInt(String(collection.id), Number(collection.tiers.length));
        comp.persistentData.put('liandong_col_claimed', claimed);
        var weekly = new NBT();
        weekly.putLong('combat', 20000);
        comp.persistentData.put('ld_level_weekly_totals', weekly);
        var oldCap = Number(levelCfg.growth.w4_previous.activity_cap);
        var newCap = Number(levelCfg.growth.activity_cap);
        var oldCollection = levelCfg.growth.w4_previous.collection_tiers.slice(0, collection.tiers.length).reduce((sum, value) => sum + Number(value), 0);
        var newCollection = levelCfg.sources.collections.tiers.slice(0, collection.tiers.length).reduce((sum, value) => sum + Number(value), 0);
        var expectedRetained = 100 + Math.max(0, oldCollection - newCollection) + Math.max(0, Math.min(20000, oldCap) - Math.min(20000, newCap));
        LDLevel.migrate(comp);
        var firstRetained = Number(comp.persistentData.getLong('ld_growth_retained_xp'));
        LDLevel.migrate(comp);
        var secondRetained = Number(comp.persistentData.getLong('ld_growth_retained_xp'));
        requireCheck('旧成长改价补偿只算一次',
          firstRetained === expectedRetained && secondRetained === firstRetained);
        notes.compensation = {expected: expectedRetained, first: firstRetained, second: secondRetained};

        var marker = new NBT();
        marker.putInt('version', 1);
        marker.putString('kind', 'w4:promotion_jvm_mech');
        marker.putString('player', W4PromotionJvmCommit.uuid);
        marker.putString('name', W4PromotionJvmCommit.name);
        marker.putString('rule', String(rule.id));
        marker.putString('research', mechanicalResearch);
        marker.putString('quote', quoteId);
        marker.putString('tx', tx);
        marker.putString('receipt', receipt);
        marker.putInt('level', after.level);
        marker.putLong('xp', after.xp);
        marker.putInt('stage', after.stage);
        marker.putInt('verified_max', after.verified);
        marker.putLong('before_balance', before.balance);
        marker.putLong('after_balance', after.balance);
        marker.putString('before_materials', JSON.stringify(before.materials));
        marker.putString('after_materials', JSON.stringify(after.materials));
        marker.putString('before_inventory', before.inventory);
        marker.putString('after_inventory', after.inventory);
        marker.putString('before_control', before.control);
        marker.putString('after_control', after.control);
        marker.putInt('bread_after', after.bread);
        marker.putInt('gift_attack', after.gifts[0]);
        marker.putInt('gift_defense', after.gifts[1]);
        marker.putInt('skill_before', before.skill.effective);
        marker.putInt('skill_after', after.skill.effective);
        marker.putString('attr_before', String(before.skill.attr));
        marker.putString('attr_after', String(after.skill.attr));
        marker.putString('confirm_name', confirmName);
        marker.putString('armed_name', armedName);
        server.persistentData.put(W4PromotionJvmCommit.marker, marker);
        server.overworld().getDataStorage().save();
        requireCheck('跨JVM验证marker已写入隔离世界',
          server.persistentData.contains(W4PromotionJvmCommit.marker) &&
          String(server.persistentData.getCompound(W4PromotionJvmCommit.marker).getString('tx')) === tx);
        notes.marker = String(server.persistentData.getCompound(W4PromotionJvmCommit.marker));
        notes.boundary = '本场景只证明隔离玩家经真实服务端菜单二次确认与现行事务提交后，同 UUID 的新 JVM 可核读；不证明自然试炼、自然资格、真实客户端、异常断电或长期体验。';
      } catch (err) {
        error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
        notes.stack = String(err && err.stack ? err.stack : err);
      } finally {
        try { close(player); } catch (err) { notes.closeError = String(err); }
        try {
          if (player && server.getPlayerList().getPlayers().contains(player)) server.getPlayerList().remove(player);
        } catch (err) {
          notes.playerCleanupError = String(err);
        }
        try {
          var cleanup = LDTest.cleanup(server);
          checks['清理完成'] = cleanup.length === 0;
          if (cleanup.length) notes.cleanup = cleanup;
        } catch (err) {
          checks['清理完成'] = false;
          notes.cleanupError = String(err);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
