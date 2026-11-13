// PHASES: setup,wait:2,check
// 阶位记录及经验为隔离准备，不代表真实晋升；破坏走原生玩家动作。
var XH5Refresh = {checks: {}, notes: {}, calls: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), state = XH5Refresh;
      var checks = state.checks, notes = state.notes;
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      function balance(p) { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function paid(p) { return Number(p.persistentData.getCompound('liandong_skill_reward_levels').getInt('mining')); }
      function attr(p) {
        var instance = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse('apothic_attributes:mining_speed')).get());
        var modifier = instance.getModifier(RL.parse('liandong:skill_mining_l0'));
        return modifier ? Number(modifier.amount()) : 0;
      }
      function close(a, b) { return Math.abs(a - b) < 0.000001; }
      function stage(p, value) {
        var record = p.persistentData.getCompound('ld_civilization');
        record.putInt('version', LDLevel.cfg.civilization.version);
        record.putInt('stage', value);
        record.putInt('verified_max', 1);
        p.persistentData.put('ld_civilization', record);
      }
      try {
        if (phase === 'setup') {
          var p = LDTest.player(server, 'LDXH5Refresh');
          state.player = p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          p.initInventoryMenu();
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
          p.persistentData.putInt('liandong_level_claimed', 300);
          p.persistentData.putLong('ld_growth_retained_xp', 31050);
          LDLevel.refresh(p);
          var xp = LDSkills.experience('mining');
          xp.setLevel(p, 15);
          LDSkillFeedback.check(p);
          // 首次建立反馈基线后，显式准备此前已付的10级奖励。
          LDSkills.onLevel(p, 'mining', 0, 15);
          LDSkillFeedback.check(p);
          state.original = LDSkills.onLevel;
          LDSkills.onLevel = function(player, cat, oldLv, newLv) {
            if (player === p && cat === 'mining') state.calls++;
            return state.original(player, cat, oldLv, newLv);
          };
          state.base = {total: Number(xp.getTotal(p)), level: Number(xp.getLevel(p)),
            effective: LDSkills.effectiveLevel(p, 'mining'), attr: attr(p), paid: paid(p), money: balance(p),
            growthLevel: LDLevel.level(p), version: p.persistentData.getCompound('ld_civilization').getInt('version')};
          var spawn = world.getSharedSpawnPos();
          var pos = new Pos(spawn.x + 3, 220, spawn.z + 3);
          world.getBlock(pos.x, pos.y, pos.z).set('minecraft:stone');
          stage(p, 1);
          state.stageBeforeBreak = LDLevel.stage(p);
          state.broken = p.gameMode.destroyBlock(pos);
          state.afterXp = Number(xp.getTotal(p));
        } else if (phase === 'check') {
          var p = state.player, xp = LDSkills.experience('mining');
          var after = {total: Number(xp.getTotal(p)), level: Number(xp.getLevel(p)),
            effective: LDSkills.effectiveLevel(p, 'mining'), attr: attr(p), paid: paid(p),
            money: balance(p), calls: state.calls};
          checks['基线实际15有效10属性与奖励水位10'] = state.base.level === 15 && state.base.effective === 10 && close(state.base.attr, 0.2) && state.base.paid === 10;
          checks['预设阶位及真实破坏石头经验加一'] = state.stageBeforeBreak === 1 && state.broken && state.afterXp === state.base.total + 1;
          checks['下一tick实际15不变有效15且属性立即刷新'] = after.level === 15 && after.effective === 15 && close(after.attr, 0.3);
          checks['仅补10至15铜币差额且结算一次'] = after.paid === 15 && after.money - state.base.money === 130 && after.calls === 1;
          var beforeCalls = state.calls, money = balance(p);
          xp.addTotal(p, 1);
          stage(p, 0);
          LDSkillFeedback.check(p);
          checks['经验增加伴随降阶刷新属性且结算一次'] = LDSkills.effectiveLevel(p, 'mining') === 10 && close(attr(p), 0.2) && state.calls - beforeCalls === 1 && balance(p) === money && paid(p) === 15;
          beforeCalls = state.calls;
          LDSkillFeedback.check(p);
          xp.addTotal(p, 1);
          LDSkillFeedback.check(p);
          checks['有效等级不变含经验增加均不重复结算'] = state.calls === beforeCalls && balance(p) === money;
          stage(p, 1);
          beforeCalls = state.calls;
          LDSkillFeedback.check(p);
          checks['恢复属性且已付等级不重奖'] = close(attr(p), 0.3) && state.calls - beforeCalls === 1 && balance(p) === money && paid(p) === 15;
          beforeCalls = state.calls;
          xp.setLevel(p, 16);
          LDSkillFeedback.check(p);
          checks['实际升级与有效变化同窗仅结算一次且发16级'] = Number(xp.getLevel(p)) === 16 && LDSkills.effectiveLevel(p, 'mining') === 16 && close(attr(p), 0.32) && state.calls - beforeCalls === 1 && paid(p) === 16 && balance(p) - money === 32;
          notes['证据'] = {基线: state.base, 阶位: state.stageBeforeBreak, 真实破坏: state.broken,
            破坏后经验: state.afterXp, 同窗后: after, 最终调用: state.calls, 最终余额: balance(p), 最终水位: paid(p),
            范围: '隔离记录预设阶位及经验；真实石头破坏、原生延迟检查；不证明真实晋升'};
        }
      } catch (err) {
        checks['场景异常'] = false;
        notes['异常'] = String(err);
      } finally {
        if (phase === 'check' || checks['场景异常'] === false) {
          if (state.original) LDSkills.onLevel = state.original;
          notes['清理'] = LDTest.cleanup(server);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''});
      return 1;
    })
)));
