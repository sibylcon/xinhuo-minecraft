// PHASES: run
// W3b：原生玩家读取真实首领录，逐格核对问号、建议等级和击败后的解锁。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var Stats = Java.loadClass('net.minecraft.stats.Stats');
    var Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var item = (g, x, y) => g.getSlot(x, y).getItem();
    var open = function () {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, 'bosses');
      if (!p.containerMenu.data) throw Error('没有生成真实首领录 CustomChestMenu');
      return p.containerMenu.data;
    };
    var row = function (g, i) {
      var stack = item(g, 1 + i % 7, 1 + Math.floor(i / 7));
      var title = stack.getHoverName(), color = title.getStyle().getColor();
      var lines = [], value = stack.get(Components.LORE);
      if (value) {
        var it = value.lines().iterator();
        while (it.hasNext()) lines.push(String(it.next().getString()));
      }
      return {id: String(stack.id), name: String(title.getString()), color: color === null ? null : Number(color.getValue()), lore: lines};
    };
    try {
      var menu = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
      var level = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_level.json')));
      var expected = {};
      level.bosses.forEach(function (boss) {
        var stage = Number(boss.stage), minimum = level.stages[stage];
        if (minimum !== null && minimum !== undefined && isFinite(Number(minimum))) expected[String(boss.id)] = Number(minimum);
      });
      checks['配置27只首领都有有效建议等级且菜单完整收录'] = level.bosses.length === 27 && Object.keys(expected).length === 27 &&
        menu.bosses.length === 27 && level.bosses.every(boss => menu.bosses.indexOf(String(boss.id)) >= 0) &&
        menu.bosses.every(id => expected[String(id)] !== undefined);

      p = LDTest.player(server, 'LDW3b');
      var g = open();
      var unseen = menu.bosses.map(function (id, i) {
        var value = row(g, i);
        value.boss = String(id); value.expectedLevel = expected[String(id)];
        return value;
      });
      checks['未击败27只全部隐藏名字且保持灰色骷髅'] = unseen.length === 27 && unseen.every(value =>
        value.id === 'minecraft:skeleton_skull' && value.name === '？？？' && value.color === 0xAAAAAA);
      checks['未击败27只建议等级逐格与配置一致且说明解锁名字'] = unseen.every(value =>
        value.expectedLevel !== undefined && value.lore.length === 2 && value.lore[0] === '建议 Lv' + value.expectedLevel + ' 起' && value.lore[1] === '打过一次就显示名字');
      notes['未击败首领'] = unseen;

      var first = String(menu.bosses[0]);
      p.getStats().add(Stats.ENTITY_KILLED.get(Registries.ENTITY_TYPE.get(RL.parse(first))), 3);
      g = open();
      var killed = row(g, 0), untouched = row(g, 1);
      var translatedName = String(Text.translate('entity.' + first.replace(':', '.')).getString());
      checks['击败后显示绿色原名与准确次数'] = killed.id === 'minecraft:wither_skeleton_skull' &&
        killed.name === translatedName && killed.name !== '？？？' && killed.color === 0x55FF55 &&
        killed.lore.length === 1 && killed.lore[0] === '击败 3 次';
      checks['击败一只不解锁其他首领'] = untouched.id === 'minecraft:skeleton_skull' && untouched.name === '？？？' &&
        untouched.color === 0xAAAAAA && untouched.lore.length === 2 && untouched.lore[0] === '建议 Lv' + expected[String(menu.bosses[1])] + ' 起' && untouched.lore[1] === '打过一次就显示名字';
      notes['已击败首领'] = killed; notes['相邻未击败首领'] = untouched;
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      if (p) {
        try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); }
        catch (err) { notes['关屏清理'] = String(err); }
      }
      var left = LDTest.cleanup(server);
      if (left.length) notes['夹具清理'] = left;
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
