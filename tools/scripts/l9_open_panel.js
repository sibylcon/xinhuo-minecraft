// L9 临时脚本：用客户端内部调用打开 Apothic Attributes 属性面板，便于外部截图。
// 不依赖系统级键鼠注入（本次验收里键盘事件在窗口失焦后不稳定）。
var l9Phase = 0, l9T = 0, l9OpenT = -1, l9ClickT = -1, l9ScrollT = -1;
var l9Btn = null;

function btnLabel(child) {
  try { if (child.getMessage != null) return String(child.getMessage().getString()); } catch (e) {}
  return '';
}

ClientEvents.tick(event => {
  var client = event.client;
  if (client.player == null) return;
  l9T++;
  if (l9Phase === 0) {
    l9Phase = 1;
    l9OpenT = l9T + 40;
    console.info('[L9] 计划打开背包：' + l9OpenT);
    return;
  }
  if (l9OpenT > 0 && l9T >= l9OpenT) {
    l9OpenT = -1;
    try {
      var InventoryScreen = Java.loadClass('net.minecraft.client.gui.screens.inventory.InventoryScreen');
      client.setScreen(new InventoryScreen(client.player));
      console.info('[L9] 背包已打开');
      l9ClickT = l9T + 20;
    } catch (e) { console.error('[L9] 打开背包失败 ' + e); }
    return;
  }
  if (l9ClickT > 0 && l9T >= l9ClickT) {
    l9ClickT = -1;
    try {
      var screen = client.screen;
      var rows = screen.children();
      console.info('[L9] 界面=' + screen + ' 子控件=' + rows.size());
      rows.forEach(child => {
        var label = btnLabel(child);
        var x = -1, y = -1, w = -1, h = -1;
        try { x = child.getX(); y = child.getY(); w = child.getWidth(); h = child.getHeight(); } catch (e) {}
        console.info('[L9] 控件 ' + child + ' @' + x + ',' + y + ' ' + w + 'x' + h + ' [' + label + ']');
        if (l9Btn == null && label !== '' && (label.indexOf('属性') >= 0 || label.toLowerCase().indexOf('attribute') >= 0)) l9Btn = child;
      });
      if (l9Btn != null) {
        console.info('[L9] 点击属性按钮 @' + l9Btn.getX() + ',' + l9Btn.getY());
        l9Btn.mouseClicked(l9Btn.getX() + l9Btn.getWidth() / 2, l9Btn.getY() + l9Btn.getHeight() / 2, 0);
        l9ScrollT = l9T + 40;
      } else {
        console.error('[L9] 未找到属性按钮');
      }
    } catch (e) { console.error('[L9] 点击失败 ' + e); }
    return;
  }
  if (l9ScrollT > 0 && l9T >= l9ScrollT) {
    l9ScrollT = -1;
    try {
      var screen = client.screen;
      // 属性面板在背包左侧：leftPos = guiLeft-131；滚动条 x=leftPos+111..123，y=topPos+15..170
      var guiLeft = Math.floor((client.getWindow().getGuiScaledWidth() - 176) / 2);
      var guiTop = Math.floor((client.getWindow().getGuiScaledHeight() - 166) / 2);
      var sx = guiLeft - 131 + 117;
      var sy = guiTop + 15 + 150;
      console.info('[L9] 点滚动条 ' + sx + ',' + sy);
      screen.mouseClicked(sx, sy, 0);
    } catch (e) { console.error('[L9] 滚动失败 ' + e); }
  }
});
