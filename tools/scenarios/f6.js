// PHASES: run
// F6：物品名必须下发 translatable 组件（让客户端翻译），门入口必须带真实 gateway，语言表要有联动译名。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    var CSer = Java.loadClass('net.minecraft.network.chat.Component$Serializer');
    var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var BIR = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var write = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); };
    var open = function(p, page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成真实 CustomChestMenu');
      return p.containerMenu.data;
    };
    var item = (g, x, y) => g.getSlot(x, y).getItem();
    // 读 lore 的 JSON 原文：物品名若是 translatable，这里会出现 translate 键而不是英文。
    var loreJson = function(g, x, y) {
      var v = item(g, x, y).get(Components.LORE), a = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) a.push(String(CSer.toJson(it.next(), server.registryAccess()))); }
      return a.join('\n');
    };
    var hasComponent = function(stack, id) {
      var it = stack.getComponents().keySet().iterator();
      while (it.hasNext()) { var t = it.next(); if (String(BIR.DATA_COMPONENT_TYPE.getKey(t)) === id) return true; }
      return false;
    };
    try {
      write();
      var p = LDTest.player(server, 'LDF6');
      p.setItemSlot(ES.CHEST, Item.of('minecraft:iron_chestplate'));
      var g = open(p, 'profile');
      var chest = loreJson(g, 2, 3);
      checks['淬炼材料名是翻译组件'] = chest.indexOf('translate') >= 0 && chest.indexOf('mysterious_scrap_metal') >= 0;
      checks['淬炼材料名不再写死英文'] = chest.indexOf('Mysterious Scrap Metal') < 0;
      notes['胸甲lore'] = chest;
      p.doCloseContainer();

      g = open(p, 'bosses');
      var nav = item(g, 7, 5);
      checks['讨伐门入口是门珍珠'] = String(nav.id) === 'gateways:gate_pearl';
      checks['讨伐门入口带真实门数据'] = hasComponent(nav, 'gateways:gateway');
      notes['讨伐门入口组件'] = String(nav.getComponents());
      p.doCloseContainer();

      g = open(p, 'gates');
      var keys = loreJson(g, 1, 1);
      checks['门钥匙是翻译组件'] = keys.indexOf('translate') >= 0 && keys.indexOf('rotten_flesh') >= 0;
      checks['门钥匙没有写死英文'] = keys.indexOf('Rotten Flesh') < 0 && keys.indexOf('Ender Pearl') < 0;
      notes['门钥匙lore'] = keys;
      p.doCloseContainer();

      var lang = JSON.parse(String(JsonIO.readString('kubejs/assets/liandong/lang/zh_cn.json')));
      checks['语言表有联动模组名'] = lang['modmenu.nameTranslation.liandong'] === '联动';
      notes['门数'] = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json'))).gates.length;
    } catch (err) { error = String(err && err.stack ? err.stack : err); }
    write();
  }))));
