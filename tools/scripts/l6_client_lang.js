// L6 temporary client probe; install only in tools/client-test.
var l6Ticks = 0, l6Done = false;
ClientEvents.tick(event => {
  if (l6Done || ++l6Ticks < 160) return;
  try {
    var Language = Java.loadClass('net.minecraft.locale.Language');
    var Pattern = Java.loadClass('java.util.regex.Pattern');
    var formatPattern = Pattern.compile('%(\\d+\\$)?[\\d.]*[df]');
    var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var manifest = JsonIO.read('kubejs/l6-probe-manifest.json');
    var manager = event.client.getResourceManager();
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
      var rawExpected = String(item.expected);
      var normalizedExpected = String(formatPattern.matcher(rawExpected).replaceAll('%$1s'));
      var row = {key: String(item.key), rawExpected: rawExpected, normalizedExpected: normalizedExpected, actual: actual,
        passed: actual === normalizedExpected, kind: String(item.kind), sourcePackId: sources};
      checks.push(row);
      if (!row.passed) failed.push(row.key);
    });
    JsonIO.write('kubejs/exported/l6-client-lang.json', {
      seed: manifest.seed, files: manifest.files, samples: manifest.samples,
      checks: checks, failed: failed, language: String(event.client.options.languageCode),
      scope: 'real graphical client in temporary singleplayer world; exact translations and resource stack IDs; no layout/multiplayer claim'
    });
    console.info('[L6] checks=' + checks.length + ' failed=' + failed.length);
    l6Done = true;
  } catch (error) {
    console.error('[L6] ' + error);
    l6Done = true;
  }
});
