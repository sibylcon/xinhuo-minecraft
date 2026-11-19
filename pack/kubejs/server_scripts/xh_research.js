// XH7：仅由真实玩家动作建立本人记录；只跟踪主动发起的灌注，不扫描世界。
var XHResearch = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var water = 'xh1:research_water_wheel', magic = 'xh1:research_source_gem';
  var workshop = 'xh14:research_workshop', processing = 'xh_stage4:research_processing', sourceWorkshop = 'xh_stage5:research_source_workshop', industry = 'xh_stage6:research_industry', storage = 'xh_stage7:research_storage', synthesis = 'xh_stage8:research_synthesis', nuclear = 'xh_stage9:research_chemical_equipment';
  var legacy = 'xh_stage10:research_legacy_workshop', enchanterBow = 'xh_stage9:research_enchanter_bow';
  var magicManufacture = 'xh_stage6:research_magic_equipment', spellTurret = 'xh_stage7:research_spell_turret', inkWorkshop = 'xh_stage8:research_ink_workshop';
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var wheel = 'create:water_wheel', chamber = 'ars_nouveau:imbuement_chamber';
  var waterReceipts = 'xh7_verified_water_v1';
  var pending = {}, byPosition = {}, placedNow = {}, retryRefresh = {}, Objects = Java.loadClass('java.util.Objects');
  function same(a, b) { return Objects.equals(a, b); }
  function identical(a, b) { var references = new Identity(); references.put(a, true); return references.containsKey(b); }
  function eligible(p) { return p instanceof ServerPlayer && !(p instanceof FakePlayer) && !p.isCreative() && !p.isSpectator(); }
  function data(p) { return p.persistentData.getCompound('xh7_research_actions'); }
  function save(p, d) { p.persistentData.put('xh7_research_actions', d); }
  function mark(p, k) { var d = data(p); d.putBoolean(k, true); save(p, d); }
  function completed(p, id) {
    var proof = p.persistentData.getCompound('ld_research').getCompound(id);
    return proof.getBoolean('completed') && proof.getInt('version') === LDLevel.cfg.civilization.version &&
      String(proof.getString('player')) === String(p.uuid) && String(proof.getString('research')) === id &&
      String(proof.getString('kind')) === LDLevel.cfg.growth.evidence_kind && String(proof.getString('receipt')).indexOf('xh7:') === 0;
  }
  // 确认本人操作与设备后保留幂等收据：玩家离线时稍后登录仍可补录本人行为。
  function recordWater(server, uuid, version, kind) {
    var root = server.persistentData.getCompound(waterReceipts), receipt = root.getCompound(uuid);
    receipt.putInt('version', version); receipt.putString('kind', kind); receipt.putBoolean('power', true);
    root.put(uuid, receipt); server.persistentData.put(waterReceipts, root);
  }
  function advDone(p, id) {
    var adv = p.server.getAdvancements().get(RL.parse(id));
    return !!adv && p.getAdvancements().getOrStartProgress(adv).isDone();
  }
  function syncStage0Awards(p) {
    if (!eligible(p)) return;
    var d = data(p);
    var tryGrant = suffix => {
      var id = 'liandong:stage0_' + suffix;
      if (!p.persistentData.getCompound('ld_level_awards').getBoolean(id)) LDLevel.award(p, id);
    };
    if (advDone(p, 'minecraft:story/upgrade_tools') && advDone(p, 'liandong:journey/furnace'))
      tryGrant('stone_furnace');
    if (advDone(p, 'minecraft:story/smelt_iron') && advDone(p, 'create:copper') && advDone(p, 'minecraft:story/iron_tools'))
      tryGrant('metallurgy');
    if ((d.getBoolean('alloy') && d.getBoolean('shaft')) || d.getBoolean('infusion') || completed(p, water) || completed(p, magic))
      tryGrant('workshop_craft');
    if (advDone(p, 'lightmanscurrency:currency/myfirstpenny') || !p.persistentData.getCompound('ld_level_weekly_totals').isEmpty())
      tryGrant('first_coin');
    if (completed(p, water) && completed(p, magic))
      tryGrant('second_research');
    if (typeof XHTrial !== 'undefined') {
      var t1 = XHTrial.progress(p, 1);
      if (t1 && t1.exploration) tryGrant('hunting_explore');
      if (t1 && t1.completed) tryGrant('hunting_trial');
    }
  }
  function recover(p) {
    if (!eligible(p)) return;
    var receipt = p.server.persistentData.getCompound(waterReceipts).getCompound(String(p.uuid));
    if (receipt.getBoolean('power') && receipt.getInt('version') === LDLevel.cfg.civilization.version &&
        String(receipt.getString('kind')) === String(LDLevel.cfg.growth.evidence_kind)) {
      if (!data(p).getBoolean('power')) mark(p, 'power');
      if (!completed(p, water)) checkWater(p);
    }
    var uuid = String(p.uuid), award = LDLevel.cfg.growth.research_award;
    [water, magic].forEach(id => {
      if (!completed(p, id)) return;
      var done = p.persistentData.getCompound('ld_level_awards').getBoolean(award);
      if (done && !retryRefresh[uuid]) return;
      try {
        var gained = LDLevel.research(p, id);
        // grantOnce 已写奖但 refresh 抛错时，同一运行期重试派生状态；重登也会由等级系统刷新。
        if (retryRefresh[uuid]) LDLevel.refresh(p);
        delete retryRefresh[uuid];
        if (gained > 0) p.tell('§a本人研究已完成：' + (id === water ? '水轮动力' : '基础灌注') + '，已获得首次研究经验。');
      } catch (err) {
        retryRefresh[uuid] = true;
        console.warn('[XH7] 本人研究经验待重试 玩家=' + uuid + ' 原因=' + err);
      }
    });
    try { syncStage0Awards(p); } catch (err) { console.warn('[XH7] 首段里程碑经验同步待重试 玩家=' + uuid + ' 原因=' + err); }
  }
  function issue(p, id) {
    if (!eligible(p)) return;
    if (completed(p, id)) { recover(p); return; }
    var root = p.persistentData.getCompound('ld_research'), proof = root.getCompound(id);
    proof.putInt('version', LDLevel.cfg.civilization.version); proof.putBoolean('completed', true);
    proof.putString('player', String(p.uuid)); proof.putString('research', id);
    proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
    proof.putString('receipt', 'xh7:' + (id === water ? 'water_wheel' : id === magic ? 'source_gem' : id === workshop ? 'workshop' : id === processing ? 'processing' : id === industry ? 'industry' : id === magicManufacture ? 'magic_equipment' : id === storage ? 'storage' : id === spellTurret ? 'spell_turret' : id === synthesis ? 'synthesis' : id === inkWorkshop ? 'ink_workshop' : id === nuclear ? 'chemical_equipment' : id === enchanterBow ? 'enchanter_bow' : id === legacy ? 'legacy_workshop' : 'source_workshop') + '/' + String(p.uuid));
    root.put(id, proof); p.persistentData.put('ld_research', root);
    if (id === legacy) p.tell('§a薪传研究已记录：本人制造末影箱和书架；未判定建筑建成。');
    if (id === nuclear) p.tell('§a本人化工设备制造研究已记录；这只证明制造，设备运行与安全另行确认。');
    if (id === enchanterBow) p.tell('§a本人原料新制施法弓研究已记录，可作八升九选择；铭刻与使用沿原生，法术弓箭不作龙证承诺。');
    if (id === inkWorkshop) p.tell('§a本人墨水与卷轴工坊制造研究已记录，可作七升八选择；未证明炼墨、撰写或施法。');
    if (id === synthesis) p.tell('§a本人高级设备制造研究已完成；供电与运行需另行确认。');
    if (id === storage) p.tell('§a本人 AE2 存储设备制造研究已完成；供电、联网与运行需另行确认。');
    if (id === spellTurret) p.tell('§a本人基础法术炮塔制造研究已完成，可作六升七研究选择；供源、施法与自动收获需另行确认。');
    if (id === industry) p.tell('§a本人基础工业设备制造研究已完成；供电和运行需另行确认。');
    if (id === magicManufacture) p.tell('§a本人魔法设备制造研究已完成，可作五升六研究选择；仅证明制造，设备运行需另行确认。');
    if (id === sourceWorkshop) p.tell('§a本人魔源设备制造研究已完成；设备运行需另行确认。');
    if (id === processing) p.tell('§a本人加工研究已完成：动力搅拌器与鼓风机。');
    if (id === workshop) p.tell('§a本人设备制造研究已完成：动力压印机与磨石。');
    recover(p);
  }
  function checkWater(p) { var d = data(p); if (d.getBoolean('alloy') && d.getBoolean('shaft') && d.getBoolean('power')) issue(p, water); }
  // MG1：基础炮塔也可由旋转炮塔还原，必须核原料格；不把已有成品转换算新制造。
  // 本包只认安装原配方的魔源宝石/金锭/红石块；事件在结果槽扣输入前触发。
  function baseTurretInputs(inventory) {
    if (Number(inventory.getContainerSize()) !== 9) return false;
    var gems = 0, gold = 0, redstone = 0;
    for (var i = 0; i < 9; i++) {
      var id = String(inventory.getItem(i).id);
      if (id === 'ars_nouveau:source_gem') gems++;
      else if (id === 'minecraft:gold_ingot') gold++;
      else if (id === 'minecraft:redstone_block') redstone++;
      else return false;
    }
    return gems === 4 && gold === 4 && redstone === 1;
  }
  // MG2：只认原生九格原料配方；旧物、其它同输出配方和设备产物不补本人制造。
  function inkWorkshopInputs(inventory, output) {
    if (Number(inventory.getContainerSize()) !== 9) return false;
    var pattern;
    if (output === 'irons_spellbooks:alchemist_cauldron') pattern = [
      '#c:ingots/iron', '', '#c:ingots/iron',
      '#c:ingots/iron', 'minecraft:cauldron', '#c:ingots/iron',
      'irons_spellbooks:arcane_essence', 'irons_spellbooks:cinder_essence', 'irons_spellbooks:arcane_essence'];
    else if (output === 'irons_spellbooks:scroll_forge') pattern = [
      'minecraft:polished_deepslate', 'minecraft:polished_deepslate', 'minecraft:polished_deepslate',
      '', 'minecraft:crying_obsidian', '',
      'minecraft:crying_obsidian', 'minecraft:crying_obsidian', 'minecraft:crying_obsidian'];
    else return false;
    for (var i = 0; i < 9; i++) {
      var stack = inventory.getItem(i), expected = pattern[i];
      if (expected === '') { if (!stack.isEmpty()) return false; }
      else if (expected.charAt(0) === '#') { if (!Ingredient.of(expected).test(stack)) return false; }
      else if (String(stack.id) !== expected) return false;
    }
    return true;
  }
  // MG3：新弓仅由九格原料制造，保留原生装置升级旧弓及其组件继承。
  // 原版有序配方允许水平镜像；不把染色、旧弓或其它同输出路径计研究。
  function enchanterBowInputs(inventory) {
    if (Number(inventory.getContainerSize()) !== 9) return false;
    var pattern = ['ars_nouveau:source_gem_block', 'minecraft:stick', 'minecraft:string',
      'minecraft:stick', 'minecraft:gold_block', 'minecraft:string',
      'ars_nouveau:manipulation_essence', 'minecraft:stick', 'minecraft:string'];
    for (var mirrored = 0; mirrored < 2; mirrored++) {
      var matches = true;
      for (var i = 0; i < 9; i++) {
        var at = mirrored ? Math.floor(i / 3) * 3 + 2 - i % 3 : i;
        if (String(inventory.getItem(i).id) !== pattern[at]) { matches = false; break; }
      }
      if (matches) return true;
    }
    return false;
  }
  function crafted(e) {
    var p = e.player; if (!eligible(p)) return;
    var id = String(e.item.id);
    if (id === 'ars_nouveau:spell_bow') {
      if (LDLevel.stage(p) < 7 || !identical(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p) ||
          !ServerMenus.isValidCraftingSlotContainer(p, e.inventory) || !enchanterBowInputs(e.inventory)) return;
      mark(p, 'magic_bow_raw'); issue(p, enchanterBow);
      return;
    }
    if (id === 'irons_spellbooks:alchemist_cauldron' || id === 'irons_spellbooks:scroll_forge') {
      if (LDLevel.stage(p) < 6 || !identical(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p) ||
          !ServerMenus.isValidCraftingSlotContainer(p, e.inventory) || !inkWorkshopInputs(e.inventory, id)) return;
      mark(p, id === 'irons_spellbooks:alchemist_cauldron' ? 'ink_cauldron' : 'ink_forge');
      var inkActions = data(p);
      if (inkActions.getBoolean('ink_cauldron') && inkActions.getBoolean('ink_forge')) issue(p, inkWorkshop);
      return;
    }
    if (id === 'ars_nouveau:basic_spell_turret') {
      if (LDLevel.stage(p) < 5 || !identical(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p) ||
          !ServerMenus.isValidCraftingSlotContainer(p, e.inventory) || !baseTurretInputs(e.inventory)) return;
      mark(p, 'magic_turret_base'); issue(p, spellTurret);
      return;
    }
    if (id === 'ars_nouveau:enchanting_apparatus' || id === 'ars_nouveau:ritual_brazier') {
      // MR1：只认当前在线本人在有效工作台菜单内取出合成结果，事件容器须为该菜单的合成格。
      if (LDLevel.stage(p) < 4 || !identical(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p) ||
          !ServerMenus.isValidCraftingSlotContainer(p, e.inventory)) return;
      mark(p, id === 'ars_nouveau:enchanting_apparatus' ? 'magic_apparatus' : 'magic_brazier');
      var magicActions = data(p);
      if (magicActions.getBoolean('magic_apparatus') && magicActions.getBoolean('magic_brazier')) issue(p, magicManufacture);
      return;
    }
    if (id === 'minecraft:ender_chest' || id === 'minecraft:bookshelf') {
      if (LDLevel.stage(p) < 8) return;
      mark(p, id === 'minecraft:ender_chest' ? 'legacy_chest' : 'legacy_bookshelf');
      var legacyActions = data(p);
      if (legacyActions.getBoolean('legacy_chest') && legacyActions.getBoolean('legacy_bookshelf')) issue(p, legacy);
      return;
    }
    if (id === 'mekanism:pressurized_reaction_chamber' || id === 'mekanism:solar_neutron_activator') {
      if (LDLevel.stage(p) < 7) return;
      mark(p, id === 'mekanism:pressurized_reaction_chamber' ? 'chemical_reaction' : 'chemical_activator');
      var chemicalActions = data(p);
      if (chemicalActions.getBoolean('chemical_reaction') && chemicalActions.getBoolean('chemical_activator')) issue(p, nuclear);
      return;
    }
    if (id === 'ae2:crafting_unit' || id === 'mekanism:purification_chamber') {
      if (LDLevel.stage(p) < 6) return;
      mark(p, id === 'ae2:crafting_unit' ? 'synthesis_unit' : 'synthesis_purifier');
      var synthesisActions = data(p);
      if (synthesisActions.getBoolean('synthesis_unit') && synthesisActions.getBoolean('synthesis_purifier')) issue(p, synthesis);
      return;
    }
    if (id === 'ae2:drive' || id === 'ae2:terminal') {
      if (LDLevel.stage(p) < 5) return;
      mark(p, id === 'ae2:drive' ? 'storage_drive' : 'storage_terminal');
      var storageActions = data(p);
      if (storageActions.getBoolean('storage_drive') && storageActions.getBoolean('storage_terminal')) issue(p, storage);
      return;
    }
    if (id === 'mekanism:metallurgic_infuser' || id === 'mekanism:enrichment_chamber') {
      if (LDLevel.stage(p) < 4) return;
      mark(p, id === 'mekanism:metallurgic_infuser' ? 'industry_infuser' : 'industry_enrichment');
      var industryActions = data(p);
      if (industryActions.getBoolean('industry_infuser') && industryActions.getBoolean('industry_enrichment')) issue(p, industry);
      return;
    }
    if (id === 'ars_nouveau:agronomic_sourcelink' || id === 'ars_nouveau:source_jar') {
      if (LDLevel.stage(p) < 3) return;
      mark(p, id === 'ars_nouveau:agronomic_sourcelink' ? 'source_link' : 'source_jar');
      var sourceActions = data(p);
      if (sourceActions.getBoolean('source_link') && sourceActions.getBoolean('source_jar')) issue(p, sourceWorkshop);
      return;
    }
    if (id === 'create:mechanical_mixer' || id === 'create:encased_fan') {
      if (LDLevel.stage(p) < 2) return;
      mark(p, id === 'create:mechanical_mixer' ? 'processing_mixer' : 'processing_fan');
      var action3 = data(p);
      if (action3.getBoolean('processing_mixer') && action3.getBoolean('processing_fan')) issue(p, processing);
      return;
    }
    if (id === 'create:mechanical_press' || id === 'create:millstone') {
      if (LDLevel.stage(p) < 1) return;
      mark(p, id === 'create:mechanical_press' ? 'workshop_press' : 'workshop_mill');
      var action = data(p);
      if (action.getBoolean('workshop_press') && action.getBoolean('workshop_mill')) issue(p, workshop);
      return;
    }
    if (id !== 'create:andesite_alloy' && id !== 'create:shaft') return;
    recover(p);
    mark(p, id === 'create:shaft' ? 'shaft' : 'alloy'); checkWater(p);
  }
  function posKey(level, pos) { return String(level.dimension) + '/' + pos.x + '/' + pos.y + '/' + pos.z; }
  function cancel(key) { var job = byPosition[key]; if (!job) return; delete byPosition[key]; delete pending[job.uuid]; }
  function placed(e) {
    var p = e.entity, b = e.block, id = String(b.id); if (!eligible(p) || (id !== wheel && id !== chamber)) return;
    recover(p);
    var level = p.level, pos = b.pos, be = level.getBlockEntity(pos), uuid = String(p.uuid); if (!be) return;
    var key = posKey(level, pos), placed = {be: be, player: uuid}; placedNow[key] = placed;
    p.server.scheduleInTicks(1, () => {
      if (placedNow[key] !== placed) return;
      delete placedNow[key];
      if (!same(level.getBlockEntity(pos), be) || String(level.getBlock(pos).id) !== id) return;
      var tag = be.getPersistentData(); tag.putString('xh7_placed_by', uuid); be.setChanged();
    });
  }
  function timer(be, level) { return Number(be.saveWithFullMetadata(level.registryAccess()).getInt('craftTicks')); }
  function step(job) {
    var p = job.p, level = job.level, pos = job.pos, be = job.be;
    if (byPosition[job.key] !== job) return;
    if (!eligible(p) || !p.isAlive() || !level.hasChunkAt(pos) || !same(level.getBlockEntity(pos), be) ||
        Number(p.server.tickCount) - job.start > 24000) { cancel(job.key); return; }
    var stack = be.getItem(0), id = String(stack.id), source = Number(be.getSource());
    var ticks = timer(be, level);
    if (id === job.input && same(stack, job.stack)) { job.source = source; job.ticks = ticks; p.server.scheduleInTicks(1, () => step(job)); return; }
    // 原生完成：同一输入对象运行至计时结束，setItem 重置为100，同时扣配方魔源；同 tick 自充10或外部补200。
    var delta = job.cost - (job.source - source);
    if (id === 'ars_nouveau:source_gem' && job.ticks <= 1 && ticks === 100 && [0, 10, 200].indexOf(delta) >= 0) {
      mark(p, 'infusion'); cancel(job.key); issue(p, magic); return;
    }
    cancel(job.key);
  }
  function clicked(e) {
    if (String(e.hand) !== 'MAIN_HAND') return;
    var p = e.player, b = e.block, id = String(b.id); if (id !== wheel && id !== chamber) return;
    var level = b.level, pos = b.pos, key = posKey(level, pos), be = level.getBlockEntity(pos);
    if (id === chamber) cancel(key);
    if (!eligible(p)) return;
    recover(p);
    if (!be) return;
    var uuid = String(p.uuid), placed = placedNow[key];
    var provisional = !!placed && placed.player === uuid && same(placed.be, be);
    if (String(be.getPersistentData().getString('xh7_placed_by')) !== uuid && !provisional) return;
    if (id === wheel) {
      if (provisional && String(be.getPersistentData().getString('xh7_placed_by')) !== uuid) {
        var server = p.server, actor = p.getGameProfile().getId();
        var version = Number(LDLevel.cfg.civilization.version), kind = String(LDLevel.cfg.growth.evidence_kind);
        server.scheduleInTicks(2, () => {
          if (version === Number(LDLevel.cfg.civilization.version) && kind === String(LDLevel.cfg.growth.evidence_kind) &&
              same(level.getBlockEntity(pos), be) &&
              String(be.getPersistentData().getString('xh7_placed_by')) === uuid &&
              Number(be.getSpeed()) !== 0 && Number(be.flowScore) !== 0) {
            recordWater(server, uuid, version, kind);
            var current = server.getPlayerList().getPlayer(actor);
            if (current && eligible(current)) recover(current);
          }
        });
        return;
      }
      if (Number(be.getSpeed()) !== 0 && Number(be.flowScore) !== 0) { mark(p, 'power'); checkWater(p); }
      return;
    }
    var input = String(p.getMainHandItem().id);
    if ((input !== 'minecraft:lapis_lazuli' && input !== 'minecraft:amethyst_shard') || !be.getItem(0).isEmpty()) return;
    if (pending[uuid]) cancel(pending[uuid].key);
    // 先占位；同 tick 内他人交互会撤销，避免延迟确认时误归属。
    var job = {p: p, level: level, pos: pos, be: be, key: key, uuid: uuid, input: input};
    pending[uuid] = job; byPosition[key] = job;
    p.server.scheduleInTicks(provisional ? 2 : 1, () => {
      if (byPosition[key] !== job) return;
      if (!eligible(p) || !same(level.getBlockEntity(pos), be) ||
          String(be.getPersistentData().getString('xh7_placed_by')) !== uuid || String(be.getItem(0).id) !== input) { cancel(key); return; }
      var recipe = be.getRecipeNow();
      if (!recipe || String(recipe.value().getResultItem(level.registryAccess()).id) !== 'ars_nouveau:source_gem') { cancel(key); return; }
      var cost = Number(recipe.value().getSourceCost(be)); if (cost <= 200) { cancel(key); return; }
      job.stack = be.getItem(0); job.source = Number(be.getSource()); job.ticks = timer(be, level);
      job.cost = cost; job.start = Number(p.server.tickCount); p.server.scheduleInTicks(1, () => step(job));
    });
  }
  function lines(p) {
    var d = data(p), ok = s => d.getBoolean(s) ? '已完成' : '未完成';
    if (LDLevel.stage(p) === 4) return ['五阶本人制造研究 · 工业/魔法任选一路；仅记制造，不证明运行。',
      '工业' + (completed(p, industry) ? '已完成' : '未完成') + '：亲手合成冶金灌注机' + ok('industry_infuser') + '、富集室' + ok('industry_enrichment') + '。',
      '魔法' + (completed(p, magicManufacture) ? '已完成' : '未完成') + '：本人在工作台合成附魔装置' + ok('magic_apparatus') + '、仪式火盆' + ok('magic_brazier') + '；购买、代制与委托装配不计。',
      '仍需 Lv100、猎场 IV 自然骷髅本人试炼及原钱料；留钢锭、灌注合金、基础电路与魔源宝石。'];
    if (LDLevel.stage(p) === 5) return ['六阶本人制造研究 · AE2/魔法任选一路；仅证明制造。',
      'AE2' + (completed(p, storage) ? '已完成' : '未完成') + '：ME驱动器' + ok('storage_drive') + '、终端' + ok('storage_terminal') + '；不记联网或运行。',
      '魔法' + (completed(p, spellTurret) ? '已完成' : '未完成') + '：基础法术炮塔' + ok('magic_turret_base') + '；六阶后本人工作台用宝石4、金锭4、红石块1制造；转换、买入与代制不计。',
      '炮塔接已学收获、自然供源与红石；实际施法/收获不作本人生产证明。',
      '仍需Lv130、暮色本人步行、900铜与原强化合金/电路/福鲁伊克斯/魔源宝石；研究不额外给经验或金币。'];
    if (LDLevel.stage(p) === 6) return ['七阶本人制造研究 · 工业/墨水卷轴任选；仅证明制造。',
      '工业' + (completed(p, synthesis) ? '已完成' : '未完成') + '：净化室' + ok('synthesis_purifier') + '、AE2合成单元' + ok('synthesis_unit') + '；原路线保留。',
      '魔法' + (completed(p, inkWorkshop) ? '已完成' : '未完成') + '：七阶后本人原料工作台造炼金坩埚' + ok('ink_cauldron') + '、卷轴锻造台' + ok('ink_forge') + '；买入、代制、旧物不计。',
      '坩埚分级炼墨，墨水+纸+触媒选原生卷轴，供探索或法术书；实际炼制/施法另验。',
      '仍需Lv165、末地本人步行、1500铜和强化合金8/福鲁伊克斯8/末地石16/魔源宝石8；无额外研究奖励。'];
    if (LDLevel.stage(p) === 8) return ['九阶本人传承制造研究' + (completed(p, legacy) ? '已完成' : '未完成') + '：亲手合成末影箱' + ok('legacy_chest') + '、书架' + ok('legacy_bookshelf') + '；仅记制造，不判建筑。', '复用本人末地龙战收据；Lv235及钱料齐备后可晋升。'];
    if (LDLevel.stage(p) >= 9) return ['薪传供货：委托页自选末影箱、书架或灯笼；交付消耗成品，收入受每日额度限制。', '收入可买石砖、玻璃、地图或补给；自行建造、交易或收藏，不自动认定公共建筑。'];
    if (LDLevel.stage(p) === 7) return ['八阶本人制造研究 · 化工/施法弓任选；仅证明制造。',
      '化工' + (completed(p, nuclear) ? '已完成' : '未完成') + '：加压反应室' + ok('chemical_reaction') + '、太阳能中子活化器' + ok('chemical_activator') + '；原路线保留。',
      '魔法' + (completed(p, enchanterBow) ? '已完成' : '未完成') + '：八阶后本人工作台原料新制施法弓' + ok('magic_bow_raw') + '；魔源块1、金块1、操纵精华1、木棍3、线3；旧弓/染色/买入/代制不计。',
      '施法弓沿原生抄写台铭刻、法力与弹药；其法术箭不承诺计龙证。可选跳跃戒指备机动，不加研究门。',
      '仍需Lv200、本人限定来源龙战有效贡献及正常死亡、2000铜与强化合金8/精英电路4/末地石32/魔源宝石8；无额外研究奖励。'];
    if (LDLevel.stage(p) === 3) return ['四阶本人制造研究' + (completed(p, sourceWorkshop) ? '已完成' : '未完成') + '：亲手合成农艺魔源链接器' + ok('source_link') + '、魔源罐' + ok('source_jar') + '；仅记制造，不记运行。', '猎场 IV 本人步行探索并有效参与自然末影人；留铜线、末影珍珠、石英和魔源宝石。'];
    if (LDLevel.stage(p) === 2) return ['三阶本人加工研究' + (completed(p, processing) ? '已完成' : '未完成') + '：亲手合成动力搅拌器' + ok('processing_mixer') + '、鼓风机' + ok('processing_fan') + '。',
      '猎场 III 本人步行探索并参与击败自然女巫；另在下界本人步行探索。晋升留黄铜、石英、魔源宝石与铁板。'];
    if (LDLevel.stage(p) >= 1) return ['设备制造研究' + (completed(p, workshop) ? '已完成' : '未完成') + '：二阶本人亲手合成动力压印机' + ok('workshop_press') + '、磨石' + ok('workshop_mill') + '。',
      '猎场 II：从安全落点步行探索，并参与击败自然骷髅；压制铁板、铜板与魔源宝石、骨头请为晋升留料。'];
    var promotion = LDLevel.cfg.civilization.promotions['1'], items = promotion.items, criteria = promotion.trial_criteria;
    var need = id => { var r = items.filter(x => x.id === id)[0]; return r ? Number(r.count) : 0; };
    return ['本人研究（两路任选） · 水轮' + (completed(p, water) ? '已完成' : '未完成') + ' / 灌注' + (completed(p, magic) ? '已完成' : '未完成'),
      '科技：亲制安山合金' + ok('alloy') + '、传动杆' + ok('shaft') + '；本人放置水轮通水后右键检查：' + ok('power'),
      '魔法：本人放置灌注室，右键投入青金石或紫水晶碎片并等待成品；' + ok('infusion'),
      '收藏上交会消耗材料，晋升请另留安山合金×' + need('create:andesite_alloy') + '、魔源宝石×' + need('ars_nouveau:source_gem') + '；猎场 I 本人探索并击败' + Number(criteria.kills) + '只自然僵尸（本人有效伤害至少' + (Number(criteria.minimum_damage_fraction) * 100) + '%）'];
  }
  function logout(p) { var uuid = String(p.uuid), job = pending[uuid]; if (job) cancel(job.key); delete retryRefresh[uuid]; }
  return {placed: placed, crafted: crafted, clicked: clicked, lines: lines, completed: completed, logout: logout, recover: recover};
})();
BlockEvents.placed(e => XHResearch.placed(e));
ItemEvents.crafted(e => XHResearch.crafted(e));
BlockEvents.rightClicked(e => XHResearch.clicked(e));
PlayerEvents.loggedOut(e => XHResearch.logout(e.player));
PlayerEvents.loggedIn(e => XHResearch.recover(e.player));
PlayerEvents.advancement(e => {
  var id = String(e.advancement.holder().id());
  if (id === 'minecraft:story/upgrade_tools' || id === 'liandong:journey/furnace' ||
      id === 'minecraft:story/smelt_iron' || id === 'create:copper' ||
      id === 'minecraft:story/iron_tools' || id === 'lightmanscurrency:currency/myfirstpenny') {
    XHResearch.recover(e.player);
  }
});
