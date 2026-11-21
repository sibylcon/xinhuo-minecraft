// G4/G5/G7a 角色等级：原系统实时读，等级便利走个人权限；无定时扫描。
var LDLevel = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_level.json')));
  var journey = JSON.parse(String(JsonIO.readString(cfg.journey)));
  var snapshot = JSON.parse(String(JsonIO.readString(cfg.migration.snapshot)));
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Holder = Java.loadClass('net.minecraft.world.scores.ScoreHolder');
  var Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
  var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
  var Ranks = Java.loadClass('dev.ftb.mods.ftbranks.api.FTBRanksAPI');
  var Essentials = Java.loadClass('dev.ftb.mods.ftbessentials.config.FTBEConfig');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var CombatRules = Java.loadClass('cn.xinhuo.compat.CombatRules');
  // 旧综合成长和迁移只使用原十类；新增贡献单独版本化。
  var LEGACY_SKILLS = ['combat','mining','farming','fishing','husbandry','engineering','sorcery','spellcraft','cuisine','crafting'];
  var skillCaps = {};
  LDSkills.CATS.forEach(cat => {
    skillCaps[cat] = integer(JSON.parse(String(JsonIO.readString('kubejs/data/liandong/puffish_skills/categories/' + cat + '/experience.json'))).level_limit);
  });
  // 未知或损坏的预算在任何玩家迁移前拒绝载入。
  var masteryConfig = cfg.sources.skills.mastery;
  if (!masteryConfig || masteryConfig.version !== 1 || !masteryConfig.new_categories ||
      !Number.isInteger(masteryConfig.new_early_xp_per_level) || masteryConfig.new_early_xp_per_level < 0 ||
      !Number.isInteger(masteryConfig.late_xp_per_level) || masteryConfig.late_xp_per_level < 0) throw Error('未知或无效技能成长预算');
  Object.keys(masteryConfig.new_categories).forEach(cat => {
    if (!skillCaps[cat] || LEGACY_SKILLS.indexOf(cat) >= 0 || !Object.prototype.hasOwnProperty.call(cfg.directions, masteryConfig.new_categories[cat]))
      throw Error('技能成长分类或方向无效：' + cat);
  });
  var HOME_PERMISSION = 'ftbessentials.home.max';
  var homeRanksReady = false;
  var gateIds = {}, bossIds = {}, journeyIds = {};
  cfg.gates.forEach(r => { gateIds[r.id] = true; });
  cfg.bosses.forEach(r => { bossIds[r.id] = true; });
  journey.advancements.forEach(r => { journeyIds[r.id] = true; });
  function integer(n) { return Math.max(0, Math.floor(Number(n) || 0)); }
  // 机器/炮塔的假玩家不是人：不记火候、不占计分板、不发奖励、不播报。
  // Ars 法术炮塔建的假玩家名字为空且沿用主人 UUID（能读到主人的统计与进度），是 11-10 空名 50 级播报的根因。
  function isFake(p) { return !p || !p.isPlayer() || p instanceof FakePlayer; }
  function pile(p, key) { return p.persistentData.getCompound(key); }
  function done(p, id) {
    var adv = p.server.getAdvancements().get(RL.parse(id));
    return !!adv && p.getAdvancements().getOrStartProgress(adv).isDone();
  }
  function killed(p, id) {
    var key = RL.parse(id);
    return Reg.ENTITY_TYPE.containsKey(key) && Number(p.getStats().getKilled(Reg.ENTITY_TYPE.get(key))) > 0;
  }
  function emptyDirections() {
    var out = {}; Object.keys(cfg.directions).forEach(k => { out[k] = 0; }); return out;
  }
  function week(now) { return Math.floor((Number(now) + 3 * 86400000) / 604800000); }
  function earnedParts(p, previous, baseOnly) {
    var old = cfg.growth.previous_pricing;
    var rows = {}, dirs = emptyDirections();
    Object.keys(cfg.sources).forEach(k => { rows[k] = {name: cfg.sources[k].name, got: 0, max: 0, how: cfg.sources[k].how}; });
    function add(source, dir, got, max) {
      rows[source].got += got; rows[source].max += max; dirs[dir] += got;
    }
    var magic = 0;
    LEGACY_SKILLS.forEach(cat => {
      if (previous && (cat === 'sorcery' || cat === 'spellcraft')) return;
      var cap = previous ? Math.min(20, skillCaps[cat]) : Math.min(cfg.sources.skills.implemented_level_limit, skillCaps[cat]);
      var prices = cfg.sources.skills.levels.slice(0, cap).map(price => previous ? old.skill_per : price);
      var n = Math.min(cap, integer(LDSkills.level(p, cat)));
      add('skills', cfg.skill_directions[cat], prices.slice(0, n).reduce((sum, v) => sum + v, 0), prices.reduce((sum, v) => sum + v, 0));
      if (cat === 'sorcery' || cat === 'spellcraft') magic += prices.slice(0, n).reduce((sum, v) => sum + v, 0);
    });
    if (previous) {
      var archived = pile(p, 'liandong_skill_split');
      var oldArcane = archived.getBoolean('completed') ? archived.getInt('old_level') : LDSkills.level(p, 'arcane');
      add('skills', 'magic', Math.min(20, oldArcane) * old.skill_per, 20 * old.skill_per);
    } else {
      var adjustment = Math.max(-magic, LDSkills.splitCredit(p, cfg.sources.skills.levels));
      add('skills', 'magic', adjustment, Math.max(0, adjustment));
    }
    // 新技能及后段只加入当前定价；旧迁移、旧改价补额计算永远不读它。
    if (!previous && !baseOnly) {
      var mastery = cfg.sources.skills.mastery;
      if (!mastery || mastery.version !== 1) throw Error('未知技能成长预算版本');
      LEGACY_SKILLS.forEach(cat => {
        var cap = skillCaps[cat], n = Math.min(cap, integer(LDSkills.level(p, cat)));
        add('skills', cfg.skill_directions[cat], Math.max(0, n - 20) * mastery.late_xp_per_level,
          Math.max(0, cap - 20) * mastery.late_xp_per_level);
      });
      Object.keys(mastery.new_categories).forEach(cat => {
        var cap = skillCaps[cat], n = Math.min(cap, integer(LDSkills.level(p, cat)));
        if (!cap || !Object.prototype.hasOwnProperty.call(dirs, mastery.new_categories[cat])) throw Error('技能成长分类或方向无效：' + cat);
        function value(lv) { return Math.min(20, lv) * mastery.new_early_xp_per_level + Math.max(0, lv - 20) * mastery.late_xp_per_level; }
        add('skills', mastery.new_categories[cat], value(n), value(cap));
      });
    }
    var claimed = pile(p, 'liandong_col_claimed');
    LDCollections.cfg.collections.forEach(c => {
      var dir = cfg.collection_directions[c.id], n = Math.min(c.tiers.length, integer(claimed.getInt(c.id)));
      if (!dir) throw Error('收藏缺方向：' + c.id);
      (previous ? old.collection_tiers : cfg.sources.collections.tiers).forEach((v, i) => add('collections', dir, i < n ? v : 0, v));
    });
    cfg.bosses.forEach(r => add('bosses', r.direction, killed(p, r.id) ? r.xp : 0, r.xp));
    cfg.gates.forEach(r => add('gates', r.direction, done(p, r.id) ? r.xp : 0, r.xp));
    // 个人原生完成记录兼作历史与去重凭证；迁移读同一份总额，不再用award补发。
    journey.advancements.forEach(r => {
      var price = previous ? (r.source === 'exploration' ? old.exploration : old.milestones[r.stage]) : r.xp;
      add(r.source, r.direction, done(p, r.id) ? price : 0, price);
    });
    var once = pile(p, 'ld_level_awards'), weekly = pile(p, 'ld_level_weekly_totals');
    Object.keys(cfg.awards).forEach(id => {
      var a = cfg.awards[id];
      var price = previous && (a.source === 'research' || a.source === 'museum') ? old[a.source] : a.xp;
      if (a.period !== 'week') add(a.source, a.source === 'research' ?
        (String(p.persistentData.getString(a.stage ? 'ld_level_research_direction_' + a.stage : 'ld_level_research_direction')) || a.direction) : a.direction,
        once.getBoolean(id) ? price : 0, price);
    });
    Object.keys(dirs).forEach(dir => add('commissions', dir, integer(weekly.getLong(dir)), 0));
    var activity = pile(p, 'ld_level_activity_totals');
    Object.keys(dirs).forEach(dir => add('activity', dir, integer(activity.getLong(dir)), 0));
    rows.commissions.max = null; rows.activity.max = null;
    return {rows: rows, directions: dirs};
  }
  function rawXp(p, previous) {
    var rows = earnedParts(p, previous).rows;
    return Object.keys(rows).reduce((n, k) => n + rows[k].got, 0);
  }
  function parts(p) {
    var rows = earnedParts(p).rows, out = Object.keys(rows).map(k => rows[k]).filter(r => r.got > 0 || r.max > 0);
    var legacy = integer(p.persistentData.getLong('ld_legacy_xp'));
    if (legacy > 0) out.push({name: '老玩家保留', got: legacy, max: legacy, how: '一次性补足旧等级，不计方向经验'});
    var retained = integer(p.persistentData.getLong('ld_growth_retained_xp'));
    if (retained > 0) out.push({name: '节奏改版保留', got: retained, max: retained, how: '补足既有累计，后续行为按新价继续增加'});
    return out;
  }
  function requiredXp(lv) {
    var n = Math.min(cfg.max_level, Math.max(1, integer(lv))) - 1;
    return n * cfg.xp_curve.first + cfg.xp_curve.step * n * (n - 1) / 2;
  }
  function maxXp() { return requiredXp(cfg.max_level); }
  function creditedXp(p, baseOnly) {
    var rows = earnedParts(p, false, baseOnly).rows;
    var repeated = rows.commissions.got + rows.activity.got;
    var milestone = Object.keys(rows).reduce((total, key) => total + (key === 'commissions' || key === 'activity' ? 0 : rows[key].got), 0);
    return Math.min(maxXp(), Math.min(cfg.growth.milestone_cap, milestone) +
      Math.min(cfg.growth.activity_cap, repeated) + integer(p.persistentData.getLong('ld_legacy_xp')) + integer(p.persistentData.getLong('ld_growth_retained_xp')));
  }
  function xp(p) { return Math.min(maxXp(), Math.max(creditedXp(p), integer(p.persistentData.getLong('ld_growth_xp')))); }
  function level(p) {
    var total = xp(p), low = 1, high = cfg.max_level;
    while (low < high) {
      var middle = Math.ceil((low + high) / 2);
      if (requiredXp(middle) <= total) low = middle;
      else high = middle - 1;
    }
    return low;
  }
  function toNext(p) { return level(p) >= cfg.max_level ? 0 : requiredXp(level(p) + 1) - xp(p); }
  function migrateGrowth(p) {
    var version = integer(p.persistentData.getInt('ld_growth_version'));
    if (version > cfg.growth.version) throw Error('未知新版经验存档，禁止覆盖');
    if (version === cfg.growth.version) return false;
    var prior = cfg.growth.previous_pricing;
    var historical = earnedParts(p, true), oldRows = historical.rows;
    var oldRepeated = oldRows.commissions.got + oldRows.activity.got;
    var oldMilestone = Object.keys(oldRows).reduce((sum, key) => sum + (key === 'commissions' || key === 'activity' ? 0 : oldRows[key].got), 0);
    var legacy = integer(p.persistentData.getLong('ld_legacy_xp'));
    var old = oldMilestone + oldRepeated + legacy;
    var oldCredited = Math.min(prior.max_xp, Math.min(prior.milestone_cap, oldMilestone) + Math.min(prior.activity_cap, oldRepeated) + legacy);
    var retained = version === 1 ? Math.min(prior.max_xp, Math.max(oldCredited, integer(p.persistentData.getLong('ld_growth_xp')))) : Math.min(prior.max_xp, old);
    var previousLevel = version === 1 ? 1 + Math.floor(retained / prior.xp_per_level) : Math.floor(old / prior.xp_per_level);
    var audit = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))();
    audit.putInt('previous_version', version); audit.putLong('previous_xp', old);
    audit.putLong('previous_credited', oldCredited);
    if (version === 1) {
      var floors = pile(p, 'ld_dir_floor');
      Object.keys(historical.directions).forEach(key => floors.putInt(key, Math.max(integer(floors.getInt(key)), Math.floor(historical.directions[key] / cfg.direction_xp_per_level))));
      p.persistentData.put('ld_dir_floor', floors);
    }
    audit.putInt('previous_level', previousLevel); audit.putLong('retained_xp', retained);
    audit.putLong('previous_high_water', integer(p.persistentData.getLong('ld_growth_xp')));
    audit.putInt('previous_stage', pile(p, 'ld_civilization').getInt('stage'));
    audit.putInt('previous_verified_max', pile(p, 'ld_civilization').getInt('verified_max'));
    p.persistentData.putLong('ld_legacy_xp', Math.min(prior.max_xp, integer(p.persistentData.getLong('ld_legacy_xp')))); audit.putLong('time', Date.now());
    // 原始G4/XH1审计保持原样，本次改价独立记账，补额只算一次。
    if (!p.persistentData.contains('ld_growth_migration')) p.persistentData.put('ld_growth_migration', audit);
    p.persistentData.put('ld_growth_balance_migration', audit);
    var topUp = Math.max(0, retained - creditedXp(p, true));
    p.persistentData.putLong('ld_growth_retained_xp', integer(p.persistentData.getLong('ld_growth_retained_xp')) + topUp);
    p.persistentData.putLong('ld_growth_xp', Math.max(retained, creditedXp(p)));
    p.persistentData.putInt('ld_growth_version', cfg.growth.version);
    return true;
  }
  function skillGrowthHint(cat, lv, finished) {
    var m = cfg.sources.skills.mastery, cap = skillCaps[cat];
    if (!m || m.version !== 1 || !cap) return '技能成长暂不可用';
    if (lv >= cap) return '技能成长已到上限';
    if (finished) return '本批已完成，已有技能成长保留';
    var added = Object.prototype.hasOwnProperty.call(m.new_categories, cat);
    var price = added && lv < 20 ? m.new_early_xp_per_level : lv >= 20 ? m.late_xp_per_level : cfg.sources.skills.levels[lv];
    return '下一级：薪火经验与方向经验各 +' + price;
  }
  function directions(p) {
    var dirs = earnedParts(p).directions, floors = pile(p, 'ld_dir_floor'), out = {};
    Object.keys(dirs).forEach(k => { var lv = Math.floor(dirs[k] / cfg.direction_xp_per_level);
      out[k] = {name: cfg.directions[k], xp: dirs[k], level: lv, useLevel: Math.max(lv, integer(floors.getInt(k)))}; });
    return out;
  }
  function stage(p) {
    var record = pile(p, 'ld_civilization');
    // 安身无需重算全部成长来源；护甲等属性每个 tick 会多次读取有效阶。
    // 已存阶为零时，min(0, verifiedStage) 恒为零，直接保留同一资格结果。
    var storedStage = integer(record.getInt('stage'));
    var base = record.getInt('version') !== cfg.civilization.version || storedStage === 0
      ? 0 : Math.min(storedStage, verifiedStage(p));
    // 固定关闭：共同决策不改变已证基阶；缺失或异常时保留原规则。
    try {
      if (typeof XHMaintenance !== 'undefined') {
        var decision = XHMaintenance.resolve({enabled:false, baseStage:base});
        if (decision && decision.status === 'DISABLED' && decision.stage === base) return decision.stage;
      }
    } catch (err) { /* 原有资格规则 */ }
    return base;
  }
  function verifiedStage(p) {
    var record = pile(p, 'ld_civilization');
    if (record.getInt('version') !== cfg.civilization.version || integer(record.getInt('verified_max')) === 0) return 0;
    // verified_max 是已提交的阶位，不因新版等级门槛上调而回退旧档。
    return Math.min(cfg.stages.length - 1, integer(record.getInt('verified_max')));
  }
  // 仅接受服务器为新版条件签发的持久记录；背包、旧阶、旧等级不补个人凭证。
  function validStageEvidence(p, target) {
    var rule = cfg.civilization.promotions[String(target)];
    if (!rule || !rule.enabled) return false;
    var proof = pile(p, 'ld_civilization_evidence').getCompound(String(target));
    var payment = proof.getCompound('payment'), items = payment.getCompound('items');
    var legacyCandidate = cfg.civilization['legacy_promotion_' + target];
    var v1Compatibility = {
      5: ['xh_stage6:promotion_v1','xh_stage6:research_industry'],
      6: ['xh_stage7:promotion_v1','xh_stage7:research_storage'],
      7: ['xh_stage8:promotion_v1','xh_stage8:research_synthesis'],
      8: ['xh_stage9:promotion_v1','xh_stage9:research_chemical_equipment']
    };
    var previousVersion = v1Compatibility[target];
    var legacy = legacyCandidate && (String(proof.getString('rule')) === legacyCandidate.id ||
      (previousVersion && String(proof.getString('rule')) === previousVersion[0] && String(proof.getString('research')) === previousVersion[1])) ? legacyCandidate : null;
    if (legacy) return proof.getInt('version') === cfg.civilization.version &&
      String(proof.getString('player')) === String(p.uuid) && Number(proof.getInt('level')) >= legacy.level &&
      legacy.research_any.indexOf(String(proof.getString('research'))) >= 0 && String(proof.getString('trial')) === legacy.trial &&
      payment.getBoolean('committed') && /^[a-zA-Z0-9_.:/-]{1,120}$/.test(String(payment.getString('receipt'))) &&
      Number(payment.getLong('coins')) >= legacy.coins && legacy.items.every(r => Number(items.getInt(r.id)) >= r.count);
    // MR1/MG1/MG2/MG3只扩对应研究选择：旧v1已支付的原工业/AE证据仍按下方全部原条件核验。
    // 不接受新魔法研究冒用旧ID，不跨晋升兼容，不据此重新签发或补发奖励。
    var compatibleRule = String(proof.getString('rule')) === rule.id ||
      (target === 5 && rule.id === 'xh_stage6:promotion_v2_magic_choice' &&
       String(proof.getString('rule')) === 'xh_stage6:promotion_v1' &&
       String(proof.getString('research')) === 'xh_stage6:research_industry') ||
      (target === 6 && rule.id === 'xh_stage7:promotion_v2_magic_choice' &&
       String(proof.getString('rule')) === 'xh_stage7:promotion_v1' &&
       String(proof.getString('research')) === 'xh_stage7:research_storage') ||
      (target === 7 && rule.id === 'xh_stage8:promotion_v2_magic_choice' &&
       String(proof.getString('rule')) === 'xh_stage8:promotion_v1' &&
       String(proof.getString('research')) === 'xh_stage8:research_synthesis') ||
      (target === 8 && rule.id === 'xh_stage9:promotion_v2_magic_choice' &&
       String(proof.getString('rule')) === 'xh_stage9:promotion_v1' &&
       String(proof.getString('research')) === 'xh_stage9:research_chemical_equipment');
    return proof.getInt('version') === cfg.civilization.version &&
      String(proof.getString('player')) === String(p.uuid) &&
      compatibleRule &&
      Number(proof.getInt('level')) >= cfg.stages[target] && level(p) >= cfg.stages[target] &&
      rule.research_any.indexOf(String(proof.getString('research'))) >= 0 &&
      String(proof.getString('trial')) === rule.trial &&
      payment.getBoolean('committed') && /^[a-zA-Z0-9_.:/-]{1,120}$/.test(String(payment.getString('receipt'))) &&
      Number(payment.getLong('coins')) >= rule.coins &&
      rule.items.concat(rule.items_by_research && rule.items_by_research[String(proof.getString('research'))] || []).every(r =>
        (r.alternatives || [r.id]).reduce((n, id) => n + Number(items.getInt(id)), 0) >= r.count);
  }
  function migrateCivilization(p) {
    var previous = pile(p, 'ld_civilization'), version = previous.getInt('version');
    if (version > cfg.civilization.version) throw Error('未知新版阶位存档，禁止覆盖');
    if (version === cfg.civilization.version) return false;
    var row = snapshot.players[String(p.uuid)], oldLevel = pile(p, 'ld_growth_migration').getInt('previous_level'), oldStage = 0;
    cfg.civilization.legacy_stages.forEach((n, i) => { if (oldLevel >= n) oldStage = i; });
    oldStage = Math.max(oldStage, integer(p.persistentData.getInt('ld_stage_floor')), row ? integer(row.stage_floor) : 0);
    var confirmed = 0;
    for (var target = 1; target < cfg.stages.length; target++) {
      if (!validStageEvidence(p, target)) break;
      confirmed = target;
    }
    var record = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))();
    record.putInt('version', cfg.civilization.version);
    record.putInt('stage', confirmed); record.putInt('verified_max', confirmed);
    record.putInt('legacy_stage', oldStage); record.putInt('legacy_level', oldLevel);
    p.persistentData.put('ld_civilization', record);
    return true;
  }
  function stored(server, name) {
    var board = server.getScoreboard(), obj = board.getObjective('ld_level');
    var info = obj ? board.getPlayerScoreInfo(Holder.forNameOnly(String(name)), obj) : null;
    return info ? Number(info.value()) : null;
  }
  function legacyLevel(p) {
    var c = cfg.migration.legacy, n = 0;
    LEGACY_SKILLS.forEach(cat => { if (cat !== 'sorcery' && cat !== 'spellcraft') n += Math.min(20, integer(LDSkills.level(p, cat))) * c.skill_per; });
    n += LDCollections.points(p) * c.collection_per;
    c.bosses.forEach(id => { if (killed(p, id)) n += c.boss_per; });
    c.gates.forEach(id => { if (done(p, id)) n += c.gate_per; });
    return Math.min(c.max_level, Math.floor(n / c.xp_per_level));
  }
  function migrate(p) {
    if (isFake(p)) return false;
    if (integer(p.persistentData.getInt('ld_growth_version')) > cfg.growth.version) throw Error('未知新版经验存档，禁止覆盖');
    if (pile(p, 'ld_civilization').getInt('version') > cfg.civilization.version) throw Error('未知新版阶位存档，禁止覆盖');
    if (!p.persistentData.getBoolean('ld_w4_research_repriced')) {
      if (integer(p.persistentData.getInt('ld_growth_version')) === 2 && pile(p, 'ld_level_awards').getBoolean(cfg.growth.research_award))
        p.persistentData.putLong('ld_growth_retained_xp', integer(p.persistentData.getLong('ld_growth_retained_xp')) + 100);
      p.persistentData.putBoolean('ld_w4_research_repriced', true);
    }
    if (cfg.growth.w4_previous && !p.persistentData.getBoolean('ld_w4_pool_repriced')) {
      var compensation = 0, oldPrices = cfg.growth.w4_previous.collection_tiers;
      if (integer(p.persistentData.getInt('ld_growth_version')) === 2) {
        var claimed = pile(p, 'liandong_col_claimed');
        LDCollections.cfg.collections.forEach(c => {
          var n = Math.min(c.tiers.length, integer(claimed.getInt(c.id)));
          var oldTotal = oldPrices.slice(0, n).reduce((a, b) => a + b, 0);
          var newTotal = cfg.sources.collections.tiers.slice(0, n).reduce((a, b) => a + b, 0);
          compensation += Math.max(0, oldTotal - newTotal);
        });
        var weekly = pile(p, 'ld_level_weekly_totals'), activity = pile(p, 'ld_level_activity_totals');
        var total = Object.keys(cfg.directions).reduce((n, dir) => n + integer(weekly.getLong(dir)) + integer(activity.getLong(dir)), 0);
        compensation += Math.max(0, Math.min(total, cfg.growth.w4_previous.activity_cap) - Math.min(total, cfg.growth.activity_cap));
      }
      p.persistentData.putLong('ld_growth_retained_xp', integer(p.persistentData.getLong('ld_growth_retained_xp')) + compensation);
      p.persistentData.putBoolean('ld_w4_pool_repriced', true);
    }
    LDSkills.migrate(p);
    var id = String(p.uuid), row = snapshot.players[id];
    // G2/G5的锁表定稿后可刷新快照：只抬高floor，不重算补偿、不重发奖励。
    if (row && !snapshot.ready) throw Error('旅人档案暂时无法读取，请联系管理员查看');
    if (row) {
      p.persistentData.putInt('ld_stage_floor', Math.max(integer(p.persistentData.getInt('ld_stage_floor')), integer(row.stage_floor)));
      var floors = pile(p, 'ld_dir_floor');
      Object.keys(cfg.directions).forEach(k => floors.putInt(k, Math.max(integer(floors.getInt(k)), integer(row.dir_floor[k]))));
      p.persistentData.put('ld_dir_floor', floors);
    }
    if (integer(p.persistentData.getInt('ld_migration_version')) >= cfg.migration.version) {
      var changed = migrateGrowth(p);
      return migrateCivilization(p) || changed;
    }
    if (!snapshot.ready) throw Error('迁移快照未就绪，禁止启用新等级');
    var old = Math.max(legacyLevel(p), integer(stored(p.server, p.getGameProfile().getName())), row ? integer(row.old_level) : 0);
    p.persistentData.putLong('ld_legacy_xp', Math.max(0, old * cfg.growth.previous_pricing.xp_per_level - rawXp(p, true)));
    p.persistentData.putInt('ld_migration_version', cfg.migration.version);
    migrateGrowth(p); migrateCivilization(p);
    // 旧liandong_level_claimed等键原样保留。
    return true;
  }
  function attributeLevel(p) {
    var lv = level(p), current = stage(p);
    return CombatRules.GROWTH_STAGE_BAND && CombatRules.isLimitedStage(current) && current < cfg.stages.length - 1
      ? Math.min(lv, Number(cfg.stages[current + 1]) - 1) : lv;
  }
  function apply(p) {
    if (isFake(p)) return;
    // The stored level and XP remain permanent; only this source's effective contribution is tiered.
    var lv = attributeLevel(p);
    cfg.attributes.forEach((b, i) => {
      var h = Reg.ATTRIBUTE.getHolder(RL.parse(b.attr));
      if (!h.isPresent()) throw Error('角色属性未注册：' + b.attr);
      var inst = p.getAttribute(h.get());
      if (!inst) return;
      var id = RL.parse('liandong:level_' + i), amount = Math.floor(lv / b.every) * b.amount;
      if (amount === 0) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](id);
      else inst.addOrReplacePermanentModifier(new Modifier(id, amount,
        b.op === 'add_value' ? Op.ADD_VALUE : Op.ADD_MULTIPLIED_BASE));
    });
    if (p.getHealth() > p.getMaxHealth()) p.setHealth(p.getMaxHealth());
  }
  function setup(server) {
    if (!server.getScoreboard().getObjective('ld_level')) server.runCommandSilent('scoreboard objectives add ld_level dummy "火候"');
    server.runCommandSilent('scoreboard objectives modify ld_level displayname "火候"');
    server.runCommandSilent('scoreboard objectives setdisplay list ld_level');
    server.runCommandSilent('scoreboard objectives setdisplay below_name ld_level');
  }
  // 只认本卡自己的精确定义；重载时不覆盖同名的未知授权。
  function checkHomeRank(rank, r) {
    var keys = rank.getPermissions().toArray(), value = rank.getPermission(HOME_PERMISSION).asInteger();
    if (String(rank.getId()) !== r.rank || Number(rank.getPower()) !== r.power ||
        !rank.getCondition().isDefaultCondition() || keys.length !== 1 || String(keys[0]) !== HOME_PERMISSION ||
        !value.isPresent() || Number(value.getAsInt()) !== r.max) {
      throw Error('等级家权限同名定义冲突：' + r.rank + '；保留原授权，请检查定义');
    }
    return rank;
  }
  function ensureHomeRanks() {
    var manager = Ranks.manager();
    cfg.conveniences.homes.forEach(r => {
      var found = manager.getRank(r.rank);
      if (found.isPresent()) checkHomeRank(found.get(), r);
    });
    cfg.conveniences.homes.forEach(r => {
      if (manager.getRank(r.rank).isPresent()) return;
      // 本版三参重载以第二参生成ID；两参名称一致，不用控制台或手写SNBT。
      var rank = manager.createRank(r.rank, r.rank, r.power);
      rank.setPermission(HOME_PERMISSION, Ranks.getInstance().parsePermissionValue(String(r.max)));
      checkHomeRank(rank, r);
    });
  }
  function ensureHomeRanksReady() {
    if (homeRanksReady) return;
    ensureHomeRanks();
    homeRanksReady = true;
  }
  function homeLimit(p) { return integer(Essentials.MAX_HOMES.get(p)); }
  // 菜单只读：真实个人等级和当前有效权限，不借共享floor抬级。
  function conveniences(p) {
    var lv = level(p), max = homeLimit(p), earned = 0;
    cfg.conveniences.homes.forEach(r => { if (lv >= r.level) earned = Math.max(earned, r.max); });
    return {level: lv, homes: max, earnedHomes: earned};
  }
  function nextConvenience(p) {
    var state = conveniences(p), total = xp(p);
    for (var i = 0; i < cfg.conveniences.homes.length; i++) {
      var r = cfg.conveniences.homes[i];
      if (r.level > state.level && r.max > state.homes) {
        return {level: r.level, homes: r.max, xp: Math.max(0, requiredXp(r.level) - total)};
      }
    }
    return null;
  }
  function refreshConveniences(p) {
    if (isFake(p)) return;
    // refresh已先迁移；respawn只读核护栏，避免重复写floor或补偿。
    if (!snapshot.ready || integer(p.persistentData.getInt('ld_migration_version')) < cfg.migration.version) {
      throw Error('迁移未就绪，禁止写等级家权益');
    }
    // FTB Ranks在KubeJS的ServerEvents.loaded之后才完成世界数据加载；首次真实刷新时再幂等建rank。
    ensureHomeRanksReady();
    var lv = level(p), before = homeLimit(p), manager = Ranks.manager(), added = [];
    cfg.conveniences.homes.forEach(r => {
      if (lv < r.level) return;
      var found = manager.getRank(r.rank);
      if (!found.isPresent()) throw Error('等级家权限未初始化：' + r.rank);
      var rank = checkHomeRank(found.get(), r);
      // 读模组最终有效值，VIP/管理员更高权限与旧rank不变。
      if (homeLimit(p) >= r.max || rank.isAdded(p)) return;
      if (rank.add(p.getGameProfile())) added.push(r.rank);
    });
    var after = homeLimit(p), notified = integer(p.persistentData.getInt('ld_home_notified'));
    if (added.length && after > before && after > notified) {
      p.persistentData.putInt('ld_home_notified', after);
      p.tell(Text.gold('已可保存' + after + '个家，菜单→传送→我的家'));
    }
    return {before: before, homes: after, added: added};
  }
  function reward(p, lv) {
    var claimed = integer(p.persistentData.getInt('liandong_level_claimed'));
    function give(n, items) {
      items.forEach(it => p.give(Item.of(it.id, it.count)));
      p.persistentData.putInt('liandong_level_claimed', n); claimed = n;
      p.tell(Text.gold('火候 ' + n + ' 级奖励已发放，背包满时请捡起脚下物品'));
    }
    cfg.rewards.forEach(r => { if (r.level > claimed && r.level <= lv) give(r.level, r.items); });
    var r = cfg.repeat_reward;
    for (var n = Math.max(r.from, (Math.floor(claimed / r.every) + 1) * r.every); n <= lv; n += r.every) give(n, r.items);
  }
  function refresh(p) {
    if (isFake(p)) return;
    migrate(p);
    syncStageAwards(p);
    p.persistentData.putLong('ld_growth_xp', xp(p));
    var server = p.server, board = server.getScoreboard(), name = String(p.getGameProfile().getName());
    var obj = board.getObjective('ld_level');
    if (!obj) { setup(server); obj = board.getObjective('ld_level'); }
    var old = stored(server, name), lv = level(p);
    board.getOrCreatePlayerScore(Holder.forNameOnly(name), obj).set(lv);
    apply(p); reward(p, lv); refreshConveniences(p);
    if (old !== null && lv > old) {
      if (typeof LDHints !== 'undefined') LDHints.onLevel(p, old, lv);
      if (typeof LDHub !== 'undefined') LDHub.noteLevel(p);
      server.scheduleInTicks(1, () => {
        p.setStatusMessage(Text.gold('火候 ' + old + ' → ' + lv));
        server.runCommandSilent('playsound minecraft:ui.toast.challenge_complete player ' + name + ' ' + p.x + ' ' + p.y + ' ' + p.z + ' 0.8 1');
      });
      cfg.broadcast_levels.forEach(n => { if (old < n && lv >= n) server.tell(Text.gold(name + ' 的火候到了 ' + n + ' 级。')); });
    }
    return {old: old, level: lv};
  }
  function grantOnce(p, id) {
    var once = pile(p, 'ld_level_awards'), a = cfg.awards[id];
    if (once.getBoolean(id)) return 0;
    once.putBoolean(id, true); p.persistentData.put('ld_level_awards', once);
    refresh(p); return a.xp;
  }
  function syncStageAwards(p) {
    if (!cfg.growth.stage_research_awards || !cfg.growth.stage_trial_awards) return;
    var once = pile(p, 'ld_level_awards');
    for (var n = 1; n < cfg.stages.length; n++) {
      var rule = cfg.civilization.promotions[String(n)];
      if (!rule) continue;
      var researchId = cfg.growth.stage_research_awards[String(n)];
      if (n > 1 && researchId && !once.getBoolean(researchId) && typeof XHResearch !== 'undefined') {
        var done = rule.research_any.filter(id => XHResearch.completed(p, id))[0];
        if (done) {
          once.putBoolean(researchId, true);
          p.persistentData.putString('ld_level_research_direction_' + n, cfg.growth.research_directions[done]);
        }
      }
      var trialId = cfg.growth.stage_trial_awards[String(n)];
      if (trialId && !once.getBoolean(trialId) && typeof XHTrial !== 'undefined' && XHTrial.completed(p, n))
        once.putBoolean(trialId, true);
    }
    p.persistentData.put('ld_level_awards', once);
  }
  // 周计数按原始经验累计，零头持久保存；每周软递减不丢小额行为。
  function repeatXp(p, amount, direction, token, source) {
    if (isFake(p) || p.isCreative() || p.isSpectator() || !token ||
        !/^[a-zA-Z0-9_.:/-]{1,160}$/.test(String(token))) return 0;
    migrate(p);
    var w = pile(p, 'ld_level_week'), current = week(Date.now());
    if (current > Number(w.getLong('week'))) {
      w = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))(); w.putLong('week', current);
    }
    var key = source + '/' + token;
    if (source === 'activity' ? String(w.getString('last_activity')) === String(token) : w.getBoolean(key) || w.getBoolean(String(token))) return 0;
    var used = integer(w.getInt('used')), full = Math.min(amount, Math.max(0, cfg.weekly_cap - used));
    var denominator = cfg.growth.soft_rate_denominator;
    var units = full * denominator + (amount - full) + integer(w.getInt('remainder'));
    var contracts = pile(p, 'ld_level_weekly_totals'), actions = pile(p, 'ld_level_activity_totals');
    var earned = Object.keys(cfg.directions).reduce((total, dir) => total + integer(contracts.getLong(dir)) + integer(actions.getLong(dir)), 0);
    var left = Math.max(0, cfg.growth.activity_cap - earned);
    var grant = Math.min(Math.floor(units / denominator), left);
    if (source === 'activity') w.putString('last_activity', String(token));
    else w.putBoolean(key, true);
    w.putInt('used', used + amount); w.putInt('remainder', units % denominator);
    p.persistentData.put('ld_level_week', w);
    if (!grant) return 0;
    var totalsKey = source === 'activity' ? 'ld_level_activity_totals' : 'ld_level_weekly_totals';
    var totals = pile(p, totalsKey);
    totals.putLong(direction, integer(totals.getLong(direction)) + grant); p.persistentData.put(totalsKey, totals);
    refresh(p); return grant;
  }
  // 现有交付链使用稳定订单凭证。交付记录不证明材料由本人生产。
  function award(p, id, token) {
    var a = cfg.awards[String(id)];
    if (!a || isFake(p) || a.source === 'research') return 0;
    migrate(p);
    if (a.period !== 'week') return grantOnce(p, String(id));
    if (!token || !/^[a-zA-Z0-9_.:/-]{1,120}$/.test(String(token))) return 0;
    return repeatXp(p, a.xp, a.direction, String(id) + '/' + String(token), 'commissions');
  }
  function research(p, id) {
    if (isFake(p)) return 0;
    var rule = cfg.civilization.promotions['1'];
    if (rule.research_any.indexOf(String(id)) < 0) return 0;
    var proof = pile(p, 'ld_research').getCompound(String(id));
    if (proof.getInt('version') !== cfg.civilization.version || !proof.getBoolean('completed') ||
        String(proof.getString('player')) !== String(p.uuid) || String(proof.getString('research')) !== String(id) ||
        String(proof.getString('kind')) !== cfg.growth.evidence_kind ||
        !/^[a-zA-Z0-9_.:/-]{1,120}$/.test(String(proof.getString('receipt')))) return 0;
    migrate(p);
    if (pile(p, 'ld_level_awards').getBoolean(cfg.growth.research_award)) return 0;
    p.persistentData.putString('ld_level_research_direction', cfg.growth.research_directions[String(id)]);
    return grantOnce(p, cfg.growth.research_award);
  }
  // 26_collections在清理共用放置账本前传入已核的放拆结果，无新增tick扫描。
  function onBreak(e, placed) {
    var p = e.player;
    if (isFake(p) || p.isCreative() || p.isSpectator() || placed) return;
    var block = e.block, direction = '', amount = 0;
    if (block.hasTag('c:ores')) {
      var it = p.mainHandItem.getEnchantments().keySet().iterator();
      while (it.hasNext()) if (String(it.next().getRegisteredName()) === 'minecraft:silk_touch') return;
      if (String(block.id) === 'minecraft:ancient_debris') return;
      direction = 'engineering'; amount = cfg.growth.mining_xp;
    } else if (block.hasTag('minecraft:crops')) {
      var prop = block.blockState.getBlock().getStateDefinition().getProperty('age');
      if (!prop || Number(block.blockState.getValue(prop)) !==
          Number(Java.loadClass('java.util.Collections').max(prop.getPossibleValues()))) return;
      direction = 'agriculture'; amount = cfg.growth.harvest_xp;
    }
    if (!amount) return;
    var token = String(block.level.dimension) + '/' + block.x + '/' + block.y + '/' + block.z + '/' + block.level.gameTime;
    repeatXp(p, amount, direction, token, 'activity');
  }
  // 成功鱼获分支的受限入口。每位玩家最多每60秒一次；与采矿和委托共用既有周预算。
  function fishingActivity(event) {
    var p = event.getPlayer(), hook = event.getHook();
    if (isFake(p) || p.isCreative() || p.isSpectator() || !hook || !p.server) return 0;
    var identity = new (Java.loadClass('java.util.IdentityHashMap'))(); identity.put(p, true);
    var pUuid = typeof p.getUUID === 'function' ? p.getUUID() : p.uuid;
    var hookUuid = typeof hook.getUUID === 'function' ? hook.getUUID() : hook.uuid;
    if (!identity.containsKey(p.server.getPlayerList().getPlayer(pUuid)) || !identity.containsKey(hook.getOwner())) return 0;
    var stamp = Number(p.persistentData.getLong('xh_fishing_activity_time')), now = Date.now();
    if (stamp > now || (stamp > 0 && now - stamp < 60000)) return 0;
    var token = 'fish/' + String(hookUuid);
    if (String(p.persistentData.getString('xh_fishing_activity_hook')) === token) return 0;
    // 先记录，意外中断最多少给一次，不重放发奖。
    p.persistentData.putString('xh_fishing_activity_hook', token);
    p.persistentData.putLong('xh_fishing_activity_time', now);
    return repeatXp(p, 1, 'agriculture', token, 'activity');
  }
  function onAdvancement(e) {
    var id = String(e.advancement.holder().id());
    if (gateIds[id] || journeyIds[id]) refresh(e.player);
  }
  return {requiredXp: requiredXp, maxXp: maxXp, cfg: cfg, journey: journey, snapshot: snapshot, parts: parts, xp: xp, level: level, toNext: toNext, directions: directions, skillGrowthHint: skillGrowthHint, stage: stage,
    stored: stored, refresh: refresh, setup: setup, migrate: migrate, legacyLevel: legacyLevel, apply: apply, attributeLevel: attributeLevel, award: award, week: week,
    verifiedStage: verifiedStage, validStageEvidence: validStageEvidence,
    conveniences: conveniences, nextConvenience: nextConvenience, homeLimit: homeLimit, refreshConveniences: refreshConveniences, isFake: isFake,
    research: research, onBreak: onBreak, fishingActivity: fishingActivity, creditedXp: creditedXp, onAdvancement: onAdvancement, isBoss: entity => !!bossIds[String(entity.type)]};
})();
ServerEvents.loaded(e => LDLevel.setup(e.server));
PlayerEvents.loggedIn(e => LDLevel.refresh(e.player));
PlayerEvents.respawned(e => { LDLevel.apply(e.player); LDLevel.refreshConveniences(e.player); });
PlayerEvents.advancement(e => LDLevel.onAdvancement(e));
EntityEvents.death(e => {
  var p = e.source ? e.source.player : null;
  if (LDLevel.isFake(p) || !e.entity || !LDLevel.isBoss(e.entity)) return;
  var server = p.server, id = p.getGameProfile().getId();
  server.scheduleInTicks(1, () => {
    var current = server.getPlayerList().getPlayer(id);
    if (current && !LDLevel.isFake(current)) LDLevel.refresh(current);
  });
});
