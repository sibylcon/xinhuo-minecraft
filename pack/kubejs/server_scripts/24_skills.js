// 自然升级：Pufferfish 负责经验，配置决定属性、铜币与本行丰收。
var LDSkills = (() => {
  var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
  var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
  var Collections = Java.loadClass('java.util.Collections');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var ForestryBridge = Java.loadClass('cn.xinhuo.compat.ForestryBridge');
  var ItemTags = Java.loadClass('net.minecraft.tags.ItemTags');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_skills.json')));
  var CATS = Object.keys(cfg.cats);
  function category(cat) { return API.getCategory(RL.parse('liandong:' + cat)).get(); }
  function experience(cat) { return category(cat).getExperience().get(); }
  function level(p, cat) { return experience(cat).getLevel(p); }
  function rewardLimit(p) {
    var stage = typeof LDLevel === 'undefined' ? 0 : LDLevel.stage(p);
    return cfg.reward_level_caps[Math.min(stage, cfg.reward_level_caps.length - 1)];
  }
  function effectiveLevel(p, cat) { return Math.min(level(p, cat), rewardLimit(p)); }
  function info(p, cat) {
    var xp = experience(cat), lv = xp.getLevel(p), c = cfg.cats[cat];
    return {name: c.name, how: c.how, level: lv, cur: xp.getCurrent(p), need: xp.getRequired(p, lv),
      max: lv >= c.max_level, limit: c.max_level, effective: effectiveLevel(p, cat), rewardLimit: rewardLimit(p)};
  }
  function bonus(cat, lv, p) {
    lv = Math.min(lv, p ? rewardLimit(p) : cfg.reward_level_caps[cfg.reward_level_caps.length - 1]);
    var c = cfg.cats[cat], out = [];
    if (cat === 'foraging') {
      out.push({label: '斧掘速度', value: 0.015 * lv, pct: true});
      out.push({label: '额外原木概率', value: cfg.forestry.extra_chance_per_level * lv, pct: true});
    }
    if (cat === 'hunting') out.push({label: '精英与首领伤害', value: 0.006 * lv, pct: true});
    if (cat === 'alchemy') out.push({label: '药水与酒茶时长', value: Math.min(0.75, 0.015 * lv), pct: true});
    c.per_level.forEach(b => out.push({label: b.label, value: b.amount * lv, pct: !!b.pct}));
    c.per_five.forEach(b => out.push({label: b.label, value: b.amount * Math.floor(lv / 5), pct: !!b.pct}));
    if (c.bounty) out.push({label: '丰收（矿石与成熟作物）', value: c.bounty.chance * lv, pct: true});
    return out;
  }
  function fmt(b) {
    var n = Math.round(b.value * (b.pct ? 100 : 1) * 10) / 10;
    return b.label + ' +' + n + (b.pct ? '%' : '');
  }
  function rewards(cat, oldLv, newLv) {
    var before = bonus(cat, oldLv);
    return bonus(cat, newLv).map((b, i) => ({label: b.label, value: b.value - before[i].value, pct: b.pct}))
      .filter(b => b.value > 0).map(fmt);
  }
  function copper(cat, oldLv, newLv) {
    var n = (newLv * (newLv + 1) - oldLv * (oldLv + 1)) / 2 * cfg.coins_per_level;
    // 料理专精每五级额外给一次生活经费，随既有已发等级与待发账本去重。
    if (cat === 'cuisine' || cat === 'crafting') for (var i = 5; i <= newLv; i += 5) if (i > oldLv) n += 5 * i;
    return n;
  }
  function nextText(cat, lv, p) {
    // 制作是有限首作目录；底层等级上限只保留旧存档容量，不宣传为本批可达目标。
    if (cat === 'crafting') {
      if (!p) return '有限首作目标，查看探索与实用专修';
      var craft = LDCraftDiscovery.progress(p);
      return craft.complete ? '本批工艺目标已毕业；已得经验和奖励保留' :
        '首作还差 ' + (craft.total - craft.completed) + ' 项；剩余可得 ' + craft.remainingXp + ' 经验';
    }
    if (lv >= cfg.cats[cat].max_level) return '已满级';
    if (lv >= (p ? rewardLimit(p) : cfg.reward_level_caps[cfg.reward_level_caps.length - 1]))
      return '经验继续累计；后续收益随文明阶位与对应内容开放';
    return rewards(cat, lv, lv + 1).concat(['+' + copper(cat, lv, lv + 1) + ' 铜']).join(' · ');
  }
  function apply(p) {
    // 旧版伐木/狩猎修饰符作用于全部采掘或全部射击；迁移到限定场景的事件处理。
    [['foraging','apothic_attributes:mining_speed'], ['hunting','apothic_attributes:arrow_damage']].forEach(row => {
      var h = Reg.ATTRIBUTE.getHolder(RL.parse(row[1]));
      if (h.isPresent()) { var inst = p.getAttribute(h.get()); if (inst) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](RL.parse('liandong:skill_' + row[0] + '_l0')); }
    });
    cfg.arcane_migration.modifiers.forEach(row => {
      var holder = Reg.ATTRIBUTE.getHolder(RL.parse(row.attr));
      if (holder.isPresent()) {
        var inst = p.getAttribute(holder.get());
        if (inst) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](RL.parse(row.id));
      }
    });
    CATS.forEach(cat => {
      var lv = effectiveLevel(p, cat), c = cfg.cats[cat];
      function write(rows, count, prefix) {
        // JsonIO 列表的 Java forEach 只有值；先转原生数组，保证修饰 ID 索引稳定。
        var indexed = [];
        rows.forEach(b => indexed.push(b));
        indexed.forEach((b, i) => {
          var h = Reg.ATTRIBUTE.getHolder(RL.parse(b.attr));
          if (!h.isPresent()) return;
          var inst = p.getAttribute(h.get());
          if (!inst) return;
          var id = RL.parse('liandong:skill_' + cat + '_' + prefix + i), amount = b.amount * count;
          if (amount === 0) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](id);
          else inst.addOrReplacePermanentModifier(new Modifier(id, amount,
            b.op === 'add_value' ? Op.ADD_VALUE : b.op === 'add_multiplied_total' ? Op.ADD_MULTIPLIED_TOTAL : Op.ADD_MULTIPLIED_BASE));
        });
      }
      write(c.per_level, lv, 'l');
      write(c.per_five, Math.floor(lv / 5), 'f');
    });
    if (p.getHealth() > p.getMaxHealth()) p.setHealth(p.getMaxHealth());
  }
  // 背包满时记住待发铜币，整理后由现有反馈扫描重试，避免升级回调中断。
  function payPending(p) {
    if (LDShop.hasPending(p)) return false;
    var n = Number(p.persistentData.getLong('liandong_skill_copper'));
    if (n <= 0) return true;
    var a = LDShop.snapshot(p);
    try { LDShop.money(a, n); }
    catch (err) {
      if (String(err.message || err).indexOf('主背包空间不足') >= 0) return false;
      throw err;
    }
    LDShop.apply(p, a);
    console.info('[ldtel] trade ' + String(p.getGameProfile().getName()) + ' skillpay skill_level ' + n);
    p.persistentData.putLong('liandong_skill_copper', 0);
    return true;
  }
  // 调用方仅在本人真实消耗已确认后，于同一账本事务中写入额度与技能奖励。
  function masteryPractice(row, cat, actions, level) {
    var c = cfg.mastery_practice, today = LDShop.today();
    if (!c || c.version !== 1 || c.categories.indexOf(cat) < 0 || c.xp_per_action !== 120 || c.xp_after_20 !== 600 || c.daily_per_skill !== 10 ||
        !Number.isInteger(level) || level < 0 ||
        !Number.isInteger(actions) || actions < 0 || actions > 100 || !/^\d{4}-\d{2}-\d{2}$/.test(today)) throw Error('技能实践预算异常');
    var root = row.xh_skill_practice_v1;
    if (root === undefined) root = {};
    if (!root || typeof root !== 'object' || Array.isArray(root) || Object.keys(root).some(k => c.categories.indexOf(k) < 0)) throw Error('技能实践记录异常');
    var v = root[cat];
    if (v === undefined) v = {version:1, day:today, count:0};
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join(',') !== 'count,day,version' || v.version !== 1 ||
        typeof v.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.day) || !Number.isInteger(v.count) || v.count < 0 || v.count > c.daily_per_skill) throw Error('技能实践记录异常');
    if (today < v.day) return 0; // 时钟倒退时不重置额度。
    if (today > v.day) v = {version:1, day:today, count:0};
    var credited = Math.min(actions, c.daily_per_skill - v.count);
    v.count += credited; root[cat] = v; row.xh_skill_practice_v1 = root;
    return credited * (level >= 20 ? c.xp_after_20 : c.xp_per_action);
  }
  function onLevel(p, cat, oldLv, newLv) {
    if (LDShop.hasPending(p)) return '奖励待恢复，经验继续保存';
    apply(p);
    if (typeof LDLevel !== 'undefined') LDLevel.refresh(p);
    var paid = p.persistentData.getCompound('liandong_skill_reward_levels');
    oldLv = paid.getInt(cat); newLv = Math.min(newLv, rewardLimit(p));
    if (newLv <= oldLv) return '本阶收益已生效，经验继续保存';
    var n = copper(cat, oldLv, newLv);
    paid.putInt(cat, newLv); p.persistentData.put('liandong_skill_reward_levels', paid);
    p.persistentData.putLong('liandong_skill_copper', Number(p.persistentData.getLong('liandong_skill_copper')) + n);
    var delivered = payPending(p);
    return rewards(cat, oldLv, newLv).concat(['+' + n + ' 铜' + (delivered ? '' : '（整理背包后发放）')]).join(' · ');
  }
  function releaseStage(p) {
    if (LDShop.hasPending(p)) return false;
    var paid = p.persistentData.getCompound('liandong_skill_reward_levels'), n = 0;
    CATS.forEach(cat => {
      var before = Number(paid.getInt(cat)), after = effectiveLevel(p, cat);
      if (after > before) { n += copper(cat, before, after); paid.putInt(cat, after); }
    });
    p.persistentData.put('liandong_skill_reward_levels', paid);
    if (n > 0) p.persistentData.putLong('liandong_skill_copper', Number(p.persistentData.getLong('liandong_skill_copper')) + n);
    apply(p);
    if (n > 0) payPending(p);
    return true;
  }
  function migrate(p) {
    if (LDShop.hasPending(p)) return;
    var version = p.persistentData.getInt('liandong_skill_version');
    if (version > cfg.arcane_migration.version) throw Error('未知新版技能存档，禁止覆盖');
    if (version === cfg.arcane_migration.version) return;
    var split = p.persistentData.getCompound('liandong_skill_split');
    var legacy = experience(cfg.arcane_migration.category);
    if (!split.contains('version')) {
      split.putInt('version', cfg.arcane_migration.version);
      split.putInt('old_total', legacy.getTotal(p)); split.putInt('old_level', legacy.getLevel(p));
      ['sorcery', 'spellcraft'].forEach(cat => {
        split.putInt(cat + '_before', experience(cat).getTotal(p));
        split.putInt(cat + '_before_level', level(p, cat));
      });
      var half = Math.floor(Number(split.getInt('old_total')) / 2);
      var sorcery = Number(split.getInt('sorcery_before')) + half;
      var spellcraft = Number(split.getInt('spellcraft_before')) + Number(split.getInt('old_total')) - half;
      if (sorcery > 2147483647 || spellcraft > 2147483647) throw Error('技能经验超过原生存储上限，保留原档待审计');
      split.putInt('sorcery_target', sorcery); split.putInt('spellcraft_target', spellcraft);
      p.persistentData.put('liandong_skill_split', split);
    }
    if (split.getInt('version') !== cfg.arcane_migration.version) throw Error('未知技能迁移记录，禁止覆盖');
    // 先保存绝对目标再写经验，重复执行仍写同一总额。
    ['sorcery', 'spellcraft'].forEach(cat => {
      experience(cat).setTotal(p, split.getInt(cat + '_target'));
      split.putInt(cat + '_after_level', level(p, cat));
    });
    legacy.setTotal(p, 0);
    var oldCategory = category(cfg.arcane_migration.category);
    if (oldCategory.getSpentPoints(p) > 0) oldCategory.resetSkills(p);
    oldCategory.lock(p);
    CATS.forEach(cat => {
      var c = category(cat);
      if (c.getSpentPoints(p) > 0) c.resetSkills(p);
      c.setPointsSilently(p, RL.parse('liandong:practice'), 0);
      c.setPointsSilently(p, RL.parse('liandong:study'), 0);
    });
    var paid = p.persistentData.getCompound('liandong_skill_reward_levels');
    CATS.forEach(cat => paid.putInt(cat, Math.max(paid.getInt(cat), level(p, cat))));
    p.persistentData.put('liandong_skill_reward_levels', paid);
    split.putBoolean('completed', true); p.persistentData.put('liandong_skill_split', split);
    p.persistentData.putInt('liandong_skill_version', cfg.arcane_migration.version);
    p.persistentData.putBoolean('liandong_skills_v1', true);
  }
  function splitCredit(p, prices) {
    var split = p.persistentData.getCompound('liandong_skill_split');
    if (!split.getBoolean('completed')) return 0;
    function value(lv) { return prices.slice(0, lv).reduce((sum, n) => sum + Number(n || 0), 0); }
    return value(split.getInt('old_level')) + value(split.getInt('sorcery_before_level')) +
      value(split.getInt('spellcraft_before_level')) - value(split.getInt('sorcery_after_level')) - value(split.getInt('spellcraft_after_level'));
  }
  function orderXpAmount(p, cat) {
    var xp = experience(cat), lv = xp.getLevel(p);
    if (lv >= cfg.cats[cat].max_level) return 0;
    return Math.max(cfg.order_xp_min, Math.floor(xp.getRequired(p, lv) * cfg.order_xp_ratio));
  }
  function orderXp(p, cat) {
    var n = orderXpAmount(p, cat);
    if (n) experience(cat).addTotal(p, n);
    return n;
  }
  // 放置账本持久化且有总上限；挖走即清理，超限淘汰最旧记录，无 tick 扫描。
  var placedKey = 'liandong_placed_blocks', placedOrder = null;
  function position(b) { return String(b.level.dimension) + '/' + b.x + '/' + b.y + '/' + b.z; }
  function age(b) {
    var st = b.blockState, prop = st.getBlock().getStateDefinition().getProperty('age');
    return prop ? Number(st.getValue(prop)) : -1;
  }
  function markPlaced(e) {
    var b = e.block, root = e.block.level.server.persistentData.getCompound(placedKey), key = position(b);
    if (placedOrder === null) { placedOrder = []; root.getAllKeys().forEach(k => placedOrder.push(String(k))); }
    if (root.contains(key)) placedOrder.splice(placedOrder.indexOf(key), 1);
    root.putString(key, String(b.id) + '|' + age(b));
    placedOrder.push(key);
    while (placedOrder.length > cfg.placed_limit) root.remove(placedOrder.shift());
    e.block.level.server.persistentData.put(placedKey, root);
  }
  function wasPlaced(e) {
    var root = e.block.level.server.persistentData.getCompound(placedKey), value = String(root.getString(position(e.block)));
    var parts = value.split('|');
    // 种下后真实长大的作物照算；原木、矿石不能靠改变朝向洗掉记录。
    return parts[0] === String(e.block.id) && !(Number(parts[1]) >= 0 && age(e.block) > Number(parts[1]));
  }
  function forgetPlaced(e) {
    var root = e.block.level.server.persistentData.getCompound(placedKey), key = position(e.block);
    if (!root.contains(key)) return;
    root.remove(key); e.block.level.server.persistentData.put(placedKey, root);
    if (placedOrder !== null) { var i = placedOrder.indexOf(key); if (i >= 0) placedOrder.splice(i, 1); }
  }
  function silk(p) {
    var keys = p.mainHandItem.getEnchantments().keySet().iterator();
    while (keys.hasNext()) if (String(keys.next().getRegisteredName()) === 'minecraft:silk_touch') return true;
    return false;
  }
  // 只解释配置现有的布尔条件；不执行配置中的代码。
  function condition(text, vars) {
    var tokens = text.match(/[a-z_]+|[!&|()]/g), i = 0;
    function atom() {
      var t = tokens[i++];
      if (t === '!') return !atom();
      if (t === '(') { var v = or(); if (tokens[i++] !== ')') throw Error('经验条件括号不配对'); return v; }
      return !!vars[t];
    }
    function and() { var v = atom(); while (tokens[i] === '&') { i++; var r = atom(); v = v && r; } return v; }
    function or() { var v = and(); while (tokens[i] === '|') { i++; var r = and(); v = v || r; } return v; }
    return or();
  }
  function breakXp(e) {
    var p = e.player;
    if (!p || p.isCreative() || p instanceof FakePlayer || wasPlaced(e)) return;
    Object.keys(cfg.break_sources).forEach(cat => {
      if (cat === 'engineering' && ForestryBridge.active() && ForestryBridge.supported(e.block.blockState)) return;
      var amount = 0;
      cfg.break_sources[cat].forEach(src => {
        var vars = {};
        Object.keys(src.variables).forEach(key => {
          var ops = src.variables[key].operations, test = ops[1].data;
          if (ops[0].type.split(':')[1] === 'get_tool_item_stack') { vars[key] = silk(p); return; }
          var id = test.block, matches = id.charAt(0) === '#' ? e.block.hasTag(id.slice(1)) : String(e.block.id) === id;
          if (test.state) Object.keys(test.state).forEach(prop => {
            var stateProp = e.block.blockState.getBlock().getStateDefinition().getProperty(prop);
            matches = matches && !!stateProp && String(e.block.blockState.getValue(stateProp)) === String(test.state[prop]);
          });
          vars[key] = matches;
        });
        // Pufferfish 原实现为各命中项求和，不能改成首项匹配。
        src.experience.forEach(row => { if (condition(row.condition, vars)) amount += Number(row.expression); });
      });
      if (amount > 0) experience(cat).addTotal(p, amount);
    });
  }
  function harvest(e) {
    var p = e.player;
    if (!p || p.isCreative() || p instanceof FakePlayer || wasPlaced(e)) return;
    var cat = null;
    if (e.block.hasTag('c:ores')) {
      // 自掉落矿石不参与丰收，重启、活塞与机器放置均不能复制。
      if (e.block.id === 'minecraft:ancient_debris') return;
      var keys = p.mainHandItem.getEnchantments().keySet().iterator();
      while (keys.hasNext()) if (String(keys.next().getRegisteredName()) === 'minecraft:silk_touch') return;
      cat = 'mining';
    } else if (e.block.hasTag('minecraft:crops') || e.block.id === 'minecraft:nether_wart' || e.block.id === 'minecraft:cocoa') {
      var st = e.block.blockState, prop = st.getBlock().getStateDefinition().getProperty('age');
      if (!prop || Number(st.getValue(prop)) !== Number(Collections.max(prop.getPossibleValues()))) return;
      cat = 'farming';
    }
    if (!cat || Math.random() >= cfg.cats[cat].bounty.chance * effectiveLevel(p, cat)) return;
    e.block.getDrops(p, p.mainHandItem).forEach(stack => e.block.popItem(stack.copy()));
    p.server.runCommandSilent('playsound minecraft:entity.experience_orb.pickup player ' + p.username + ' ' + p.x + ' ' + p.y + ' ' + p.z + ' 0.5 1.4');
    p.setStatusMessage(Text.green('丰收！'));
    console.info('[技能] 丰收 ' + cat);
  }
  function axeSpeed(e) {
    var p = e.getEntity();
    if (!p || !p.isPlayer() || p instanceof FakePlayer || !p.getMainHandItem()['is(net.minecraft.tags.TagKey)'](ItemTags.AXES)) return;
    e.setNewSpeed(Number(e.getNewSpeed()) * (1 + 0.015 * effectiveLevel(p, 'foraging')));
  }
  function huntDamage(e) {
    var p = e.getSource().actual, mob = e.getEntity();
    if (!p || !p.isPlayer() || p instanceof FakePlayer || !mob) return;
    var data = mob.getPersistentData();
    if (!(typeof LDLevel !== 'undefined' && LDLevel.isBoss(mob)) && !data.getBoolean('apoth.miniboss') && !data.getBoolean('apoth.boss')) return;
    var amount = Number(e.getNewDamage());
    if (amount > 0) e.setNewDamage(amount * (1 + 0.006 * effectiveLevel(p, 'hunting')));
  }
  function extendDrink(e) {
    var p = e.getEntity();
    if (!p || !p.isPlayer() || p instanceof FakePlayer || !p.isUsingItem()) return;
    var id = String(p.getUseItem().id);
    if (id !== 'minecraft:potion' && !/^vinery:.*wine$/.test(id) &&
        !/^herbalbrews:.*(tea|coffee)$/.test(id) &&
        ['brewinandchewin:beer','brewinandchewin:rice_wine','brewinandchewin:strongroot_ale','brewinandchewin:pale_jane'].indexOf(id) < 0) return;
    var effect = e.getEffectInstance(), duration = Number(effect.getDuration());
    if (duration <= 1 || effect.isInfiniteDuration() || !effect.getEffect().value().isBeneficial()) return;
    var extra = Math.min(0.75, 0.015 * effectiveLevel(p, 'alchemy'));
    if (extra <= 0) return;
    var extended = Math.min(2147483647, Math.floor(duration * (1 + extra)));
    effect.update(new MobEffectInstance(effect.getEffect(), extended, effect.getAmplifier(), effect.isAmbient(), effect.isVisible(), effect.showIcon()));
  }
  return {cfg: cfg, CATS: CATS, experience: experience, level: level, info: info, bonus: bonus, fmt: fmt, nextText: nextText,
    apply: apply, onLevel: onLevel, releaseStage: releaseStage, masteryPractice: masteryPractice, migrate: migrate, splitCredit: splitCredit, effectiveLevel: effectiveLevel,
    rewardLimit: rewardLimit, orderXp: orderXp, orderXpAmount: orderXpAmount, harvest: harvest, axeSpeed: axeSpeed, huntDamage: huntDamage, extendDrink: extendDrink, payPending: payPending, markPlaced: markPlaced, wasPlaced: wasPlaced, forgetPlaced: forgetPlaced, breakXp: breakXp};
})();
PlayerEvents.loggedIn(e => { LDSkills.migrate(e.player); LDSkills.apply(e.player); });
PlayerEvents.respawned(e => LDSkills.apply(e.player));
BlockEvents.placed(e => LDSkills.markPlaced(e));
BlockEvents.broken(e => { LDSkills.breakXp(e); LDSkills.harvest(e); });
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$BreakSpeed'), e => LDSkills.axeSpeed(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre'), e => LDSkills.huntDamage(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable'), e => LDSkills.extendDrink(e));

// 料理多样首作只复用现有烹饪经验与CR1收据；锅/机器取出不推断制作归属。
var LDCuisine = (() => {
  var cfg = LDSkills.cfg.cuisine_growth;
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Objects = Java.loadClass('java.util.Objects');
  var byId = {}, queued = {}, all = [];
  cfg.routes.forEach(route => route.targets.forEach(row => {
    if (byId[row.id]) throw Error('重复料理首作：' + row.id);
    byId[row.id] = row; all.push(row);
  }));
  function eligible(p) { return p && p.isPlayer() && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function done(p, id) { return p.persistentData.getCompound('ld_cuisine_discoveries_v1').getBoolean(id); }
  function routeCount(p, route) { return route.targets.filter(row => done(p, row.id)).length; }
  function progress(p) {
    var completed = all.filter(row => done(p, row.id)).length;
    return {completed:completed, total:all.length, remainingXp:(all.length - completed) * cfg.xp_each,
      complete:completed === all.length};
  }
  function commit(p, ids, weeklyDate) {
    var ledger = LDShop.getLedger();
    if (!ledger) { LDShop.load(p.server); ledger = LDShop.getLedger(); }
    var uuid = String(p.uuid);
    if (ledger.pending[uuid]) throw Error('已有待恢复事务，请重新连接');
    ids = ids.filter(id => byId[id] && !done(p, id));
    if (!ids.length) return;
    var before = JSON.parse(JSON.stringify(ledger.players[uuid] || {day:'',earned:0,orders:0,used:{},trained:{}}));
    var next = JSON.parse(JSON.stringify(before));
    try { LDShop.trackWeekly(before, next, p, 'cuisine_discovery', weeklyDate); }
    catch (err) {
      if (!Object.prototype.hasOwnProperty.call(next,'xh_weekly_catchup_hold_v1')) next.xh_weekly_catchup_hold_v1={version:1};
      console.error('[周任务] 首作记录待核，原首作继续：'+String(err));
    }
    var tx = String(Java.loadClass('java.util.UUID').randomUUID());
    var reward = LDShop.skillReward(p, 'cuisine', cfg.xp_each * ids.length);
    var pending = {version:2, tx:tx, before:before, kind:'cuisine_discovery', key:ids.join(','), skillReward:reward};
    ledger.players[uuid] = next;
    ledger.pending[uuid] = pending;
    LDShop.persist();
    var records = p.persistentData.getCompound('ld_cuisine_discoveries_v1');
    ids.forEach(id => records.putBoolean(id, true));
    p.persistentData.put('ld_cuisine_discoveries_v1', records);
    p.persistentData.putString('liandong_shop_tx', tx);
    // 同既有工艺首作：取物后保存玩家提交标记，再由技能同存收据前向发一次。
    LDShop.savePlayer(p.server, p);
    LDShop.completeReward(p, ledger.pending[uuid]);
    LDSkillFeedback.later(p);
    p.tell('§a料理首作：' + ids.map(id => byId[id].name).join('、') + ' · 烹饪经验 +' + (cfg.xp_each * ids.length));
    if (progress(p).complete) p.tell('§6三条料理首作路线已完成！料理继续食用，原有两道口粮练习保留。');
  }
  function crafted(e) {
    var p = e.player, id = String(e.item.id);
    if (!eligible(p) || !byId[id] || done(p, id) || LDShop.hasPending(p)) return;
    var key = String(p.uuid), job = queued[key], weeklyDate;
    try { weeklyDate = LDShop.weeklyStamp(p); } catch (err) { weeklyDate = 'invalid'; }
    if (job && Objects.equals(job.player, p)) {
      job.ids[id] = true; if(job.weeklyDate!==weeklyDate)job.weeklyDate='invalid'; return;
    }
    job = {player:p, ids:{}, weeklyDate:weeklyDate}; job.ids[id] = true; queued[key] = job;
    // 同tick不同菜都保留；同菜批量/重复只取一个首作，不乘成品数量。
    p.server.scheduleInTicks(1, () => {
      if (queued[key] !== job) return;
      delete queued[key];
      var current = p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
      if (!current || !Objects.equals(current, p) || !eligible(current)) return;
      if (LDShop.hasPending(current)) {
        current.tell('§e奖励待恢复；本次料理首作未记录，重连恢复后可再做一份。');
        return;
      }
      try { commit(current, Object.keys(job.ids), job.weeklyDate); }
      catch (err) { console.error('[料理首作] 事务待恢复 ' + key + ': ' + err); current.tell('§c料理记录暂未确认，请重新连接以恢复事务。'); }
    });
  }
  function forget(p) {
    var key = String(p.uuid);
    if (queued[key] && Objects.equals(queued[key].player, p)) delete queued[key];
  }
  return {cfg:cfg, done:done, routeCount:routeCount, progress:progress, crafted:crafted, forget:forget};
})();
ItemEvents.crafted(e => LDCuisine.crafted(e));
PlayerEvents.loggedOut(e => LDCuisine.forget(e.player));

// 原两道口粮练习保留：按事件而非产物堆叠数量计，同tick最多一次。
var LDCuisineTicks = {};
ItemEvents.crafted(e => {
  var p = e.player, id = String(e.item.id);
  if (!p || !p.isPlayer() || p.isCreative() || p instanceof Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer')) return;
  if (id !== 'farmersdelight:chicken_sandwich' && id !== 'farmersdelight:cod_roll') return;
  var key = String(p.uuid), tick = Number(p.server.tickCount);
  if (LDCuisineTicks[key] === tick) return;
  LDCuisineTicks[key] = tick;
  LDSkills.experience('cuisine').addTotal(p, 12);
});
PlayerEvents.loggedOut(e => { delete LDCuisineTicks[String(e.player.uuid)]; });
