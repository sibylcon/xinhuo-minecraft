// PHASES: run,wait:2,relogin,wait:2,check
// XH1 隔离副本。NBT凭证仅为测试准备，真实晋升交付由XH7接线。
var LDXH1 = {checks: {}, notes: {}, oldReady: false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var server = ctx.source.server, world = server.overworld(), checks = LDXH1.checks, notes = LDXH1.notes;
    var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var IO = Java.loadClass('net.minecraft.nbt.NbtIo'), Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand'), Pos = Java.loadClass('net.minecraft.core.BlockPos');
    function fresh(name) {
      var p = LDTest.player(server, name);
      p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
      LDSkills.CATS.forEach(c => Java.loadClass('net.puffish.skillsmod.api.SkillsAPI').getCategory(Java.loadClass('net.minecraft.resources.ResourceLocation').parse('liandong:' + c)).get().unlock(p));
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      return p;
    }
    function proof(p) {
      var rule = LDLevel.cfg.civilization.promotions['1'];
      p.persistentData.putLong('ld_legacy_xp', LDLevel.cfg.stages[1] * LDLevel.cfg.xp_per_level);
      var row = new Tag(), payment = new Tag(), items = new Tag(), root = new Tag();
      row.putInt('version', LDLevel.cfg.civilization.version);
      row.putString('player', String(p.uuid)); row.putString('rule', rule.id);
      row.putInt('level', LDLevel.cfg.stages[1]); row.putString('research', rule.research_any[0]); row.putString('trial', rule.trial);
      payment.putBoolean('committed', true); payment.putString('receipt', 'xh1:test/' + String(p.uuid));
      payment.putLong('coins', rule.coins); rule.items.forEach(r => items.putInt(r.id, r.count));
      payment.put('items', items); row.put('payment', payment); root.put('1', row);
      p.persistentData.put('ld_civilization_evidence', root);
      return row;
    }
    function saveProof(p, row) { var root = new Tag(); root.put('1', row); p.persistentData.put('ld_civilization_evidence', root); }
    function run(label, fn) { try { fn(); } catch (err) { checks[label] = false; notes[label] = String(err); } }
    try {
      if (phase === 'run') {
        LDXH1.oldReady = LDLevel.snapshot.ready; LDLevel.snapshot.ready = true;
        run('十阶配置', () => {
          var expected = [1, 10, 25, 45, 70, 100, 130, 165, 200, 235];
          checks['十阶门槛精确对应总设计'] = LDLevel.cfg.stages.length === expected.length && LDLevel.cfg.stages.every((n, i) => Number(n) === expected[i]);
          checks['十阶名称与能力完整'] = LDLevel.cfg.stage_names.length === 10 && LDLevel.cfg.civilization.details.length === 10 && LDLevel.cfg.civilization.details.every(r => !!r.technology && !!r.magic && !!r.adventure);
        });
        run('旧八阶样本公平转换', () => {
          notes.legacy = [];
          LDLevel.cfg.civilization.legacy_stages.forEach((lv, index) => {
            var p = fresh('LDXH1Old' + index);
            p.persistentData.putLong('ld_legacy_xp', lv * LDLevel.cfg.xp_per_level);
            p.persistentData.putInt('ld_stage_floor', index); p.persistentData.putInt('liandong_level_claimed', 300);
            p.setItemInHand(Hand.OFF_HAND, Item.of('minecraft:diamond', 3));
            var before = Number(LDLevel.xp(p)); LDLevel.migrate(p);
            var record = p.persistentData.getCompound('ld_civilization');
            checks['旧阶' + index + '缺新版证据回安身且无恢复权'] = LDLevel.stage(p) === 0 && LDLevel.verifiedStage(p) === 0;
            checks['旧阶' + index + '审计等级物品与领奖键保留'] = record.getInt('legacy_stage') === index && record.getInt('legacy_level') === lv && LDLevel.xp(p) === before && p.getOffhandItem().getCount() === 3 && p.persistentData.getInt('liandong_level_claimed') === 300;
            notes.legacy.push({old_stage: index, old_level: lv, stage: LDLevel.stage(p), verified: LDLevel.verifiedStage(p)});
          });
        });
        run('缺失与无效凭证反证', () => {
          ['level', 'research', 'trial', 'payment', 'player', 'rule', 'version'].forEach(key => {
            var p = fresh('LDXH1Missing' + key), row = proof(p); row.remove(key); saveProof(p, row);
            p.persistentData.putLong('ld_legacy_xp', 30000); p.persistentData.putInt('ld_stage_floor', 7);
            LDLevel.migrate(p); checks['缺少' + key + '高等级仍安身'] = LDLevel.stage(p) === 0 && LDLevel.verifiedStage(p) === 0;
          });
          ['coins', 'items', 'receipt', 'committed'].forEach(key => {
            var p = fresh('LDXH1Payment' + key), row = proof(p), payment = row.getCompound('payment');
            payment.remove(key); row.put('payment', payment); saveProof(p, row); LDLevel.migrate(p);
            checks['支付缺少' + key + '拒绝授阶'] = LDLevel.stage(p) === 0;
          });
          ['research', 'trial', 'rule'].forEach(key => {
            var p = fresh('LDXH1Wrong' + key), row = proof(p); row.putString(key, 'xh1:wrong'); saveProof(p, row); LDLevel.migrate(p);
            checks['非空错误' + key + '拒绝授阶'] = LDLevel.stage(p) === 0;
          });
          var owner = fresh('LDXH1Owner'), other = fresh('LDXH1Other'), copied = proof(owner);
          saveProof(other, copied); LDLevel.migrate(other);
          checks['跨玩家复制完整凭证拒绝授阶'] = LDLevel.stage(other) === 0 && LDLevel.verifiedStage(other) === 0;
          var low = fresh('LDXH1Low'), levelProof = proof(low); low.persistentData.putLong('ld_legacy_xp', 0); saveProof(low, levelProof); LDLevel.migrate(low);
          checks['凭证声称达标但实际等级不足拒绝授阶'] = LDLevel.stage(low) === 0;
          var p = fresh('LDXH1Gap'), row = proof(p), root = new Tag(); root.put('9', row); p.persistentData.put('ld_civilization_evidence', root); LDLevel.migrate(p);
          checks['不连续或尚未落地的高阶证据拒绝'] = LDLevel.stage(p) === 0 && LDLevel.verifiedStage(p) === 0;
        });
        run('完整凭证幂等与原生存读', () => {
          var p = fresh('LDXH1Full'); proof(p); LDLevel.migrate(p);
          checks['完整新版四项只确认开拓'] = LDLevel.stage(p) === 1 && LDLevel.verifiedStage(p) === 1;
          var record = String(p.persistentData.getCompound('ld_civilization'));
          p.persistentData.remove('ld_civilization_evidence'); p.persistentData.putInt('ld_stage_floor', 7); LDLevel.migrate(p);
          checks['同版本只迁一次旧阶不能抬高新版上限'] = String(p.persistentData.getCompound('ld_civilization')) === record && LDLevel.stage(p) === 1;
          var path = 'scenario-tmp/xh1.dat'; IO.writeCompressed(p.saveWithoutId(new Tag()), path);
          var q = fresh('LDXH1Full'); q.load(IO.readCompressed(path, Acc.unlimitedHeap())); LDLevel.migrate(q);
          checks['NBT磁盘存读保持阶位审计和最高已证阶'] = LDLevel.stage(q) === 1 && LDLevel.verifiedStage(q) === 1 && String(q.persistentData.getCompound('ld_civilization')) === record;
          var lower = q.persistentData.getCompound('ld_civilization'); lower.putInt('stage', 0); q.persistentData.put('ld_civilization', lower); LDLevel.migrate(q);
          checks['降阶后最高已证阶不丢且迁移不自动恢复'] = LDLevel.stage(q) === 0 && LDLevel.verifiedStage(q) === 1;
          lower.putInt('stage', 9); q.persistentData.put('ld_civilization', lower);
          checks['当前阶读取不越过新版已证上限'] = LDLevel.stage(q) === 1;
        });
        run('未来版本拒绝且玩家数据完全不变', () => {
          var p = fresh('LDXH1Future'), record = new Tag();
          record.putInt('version', LDLevel.cfg.civilization.version + 1); p.persistentData.put('ld_civilization', record);
          p.persistentData.remove('ld_migration_version');
          LDLevel.snapshot.players[String(p.uuid)] = {old_level: 50, stage_floor: 4, dir_floor: {combat: 10}};
          var before = String(p.persistentData), denied = false;
          try { LDLevel.migrate(p); } catch (err) { denied = String(err).indexOf('禁止覆盖') >= 0; }
          finally { delete LDLevel.snapshot.players[String(p.uuid)]; }
          checks['未来版本拒绝且不部分迁移XP方向或floor'] = denied && String(p.persistentData) === before;
        });
        run('真实挖矿跨等级资格', () => {
          var p = fresh('LDXH1Mining'), experience = LDSkills.experience('mining');
          p.persistentData.putLong('ld_legacy_xp', 970); p.persistentData.putInt('liandong_level_claimed', 300);
          experience.addTotal(p, Number(experience.getRequired(p, 0)) - 1); LDLevel.refresh(p); LDSkillFeedback.check(p);
          var before = Number(experience.getTotal(p)), sp = world.getSharedSpawnPos(), pos = new Pos(sp.x + 2, sp.y + 3, sp.z + 2);
          world.getBlock(pos.x, pos.y, pos.z).set('minecraft:diamond_ore');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:netherite_pickaxe'));
          checks['动作前等级9且安身'] = LDLevel.level(p) === 9 && LDLevel.stage(p) === 0;
          checks['玩家原生挖掘成功且实际获得技能经验'] = p.gameMode.destroyBlock(pos) && Number(experience.getTotal(p)) > before;
          LDXH1.miner = p; notes.mining_before = before;
        });
        run('原生重登准备', () => {
          var p = LDTest.online(server, {stayInWorld: true});
          p.persistentData.remove('ld_civilization'); proof(p); LDLevel.migrate(p);
          LDXH1.online = p; checks['重登前开拓完整凭证'] = LDLevel.stage(p) === 1;
        });
      } else if (phase === 'relogin') {
        run('原生重登', () => { LDXH1.online = LDTest.relogin(server, LDXH1.online); });
      } else if (phase === 'check') {
        run('动作与登录最终状态', () => {
          var p = LDXH1.miner, state = LDGui.levelData(p);
          checks['真实挖矿跨10级只取得资格且阶位不变'] = LDLevel.level(p) >= 10 && LDLevel.stage(p) === 0 && LDLevel.verifiedStage(p) === 0;
          checks['菜单显示当前安身下一阶开拓和资格满足'] = state.stage === 0 && state.lines.some(s => s.indexOf('下一阶 开拓') >= 0 && s.indexOf('等级资格已满足') >= 0) && state.lines.some(s => s.indexOf('本阶能力') >= 0);
          notes.mining_after = {total: Number(LDSkills.experience('mining').getTotal(p)), level: LDLevel.level(p), stage: LDLevel.stage(p), menu: state.lines};
          checks['原生下线重登阶位最高已证与版本一致'] = LDLevel.stage(LDXH1.online) === 1 && LDLevel.verifiedStage(LDXH1.online) === 1 && LDXH1.online.persistentData.getCompound('ld_civilization').getInt('version') === LDLevel.cfg.civilization.version;
          checks['典藏等级够但阶位不足仍拒绝'] = !LDMuseum.unlocked(p) && LDMuseum.register(p).length === 0 && LDMuseum.unlockText(p).indexOf('需晋升') === 0;
        });
      } else throw Error('未知阶段 ' + phase);
    } catch (err) { checks['场景完整执行'] = false; notes.error = String(err); }
    if (phase === 'check' || checks['场景完整执行'] === false) {
      LDLevel.snapshot.ready = LDXH1.oldReady; notes.cleanup = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''});
    return 1;
  }))));
