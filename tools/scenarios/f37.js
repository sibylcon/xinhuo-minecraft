// PHASES: run,wait:3,check,wait:2,check2
// F37：机器/炮塔假玩家（真身是 NeoForge FakePlayer）不进火候、收藏、开场，不占计分板、不写档、不播报。
// ★播报证据：LDTest.online 的原生连接是 GameTest 的 io.netty EmbeddedChannel，出站包可直接读，
//   先用「首登全服播报」证明抓得到，再造假玩家与真人两种击杀，比对有没有播报。
// 根因夹具（与 Ars Nouveau 法术炮塔同形）：FakePlayerFactory.get(world, new GameProfile(主人UUID, ""))。
var LD37 = {checks: {}, notes: {}, error: '', real: null, fake: null, plain: null, ch: null, probe: null, probeHit: null};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = '', checks = LD37.checks, notes = LD37.notes, server = null;
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LD37.error}); }
    try {
      phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      server = ctx.source.server;
      var world = server.overworld();
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var FPF = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
      var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      var Stats = Java.loadClass('net.minecraft.stats.Stats');
      var Holder = Java.loadClass('net.minecraft.world.scores.ScoreHolder');
      var NeoForge = Java.loadClass('net.neoforged.neoforge.common.NeoForge');
      var run = function (label, fn) { try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); } };
      var count = function (p, id) {
        var n = 0;
        for (var i = 0; i < p.getInventory().getContainerSize(); i++) { var s = p.getInventory().getItem(i); if (!s.isEmpty() && String(s.id) === id) n += Number(s.getCount()); }
        return n;
      };
      // 出站队列里的对象：裸 ClientboundSystemChatPacket 用 content().getString() 取文字；
      // 编码后的 ByteBuf 用 Guava Charset（java.nio 被类过滤器挡），再不行手工 UTF-8 解码兜底。
      var CH = null;
      try { CH = Java.loadClass('com.google.common.base.Charsets').UTF_8; } catch (e0) { notes['字符集'] = String(e0); }
      var decodeBuf = function (o) {
        if (CH !== null) { try { return String(o.toString(CH)); } catch (err) {} }
        var s = '', n = Number(o.readableBytes()), base = Number(o.readerIndex());
        for (var k = 0; k < n; k++) {
          var b = Number(o.getUnsignedByte(base + k));
          if (b < 0x80) { s += String.fromCharCode(b); }
          else if (b >= 0xC0 && b < 0xE0 && k + 1 < n) { s += String.fromCharCode(((b & 0x1F) << 6) | (Number(o.getUnsignedByte(base + k + 1)) & 0x3F)); k++; }
          else if (b >= 0xE0 && b < 0xF0 && k + 2 < n) { s += String.fromCharCode(((b & 0x0F) << 12) | ((Number(o.getUnsignedByte(base + k + 1)) & 0x3F) << 6) | (Number(o.getUnsignedByte(base + k + 2)) & 0x3F)); k += 2; }
          else if (b >= 0xF0 && k + 3 < n) {
            var cp = ((b & 0x07) << 18) | ((Number(o.getUnsignedByte(base + k + 1)) & 0x3F) << 12) | ((Number(o.getUnsignedByte(base + k + 2)) & 0x3F) << 6) | (Number(o.getUnsignedByte(base + k + 3)) & 0x3F);
            cp -= 0x10000; s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF)); k += 3;
          } else { s += '?'; }
        }
        return s;
      };
      var drain = function () {
        var out = [], ch = LD37.ch;
        if (!ch) return '';
        for (var i = 0; i < 4000; i++) {
          var o = ch.readOutbound();
          if (o === null || o === undefined) break;
          var buf = false;
          try { if (Number(o.readableBytes()) >= 0) buf = true; } catch (err) { buf = false; }
          var line = '';
          if (buf) { line = decodeBuf(o); } else { try { line = String(o); } catch (err) { line = '[包装失败]'; } }
          if (line.indexOf('ClientboundSystemChatPacket') === 0) {
            try { line = '[CHAT]' + String(o.content().getString()); } catch (err) { line = '[CHAT]?'; }
          } else if (line.indexOf('ClientboundBundlePacket') === 0) {
            var parts = [];
            try {
              var it = o.packets().iterator();
              while (it.hasNext()) {
                var pk = it.next();
                if (String(pk).indexOf('ClientboundSystemChatPacket') === 0) {
                  try { parts.push(String(pk.content().getString())); } catch (e2) { parts.push('?'); }
                }
              }
            } catch (e3) { parts.push('[拆包失败]'); }
            if (parts.length) line = '[CHAT]' + parts.join(' | ');
          }
          if (!buf && line.indexOf('[CHAT]') !== 0) line = line.slice(0, 200);
          out.push(line);
          if (buf) { try { o.release(); } catch (err) {} }
          if (out.length >= 4000) break;
        }
        return out.join('\n');
      };
      // GameTest 原生连接不自己 tick：协议配置与 bundler 都要手动推；连推两次把 tick 末的包刷出来。
      var flush = function () {
        try { if (LD37.conn) LD37.conn.tick(); } catch (err) { notes['连接tick异常'] = String(err); }
        try { LD37.ch.runPendingTasks(); LD37.ch.flush(); LD37.ch.runPendingTasks(); } catch (err) { notes['通道flush异常'] = String(err); }
      };
      var spawnAt = function (id, x, y, z) {
        var ent = world.createEntity(id);
        ent.setPos(x, y, z); ent.setNoAi(true); ent.setNoGravity(true); ent.setPersistenceRequired();
        world.addFreshEntity(ent);
        return ent;
      };
      if (phase === 'run') {
        run('真人夹具与播报通道', function () {
          LD37.real = LDTest.online(server, {stayInWorld: true});
          LD37.ch = LD37.real.connection.getConnection().channel();
          notes['播报通道'] = String(LD37.ch);
          // GameTest 的原生连接不自己 tick：协议配置任务和 bundler 都卡着（y7「聊天包抓不到」的由来）。
          // 手动 conn.tick() 跑完配置并把 tick 末播报刷进通道，出站包才是可读的字节。
          LD37.conn = LD37.real.connection.getConnection();
          flush(); drain();
          notes['管线'] = String(LD37.ch.pipeline().names());
          notes['玩家列表'] = {count: Number(server.getPlayerList().getPlayers().size()), hasReal: server.getPlayerList().getPlayers().contains(LD37.real), connected: LD37.conn.isConnected()};
          var direct = '';
          LD37.real.sendSystemMessage(Text.of('F37直发探针'));
          flush(); direct += drain(); flush(); direct += drain();
          var di = direct.indexOf('[CHAT]');
          notes['直发探针'] = {has: direct.indexOf('F37直发探针') >= 0, chat: di, sample: di >= 0 ? direct.slice(di, di + 240) : direct.slice(0, 120)};
          var probeCap = '';
          server.tell(Text.gold('F37抓包探针'));
          flush(); probeCap += drain(); flush(); probeCap += drain();
          var pi = probeCap.indexOf('[CHAT]');
          notes['探针抓包'] = {len: probeCap.length, hasProbe: probeCap.indexOf('F37抓包探针') >= 0, chat: pi, sample: probeCap.slice(Math.max(0, probeCap.indexOf('F37抓包探针') - 40), probeCap.indexOf('F37抓包探针') + 80)};
          checks['夹具能抓全服播报（探针）'] = probeCap.indexOf('F37抓包探针') >= 0;
        });
        var real = LD37.real;
        run('夹具形状', function () {
          var owner = UUID.fromString(String(real.uuid));
          LD37.fake = FPF.get(world, new GP(owner, ''));
          LD37.plain = FPF.get(world, new GP(UUID.randomUUID(), 'f37fake'));
          checks['假玩家与Ars炮塔同形（空名＋主人UUID）'] = String(LD37.fake.getGameProfile().getName()) === '' && String(LD37.fake.uuid) === String(owner);
          checks['三处都认它作假玩家'] = LD37.fake instanceof FakePlayer && LDLevel.isFake(LD37.fake) && LDCollections.isFake(LD37.fake) && LDStationIntro.isFake(LD37.fake);
          checks['真人夹具不判假、普通假玩家也挡'] = LDLevel.isFake(real) === false && LDLevel.isFake(LD37.plain) === true;
          notes['假玩家'] = {emptyName: String(LD37.fake.getGameProfile().getName()), sameUuidAsOwner: String(LD37.fake.uuid) === String(owner)};
        });
        run('原始记录准备到49级', function () {
          // 假玩家按 UUID 读到主人的统计与 Pufferfish 技能数据（进度是它自己空的），所以只用这两类做预备：
          // 除伊格尼斯外 26 只首领 4120；技能 7 系 combat 8 级其余 3 级 = 30×(8+18) = 780；共 4900（49 级）。
          // 真人真攻击伊格尼斯 +120 → 5020，正好跨 50 级。
          LDLevel.cfg.bosses.forEach(function (b) {
            if (String(b.id) === 'cataclysm:ignis') return;
            real.getStats().add(Stats.ENTITY_KILLED.get(Reg.ENTITY_TYPE.get(RL.parse(String(b.id)))), 1);
          });
          LDSkills.CATS.forEach(function (cat) { LDSkills.experience(cat).setLevel(real, cat === 'combat' ? 8 : 3); });
          checks['真人原始记录准备为49级'] = LDLevel.level(real) === 49;
          checks['空名假玩家读主人同一份记录也是49级'] = LDLevel.level(LD37.fake) === 49;
          notes['准备后经验'] = {real: LDLevel.xp(real), fake: LDLevel.xp(LD37.fake)};
        });
        run('普通假玩家各入口', function () {
          var plain = LD37.plain;
          drain();
          LDLevel.refresh(plain);
          var cap = drain();
          checks['普通假玩家refresh不建行不播报'] = LDLevel.stored(server, 'f37fake') === null && cap.indexOf('火候到了') < 0;
          LDLevel.cfg.awards['f37:once'] = {xp: 25, source: 'milestones', direction: 'combat', period: 'once'};
          var got = LDLevel.award(plain, 'f37:once');
          checks['普通假玩家奖励凭证不进账'] = Number(got) === 0 && !plain.persistentData.getCompound('ld_level_awards').getBoolean('f37:once');
          var said = [];
          var proxy = {tell: function (t) { said.push(String(t.getString())); }, runCommandSilent: function (c) { return server.runCommandSilent(c); }, getPlayerList: function () { return server.getPlayerList(); }};
          var intro = LDStationIntro.deliver(plain, proxy);
          checks['普通假玩家不领开场、不播报'] = intro === null && said.length === 0 && !plain.persistentData.getBoolean('liandong_station_intro') && count(plain, 'supplementaries:fire_pit') === 0;
          plain.getInventory().setItem(0, Item.of('create:brass_ingot', 32));
          var dep = LDCollections.deposit(plain);
          checks['普通假玩家上交不吞物不记账'] = dep === null && String(plain.getInventory().getItem(0).id) === 'create:brass_ingot' && Number(plain.persistentData.getCompound('liandong_col_deposit').getInt('brass')) === 0;
          plain.getInventory().clearContent();
          LDCollections.later(plain);
          LDCollections.check(plain);
          checks['普通假玩家走完各入口存档仍为空'] = Number(plain.persistentData.getAllKeys().size()) === 0 && LDCollections.points(plain) === 0;
        });
        run('空名假玩家火候入口', function () {
          drain();
          LDLevel.refresh(LD37.fake);
          var cap = drain();
          checks['空名假玩家refresh不建空名计分板行'] = LDLevel.stored(server, '') === null;
          checks['空名假玩家refresh不写档不播报'] = Number(LD37.fake.persistentData.getInt('ld_migration_version')) === 0 && cap.indexOf('火候到了') < 0;
          checks['空名假玩家奖励凭证不进账'] = Number(LDLevel.award(LD37.fake, 'f37:once')) === 0;
        });
        run('两种击杀（假玩家真伤害源 / 真人真攻击）', function () {
          var sx = Number(real.x), sy = Number(real.y), sz = Number(real.z);
          var Death = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent');
          var Consumer = Java.loadClass('java.util.function.Consumer');
          var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
          LD37.probe = new Consumer({accept: function (ev) {
            try {
              var ent = ev.getEntity();
              if (!ent || !LDLevel.isBoss(ent)) return;
              // KubeJS 的 DamageSource 不暴露 getEntity()，只用 .player（与生产代码 e.source.player 同一条）。
              var src = ev.getSource(), killer = src ? src.player : null;
              if (killer instanceof FakePlayer) LD37.probeHit = {boss: String(ent.getType()), killerName: String(killer.getGameProfile().getName())};
            } catch (err) { notes['探针异常'] = String(err); }
          }});
          // 两参 (Class, Consumer) 会被 Rhino 误配到 (EventPriority, Consumer)；用夹具已验证的三参重载。
          NeoForge.EVENT_BUS.addListener(Priority.NORMAL, Death, LD37.probe);
          var fakeBoss = spawnAt('twilightforest:naga', sx + 5, sy, sz + 2);
          var fakeSrc = world.damageSources().playerAttack(LD37.fake);
          notes['假玩家伤害源'] = {playerIsFake: LDLevel.isFake(fakeSrc.player), name: String(fakeSrc.player.getGameProfile().getName())};
          fakeBoss.setHealth(0.01);
          var accepted = fakeBoss.attack(fakeSrc, 40);
          checks['假玩家以真伤害源击杀首领'] = accepted === true && fakeBoss.isDeadOrDying();
          var realBoss = spawnAt('cataclysm:ignis', sx + 2, sy, sz);
          realBoss.setHealth(0.01);
          real.attack(realBoss);
          checks['真人真攻击击杀首领'] = realBoss.isDeadOrDying();
          notes['真人击杀后同tick等级'] = LDLevel.level(real);
        });
        run('假玩家击杀既排收藏检查', function () {
          // 伊格尼斯之外的娜迦是收藏目标，死亡钩子会给假玩家排 later；later/check 都该挡住。
          drain();
          LDCollections.later(LD37.fake);
          notes['假玩家收藏检查'] = '已排 later（应被守卫挡住）';
        });
      } else if (phase === 'check') {
        var real = LD37.real, fake = LD37.fake, plain = LD37.plain;
        try { if (LD37.probe) NeoForge.EVENT_BUS.unregister(LD37.probe); } catch (err) { notes['探针注销异常'] = String(err); }
        flush(); flush();
        var deferred = drain();
        notes['核对'] = {
          realLv: LDLevel.level(real), realXp: LDLevel.xp(real), fakeLv: LDLevel.level(fake), fakeXp: LDLevel.xp(fake),
          storedReal: LDLevel.stored(server, 'test-mock-player'), storedEmpty: LDLevel.stored(server, ''),
          realParts: LDLevel.parts(real).map(function (r) { return r.name + ':' + r.got; }).join('|'),
          fakeParts: LDLevel.parts(fake).map(function (r) { return r.name + ':' + r.got; }).join('|')
        };
        notes['延迟播报包'] = {len: deferred.length, pages: deferred.split('\n').length};
        checks['探针看到死亡事件击杀者是假玩家'] = !!LD37.probeHit;
        checks['真人火候跨过50且计分板同步'] = LDLevel.level(real) >= 50 && LDLevel.stored(server, 'test-mock-player') >= 50;
        notes['延迟播报包'] = {len: deferred.length, hasReal50: deferred.indexOf('test-mock-player 的火候到了 50 级') >= 0, emptyName: deferred.indexOf('[CHAT] 的火候到了') >= 0};
        checks['真人火候50全服播报正常'] = deferred.indexOf('test-mock-player 的火候到了 50 级') >= 0;
        checks['假玩家首领击杀后仍无空名计分板行'] = LDLevel.stored(server, '') === null;
        checks['假玩家首领击杀后无存档记录'] = Number(fake.persistentData.getInt('ld_migration_version')) === 0 && Number(fake.persistentData.getLong('ld_legacy_xp')) === 0;
        checks['普通假玩家全程存档为空'] = Number(plain.persistentData.getAllKeys().size()) === 0;
        // 造出「旧行 0、等级 50」这个和线上 15:01 完全相同的触发条件；守卫生效就不该刷新、更不该播报。
        var board = server.getScoreboard(), obj = board.getObjective('ld_level');
        board.getOrCreatePlayerScore(Holder.forNameOnly(''), obj).set(0);
        LDLevel.refresh(fake);
        notes['空名触发条件'] = {old: 0, level: LDLevel.level(fake)};
        checks['空名假玩家有旧行也不刷计量'] = Number(LDLevel.stored(server, '')) === 0;
        checks['空名假玩家有旧行也不写档'] = Number(fake.persistentData.getInt('ld_migration_version')) === 0;
        // 空名假玩家的收藏账先造到 350/355（旧档不删，只造触发条件），再走 check；守卫应挡住整步。
        var fc = fake.persistentData.getCompound('liandong_col_claimed');
        LDCollections.cfg.collections.forEach(function (c) { fc.putInt(String(c.id), 5); });
        fc.putInt('zombie', 0);
        fake.persistentData.put('liandong_col_claimed', fc);
        fake.getStats().add(Stats.ENTITY_KILLED.get(Reg.ENTITY_TYPE.get(RL.parse('minecraft:zombie'))), 3000);
        notes['收藏触发条件'] = {points: LDCollections.points(fake), zombie: Number(fake.persistentData.getCompound('liandong_col_claimed').getInt('zombie'))};
        LDCollections.check(fake);
        checks['空名假玩家收藏不进账'] = Number(fake.persistentData.getCompound('liandong_col_claimed').getInt('zombie')) === 0 && LDCollections.points(fake) === 350;
        // 真人走同一批入口：收藏进账、奖励凭证进账、开场照旧；播报在下一阶段读（tick 末才成包）。
        real.getInventory().clearContent();
        var rc = real.persistentData.getCompound('liandong_col_claimed');
        LDCollections.cfg.collections.forEach(function (c) { rc.putInt(String(c.id), 5); });
        rc.putInt('zombie', 0);
        real.persistentData.put('liandong_col_claimed', rc);
        LDCollections.check(real);
        checks['真人收藏正常进账'] = Number(real.persistentData.getCompound('liandong_col_claimed').getInt('zombie')) === 5 && LDCollections.points(real) === 355;
        var freeSlots = 0;
        for (var sl = 0; sl < 36; sl++) if (real.getInventory().getItem(sl).isEmpty()) freeSlots++;
        notes['真人收藏后'] = {zombie: Number(real.persistentData.getCompound('liandong_col_claimed').getInt('zombie')), points: LDCollections.points(real), freeSlots: freeSlots, lv: LDLevel.level(real)};
        checks['真人奖励凭证正常进账'] = LDLevel.award(real, 'f37:once') === 25 && real.persistentData.getCompound('ld_level_awards').getBoolean('f37:once');
        real.persistentData.putBoolean('liandong_station_intro', false);
        var said = [];
        LDStationIntro.deliver(real, {tell: function (t) { said.push(String(t.getString())); }, runCommandSilent: function (c) { return server.runCommandSilent(c); }, getPlayerList: function () { return server.getPlayerList(); }});
        checks['真人开场照旧发物并播报'] = said.length === 1 && said[0].indexOf('test-mock-player 第一次来到这片地') >= 0
          && real.persistentData.getBoolean('liandong_station_intro') && count(real, 'supplementaries:fire_pit') >= 1 && count(real, 'minecraft:white_bed') >= 1;
        notes['真人收藏检查'] = '已跑 check（播报在 check2 读延迟包）';
      } else if (phase === 'check2') {
        var real = LD37.real, fake = LD37.fake, plain = LD37.plain;
        flush(); flush();
        var final = drain();
        notes['终段播报包'] = {realCollect: final.indexOf('test-mock-player 集齐了全部收藏') >= 0, fakeEmpty: final.indexOf(' 的火候到了') >= 0, chats: final.split('[CHAT]').length - 1};
        notes['终段播报包'] = {len: final.length, realCollect: final.indexOf('test-mock-player 集齐了全部收藏') >= 0, fakeEmpty: final.indexOf('[CHAT] 的火候到了') >= 0 || final.indexOf('[CHAT] 集齐了全部收藏') >= 0, chats: final.split('[CHAT]').length - 1};
        checks['真人集齐全收藏全服播报正常'] = final.indexOf('test-mock-player 集齐了全部收藏') >= 0;
        checks['假玩家无任何空名播报'] = final.indexOf('[CHAT] 的火候到了') < 0 && final.indexOf('[CHAT] 集齐了全部收藏') < 0;
        checks['空名假玩家收藏仍不进账'] = Number(fake.persistentData.getCompound('liandong_col_claimed').getInt('zombie')) === 0 && LDCollections.points(fake) === 350;
        checks['普通假玩家全程无档无播报'] = Number(plain.persistentData.getAllKeys().size()) === 0;
        try { LDTest.cleanup(server); } catch (err) { notes['清理异常'] = String(err); }
      }
    } catch (err) {
      LD37.error = String(err); notes['异常'] = String(err); console.error('[F37] ' + err);
    } finally {
      output();
    }
    return 1;
  }))));
