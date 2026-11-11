// PHASES: run
// F36：淬炼全服播报只在同一件装备第一次到某个高度时发；掉级再升回同一高度不播。
// 夹具：LDTest.player 真右键锻造台（同 t6/t9）；LDTest.online 的原生连接出站队列抓全服播报（同 f37）。
// 骰值：场景临时把 Math.random 固定成 0/0.99，再走真右键；先跑探针确认 45_quench 也确实读到替代值。
var LD36 = {checks: {}, notes: {}, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var checks = LD36.checks, notes = LD36.notes, server = null, realRandom = null, captured = '';
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LD36.error}); }
    try {
      server = ctx.source.server;
      var world = server.overworld();
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
      var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var PEAK = 'liandong:quench_peak';
      var holder = function (id) {
        return server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
          .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse(id)));
      };
      var weapon = holder('liandong:quench_weapon');
      var setLevel = function (s, n) {
        var m = new Mutable(EH.getEnchantmentsForCrafting(s));
        m.set(weapon, n);
        EH.setEnchantments(s, m.toImmutable());
      };
      var lv = function (s) { return LDQuench.level(server, s); };
      var peakOn = function (s) {
        var tag = s.getCustomData();
        return tag.contains(PEAK) ? Number(tag.getInt(PEAK)) : -1;
      };
      var countOf = function (s, needle) { return s.split(needle).length - 1; };

      // —— 抓全服播报：GameTest 原生连接的出站队列；裸 ClientboundSystemChatPacket 读 content().getString() ——
      var cap = LDTest.online(server, {stayInWorld: true});
      var conn = cap.connection.getConnection(), ch = conn.channel();
      notes['通道'] = String(ch);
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
        var out = [];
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
        try { conn.tick(); } catch (err) { notes['连接tick异常'] = String(err); }
        try { ch.runPendingTasks(); ch.flush(); ch.runPendingTasks(); } catch (err) { notes['通道flush异常'] = String(err); }
      };
      var pull = function () { flush(); var a = drain(); flush(); return a + drain(); };

      console.info('[F36] 抓包探针');
      flush(); drain(); flush();
      server.tell(Text.gold('F36抓包探针'));
      var probeCap = pull();
      checks['夹具能抓全服播报（探针）'] = probeCap.indexOf('F36抓包探针') >= 0;
      notes['探针'] = {len: probeCap.length, has: probeCap.indexOf('F36抓包探针') >= 0,
        sample: probeCap.slice(Math.max(0, probeCap.indexOf('F36抓包探针') - 40), probeCap.indexOf('F36抓包探针') + 80)};
      captured = '';

      // —— 真右键场地与夹具 ——
      var p = LDTest.player(server, 'F36');
      var sp = world.getSharedSpawnPos(), x = sp.x + 240, y = 200, z = sp.z + 240;
      world.getBlock(x, y - 1, z).set('minecraft:stone');
      world.getBlock(x, y, z).set('minecraft:smithing_table');
      p.setPos(x + 0.5, y, z + 2.5);
      p.getInventory().clearContent();
      var hit = new BHR(new Vec3(x + 0.5, y + 1, z + 0.5), Dir.UP, new BP(x, y, z), false);
      var balance = function () { return LDShop.balance(LDShop.snapshot(p)); };
      var topup = function () {
        [20, 21, 22, 23].forEach(function (s) { p.getInventory().setItem(s, Item.of('lightmanscurrency:coin_copper', 64)); });
      };
      var click = function (mat) {
        topup();
        p.setItemInHand(Hand.OFF_HAND, Item.of(mat || 'apotheosis:luminous_crystal_shard', 16));
        p.setShiftKeyDown(true);
        p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        p.setShiftKeyDown(false);
        return pull();
      };
      var take = function (label, mat) {
        var got = click(mat);
        captured += got;
        console.info('[F36] ' + label + ' · lv=' + lv(p.getMainHandItem()) + ' peak=' + peakOn(p.getMainHandItem()) + ' 捕获=' + got.length);
        return got;
      };

      // ★1 真右键：同件装备第一次到 +7 播一次；退成 +6 再升回 +7 不播；第一次到 +8 再播一次。
      console.info('[F36] A组 新高/回升');
      var g1 = Item.of('minecraft:diamond_sword');
      g1.setCustomName(Text.of('F36-1'));
      p.setItemInHand(Hand.MAIN_HAND, g1);
      setLevel(p.getMainHandItem(), 6);
      LDQuench.announce(p, true); // 首次右键原设计只预告，场景先认下当前档再真冲
      checks['准备为+6且无最高记录'] = lv(p.getMainHandItem()) === 6 && peakOn(p.getMainHandItem()) === -1;
      realRandom = Math.random;
      var force = function (v) { Math.random = function () { return v; }; };
      var restore = function () { Math.random = realRandom; };
      force(0);
      checks['场景能替代骰值'] = Math.random() === 0;
      var probe = Item.of('minecraft:diamond_sword');
      setLevel(probe, 6);
      var probeOut = LDQuench.attempt(server, probe, Item.of('apotheosis:luminous_crystal_shard', 1));
      checks['骰值替代对淬炼生效'] = probeOut.result === 'up' && lv(probe) === 7;
      notes['骰值探针'] = {result: String(probeOut.result), level: probeOut.level, fresh: probeOut.fresh};

      var a1 = take('A1 +6冲+7');
      checks['真右键+6冲+7成功'] = lv(p.getMainHandItem()) === 7;
      checks['新到+7全服播报一次'] = countOf(captured, 'F36-1 淬到了 +7') === 1;
      checks['+7记在这件装备身上'] = peakOn(p.getMainHandItem()) === 7;
      notes['A1'] = {level: lv(p.getMainHandItem()), peak: peakOn(p.getMainHandItem()), 捕获: a1.slice(-200), coins: balance()};

      force(0.99);
      var a2 = take('A2 +7失败退级');
      checks['失败退到+6且峰值仍7'] = lv(p.getMainHandItem()) === 6 && peakOn(p.getMainHandItem()) === 7;
      checks['退级不播+7'] = countOf(captured, 'F36-1 淬到了 +7') === 1;

      force(0);
      var a3 = take('A3 升回+7');
      checks['升回+7不再播'] = lv(p.getMainHandItem()) === 7 && countOf(captured, 'F36-1 淬到了 +7') === 1;

      var a4 = take('A4 +7冲+8');
      checks['第一次到+8播一次'] = lv(p.getMainHandItem()) === 8
        && countOf(captured, 'F36-1 淬到了 +8') === 1 && peakOn(p.getMainHandItem()) === 8;

      force(0.99);
      var a5 = take('A5 +8失败退级');
      force(0);
      var a6 = take('A6 升回+8');
      checks['+8退级再升回不再播'] = lv(p.getMainHandItem()) === 8 && countOf(captured, 'F36-1 淬到了 +8') === 1;
      checks['A组共两条播报'] = countOf(captured, 'F36-1 淬到了 +') === 2;
      notes['A组'] = {level: lv(p.getMainHandItem()), peak: peakOn(p.getMainHandItem()), coins: balance(),
        退级后: a3 ? '已核' : '', 捕获尾部: captured.slice(-300)};
      restore();

      // ★2 老装备没有最高记录：准备时直接给到 +6，当前等级即“已到过”。
      console.info('[F36] B组 老装备无记录');
      var g2 = Item.of('minecraft:diamond_sword');
      g2.setCustomName(Text.of('F36-2'));
      setLevel(g2, 6);
      checks['老装备无记录按当前等级算已到过'] = peakOn(g2) === -1
        && LDQuench.isNewPeak(server, g2, 5) === false
        && LDQuench.isNewPeak(server, g2, 6) === false
        && LDQuench.isNewPeak(server, g2, 7) === true;
      checks['到线且超过当前等级才算新峰'] = LDQuench.shouldBroadcast(server, g2, 6) === false
        && LDQuench.shouldBroadcast(server, g2, 7) === true;

      p.getInventory().setItem(10, p.getMainHandItem()); // 把 +8 的 g1 留在背包里
      p.setItemInHand(Hand.MAIN_HAND, g2);
      LDQuench.announce(p, true);
      force(0);
      var b1 = take('B1 老装备+6冲+7');
      checks['老装备超过当前等级时播一次'] = lv(p.getMainHandItem()) === 7
        && countOf(captured, 'F36-2 淬到了 +7') === 1 && countOf(captured, 'F36-1 淬到了 +7') === 1
        && peakOn(p.getMainHandItem()) === 7;
      restore();
      checks['两件装备记录互不串'] = peakOn(p.getInventory().getItem(10)) === 8 && peakOn(p.getMainHandItem()) === 7;
      checks['转手拷贝保留记录'] = peakOn(p.getInventory().getItem(10).copy()) === 8;
      notes['B组'] = {g1在背包: peakOn(p.getInventory().getItem(10)), g2在手: peakOn(p.getMainHandItem()), 捕获: b1.slice(-160)};

      // 低阶新峰（+2→+3，必成）不播，但峰值照样记下；三件装备各记各的。
      console.info('[F36] C组 低阶新峰不播');
      var g3 = Item.of('minecraft:diamond_sword');
      g3.setCustomName(Text.of('F36-3'));
      p.getInventory().setItem(11, p.getMainHandItem()); // g2 留背包
      p.setItemInHand(Hand.MAIN_HAND, g3);
      setLevel(p.getMainHandItem(), 2);
      LDQuench.announce(p, true);
      var c1 = take('C1 +2冲+3', 'apotheosis:mysterious_scrap_metal');
      checks['低阶新峰不播'] = lv(p.getMainHandItem()) === 3 && countOf(captured, 'F36-3 淬到了 +3') === 0;
      checks['低阶峰值照样记下'] = peakOn(p.getMainHandItem()) === 3;
      checks['三件装备记录各自独立'] = peakOn(p.getInventory().getItem(10)) === 8
        && peakOn(p.getInventory().getItem(11)) === 7 && peakOn(p.getMainHandItem()) === 3;
      checks['每件装备只播自己的新高'] = countOf(captured, 'F36-1 淬到了 +') === 2
        && countOf(captured, 'F36-2 淬到了 +') === 1 && countOf(captured, 'F36-3 淬到了 +') === 0
        && countOf(captured, ' 淬到了 +') === 3;
      notes['C组'] = {level: lv(p.getMainHandItem()), peak: peakOn(p.getMainHandItem()), 捕获: c1.slice(-160)};
      notes['播报计数'] = {F36_1: countOf(captured, 'F36-1 淬到了 +'), F36_2: countOf(captured, 'F36-2 淬到了 +'),
        F36_3: countOf(captured, 'F36-3 淬到了 +'), all: countOf(captured, ' 淬到了 +')};
    } catch (err) {
      LD36.error = String(err && err.stack ? err.stack : err);
      notes['异常'] = LD36.error;
      console.error('[F36] ' + err);
    } finally {
      try { if (typeof realRandom === 'function') Math.random = realRandom; } catch (err) { notes['骰值还原'] = String(err); }
      try { LDTest.cleanup(server); } catch (err) { notes['清理异常'] = String(err); }
      output();
    }
    return 1;
  }))));
