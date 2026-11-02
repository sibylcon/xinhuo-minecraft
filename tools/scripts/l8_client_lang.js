// L8 临时客户端资源探针；仅安装于隔离客户端。
// 触发条件：玩家真正进入世界后再等 60 tick，避免载入屏期间资源未就绪。
var l8Ticks = 0, l8Done = false, l8InWorld = 0;
ClientEvents.tick(event => {
  if (l8Done) return;
  l8Ticks++;
  var client = event.client;
  if (client.player == null) {
    if (l8Ticks % 400 === 1) console.info('[L8] 等待进入世界 ticks=' + l8Ticks);
    return;
  }
  if (++l8InWorld < 60) return;
  try {
    var Language = Java.loadClass('net.minecraft.locale.Language');
    var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var manifest = null;
    ['l8-probe-manifest.json', 'kubejs/l8-probe-manifest.json'].forEach(path => {
      if (manifest) return;
      try { manifest = JsonIO.read(path); console.info('[L8] 清单路径 ' + path); } catch (e) {}
    });
    if (!manifest) throw new Error('找不到 l8-probe-manifest.json');
    var manager = client.getResourceManager();
    var resourceCache = {};
    var resourcesFor = ns => {
      if (resourceCache[ns]) return resourceCache[ns];
      var result = [];
      var stack = manager.getResourceStack(ResourceLocation.parse(ns + ':lang/zh_cn.json'));
      stack.forEach(resource => result.push(String(resource.sourcePackId())));
      resourceCache[ns] = result;
      return result;
    };
    var checks = [], failed = [];
    manifest.checks.forEach(item => {
      var actual = String(Language.getInstance().getOrDefault(item.key));
      var namespaces = [];
      if (item.namespace) namespaces.push(String(item.namespace));
      else item.origins.forEach(origin => {
        var ns = String(origin.entry).split('/')[1];
        if (namespaces.indexOf(ns) < 0) namespaces.push(ns);
      });
      var sources = {};
      namespaces.forEach(ns => sources[ns] = resourcesFor(ns));
      var row = {key: String(item.key), expected: String(item.expected), actual: actual,
        passed: actual === String(item.expected), kind: String(item.kind), sourcePackId: sources};
      checks.push(row);
      if (!row.passed) failed.push(row.key);
    });
    JsonIO.write('kubejs/exported/l8-client-lang.json', {
      seed: manifest.seed, files: manifest.files, samples: manifest.samples,
      checks: checks, failed: failed, language: String(client.options.languageCode),
      player: String(client.player.getName().getString()), ticks: l8Ticks,
      scope: 'real graphical client in temporary singleplayer world (copied trial world, offline identity); exact translations and resource stack IDs; no layout/multiplayer claim'
    });
    console.info('[L8] checks=' + checks.length + ' failed=' + failed.length);
    l8Done = true;
  } catch (error) {
    console.error('[L8] ' + error);
    l8Done = true;
  }
});
