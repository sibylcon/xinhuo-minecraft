// PHASES: setup,wait:2,inv,wait:2,curio,wait:2,curiochk,wait:2,gap,wait:2,cap,wait:2,capchk,craft,final
// F38：药水护符只在 Curios 饰品栏生效；飞行/知识进黑名单；基础 charm 格 4。
// 真操作：力量护符在手里真右键开启，再放进背包/Curios；Curios 用模组自己的 setStackInSlot（开界面装同一条路）。
// 旧护符按 11-11 old 存档的组件造：minecraft:unbreakable + potion_contents + charm_enabled=1。
var LD38 = {p: null, checks: {}, notes: {}, error: '', slots: -1, good: null, bad: null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = '', checks = LD38.checks, notes = LD38.notes, server = null, world = null;
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LD38.error}); }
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
      var CharmItem = Java.loadClass('dev.shadowsoffire.apotheosis.item.PotionCharmItem');
      var AdventureConfig = Java.loadClass('dev.shadowsoffire.apotheosis.AdventureConfig');
      var ALObjects = Java.loadClass('dev.shadowsoffire.apothic_attributes.api.ALObjects$Attributes');
      var ALEffects = Java.loadClass('dev.shadowsoffire.apothic_attributes.api.ALObjects$MobEffects');
      var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
      var NeoForgeMod = Java.loadClass('net.neoforged.neoforge.common.NeoForgeMod');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');

      var potionHolder = function (id) {
        var opt = Reg.POTION.getHolder(RL.parse(id));
        if (!opt.isPresent()) throw Error('药水不存在 ' + id);
        return opt.get();
      }
      var charm = function (potionId, unbreakable, enabled) {
        var stack = new Stack(ApothItems.POTION_CHARM.value());
        stack.set(Components.POTION_CONTENTS, new PC(potionHolder(potionId)));
        if (unbreakable) stack.set(Components.UNBREAKABLE, new Unbreakable(true));
        stack.set(ApothComponents.CHARM_ENABLED, enabled === true);
        return stack;
      }
      var charmSlots = function () {
        var h = Curios.getCuriosInventory(LD38.p);
        if (!h.isPresent()) throw Error('没有 Curios 库存');
        var sh = h.get().getStacksHandler('charm');
        if (!sh.isPresent()) throw Error('没有 charm 槽');
        return sh.get();
      }
      var clearCurios = function () {
        var st = charmSlots().getStacks();
        for (var i = 0; i < st.getSlots(); i++) st.setStackInSlot(i, Stack.EMPTY);
      }
      var fresh = function () {
        LD38.p.removeAllEffects();
        clearCurios();
      }
      var has = function (holder) { return LD38.p.getEffect(holder) != null; }
      var attr = function (holder) { return Number(LD38.p.getAttributeValue(holder)); }
      var mayflyOf = function () { try { return LD38.p.getAbilities().mayfly; } catch (err) { notes['mayfly读取'] = String(err); return null; } }

      if (phase === 'setup') {
        run('配置与基础格', function () {
          checks['Restrict Charms to Curios=true 已生效'] = AdventureConfig.charmsInCuriosOnly === true;
          notes['配置读取'] = AdventureConfig.charmsInCuriosOnly;
        });
        run('真人夹具', function () {
          LD38.p = LDTest.online(server, {stayInWorld: true});
          notes['玩家'] = String(LD38.p.getGameProfile().getName()) + ' ' + String(LD38.p.uuid);
          LD38.slots = Number(charmSlots().getStacks().getSlots());
          notes['基础charm格'] = LD38.slots;
          checks['基础 charm 格为 4'] = LD38.slots === 4;
        });
        run('力量护符真右键开启', function () {
          var p = LD38.p;
          p.removeAllEffects(); p.getInventory().clearContent(); clearCurios();
          var st = charm('minecraft:strong_strength', false, false);
          p.setItemInHand(Hand.MAIN_HAND, st);
          var res = String(p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND));
          var held = p.getMainHandItem();
          notes['右键结果'] = {结果: res, 开启: String(held.get(ApothComponents.CHARM_ENABLED))};
          checks['真右键把护符开了'] = held.get(ApothComponents.CHARM_ENABLED) === true;
          p.getInventory().setItem(20, held.copy());
          p.setItemInHand(Hand.MAIN_HAND, Stack.EMPTY);
        });
        run('飞行/知识护符（新造和旧不毁各一个）', function () {
          var p = LD38.p;
          p.getInventory().setItem(21, charm('apothic_attributes:flying', false, true));
          p.getInventory().setItem(22, charm('apothic_attributes:knowledge', false, true));
          p.getInventory().setItem(23, charm('apothic_attributes:long_flying', true, true));
          p.getInventory().setItem(24, charm('apothic_attributes:strong_knowledge', true, true));
          notes['背包护符'] = [String(p.getInventory().getItem(20).id), String(p.getInventory().getItem(21).id), String(p.getInventory().getItem(22).id), String(p.getInventory().getItem(23).id), String(p.getInventory().getItem(24).id)];
          checks['背包里 5 个已开启护符就位'] = [20, 21, 22, 23, 24].every(function (i) { return String(p.getInventory().getItem(i).id) === 'apotheosis:potion_charm'; });
        });
      } else if (phase === 'inv') {
        var p = LD38.p;
        notes['背包阶段效果'] = {
          力量: has(MobEffects.DAMAGE_BOOST), 飞行属性: attr(NeoForgeMod.CREATIVE_FLIGHT), 可飞: mayflyOf(),
          知识: has(ALEffects.KNOWLEDGE), 经验获取: attr(ALObjects.EXPERIENCE_GAINED)
        };
        checks['背包里的护符不生效（力量）'] = !has(MobEffects.DAMAGE_BOOST);
        checks['背包里的飞行/知识护符不生效'] = !has(ALEffects.KNOWLEDGE) && !has(ALEffects.FLYING) && attr(ALObjects.EXPERIENCE_GAINED) === 1;
      } else if (phase === 'curio') {
        var st = LD38.p.getInventory().getItem(20).copy();
        fresh();
        charmSlots().getStacks().setStackInSlot(0, st);
        LD38.p.getInventory().setItem(20, Stack.EMPTY);
        notes['饰品栏放入'] = String(charmSlots().getStacks().getStackInSlot(0).id) + ' enabled=' + String(charmSlots().getStacks().getStackInSlot(0).get(ApothComponents.CHARM_ENABLED));
      } else if (phase === 'curiochk') {
        notes['饰品栏阶段效果'] = {力量: has(MobEffects.DAMAGE_BOOST), 经验获取: attr(ALObjects.EXPERIENCE_GAINED)};
        checks['戴进饰品栏后力量护符生效'] = has(MobEffects.DAMAGE_BOOST);
        var flyOld = LD38.p.getInventory().getItem(23).copy();
        var knowOld = LD38.p.getInventory().getItem(24).copy();
        fresh();
        charmSlots().getStacks().setStackInSlot(0, flyOld);
        charmSlots().getStacks().setStackInSlot(1, knowOld);
        // F39 合入后按 F38 卡总监决定：跑完 F39 转换再断言旧护符失效（只改夹具、不放宽断言）。
        LDF39.sweep(LD38.p);
      } else if (phase === 'gap') {
        var p = LD38.p;
        LD38.gap = {
          飞行效果: has(ALEffects.FLYING), 飞行属性: attr(NeoForgeMod.CREATIVE_FLIGHT), 可飞: mayflyOf(),
          知识效果: has(ALEffects.KNOWLEDGE), 经验获取: attr(ALObjects.EXPERIENCE_GAINED)
        };
        notes['旧护符（不毁）实测'] = LD38.gap;
        // 期望：旧飞行/知识护符也不再生效（卡 ★2）。实测若仍生效，放 final 记失败，先让后面几项跑完。
        fresh();
        var names = [['minecraft:strong_strength'], ['minecraft:strong_regeneration'], ['apothic_attributes:strong_resistance'], ['apothic_attributes:strong_absorption']];
        for (var i = 0; i < names.length; i++) charmSlots().getStacks().setStackInSlot(i, charm(names[i][0], false, true));
        var fifth = charm('apothic_attributes:strong_haste', false, true), fifthOk = true, fifthErr = '';
        try { charmSlots().getStacks().setStackInSlot(4, fifth); } catch (err) { fifthOk = false; fifthErr = String(err); }
        notes['第5个护符'] = {可放: fifthOk, 错误: fifthErr, 槽数: Number(charmSlots().getStacks().getSlots())};
        checks['第5个战斗护符放不进 charm 栏'] = fifthOk === false;
      } else if (phase === 'capchk') {
        var p = LD38.p;
        var on = [has(MobEffects.DAMAGE_BOOST), has(MobEffects.REGENERATION), has(MobEffects.DAMAGE_RESISTANCE), has(MobEffects.ABSORPTION), has(MobEffects.DIG_SPEED)];
        notes['四个战斗护符'] = on;
        checks['4 个战斗护符都生效'] = on[0] && on[1] && on[2] && on[3];
        checks['生效护符不超过 4 个'] = !on[4];
        checks['charm 栏仍为 4 格'] = Number(charmSlots().getStacks().getSlots()) === 4;
      } else if (phase === 'craft') {
        var CraftingInput = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput');
        var RecipeType = Java.loadClass('net.minecraft.world.item.crafting.RecipeType');
        var ArrayList = Java.loadClass('java.util.ArrayList');
        var blaze = new Stack(Reg.ITEM.get(RL.parse('minecraft:blaze_powder')));
        blaze.setCount(1);
        var inputFor = function (potionId) {
          var list = new ArrayList();
          for (var i = 0; i < 3; i++) list.add(blaze.copy());
          var pot = new Stack(Reg.ITEM.get(RL.parse('minecraft:potion')));
          pot.set(Components.POTION_CONTENTS, new PC(potionHolder(potionId)));
          list.add(pot.copy()); list.add(pot.copy()); list.add(pot.copy());
          for (var j = 0; j < 3; j++) list.add(blaze.copy());
          return CraftingInput.of(3, 3, list);
        }
        var normal = inputFor('minecraft:strong_strength');
        var black = inputFor('apothic_attributes:strong_knowledge');
        var rn = server.recipeManager.getRecipeFor(RecipeType.CRAFTING, normal, world);
        var rb = server.recipeManager.getRecipeFor(RecipeType.CRAFTING, black, world);
        checks['普通药水护符配方仍在'] = rn.isPresent();
        checks['飞行/知识药水做不出护符'] = rb.isEmpty();
        if (rn.isPresent()) {
          var out = rn.get().value().assemble(normal, server.registryAccess());
          var outPotion = out.get(Components.POTION_CONTENTS);
          notes['普通护符产物'] = {id: String(out.id), potion: outPotion && outPotion.potion().isPresent() ? String(outPotion.potion().get().unwrapKey().get().location()) : '?'};
          checks['普通配方能做出护符且药水正确'] = String(out.id) === 'apotheosis:potion_charm';
        }
        var bad = ['apothic_attributes:flying', 'apothic_attributes:long_flying', 'apothic_attributes:extra_long_flying', 'apothic_attributes:knowledge', 'apothic_attributes:long_knowledge', 'apothic_attributes:strong_knowledge'];
        var invalid = bad.every(function (id) { return CharmItem.isValidPotion(potionHolder(id)) === false; });
        var valid = CharmItem.isValidPotion(potionHolder('minecraft:strong_strength')) === true;
        notes['黑名单校验'] = {六个都拒: invalid, 普通仍收: valid};
        checks['黑名单 6 个药水都被 isPotionValid 拒'] = invalid;
        checks['普通药水仍被 isPotionValid 收'] = valid;
        var infusion = server.recipeManager.byKey(RL.parse('apotheosis:infusion/potion_charm'));
        checks['注魔配方仍在'] = infusion.isPresent();
      } else if (phase === 'final') {
        // 卡的 ★2 要求旧飞行/知识护符也失效；数据只能挡新做的，旧的要单独写清。
        var g = LD38.gap;
        checks['旧飞行护符失效'] = !!g && !g.飞行效果 && Number(g.飞行属性) <= 0 && g.可飞 !== true;
        checks['旧知识护符失效且经验获取不加成'] = !!g && !g.知识效果 && Number(g.经验获取) === 1;
        var left = LDTest.cleanup(server);
        if (left.length) notes['夹具清理'] = left;
      }
    } catch (err) {
      LD38.error = String(err); notes['异常'] = String(err); console.error('[F38] ' + err);
    } finally {
      output();
    }
    return 1;
  }))));
