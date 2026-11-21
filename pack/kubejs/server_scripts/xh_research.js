// XH7：仅由真实玩家动作建立本人记录；只跟踪主动发起的灌注，不扫描世界。
var XHResearch = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var water = 'xh1:research_water_wheel', magic = 'xh1:research_source_gem';
  var processing = 'xh_stage4:research_processing', sourceWorkshop = 'xh_stage5:research_source_workshop', industry = 'xh_stage6:research_industry', storage = 'xh_stage7:research_storage', synthesis = 'xh_stage8:research_synthesis', nuclear = 'xh_stage9:research_chemical_equipment';
  var processedWorkshop = 'xh14:research_workshop_processed_v2', scrollForge = 'xh14:research_scroll_forge_v2';
  var netheriteBook = 'xh_stage8:research_netherite_book_w4', archmageBook = 'xh_stage9:research_archmage_book_w4';
  var legacy = 'xh_stage10:research_legacy_workshop', enchanterBow = 'xh_stage9:research_enchanter_bow';
  var magicManufacture = 'xh_stage6:research_magic_equipment', spellTurret = 'xh_stage7:research_spell_turret', inkWorkshop = 'xh_stage8:research_ink_workshop';
  var biodiesel = 'xh_stage5:research_biodiesel', arcaneAnvil = 'xh_stage5:research_arcane_anvil', epochKey = 'xh_stage10:research_epoch_key';
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
  var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var wheel = 'create:water_wheel', chamber = 'ars_nouveau:imbuement_chamber';
  var waterReceipts = 'xh7_verified_water_v1';
  var pending = {}, byPosition = {}, placedNow = {}, retryRefresh = {}, wheelWatches = {}, chamberWatches = {}, Objects = Java.loadClass('java.util.Objects');
  var researchRules = [
    {id: processedWorkshop, stage: 1, keys: ['workshop_press', 'workshop_mill'], advancements: true},
    {id: scrollForge, stage: 1, keys: ['w4_scroll_forge']},
    {id: processing, stage: 2, keys: ['processing_mixer', 'processing_fan']},
    {id: sourceWorkshop, stage: 2, keys: ['source_link', 'source_jar']},
    {id: biodiesel, stage: 3, keys: ['biodiesel_fermenter']},
    {id: arcaneAnvil, stage: 3, keys: ['arcane_anvil']},
    {id: magicManufacture, stage: 4, keys: ['magic_apparatus', 'magic_brazier']},
    {id: industry, stage: 4, keys: ['industry_infuser', 'industry_enrichment']},
    {id: storage, stage: 5, keys: ['storage_drive', 'storage_terminal']},
    {id: spellTurret, stage: 5, keys: ['magic_turret_base']},
    {id: synthesis, stage: 6, keys: ['synthesis_unit', 'synthesis_purifier']},
    {id: inkWorkshop, stage: 6, keys: ['ink_cauldron', 'ink_forge']},
    {id: netheriteBook, stage: 6, keys: ['w4_netherite_book']},
    {id: nuclear, stage: 7, keys: ['chemical_reaction', 'chemical_activator']},
    {id: enchanterBow, stage: 7, keys: ['magic_bow_raw']},
    {id: archmageBook, stage: 7, keys: ['w4_archmage_book']},
    {id: legacy, stage: 8, keys: ['legacy_chest', 'legacy_bookshelf']},
    {id: epochKey, stage: 8, keys: ['epoch_key']}
  ];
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
    watchWheel(p);
    watchChamber(p);
    syncResearch(p);
    var receipt = p.server.persistentData.getCompound(waterReceipts).getCompound(String(p.uuid));
    if (receipt.getBoolean('power') && receipt.getInt('version') === LDLevel.cfg.civilization.version &&
        String(receipt.getString('kind')) === String(LDLevel.cfg.growth.evidence_kind)) {
      if (!data(p).getBoolean('power')) mark(p, 'power');
      if (!completed(p, water)) checkWater(p);
    }
    var magicReceipt = p.server.persistentData.getCompound('xh_w4_magic_receipts').getCompound(String(p.uuid));
    if (magicReceipt.getBoolean('infusion') && magicReceipt.getInt('version') === LDLevel.cfg.civilization.version &&
        !completed(p, magic)) { mark(p, 'infusion'); issue(p, magic); }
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
        if (gained > 0) p.tell(id === water ? '§6[薪火] §e水轮飞转，你领悟了【借水为力】之艺！（薪火经验 +300）' : '§6[薪火] §d紫晶凝辉，你踏入了【初窥奥法】之门！（薪火经验 +300）');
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
    proof.putString('receipt', 'xh7:' + (id === water ? 'water_wheel' : id === magic ? 'source_gem' : id === processing ? 'processing' : id === industry ? 'industry' : id === magicManufacture ? 'magic_equipment' : id === storage ? 'storage' : id === spellTurret ? 'spell_turret' : id === synthesis ? 'synthesis' : id === inkWorkshop ? 'ink_workshop' : id === nuclear ? 'chemical_equipment' : id === enchanterBow ? 'enchanter_bow' : id === legacy ? 'legacy_workshop' : id === processedWorkshop ? 'workshop_processed' : id === scrollForge ? 'scroll_forge' : id === biodiesel ? 'biodiesel' : id === arcaneAnvil ? 'arcane_anvil' : id === epochKey ? 'epoch_key' : 'source_workshop') + '/' + String(p.uuid));
    root.put(id, proof); p.persistentData.put('ld_research', root);
    var rNames = {};
    rNames[water] = '水轮动力启蒙';
    rNames[magic] = '魔源灌注启蒙';
    rNames[processedWorkshop] = '机械压印与磨粉';
    rNames[scrollForge] = '卷轴锻造台';
    rNames[netheriteBook] = '下界合金法术书';
    rNames[archmageBook] = '大法师法术书';
    rNames[processing] = '动力搅拌器与鼓风机';
    rNames[sourceWorkshop] = '农艺魔源链接器与魔源罐';
    rNames[industry] = '冶金灌注机与富集室';
    rNames[magicManufacture] = '附魔装置与仪式火盆';
    rNames[storage] = 'ME 驱动器与终端';
    rNames[spellTurret] = '基础法术炮塔';
    rNames[synthesis] = '净化室与合成单元';
    rNames[inkWorkshop] = '炼金坩埚与卷轴锻造台';
    rNames[nuclear] = '加压反应室与中子活化器';
    rNames[enchanterBow] = '施法弓匠造';
    rNames[legacy] = '薪传传承工坊';
    rNames[biodiesel] = '生物柴油发酵釜';
    rNames[arcaneAnvil] = '奥术铁砧';
    rNames[epochKey] = '初纪元钥';
    var title = rNames[id] || '工艺研习';
    if (typeof XHFx !== 'undefined') {
      XHFx.play(p, 'research', { name: title });
    }
    if (id !== water && id !== magic && typeof XHUiBus !== 'undefined') {
      XHUiBus.chat(p, 'xinhuo', '§e工艺研习顿悟「§6' + title + '§e」，你已掌握本阶晋升所需的工艺门槛！');
    } else if (id !== water && id !== magic) {
      p.tell('§a工艺研习完成：「' + title + '」！');
    }
    if (typeof XHCore !== 'undefined') {
      XHCore.events.emit('hud.invalidate', { player: p, force: false });
    }
    recover(p);
    if (id !== water && id !== magic) LDLevel.refresh(p);
  }
  function checkWater(p) { var d = data(p); if (d.getBoolean('power')) issue(p, water); }
  // 设备可提前做；先保留本人动作，达到对应阶位后再签发研究收据。
  function syncResearch(p) {
    if (!eligible(p)) return;
    var d = data(p), stage = LDLevel.stage(p);
    researchRules.forEach(rule => {
      if (stage < rule.stage || completed(p, rule.id)) return;
      var made = rule.keys.every(key => d.getBoolean(key));
      var advanced = rule.advancements && advDone(p, 'create:mechanical_press') && advDone(p, 'create:millstone');
      if (made || advanced) issue(p, rule.id);
    });
  }
  function rawArchmageBook(inventory) {
    if (Number(inventory.getContainerSize()) !== 9) return false;
    var counts = {book:0, pearl:0, emerald:0, totem:0, star:0, tribute:0};
    for (var i = 0; i < 9; i++) {
      var stack = inventory.getItem(i), id = String(stack.id);
      if (id === 'ars_nouveau:apprentice_spell_book') counts.book++;
      else if (Ingredient.of('#c:ender_pearls').test(stack)) counts.pearl++;
      else if (Ingredient.of('#c:gems/emerald').test(stack)) counts.emerald++;
      else if (id === 'minecraft:totem_of_undying') counts.totem++;
      else if (id === 'minecraft:nether_star') counts.star++;
      else if (id === 'ars_nouveau:wilden_tribute') counts.tribute++;
      else return false;
    }
    return counts.book === 1 && counts.pearl === 3 && counts.emerald === 2 && counts.totem === 1 && counts.star === 1 && counts.tribute === 1;
  }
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
  function arcaneAnvilInputs(inventory) {
    if (Number(inventory.getContainerSize()) !== 9) return false;
    var pattern = ['minecraft:amethyst_block', 'minecraft:amethyst_block', 'minecraft:amethyst_block',
      '', 'minecraft:diamond', '',
      'minecraft:polished_deepslate', 'minecraft:anvil', 'minecraft:polished_deepslate'];
    for (var i = 0; i < 9; i++) {
      var stack = inventory.getItem(i), expected = pattern[i];
      if (expected === '') { if (!stack.isEmpty()) return false; }
      else if (expected === 'minecraft:diamond') { if (!Ingredient.of('#c:gems/diamond').test(stack)) return false; }
      else if (String(stack.id) !== expected) return false;
    }
    return true;
  }
  function crafted(e) {
    var p = e.player; if (!eligible(p)) return;
    var id = String(e.item.id);
    var online = identical(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p);
    if ((id === 'irons_spellbooks:netherite_spell_book' || id === 'ars_nouveau:archmage_spell_book') &&
        online && ServerMenus.isValidCraftingSlotContainer(p, e.inventory)) {
      if (id === 'irons_spellbooks:netherite_spell_book') mark(p, 'w4_netherite_book');
      else if (rawArchmageBook(e.inventory)) mark(p, 'w4_archmage_book');
    }
    if (id === 'irons_spellbooks:scroll_forge' && online &&
        ServerMenus.isValidCraftingSlotContainer(p, e.inventory) && inkWorkshopInputs(e.inventory, id)) {
      mark(p, 'w4_scroll_forge');
    }
    if (id === 'ars_nouveau:spell_bow' && online &&
        ServerMenus.isValidCraftingSlotContainer(p, e.inventory) && enchanterBowInputs(e.inventory)) {
      mark(p, 'magic_bow_raw');
    }
    if (id === 'irons_spellbooks:alchemist_cauldron' || id === 'irons_spellbooks:scroll_forge') {
      if (online && ServerMenus.isValidCraftingSlotContainer(p, e.inventory) && inkWorkshopInputs(e.inventory, id))
        mark(p, id === 'irons_spellbooks:alchemist_cauldron' ? 'ink_cauldron' : 'ink_forge');
    }
    if (id === 'ars_nouveau:basic_spell_turret' && online &&
        ServerMenus.isValidCraftingSlotContainer(p, e.inventory) && baseTurretInputs(e.inventory)) {
      mark(p, 'magic_turret_base');
    }
    if (id === 'ars_nouveau:enchanting_apparatus' || id === 'ars_nouveau:ritual_brazier') {
      // MR1：只认当前在线本人在有效工作台菜单内取出合成结果，事件容器须为该菜单的合成格。
      if (online && ServerMenus.isValidCraftingSlotContainer(p, e.inventory))
        mark(p, id === 'ars_nouveau:enchanting_apparatus' ? 'magic_apparatus' : 'magic_brazier');
    }
    if (id === 'minecraft:ender_chest' || id === 'minecraft:bookshelf')
      mark(p, id === 'minecraft:ender_chest' ? 'legacy_chest' : 'legacy_bookshelf');
    if (id === 'mekanism:pressurized_reaction_chamber' || id === 'mekanism:solar_neutron_activator')
      mark(p, id === 'mekanism:pressurized_reaction_chamber' ? 'chemical_reaction' : 'chemical_activator');
    if (id === 'ae2:crafting_unit' || id === 'mekanism:purification_chamber')
      mark(p, id === 'ae2:crafting_unit' ? 'synthesis_unit' : 'synthesis_purifier');
    if (id === 'ae2:drive' || id === 'ae2:terminal')
      mark(p, id === 'ae2:drive' ? 'storage_drive' : 'storage_terminal');
    if (id === 'mekanism:metallurgic_infuser' || id === 'mekanism:enrichment_chamber')
      mark(p, id === 'mekanism:metallurgic_infuser' ? 'industry_infuser' : 'industry_enrichment');
    if (id === 'ars_nouveau:agronomic_sourcelink' || id === 'ars_nouveau:source_jar')
      mark(p, id === 'ars_nouveau:agronomic_sourcelink' ? 'source_link' : 'source_jar');
    if (id === 'create:mechanical_mixer' || id === 'create:encased_fan')
      mark(p, id === 'create:mechanical_mixer' ? 'processing_mixer' : 'processing_fan');
    if (id === 'create:mechanical_press' || id === 'create:millstone')
      mark(p, id === 'create:mechanical_press' ? 'workshop_press' : 'workshop_mill');
    if (id === 'createdieselgenerators:bulk_fermenter' && online &&
        ServerMenus.isValidCraftingSlotContainer(p, e.inventory)) {
      mark(p, 'biodiesel_fermenter');
    }
    if (id === 'irons_spellbooks:arcane_anvil' && online &&
        ServerMenus.isValidCraftingSlotContainer(p, e.inventory) && arcaneAnvilInputs(e.inventory)) {
      mark(p, 'arcane_anvil');
    }
    if (id === 'gateways:gate_pearl' && online && ServerMenus.isValidCraftingSlotContainer(p, e.inventory) &&
        Stack.isSameItemSameComponents(e.item, Item.of('gateways:gate_pearl[gateways:gateway="liandong:epoch_1"]'))) {
      mark(p, 'epoch_key');
    }
    if (id === 'create:andesite_alloy' || id === 'create:shaft') {
      recover(p);
      mark(p, id === 'create:shaft' ? 'shaft' : 'alloy'); checkWater(p);
      return;
    }
    syncResearch(p);
  }
  function posKey(level, pos) { return String(level.dimension) + '/' + pos.x + '/' + pos.y + '/' + pos.z; }
  function cancel(key) { var job = byPosition[key]; if (!job) return; delete byPosition[key]; delete pending[job.uuid]; }
  function watchWheel(p) {
    var uuid = String(p.uuid), saved = p.persistentData.getCompound('xh_w4_wheel_watch');
    if (wheelWatches[uuid] || completed(p, water) || !saved.contains('dimension', 8)) return;
    var server = p.server, actor = p.getGameProfile().getId(), job = {};
    var dimension = String(saved.getString('dimension'));
    var level = server.getLevel(ResourceKey.create(Registries.DIMENSION, RL.parse(dimension)));
    var pos = new BlockPos(saved.getInt('x'), saved.getInt('y'), saved.getInt('z'));
    if (!level) return;
    wheelWatches[uuid] = job;
    function stepWheel() {
      if (wheelWatches[uuid] !== job) return;
      var current = server.getPlayerList().getPlayer(actor);
      if (!current || !eligible(current) || completed(current, water)) { delete wheelWatches[uuid]; return; }
      if (level.hasChunkAt(pos)) {
        var be = level.getBlockEntity(pos);
        if (!be || String(level.getBlock(pos).id) !== wheel || String(be.getPersistentData().getString('xh7_placed_by')) !== uuid) {
          delete wheelWatches[uuid]; current.persistentData.remove('xh_w4_wheel_watch'); return;
        }
        if (Number(be.getSpeed()) !== 0 && Number(be.flowScore) !== 0) {
          delete wheelWatches[uuid]; current.persistentData.remove('xh_w4_wheel_watch');
          recordWater(server, uuid, Number(LDLevel.cfg.civilization.version), String(LDLevel.cfg.growth.evidence_kind));
          recover(current); return;
        }
      }
      server.scheduleInTicks(40, stepWheel);
    }
    server.scheduleInTicks(2, stepWheel);
  }
  function watchChamber(p) {
    var uuid = String(p.uuid), saved = p.persistentData.getCompound('xh_w4_chamber_watch');
    if (chamberWatches[uuid] || completed(p, magic) || !saved.contains('dimension', 8)) return;
    var server = p.server, actor = p.getGameProfile().getId(), marker = {};
    var level = server.getLevel(ResourceKey.create(Registries.DIMENSION, RL.parse(String(saved.getString('dimension')))));
    var pos = new BlockPos(saved.getInt('x'), saved.getInt('y'), saved.getInt('z'));
    if (!level) return;
    var key = posKey(level, pos); chamberWatches[uuid] = marker;
    function stepChamber() {
      if (chamberWatches[uuid] !== marker) return;
      var current = server.getPlayerList().getPlayer(actor);
      if (!current && !byPosition[key]) { delete chamberWatches[uuid]; return; }
      if (current && completed(current, magic)) { delete chamberWatches[uuid]; return; }
      if (level.hasChunkAt(pos)) {
        var be = level.getBlockEntity(pos);
        if (!be || String(level.getBlock(pos).id) !== chamber || String(be.getPersistentData().getString('xh7_placed_by')) !== uuid) {
          delete chamberWatches[uuid]; if (current) current.persistentData.remove('xh_w4_chamber_watch'); return;
        }
        if (!byPosition[key] && !pending[uuid]) {
          var stack = be.getItem(0), input = String(stack.id);
          if (input === 'minecraft:lapis_lazuli' || input === 'minecraft:amethyst_shard') {
            var recipe = be.getRecipeNow();
            if (recipe && String(recipe.value().getResultItem(level.registryAccess()).id) === 'ars_nouveau:source_gem') {
              var cost = Number(recipe.value().getSourceCost(be));
              if (cost > 200) {
                var job = {p: current || p, level: level, pos: pos, be: be, key: key, uuid: uuid, input: input,
                  stack: stack, source: Number(be.getSource()), ticks: timer(be, level), cost: cost, start: Number(server.tickCount)};
                pending[uuid] = job; byPosition[key] = job; server.scheduleInTicks(1, () => step(job));
              }
            }
          }
        }
      }
      server.scheduleInTicks(10, stepChamber);
    }
    server.scheduleInTicks(2, stepChamber);
  }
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
      if (id === wheel) {
        var watch = new Compound(); watch.putString('dimension', String(level.dimension));
        watch.putInt('x', pos.x); watch.putInt('y', pos.y); watch.putInt('z', pos.z);
        p.persistentData.put('xh_w4_wheel_watch', watch);
        delete wheelWatches[uuid]; watchWheel(p);
      } else if (id === chamber) {
        var chamberWatch = new Compound(); chamberWatch.putString('dimension', String(level.dimension));
        chamberWatch.putInt('x', pos.x); chamberWatch.putInt('y', pos.y); chamberWatch.putInt('z', pos.z);
        p.persistentData.put('xh_w4_chamber_watch', chamberWatch);
        delete chamberWatches[uuid]; watchChamber(p);
      }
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
      var root = p.server.persistentData.getCompound('xh_w4_magic_receipts'), receipt = root.getCompound(job.uuid);
      receipt.putInt('version', LDLevel.cfg.civilization.version); receipt.putBoolean('infusion', true);
      root.put(job.uuid, receipt); p.server.persistentData.put('xh_w4_magic_receipts', root);
      var online = p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
      cancel(job.key); if (online) recover(online); return;
    }
    cancel(job.key);
  }
  function clicked(e) {
    if (String(e.hand) !== 'MAIN_HAND') return;
    var p = e.player, b = e.block, id = String(b.id); if (id !== wheel && id !== chamber) return;
    var level = b.level, pos = b.pos, key = posKey(level, pos), be = level.getBlockEntity(pos);
    if (id === chamber && byPosition[key]) return;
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
    var stage = LDLevel.stage(p), rule = LDLevel.cfg.civilization.promotions[String(stage + 1)];
    if (!rule) return ['薪火长明，愿你的技艺与故事继续传承。'];
    var result = ['本阶工艺研习：' + (rule.research_any.length > 1 ? '两路任选' : '完成下列工艺')];
    rule.research_any.forEach(id => {
      var detail = rule.research_details && rule.research_details[id];
      result.push((completed(p, id) ? '§a已完成 · ' : '§e待完成 · ') + (detail || '继续探索本阶工艺。'));
    });
    if (rule.trial_details) result.push('§7试炼：' + rule.trial_details);
    result.push('§7等级、钱料与缺口可在文明晋升页查看。');
    return result;
  }
  function logout(p) { var uuid = String(p.uuid); delete retryRefresh[uuid]; delete wheelWatches[uuid]; }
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
      id === 'minecraft:story/iron_tools' || id === 'lightmanscurrency:currency/myfirstpenny' ||
      id === 'create:mechanical_press' || id === 'create:millstone') {
    XHResearch.recover(e.player);
  }
});
