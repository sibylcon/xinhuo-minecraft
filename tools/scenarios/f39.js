// PHASES: setup,wait:2,pre,relogin,wait:35,check,box,wait:3,boxcheck,rejoin,wait:2,recheck
// F39：已做好的飞行/知识药水护符改水。
// 真登录＝原版 placeNewPlayer（读 playerdata、触发 PlayerLoggedInEvent）；重登用 _lib.relogin。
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
      // java.nio.file 在 KubeJS 类过滤里，场景内读不了 latest.log；核脚本交给 console.info 的同一串，落盘停服后 grep 拉回的日志取证（同 F31）。
      var logLines = function () {
        var all = LDF39.lines(), out = {count: all.length, lines: []};
        for (var i = 0; i < all.length; i++) out.lines.push(String(all[i]));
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
          notes['玩家'] = String(LD39.p.getGameProfile().getName()) + ' ' + String(LD39.p.uuid);
          clearAll(LD39.p);
          checks['真登录在玩家列表'] = server.getPlayerList().getPlayers().contains(LD39.p);
        });
        run('放饰品与末影箱旧护符', function () {
          var p = LD39.p;
          charmSlots(p).getStacks().setStackInSlot(0, charm('apothic_attributes:flying', true, true, '旧飞行护符（饰品）'));
          charmSlots(p).getStacks().setStackInSlot(1, charm('apothic_attributes:strong_knowledge', true, true, '旧知识护符（饰品）'));
          charmSlots(p).getStacks().setStackInSlot(2, charm('minecraft:strong_strength', false, true, '力量护符（对照）'));
          p.getEnderChestInventory().setItem(0, charm('apothic_attributes:knowledge', true, true, '旧知识护符（末影箱）'));
          notes['放置后'] = snapshot(p);
          checks['四个护符就位'] = charmCount(p) === 4;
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
      } else if (phase === 'relogin') {
        var p1 = LD39.p;
        // 背包护符必须在同一 tick 放好就重登，否则登录前就会被 inventoryChanged 改水，测不到登录转换。
        p1.getInventory().setItem(10, charm('apothic_attributes:flying', true, true, '旧飞行护符（背包）'));
        notes['重登前'] = snapshot(p1);
        LD39.p = LDTest.relogin(server, p1);
        checks['同一玩家真实重登'] = server.getPlayerList().getPlayers().contains(LD39.p);
        checks['重登后仍在原世界'] = LD39.p.level === world;
        checks['重登后五个护符'] = charmCount(LD39.p) === 5;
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
        checks['登录转换 4 件'] = LDF39.count() === 4;
        checks['日志 4 行'] = lg.count === 4;
        checks['日志含玩家与位置'] = lg.lines.length === 4 && lg.lines.every(function (line) {
          return line.indexOf('玩家=test-mock-player') >= 0 && line.indexOf('位置=') >= 0;
        });
        checks['日志含原药水'] = lg.lines.length === 4 && lg.lines.every(function (line) {
          return line.indexOf('原药水=apothic_attributes:') >= 0;
        });
        checks['力量护符没有日志'] = lg.lines.every(function (line) { return line.indexOf('strong_strength') < 0; });
      } else if (phase === 'box') {
        var p3 = LD39.p, lv3 = p3.level;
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
        checks['取出后共转换 5 件'] = LDF39.count() === 5;
        checks['取出只多 1 行日志'] = lg2.count === 5;
        checks['取出日志是背包槽位'] = lg2.lines.length === 5
          && String(lg2.lines[lg2.lines.length - 1]).indexOf('位置=背包槽位') >= 0
          && String(lg2.lines[lg2.lines.length - 1]).indexOf('原药水=apothic_attributes:flying') >= 0;
        if (p4.containerMenu !== p4.inventoryMenu) p4.doCloseContainer();
      } else if (phase === 'rejoin') {
        LD39.logBeforeRejoin = logLines().count;
        LD39.countBeforeRejoin = LDF39.count();
        notes['重登前'] = snapshot(LD39.p);
        LD39.p = LDTest.relogin(server, LD39.p);
        checks['第二次真实重登'] = server.getPlayerList().getPlayers().contains(LD39.p);
      } else if (phase === 'recheck') {
        var p5 = LD39.p, cs5 = charmSlots(p5).getStacks(), ec5 = p5.getEnderChestInventory();
        notes['重登后'] = snapshot(p5);
        var lg3 = logLines();
        notes['重登日志计数'] = {before: LD39.logBeforeRejoin, after: lg3.count};
        notes['重登转换计数'] = {before: LD39.countBeforeRejoin, after: LDF39.count()};
        checks['再登录没有新转换'] = LDF39.count() === LD39.countBeforeRejoin;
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
