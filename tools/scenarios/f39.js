// PHASES: setup,wait:2,pre,logout,login,wait:2,check,box,wait:3,boxcheck,relogin,wait:2,recheck
// F39：已做好的飞行/知识药水护符改水。
// 真登录＝原版 placeNewPlayer（读 playerdata、触发 PlayerLoggedInEvent）；下线→同 profile 重登用 _lib.onlineAs。
// 箱子取出＝真箱子方块实体＋原版菜单，shift-click 移到玩家背包，由 KubeJS inventoryChanged 触发。
var LD39 = {p: null, profile: null, checks: {}, notes: {}, error: '', logBeforeRejoin: -1};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = '', checks = LD39.checks, notes = LD39.notes, server = null, world = null;
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LD39.error}); }
    function run(label, fn) { try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); } }
    try {
      phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      server = ctx.source.server; world = server.overworld();
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var PC = Java.loadClass('net.minecraft.world.item.alchemy.PotionContents');
      var Unbreakable = Java.loadClass('net.minecraft.world.item.component.Unbreakable');
      var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
      var Curios = Java.loadClass('top.theillusivec4.curios.api.CuriosApi');
      var ApothComponents = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Components');
      var ApothItems = Java.loadClass('dev.shadowsoffire.apotheosis.Apoth$Items');
      var ALObjects = Java.loadClass('dev.shadowsoffire.apothic_attributes.api.ALObjects$Attributes');
      var ALEffects = Java.loadClass('dev.shadowsoffire.apothic_attributes.api.ALObjects$MobEffects');
      var NeoForgeMod = Java.loadClass('net.neoforged.neoforge.common.NeoForgeMod');
      var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');

      var potionHolder = function (id) {
        var opt = Reg.POTION.getHolder(RL.parse(id));
        if (!opt.isPresent()) throw Error('药水不存在 ' + id);
        return opt.get();
      };
      var charm = function (potionId, unbreakable, enabled, name) {
        var stack = new Stack(ApothItems.POTION_CHARM.value());
        stack.set(Components.POTION_CONTENTS, new PC(potionHolder(potionId)));
        if (unbreakable) stack.set(Components.UNBREAKABLE, new Unbreakable(true));
        stack.set(ApothComponents.CHARM_ENABLED, enabled === true);
        if (name) stack.set(Components.CUSTOM_NAME, Text.of(name));
        return stack;
      };
      var charmSlots = function (p) {
        var h = Curios.getCuriosInventory(p);
        if (!h.isPresent()) throw Error('没有 Curios 库存');
        var sh = h.get().getStacksHandler('charm');
        if (!sh.isPresent()) throw Error('没有 charm 槽');
        return sh.get();
      };
      var potionName = function (stack) {
        var c = stack.get(Components.POTION_CONTENTS);
        if (c === null || !c.potion().isPresent()) return '';
        return String(c.potion().get().unwrapKey().get().location());
      };
      var customName = function (stack) {
        var c = stack.get(Components.CUSTOM_NAME);
        return c === null ? '' : String(c.getString());
      };
      var unbreakable = function (stack) { return stack.get(Components.UNBREAKABLE) !== null; };
      var isCharm = function (stack) { return !stack.isEmpty() && String(stack.id) === 'apotheosis:potion_charm'; };
      var isWater = function (stack) { return isCharm(stack) && potionName(stack) === 'minecraft:water'; };
      var state = function (stack) {
        return {id: String(stack.id), potion: potionName(stack), name: customName(stack), unbreakable: unbreakable(stack)};
      };
      var has = function (p, holder) { return p.getEffect(holder) != null; };
      var attr = function (p, holder) { return Number(p.getAttributeValue(holder)); };
      var logLines = function () {
        var out = {count: 0, lines: []};
        try {
          var Files = Java.loadClass('java.nio.file.Files');
          var Paths = Java.loadClass('java.nio.file.Paths');
          var Charsets = Java.loadClass('java.nio.charset.StandardCharsets');
          var lines = Files.readAllLines(Paths.get('logs/latest.log'), Charsets.UTF_8);
          for (var i = 0; i < lines.size(); i++) {
            var line = String(lines.get(i));
            if (line.indexOf('[F39] 护符改水') >= 0) { out.count++; out.lines.push(line); }
          }
        } catch (err) { notes['日志读取失败'] = String(err); }
        return out;
      };
      var clearAll = function (p) {
        p.getInventory().clearContent();
        var ec = p.getEnderChestInventory();
        for (var i = 0; i < ec.getContainerSize(); i++) ec.setItem(i, Stack.EMPTY);
        var st = charmSlots(p).getStacks();
        for (var j = 0; j < st.getSlots(); j++) st.setStackInSlot(j, Stack.EMPTY);
        p.removeAllEffects();
      };
      var charmCount = function (p) {
        var n = 0, inv = p.getInventory();
        for (var i = 0; i < inv.getContainerSize(); i++) if (isCharm(inv.getItem(i))) n++;
        var ec = p.getEnderChestInventory();
        for (var j = 0; j < ec.getContainerSize(); j++) if (isCharm(ec.getItem(j))) n++;
        var st = charmSlots(p).getStacks();
        for (var k = 0; k < st.getSlots(); k++) if (isCharm(st.getStackInSlot(k))) n++;
        return n;
      };
      var findByName = function (p, name) {
        var inv = p.getInventory();
        for (var i = 0; i < inv.getContainerSize(); i++) {
          var s = inv.getItem(i);
          if (isCharm(s) && customName(s) === name) return {stack: s, where: '背包', slot: i};
        }
        var ec = p.getEnderChestInventory();
        for (var j = 0; j < ec.getContainerSize(); j++) {
          var e2 = ec.getItem(j);
          if (isCharm(e2) && customName(e2) === name) return {stack: e2, where: '末影箱', slot: j};
        }
        var st = charmSlots(p).getStacks();
        for (var k = 0; k < st.getSlots(); k++) {
          var c2 = st.getStackInSlot(k);
          if (isCharm(c2) && customName(c2) === name) return {stack: c2, where: '饰品', slot: k};
        }
        return null;
      };
      var snapshot = function (p) {
        return {
          背包10: state(p.getInventory().getItem(10)),
          饰品0: state(charmSlots(p).getStacks().getStackInSlot(0)),
          饰品1: state(charmSlots(p).getStacks().getStackInSlot(1)),
          饰品2: state(charmSlots(p).getStacks().getStackInSlot(2)),
          末影箱0: state(p.getEnderChestInventory().getItem(0))
        };
      };

      if (phase === 'setup') {
        run('真登录并清空', function () {
          LD39.p = LDTest.online(server, {stayInWorld: true});
          LD39.profile = LD39.p.getGameProfile();
          notes['玩家'] = String(LD39.profile.getName()) + ' ' + String(LD39.profile.getId());
          clearAll(LD39.p);
          checks['真登录在玩家列表'] = server.getPlayerList().getPlayers().contains(LD39.p);
        });
        run('放旧护符与对照', function () {
          var p = LD39.p;
          p.getInventory().setItem(10, charm('apothic_attributes:flying', true, true, '旧飞行护符（背包）'));
          charmSlots(p).getStacks().setStackInSlot(0, charm('apothic_attributes:flying', true, true, '旧飞行护符（饰品）'));
          charmSlots(p).getStacks().setStackInSlot(1, charm('apothic_attributes:strong_knowledge', true, true, '旧知识护符（饰品）'));
          charmSlots(p).getStacks().setStackInSlot(2, charm('minecraft:strong_strength', false, true, '力量护符（对照）'));
          p.getEnderChestInventory().setItem(0, charm('apothic_attributes:knowledge', true, true, '旧知识护符（末影箱）'));
          notes['放置后'] = snapshot(p);
          checks['五个护符就位'] = charmCount(p) === 5;
        });
      } else if (phase === 'pre') {
        var p0 = LD39.p;
        notes['改前属性'] = {
          飞行属性: attr(p0, NeoForgeMod.CREATIVE_FLIGHT), 飞行效果: has(p0, ALEffects.FLYING),
          知识效果: has(p0, ALEffects.KNOWLEDGE), 经验获取: attr(p0, ALObjects.EXPERIENCE_GAINED),
          力量效果: has(p0, MobEffects.DAMAGE_BOOST)
        };
        checks['旧饰品飞行护符改前给飞行'] = attr(p0, NeoForgeMod.CREATIVE_FLIGHT) > 0;
        checks['旧知识护符改前加经验'] = has(p0, ALEffects.KNOWLEDGE) && attr(p0, ALObjects.EXPERIENCE_GAINED) > 1;
        checks['对照力量护符改前生效'] = has(p0, MobEffects.DAMAGE_BOOST);
      } else if (phase === 'logout') {
        var p1 = LD39.p;
        notes['下线前'] = snapshot(p1);
        server.getPlayerList().remove(p1);
        checks['测试玩家已真实下线'] = !server.getPlayerList().getPlayers().contains(p1);
      } else if (phase === 'login') {
        LD39.p = LDTest.onlineAs(server, LD39.profile, {stayInWorld: true});
        checks['同 profile 真实重登'] = server.getPlayerList().getPlayers().contains(LD39.p)
          && String(LD39.p.getGameProfile().getId()) === String(LD39.profile.getId());
      } else if (phase === 'check') {
        var p2 = LD39.p, inv2 = p2.getInventory(), cs2 = charmSlots(p2).getStacks(), ec2 = p2.getEnderChestInventory();
        notes['改后'] = snapshot(p2);
        checks['背包飞行护符已改水'] = isWater(inv2.getItem(10));
        checks['背包飞行护符名字与不毁保留'] = customName(inv2.getItem(10)) === '旧飞行护符（背包）' && unbreakable(inv2.getItem(10));
        checks['饰品飞行护符已改水'] = isWater(cs2.getStackInSlot(0));
        checks['饰品飞行护符名字与不毁保留'] = customName(cs2.getStackInSlot(0)) === '旧飞行护符（饰品）' && unbreakable(cs2.getStackInSlot(0));
        checks['饰品知识护符已改水'] = isWater(cs2.getStackInSlot(1)) && unbreakable(cs2.getStackInSlot(1));
        checks['末影箱知识护符已改水'] = isWater(ec2.getItem(0));
        checks['末影箱知识护符名字与不毁保留'] = customName(ec2.getItem(0)) === '旧知识护符（末影箱）' && unbreakable(ec2.getItem(0));
        checks['非黑名单力量护符不变'] = potionName(cs2.getStackInSlot(2)) === 'minecraft:strong_strength'
          && customName(cs2.getStackInSlot(2)) === '力量护符（对照）';
        checks['护符数量未减少'] = charmCount(p2) === 5;
        checks['creative_flight 已归零'] = attr(p2, NeoForgeMod.CREATIVE_FLIGHT) === 0;
        checks['experience_gained 回到 1'] = attr(p2, ALObjects.EXPERIENCE_GAINED) === 1;
        checks['飞行效果已消失'] = !has(p2, ALEffects.FLYING);
        checks['知识效果已消失'] = !has(p2, ALEffects.KNOWLEDGE);
        checks['非黑名单力量护符仍生效'] = has(p2, MobEffects.DAMAGE_BOOST);
        var lg = logLines();
        notes['登录日志'] = lg.lines;
        checks['登录转换写 4 行日志'] = lg.count === 4;
        checks['日志含玩家与位置'] = lg.lines.length === 4 && lg.lines.every(function (line) {
          return line.indexOf('玩家=test-mock-player') >= 0 && line.indexOf('位置=') >= 0;
        });
        checks['日志含原药水'] = lg.lines.length === 4 && lg.lines.every(function (line) {
          return line.indexOf('原药水=apothic_attributes:') >= 0;
        });
        checks['力量护符没有日志'] = lg.lines.every(function (line) { return line.indexOf('strong_strength') < 0; });
      } else if (phase === 'box') {
        var p3 = LD39.p, lv3 = p3.level();
        var pos = p3.blockPosition().offset(3, 0, 0);
        lv3.setBlockAndUpdate(pos, Blocks.CHEST.defaultBlockState());
        var be = lv3.getBlockEntity(pos);
        checks['箱子方块实体已生成'] = be !== null;
        if (be === null) throw Error('箱子方块实体没生成 ' + String(pos));
        be.setItem(0, charm('apothic_attributes:flying', true, true, '箱子里的旧飞行护符'));
        notes['箱子'] = String(pos) + ' 内含=' + String(be.getItem(0).get(Components.CUSTOM_NAME));
        var opened = p3.openMenu(be);
        checks['箱子菜单已打开'] = opened.isPresent() && p3.containerMenu !== p3.inventoryMenu;
        checks['箱子里是旧飞行护符'] = isCharm(p3.containerMenu.getSlot(0).getItem())
          && potionName(p3.containerMenu.getSlot(0).getItem()) === 'apothic_attributes:flying';
        p3.containerMenu.clicked(0, 0, Click.QUICK_MOVE, p3);
        checks['真点击后箱子清空'] = p3.containerMenu.getSlot(0).getItem().isEmpty();
      } else if (phase === 'boxcheck') {
        var p4 = LD39.p;
        var moved = findByName(p4, '箱子里的旧飞行护符');
        notes['取出后位置'] = moved ? moved.where + ' ' + moved.slot + ' ' + JSON.stringify(state(moved.stack)) : '未找到';
        checks['取出的旧飞行护符已改水'] = !!moved && moved.where === '背包' && isWater(moved.stack);
        checks['取出后名字与不毁保留'] = !!moved && customName(moved.stack) === '箱子里的旧飞行护符' && unbreakable(moved.stack);
        var lg2 = logLines();
        notes['取出日志'] = lg2.lines;
        checks['取出只多写 1 行日志'] = lg2.count === 5;
        checks['取出日志是背包物品变化'] = lg2.lines.length === 5
          && String(lg2.lines[lg2.lines.length - 1]).indexOf('位置=背包（物品变化）') >= 0
          && String(lg2.lines[lg2.lines.length - 1]).indexOf('原药水=apothic_attributes:flying') >= 0;
        if (p4.containerMenu !== p4.inventoryMenu) p4.doCloseContainer();
      } else if (phase === 'relogin') {
        LD39.logBeforeRejoin = logLines().count;
        notes['重登前'] = snapshot(LD39.p);
        server.getPlayerList().remove(LD39.p);
        LD39.p = LDTest.onlineAs(server, LD39.profile, {stayInWorld: true});
        checks['第二次真实重登'] = server.getPlayerList().getPlayers().contains(LD39.p);
      } else if (phase === 'recheck') {
        var p5 = LD39.p, cs5 = charmSlots(p5).getStacks(), ec5 = p5.getEnderChestInventory();
        notes['重登后'] = snapshot(p5);
        var lg3 = logLines();
        notes['重登日志计数'] = {before: LD39.logBeforeRejoin, after: lg3.count};
        checks['再登录没有新日志'] = lg3.count === LD39.logBeforeRejoin;
        checks['再登录护符仍是水'] = isWater(p5.getInventory().getItem(10)) && isWater(cs5.getStackInSlot(0))
          && isWater(cs5.getStackInSlot(1)) && isWater(ec5.getItem(0)) && isWater(findByName(p5, '箱子里的旧飞行护符') ? findByName(p5, '箱子里的旧飞行护符').stack : Stack.EMPTY);
        checks['再登录力量护符仍生效'] = potionName(cs5.getStackInSlot(2)) === 'minecraft:strong_strength'
          && has(p5, MobEffects.DAMAGE_BOOST);
        checks['再登录仍不飞且经验为 1'] = attr(p5, NeoForgeMod.CREATIVE_FLIGHT) === 0
          && attr(p5, ALObjects.EXPERIENCE_GAINED) === 1;
        var left = LDTest.cleanup(server);
        if (left.length) notes['夹具清理'] = left;
      }
    } catch (err) {
      LD39.error = String(err); notes['异常'] = String(err); console.error('[F39场景] ' + err);
    } finally {
      output();
    }
    return 1;
  }))));
