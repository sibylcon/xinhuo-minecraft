// PHASES: setup,during,remove,add2,mid,expired,residue,vanilla,cmd,guard,wait:5,guardcheck
// F43：抗性封顶＋凋零之心改档＋草药幸运结束清理。
// 玩家 P1＝LDTest.online（在玩家列表、被服务器 tick，用于效果自然结束／重登／命令；它 isCreative 恒 true，不拿来挨打）；
// 玩家 P2＝LDTest.player（原生生存玩家，用于真实受伤）；怪物只造实体不入世界，测「怪物不受限」。
// 草药幸运一律「真喝」：模组自己的饮用品 herbalbrews:flask（potion_contents 带 herbalbrews:fortune），
// 用 ServerPlayerGameMode.useItem 走真实右键（与 f38 真右键开护符同一条路），再手动 doTick 走完饮用时长。
// 凋零之心一律「真吃」：同样真右键起吃，手动 doTick 走完食用时长，由物品自己的 finishUsingItem 触发屠宰的前置效果。
var LD43 = {p1: null, p2: null, checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = '', checks = LD43.checks, notes = LD43.notes, server = null, world = null;
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LD43.error}); }
    try {
      phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      server = ctx.source.server; world = server.overworld();
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
      var MEI = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
      var Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
      var AM = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
      var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var DC = Java.loadClass('net.minecraft.core.component.DataComponents');
      var PC = Java.loadClass('net.minecraft.world.item.alchemy.PotionContents');
      var fortune = Reg.MOB_EFFECT.getHolder(RL.parse('herbalbrews:fortune')).get();
      var heartEff = Reg.MOB_EFFECT.getHolder(RL.parse('butchery:witheredhearteffect')).get();
      var luck = function (p) { return Number(p.getAttributeValue(Attributes.LUCK)); };
      var lmod = function (p) { return p.getAttribute(Attributes.LUCK).getModifier(RL.withDefaultNamespace('effect.luck')) !== null; };
      var amp = function (p, holder) { var c = p.getEffect(holder); return c === null ? -1 : Number(c.getAmplifier()); };
      var dur = function (p, holder) { var c = p.getEffect(holder); return c === null ? -1 : Number(c.getDuration()); };
      // 场景里的模拟玩家不会被服务器自动 tick（实测 20 秒效果时长纹丝不动；p.tick() 也不递减，p.doTick() 才递减），这里手动跑原生 doTick：效果时长、applyEffectTick、到期事件都走真实逻辑。
      var tickN = function (p, n) { for (var i = 0; i < n; i++) p.doTick(); };
      var logs = function () { var a = LDF43.lines(), o = []; for (var i = 0; i < a.length; i++) o.push(String(a[i])); return o; };
      // 真右键用掉手里这件物品：ServerPlayerGameMode.useItem 就是服务端处理右键物品的入口（f38 真右键开护符同一条路）。
      // 起用后按原生 doTick 走完使用时长；万一 tick 不推进，补一次 completeUsingItem（原版倒计时归零时调的就是它）。
      var useAndFinish = function (p, stack, maxTicks) {
        p.setItemInHand(Hand.MAIN_HAND, stack);
        var res = String(p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND));
        var started = p.isUsingItem(), n = 0;
        while (n < maxTicks && p.isUsingItem()) { p.doTick(); n++; }
        var completed = !p.isUsingItem();
        if (!completed) { try { p.completeUsingItem(); } catch (e) { } completed = !p.isUsingItem(); }
        p.setItemInHand(Hand.MAIN_HAND, Stack.EMPTY);
        return {result: res, started: started, ticks: n, completed: completed};
      };
      // 草药幸运＝真喝一杯草药酒：物品用模组自己的饮用品 herbalbrews:flask（DRINK 动画，finishUsingItem 里 applyPotionEffects），
      // 组件 potion_contents 带 herbalbrews:fortune——就是玩家喝下后身上那条效果；喝的动作走物品自己的 use→finishUsingItem。
      // （试过茶壶产出的 herbalbrews:oolong_tea 走同一组件：茶物品完成食用不加效果，效果在模组里不是这条物品路径给的。）
      var drinkFortune = function (p, ticks) {
        var cup = new Stack(Reg.ITEM.get(RL.parse('herbalbrews:flask')));
        cup.set(DC.POTION_CONTENTS, PC.EMPTY.withEffectAdded(new MEI(fortune, ticks, 0)));
        return useAndFinish(p, cup, 80);
      };

      if (phase === 'setup') {
        LD43.p1 = LDTest.online(server, {stayInWorld: true});
        LD43.p1.removeAllEffects();
        notes['P1'] = String(LD43.p1.getGameProfile().getName());
        checks['P1 在玩家列表'] = server.getPlayerList().getPlayers().contains(LD43.p1);
        checks['基线 幸运 0'] = luck(LD43.p1) === 0 && !lmod(LD43.p1);
        // 草药幸运酒：真右键起喝，喝完由模组 FlaskItem.finishUsingItem 写下效果（不再直接 addEffect）
        var drank = drinkFortune(LD43.p1, 1400);
        notes['真喝草药酒'] = drank;
        checks['真右键开始喝草药酒'] = drank.started === true && drank.result !== 'FAIL' && drank.result !== 'PASS';
        checks['喝完才得到草药幸运'] = drank.completed === true && LD43.p1.hasEffect(fortune);
      } else if (phase === 'during') {
        var p = LD43.p1, d0 = dur(p, fortune);
        tickN(p, 100);
        notes['100 tick 前后时长'] = [d0, dur(p, fortune)];
        checks['手动 tick 真让时长递减'] = dur(p, fortune) < d0;
        notes['效果期间幸运'] = luck(p);
        notes['效果状态'] = {has: p.hasEffect(fortune), dur: dur(p, fortune)};
        checks['效果期间幸运 +2'] = luck(p) === 2;
        checks['效果期间有修饰'] = lmod(p);
      } else if (phase === 'remove') {
        var q = LD43.p1;
        q.removeEffect(fortune);     // 被清（牛奶/命令）路径：MobEffectEvent.Remove
        checks['被清后幸运回 0'] = luck(q) === 0;
        checks['被清后修饰已删'] = !lmod(q);
        notes['清除日志'] = logs();
      } else if (phase === 'add2') {
        // 自然到期路径也要真喝：再喝一杯短时长的（140 tick，喝完还剩 ~108），不直接 addEffect
        var drank2 = drinkFortune(LD43.p1, 140);
        notes['再真喝一杯'] = drank2;
        checks['再真喝一杯短时长草药酒'] = drank2.started === true && drank2.completed === true && LD43.p1.hasEffect(fortune);
      } else if (phase === 'mid') {
        tickN(LD43.p1, 40);
        notes['到期前'] = {has: LD43.p1.hasEffect(fortune), dur: dur(LD43.p1, fortune), luck: luck(LD43.p1)};
        checks['到期前幸运 +2（自然到期才有意义）'] = LD43.p1.hasEffect(fortune) && luck(LD43.p1) === 2;
      } else if (phase === 'expired') {
        var r = LD43.p1;
        tickN(r, 120);
        notes['到期后'] = {has: r.hasEffect(fortune), luck: luck(r), mod: lmod(r)};
        checks['自然到期效果消失'] = !r.hasEffect(fortune);
        checks['自然到期幸运回 0'] = luck(r) === 0;
        checks['自然到期修饰已删'] = !lmod(r);
        checks['累计清理 ≥2 次'] = LDF43.count().luckCleared >= 2;
      } else if (phase === 'residue') {
        var s = LD43.p1;
        // 旧存档残留：永久 effect.luck +2、身上没有任何幸运效果
        s.getAttribute(Attributes.LUCK).addPermanentModifier(new AM(RL.withDefaultNamespace('effect.luck'), 2.0, AM.Operation.ADD_VALUE));
        checks['残留已写入'] = luck(s) === 2 && lmod(s);
        LD43.p1 = LDTest.relogin(server, s);
        checks['真实重登'] = server.getPlayerList().getPlayers().contains(LD43.p1);
        checks['重登后残留被清'] = luck(LD43.p1) === 0 && !lmod(LD43.p1);
      } else if (phase === 'vanilla') {
        var v = LD43.p1;
        v.addEffect(new MEI(MobEffects.LUCK, 6000, 0));
        checks['原版幸运生效+1'] = luck(v) === 1;
        LD43.p1 = LDTest.relogin(server, v);
        notes['原版幸运重登后'] = {has: LD43.p1.hasEffect(MobEffects.LUCK), luck: luck(LD43.p1)};
        checks['带原版幸运重登不被清'] = LD43.p1.hasEffect(MobEffects.LUCK) && luck(LD43.p1) === 1;
        LD43.p1.removeEffect(MobEffects.LUCK);
        checks['原版幸运撤掉后回 0'] = luck(LD43.p1) === 0;
      } else if (phase === 'cmd') {
        var c = LD43.p1;
        c.removeAllEffects();
        var name = String(c.getGameProfile().getName());
        var look = server.getPlayerList().getPlayerByName(name);
        notes['同一对象'] = [look === c, String(c.uuid), String(look && look.uuid), server.getPlayerList().getPlayers().size()];
        var cmds = server.getCommands(), src = server.createCommandSourceStack().withPermission(4);
        var run = function (t) { try { return String(cmds.getDispatcher().execute(t, src)); } catch (er) { return '异常 ' + er; } };
        notes['命令通道(速度)'] = [run('effect give ' + name + ' minecraft:speed 30 1'), c.hasEffect(MobEffects.MOVEMENT_SPEED)];
        c.removeAllEffects();
        notes['命令返回'] = run('effect give ' + name + ' minecraft:resistance 30 255');
        notes['命令目标效果'] = look ? String(look.getActiveEffects()) : 'null';
        notes['命令 255 后'] = {amp: amp(c, MobEffects.DAMAGE_RESISTANCE), dur: dur(c, MobEffects.DAMAGE_RESISTANCE)};
        checks['命令抗性 255 → 不超 IV'] = amp(c, MobEffects.DAMAGE_RESISTANCE) >= 0 && amp(c, MobEffects.DAMAGE_RESISTANCE) <= 3;
        notes['addEffect 返回'] = String(c.addEffect(new MEI(MobEffects.DAMAGE_RESISTANCE, 200, 49)));
        notes['50 级后'] = amp(c, MobEffects.DAMAGE_RESISTANCE);
        checks['addEffect 抗性 50 级 → 不超 IV'] = amp(c, MobEffects.DAMAGE_RESISTANCE) >= 0 && amp(c, MobEffects.DAMAGE_RESISTANCE) <= 3;
        c.removeAllEffects();
        c.addEffect(new MEI(MobEffects.DAMAGE_RESISTANCE, 200, 2));
        checks['III 级照常给'] = amp(c, MobEffects.DAMAGE_RESISTANCE) === 2;
        c.removeAllEffects();
        c.addEffect(new MEI(MobEffects.DAMAGE_RESISTANCE, 200, 3));
        checks['IV 级照常给'] = amp(c, MobEffects.DAMAGE_RESISTANCE) === 3;
        c.removeAllEffects();
        notes['封顶日志'] = logs();
      } else if (phase === 'guard') {
        var z = Reg.ENTITY_TYPE.get(RL.parse('minecraft:zombie')).create(world);
        z.addEffect(new MEI(MobEffects.DAMAGE_RESISTANCE, 200, 4));
        notes['怪物抗性'] = amp(z, MobEffects.DAMAGE_RESISTANCE);
        checks['怪物抗性 V 不受影响'] = amp(z, MobEffects.DAMAGE_RESISTANCE) === 4;

        var h = LDTest.player(server, 'f43hurt');
        LD43.p2 = h;
        tickN(h, 70);   // 出生无敌 60 tick，不走完伤害会被原版拒掉
        h.removeAllEffects();
        var heart = new Stack(Reg.ITEM.get(RL.parse('butchery:withered_heart')));
        checks['凋零之心物品存在'] = !heart.isEmpty();
        // 真吃：真右键起吃（食物走 Item.use → 起用），doTick 走完食用时长，由 WitheredheartItem.finishUsingItem 触发前置效果
        var ate = useAndFinish(h, heart, 80);
        notes['真吃凋零之心'] = ate;
        checks['真右键起吃并吃完凋零之心'] = ate.started === true && ate.completed === true;
        checks['吃下后有凋零之心效果'] = h.hasEffect(heartEff);
        // 真受伤：仙人掌伤害走 LivingDamageEvent.Post；5% 触发，最多打 800 下
        h.invulnerableTime = 0; h.setHealth(20);
        var okHit = h.attack(world.damageSources().genericKill(), 1.0);
        notes['试打一下'] = {ret: String(okHit), hp: Number(h.getHealth()), creative: String(h.isCreative()), inv: String(h.isInvulnerable()), mode: String(h.gameMode && h.gameMode.getGameModeForPlayer ? h.gameMode.getGameModeForPlayer() : '?')};
        var hits = 0, trig = false;
        for (var i = 0; i < 800 && !trig; i++) {
          h.invulnerableTime = 0; h.setHealth(20); h.removeEffect(MobEffects.WITHER);
          h.attack(world.damageSources().genericKill(), 1.0);
          hits++;
          trig = h.hasEffect(MobEffects.DAMAGE_RESISTANCE);
        }
        notes['凋零之心触发'] = {hits: hits, trig: trig, resAmp: amp(h, MobEffects.DAMAGE_RESISTANCE), resDur: dur(h, MobEffects.DAMAGE_RESISTANCE),
          regenAmp: amp(h, MobEffects.REGENERATION), regenDur: dur(h, MobEffects.REGENERATION)};
        checks['受伤触发出抗性'] = trig;
        checks['抗性是 II 级(≤IV)'] = amp(h, MobEffects.DAMAGE_RESISTANCE) === 1;
        checks['抗性 ≤ 600 tick'] = dur(h, MobEffects.DAMAGE_RESISTANCE) > 0 && dur(h, MobEffects.DAMAGE_RESISTANCE) <= 600;
        checks['再生是 II 级'] = amp(h, MobEffects.REGENERATION) === 1;
        checks['再生 ≤ 600 tick'] = dur(h, MobEffects.REGENERATION) > 0 && dur(h, MobEffects.REGENERATION) <= 600;
        h.removeEffect(MobEffects.WITHER); h.setHealth(20);
        notes['凋零之心日志'] = logs();
      } else if (phase === 'guardcheck') {
        var g = LD43.p2;
        // 等了几 tick：屠宰的延迟凋零 XIII 这时才加上，摘掉，别让夹具死掉
        g.removeEffect(MobEffects.WITHER);
        notes['最终抗性'] = {amp: amp(g, MobEffects.DAMAGE_RESISTANCE), count: LDF43.count()};
        checks['等待后抗性仍 ≤ IV'] = amp(g, MobEffects.DAMAGE_RESISTANCE) <= 3;
        checks['凋零之心改档记过 1 次'] = LDF43.count().heart === 1;
        var left = LDTest.cleanup(server);
        if (left.length) notes['夹具清理'] = left;
      }
    } catch (err) {
      LD43.error = String(err); notes['异常'] = String(err); console.error('[F43场景] ' + err);
    } finally {
      output();
    }
    return 1;
  }))));
