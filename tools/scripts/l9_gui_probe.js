// L9 临时界面探针；仅安装于隔离客户端。每 20 tick 检查一次当前界面，对每个界面实例只记录一次。
// 用途：列出界面里所有按钮的界面内坐标与文字，便于外部注入点击时算准位置。
var l9GuiSeen = {};

ClientEvents.tick(event => {
  var client = event.client;
  var screen = client.screen;
  if (screen == null) return;
  var id = String(screen.getClass ? screen.getClass().getName() : screen);
  if (l9GuiSeen[id]) return;
  l9GuiSeen[id] = true;
  try {
    var rows = [];
    screen.children().forEach(child => {
      var msg = '';
      try { msg = child.getMessage == null ? '' : String(child.getMessage().getString()); } catch (e) {}
      var w = -1, h = -1, x = -1, y = -1;
      try { x = child.getX(); y = child.getY(); w = child.getWidth(); h = child.getHeight(); } catch (e) {}
      rows.push({ cls: String(child.getClass().getName()), x: x, y: y, w: w, h: h, msg: msg });
    });
    JsonIO.write('kubejs/exported/l9-screen-' + id.replace(/[^A-Za-z0-9_]/g, '_') + '.json', {
      screen: id, width: client.getWindow().getGuiScaledWidth(), height: client.getWindow().getGuiScaledHeight(), children: rows
    });
    console.info('[L9] 界面 ' + id + ' 子控件 ' + rows.length);
    rows.forEach(r => console.info('[L9] 控件 ' + r.cls + ' @' + r.x + ',' + r.y + ' ' + r.w + 'x' + r.h + ' ' + r.msg));
  } catch (error) {
    console.error('[L9] 界面探针 ' + error);
  }
});
