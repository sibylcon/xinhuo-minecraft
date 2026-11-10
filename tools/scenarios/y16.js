// PHASES: run
// Y16：通过真实菜单点击核对反馈范围与异常分流。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p;
    var original = LDShop.transact;
    var C = Java.loadClass('net.minecraft.core.component.DataComponents');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    function open(page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
    }
    function item(x,y) { return p.containerMenu.data.getSlot(x,y).getItem(); }
    function lore(stack) {
      var rows = [], value = stack.get(C.LORE);
      if (value) { var it = value.lines().iterator(); while(it.hasNext()) rows.push(String(it.next().getString())); }
      return rows;
    }
    function click(x,y) { p.containerMenu.clicked(y*9+x,0,Click.PICKUP,p); }
    function status() {
      var stack = item(4,5), rows = lore(stack);
      // 商店状态格首行始终是行情，操作回执从第二行开始。
      if (String(stack.getHoverName().getString()) === '卖得越多越便宜，每天回升一半') rows = rows.slice(1);
      var text = rows.join(''); notes['最近读取结果'] = text; return text;
    }
    try {
      p = LDTest.online(server);
      open('shop_sell');
      LDShop.transact = function () { throw Error('还差 30 铜'); };
      click(1,1);
      checks['同页失败原文保留'] = status() === '还差 30 铜';
      click(0,5);
      checks['切页清除结果'] = String(item(4,5).id) !== 'minecraft:paper';
      open('shop_sell');
      LDShop.transact = function () { throw new TypeError('java.nio.file.NoSuchFileException: /playerdata/test.dat'); };
      click(1,1);
      checks['运行时异常换通用句'] = status() === '这次操作没完成，请稍后再试';
      LDShop.transact = function () {
        Java.loadClass('java.lang.Integer').parseInt('Y16异常夹具');
      };
      click(1,1);
      checks['真实Java异常换通用句'] = status() === '这次操作没完成，请稍后再试';
      LDShop.transact = function () { return '这次操作完成'; };
      click(1,1);
      checks['同页成功保留'] = status() === '这次操作完成';
      open('claim');
      click(3,2);
      checks['认领反馈与当前总数一致'] = status() === '现在一共认领 ' + String(item(4,1).getHoverName().getString()).replace('已认领 ','').replace(' 块','') + ' 块';
      click(5,2);
      checks['放弃反馈与当前总数一致'] = status() === '现在一共认领 ' + String(item(4,1).getHoverName().getString()).replace('已认领 ','').replace(' 块','') + ' 块';
      open('bosses');
      checks['未打首领保留问号等级并显示建议、地点与解锁说明'] = String(item(1,1).getHoverName().getString()) === '？？？' && lore(item(1,1)).length === 3 && lore(item(1,1))[0].indexOf('建议 Lv') === 0 && lore(item(1,1))[1] === '地点：末地中央岛' && lore(item(1,1))[2] === '打过一次就显示名字';
      checks['场景执行完成'] = true;
    } catch(err) { error = String(err); }
    finally {
      LDShop.transact = original;
      if(p) { try { if(p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); } catch(err) { notes['关屏'] = String(err); } }
      notes['清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
    return 1;
  }))));
