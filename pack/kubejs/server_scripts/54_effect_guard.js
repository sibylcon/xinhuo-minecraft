// F43：药水效果两处漏洞。只挂「效果将生效／结束／登录」事件，不逐 tick 扫玩家。
//  ① 玩家身上的「抗性提升」最高 IV（改造/19 第 2 节③「不许叠等级」）。超过的在「将生效」时拒绝，补一个 IV 级同时长的；
//     屠宰·凋零之心（butchery:witheredhearteffect）受伤 5% 触发的「抗性 100 级＋再生 III 2 分钟」改给 抗性 II＋再生 II 各 30 秒。
//     补发的等级一定 ≤ 上限、且不是凋零之心的特征值，不会再被本脚本拦，没有循环。怪物、首领不管。
//  ② 草药酒「幸运」（herbalbrews:fortune）每 tick 写永久 minecraft:effect.luck 修饰却从不删：效果结束／被清掉时删，登录时清残留。
//     玩家还带原版幸运药水（minecraft:luck，修饰同名）时不动——那条由原版自己在效果结束时删。
var LDF43 = (() => {
  // —— 数字与出处 ——
  var RES_CAP = 3;                // 抗性提升最高 IV 级＝振幅 3（80% 减伤；V 级起 100% 全免）
  var HEART_RES = {amp: 99, dur: 2400};   // butchery WitheredheartchanceProcedure：addEffect(DAMAGE_RESISTANCE, 2400, 99)
  var HEART_REGEN = {amp: 2, dur: 2400};  // 同处：addEffect(REGENERATION, 2400, 2)
  var HEART_NEW = {amp: 1, dur: 600};     // 改后：抗性 II、再生 II，各 30 秒
  var HEART_EFFECT = 'butchery:witheredhearteffect';
  var FORTUNE_EFFECT = 'herbalbrews:fortune';  // letsdo-herbalbrews 1.1.4 FortuneEffect
  var LUCK_MOD = 'effect.luck';           // FortuneEffect 借用的原版修饰 ID（minecraft:effect.luck，ADD_VALUE）

  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Player = Java.loadClass('net.minecraft.world.entity.player.Player');
  var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
  var Result = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable$Result');
  var EvApplicable = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable');
  var EvExpired = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Expired');
  var EvRemove = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Remove');

  var counters = {capped: 0, heart: 0, luckCleared: 0};
  // 我们自己的重生／首登保护（44_spawn_safety 的 V 级短时抗性）不封顶：经 exempt() 加的效果放行。
  var exemptDepth = 0;
  function exempt(fn) {
    exemptDepth++;
    try { return fn(); } finally { exemptDepth--; }
  }
  function ownProtection(p, amp) {
    if (typeof LDSpawnSafety === 'undefined') return false;
    var tr = LDSpawnSafety.tracked[String(p.uuid)];
    return !!tr && Number(tr.amp) === Number(amp);
  }
  var recent = [];
  function log(line) {
    recent.push(line);
    if (recent.length > 20) recent.shift();
    console.info(line);
  }

  function effectId(holder) {
    var key = holder.unwrapKey();
    return key.isPresent() ? String(key.get().location()) : '';
  }
  function holderOf(id) {
    var opt = Reg.MOB_EFFECT.getHolder(RL.parse(id));
    return opt.isPresent() ? opt.get() : null;
  }
  function isServerPlayer(ent) {
    return ent instanceof Player && !ent.level.isClientSide();
  }
  function who(p) { return String(p.getGameProfile().getName()) + ' uuid=' + String(p.uuid); }

  // —— ① 抗性上限＋凋零之心改档 ——
  function onApplicable(e) {
    var p = e.getEntity();
    if (!isServerPlayer(p)) return;
    var inst = e.getEffectInstance();
    var id = effectId(inst.getEffect());
    var amp = inst.getAmplifier(), dur = inst.getDuration();
    var heart = holderOf(HEART_EFFECT);
    var hasHeart = heart !== null && p.hasEffect(heart);

    if (hasHeart && id === 'minecraft:resistance' && amp === HEART_RES.amp && dur === HEART_RES.dur) {
      e.setResult(Result.DO_NOT_APPLY);
      p.addEffect(new MobEffectInstance(MobEffects.DAMAGE_RESISTANCE, HEART_NEW.dur, HEART_NEW.amp, false, true, true));
      counters.heart++;
      log('[F43] 凋零之心触发改档 玩家=' + who(p) + ' 抗性 ' + (amp + 1) + ' 级 ' + dur + ' tick → ' + (HEART_NEW.amp + 1) + ' 级 ' + HEART_NEW.dur + ' tick');
      return;
    }
    if (hasHeart && id === 'minecraft:regeneration' && amp === HEART_REGEN.amp && dur === HEART_REGEN.dur) {
      e.setResult(Result.DO_NOT_APPLY);
      p.addEffect(new MobEffectInstance(MobEffects.REGENERATION, HEART_NEW.dur, HEART_NEW.amp, false, true, true));
      return;
    }
    if (id === 'minecraft:resistance' && amp > RES_CAP) {
      if (exemptDepth > 0) return;
      e.setResult(Result.DO_NOT_APPLY);
      p.addEffect(new MobEffectInstance(MobEffects.DAMAGE_RESISTANCE, dur, RES_CAP, inst.isAmbient(), inst.isVisible(), inst.showIcon()));
      counters.capped++;
      log('[F43] 抗性封顶 玩家=' + who(p) + ' 想要 ' + (amp + 1) + ' 级 → ' + (RES_CAP + 1) + ' 级，时长 ' + dur);
    }
  }

  // —— ② 草药幸运：删修饰（原版幸运药水还在就不动） ——
  function clearLuck(p, why) {
    var vanilla = p.hasEffect(MobEffects.LUCK);
    if (vanilla) return false;
    var attr = p.getAttribute(Attributes.LUCK);
    if (attr === null) return false;
    var id = RL.withDefaultNamespace(LUCK_MOD);
    if (attr.getModifier(id) === null) return false;
    // removeModifier 有 ResourceLocation / AttributeModifier 两个重载，Rhino 选不出，显式点名。
    attr['removeModifier(net.minecraft.resources.ResourceLocation)'](id);
    counters.luckCleared++;
    log('[F43] 清草药幸运残留 玩家=' + who(p) + ' 原因=' + why);
    return true;
  }
  function onEnd(e, why) {
    var p = e.getEntity();
    if (!isServerPlayer(p)) return;
    var inst = e.getEffectInstance();
    if (inst === null || effectId(inst.getEffect()) !== FORTUNE_EFFECT) return;
    clearLuck(p, why);
  }

  function onLogin(p) {
    // 残留：没有草药幸运、没有原版幸运，却带永久 effect.luck。草药幸运还在生效时留给效果自己管。
    var fortune = holderOf(FORTUNE_EFFECT);
    if (!(fortune !== null && p.hasEffect(fortune))) clearLuck(p, '登录');
    // 登录时身上若还留着超限抗性（旧存档的凋零之心 100 级），按上限收回。
    var cur = p.getEffect(MobEffects.DAMAGE_RESISTANCE);
    if (cur !== null && cur.getAmplifier() > RES_CAP && !ownProtection(p, cur.getAmplifier())) {
      var left = cur.getDuration();
      p.removeEffect(MobEffects.DAMAGE_RESISTANCE);
      p.addEffect(new MobEffectInstance(MobEffects.DAMAGE_RESISTANCE, left, RES_CAP, cur.isAmbient(), cur.isVisible(), cur.showIcon()));
      counters.capped++;
      log('[F43] 登录收回超限抗性 玩家=' + who(p) + ' ' + (cur.getAmplifier() + 1) + ' 级 → ' + (RES_CAP + 1) + ' 级');
    }
  }

  // 处理函数出错只记日志，不能让异常冒回原版的加效果／移除效果流程。
  function safe(fn) {
    return e => { try { fn(e); } catch (err) { console.warn('[F43] 事件处理失败：' + err); } };
  }
  NativeEvents.onEvent(Priority.LOWEST, EvApplicable, safe(onApplicable));
  NativeEvents.onEvent(Priority.NORMAL, EvExpired, safe(e => onEnd(e, '效果结束')));
  NativeEvents.onEvent(Priority.NORMAL, EvRemove, safe(e => onEnd(e, '效果被清')));

  return {onLogin: onLogin, exempt: exempt, count: function () { return counters; }, lines: function () { return recent.slice(); },
    RES_CAP: RES_CAP};
})();

PlayerEvents.loggedIn(e => {
  try { LDF43.onLogin(e.player); } catch (err) { console.warn('[F43] 登录检查失败：' + err); }
});
