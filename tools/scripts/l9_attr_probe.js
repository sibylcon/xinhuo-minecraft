// L9 临时属性普查探针；仅安装于隔离客户端（tools/client-test），不进 pack。
// 进世界 60 tick 后遍历已注册属性：命名空间、描述键、合并语言显示名、zh_cn/en_us 是否有键、RangedAttribute 上下限、玩家当前值。
// 写盘后 100 tick 自动打开背包界面，便于外部截属性面板图。
var l9Ticks = 0, l9Done = false, l9InWorld = 0, l9OpenAt = -1, l9DumpAt = -1, l9Dumped = false;

ClientEvents.tick(event => {
  var client = event.client;
  if (client.player == null) {
    l9Ticks++;
    if (l9Ticks % 400 === 1) console.info('[L9] 等待进入世界 ticks=' + l9Ticks);
    return;
  }
  l9Ticks++;
  if (l9DumpAt > 0 && l9Ticks >= l9DumpAt && !l9Dumped) {
    l9Dumped = true;
    try {
      var screen = client.screen;
      var rows = [];
      screen.children().forEach(child => {
        var msg = '';
        try { msg = child.getMessage == null ? '' : String(child.getMessage().getString()); } catch (e) {}
        var w = -1, h = -1, x = -1, y = -1;
        try { x = child.getX(); y = child.getY(); w = child.getWidth(); h = child.getHeight(); } catch (e) {}
        rows.push({ cls: String(child.getClass().getName()), x: x, y: y, w: w, h: h, msg: msg });
      });
      JsonIO.write('kubejs/exported/l9-screen.json', { screen: String(screen.getClass().getName()), width: client.getWindow().getGuiScaledWidth(), height: client.getWindow().getGuiScaledHeight(), children: rows });
      console.info('[L9] 界面控件 ' + rows.length);
      rows.forEach(r => console.info('[L9] 控件 ' + r.cls + ' @' + r.x + ',' + r.y + ' ' + r.w + 'x' + r.h + ' ' + r.msg));
    } catch (e) { console.error('[L9] 界面探针 ' + e); }
  }
  if (l9OpenAt > 0 && l9Ticks >= l9OpenAt) {
    l9OpenAt = -1;
    try {
      var InventoryScreen = Java.loadClass('net.minecraft.client.gui.screens.inventory.InventoryScreen');
      client.setScreen(new InventoryScreen(client.player));
      console.info('[L9] 已打开背包界面 mode=' + client.gameMode.getPlayerMode());
      l9DumpAt = l9Ticks + 20;
    } catch (e) { console.error('[L9] 打开背包失败 ' + e); }
  }
  if (l9Done) return;
  if (++l9InWorld < 60) return;
  try {
    var Language = Java.loadClass('net.minecraft.locale.Language');
    var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var JsonParser = Java.loadClass('com.google.gson.JsonParser');
    var manager = client.getResourceManager();

    var langCache = {};
    var loadLang = function (ns, code) {
      var cacheKey = ns + '/' + code;
      if (langCache[cacheKey]) return langCache[cacheKey];
      var out = {};
      try {
        var stack = manager.getResourceStack(ResourceLocation.parse(ns + ':lang/' + code + '.json'));
        stack.forEach(res => {
          try {
            var reader = res.openAsReader();
            var obj = JsonParser.parseReader(reader).getAsJsonObject();
            var it = obj.entrySet().iterator();
            while (it.hasNext()) {
              var e = it.next();
              out[String(e.getKey())] = String(e.getValue().getAsString());
            }
            reader.close();
          } catch (err) {
            console.error('[L9] parse ' + cacheKey + ' ' + err);
          }
        });
      } catch (err2) {
        console.error('[L9] stack ' + cacheKey + ' ' + err2);
      }
      langCache[cacheKey] = out;
      return out;
    };

    var rows = [];
    BuiltInRegistries.ATTRIBUTE.holders().forEach(holder => {
      var attr = holder.value();
      var loc = null;
      try { loc = holder.key().location(); } catch (e) { loc = holder.unwrapKey().get().location(); }
      var ns = String(loc.getNamespace());
      var id = String(attr.getDescriptionId());
      var merged = String(Language.getInstance().getOrDefault(id));
      var zh = loadLang(ns, 'zh_cn');
      var en = loadLang(ns, 'en_us');
      var isRanged = false, min = null, max = null;
      try { min = attr.getMinValue(); max = attr.getMaxValue(); isRanged = true; } catch (e) { isRanged = false; }
      var inst = client.player.getAttribute(holder);
      rows.push({
        key: String(loc), ns: ns, id: id, name: merged,
        zh: zh[id] || '', en: en[id] || '',
        isRawKey: merged === id, hasZh: Object.prototype.hasOwnProperty.call(zh, id),
        ranged: isRanged, min: min, max: max,
        value: inst == null ? null : inst.getValue(),
        base: inst == null ? null : inst.getBaseValue()
      });
    });

    var missing = rows.filter(r => !r.hasZh);
    JsonIO.write('kubejs/exported/l9-attributes.json', {
      language: String(client.options.languageCode),
      player: String(client.player.getName().getString()),
      ticks: l9Ticks,
      total: rows.length,
      missingZh: missing.length,
      rawKey: rows.filter(r => r.isRawKey).length,
      rows: rows,
      scope: 'real graphical client (isolated test client, offline identity, L8Probe temp world); registry BuiltInRegistries.ATTRIBUTE read at runtime; zh_cn/en_us read from full resource stack per namespace'
    });
    console.info('[L9] attributes=' + rows.length + ' missingZh=' + missing.length + ' rawKey=' + rows.filter(r => r.isRawKey).length);
    missing.forEach(r => console.info('[L9] 缺 zh_cn ' + r.id + ' [' + r.key + '] 当前显示=' + r.name));
    l9Done = true;
    l9OpenAt = -1;
    try {
      client.player.connection.sendCommand('gamemode survival');
      console.info('[L9] 已请求切换生存模式');
    } catch (e) { console.error('[L9] 切模式失败 ' + e); }
  } catch (error) {
    console.error('[L9] ' + error);
    l9Done = true;
  }
});
