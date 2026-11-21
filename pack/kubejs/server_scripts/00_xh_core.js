// 薪火 · 统一可扩展内核底座（00_xh_core.js）
// 字母序最先加载，为全部现有模块与未来持续扩展的新玩法提供：
// 1. 事件总线（events）：解耦系统联动（交易/晋升/淬火/试炼/偏好变更/HUD 失效）
// 2. 玩家偏好注册表（prefs）：统一读写 persistentData、默认值与变更广播
// 3. 可扩展 HUD 追踪源注册表（hudTrackers）：新玩法一行注册即可按优先级接管侧边栏追踪行
// 4. 可扩展菜单页注册表（pages）：插件式注册 6x9 页面与路由别名，摆脱巨石单文件
// 5. 统一货币/排版/进度条/时长格式化工具（text）
// 6. K3 权限隔离命令执行器（cmd）：严格区分玩家自身权限与锁死本人的白名单开窗命令
// 7. 扩展域注册表（modules）：供未来新增大玩法注册生命周期、版本号与健康检查

var XHCore = (function () {
  var listeners = {};
  var prefDefs = {};
  var hudTrackers = [];
  var pageDefs = {};
  var pageAliases = {};
  var moduleDefs = {};

  var ELEVATED_PREFIXES = [
    'open crafting ',
    'open stonecutter ',
    'open anvil ',
    'open smithing ',
    'open-patchouli-book ',
    'guideme open '
  ];

  // -------------------- 1. 轻量化同步事件总线 --------------------
  function on(topic, handler, tag) {
    if (!topic || typeof handler !== 'function') return function () {};
    var key = String(topic);
    if (!listeners[key]) listeners[key] = [];
    var entry = { fn: handler, tag: tag ? String(tag) : '' };
    listeners[key].push(entry);
    return function () {
      var list = listeners[key];
      if (!list) return;
      var idx = list.indexOf(entry);
      if (idx >= 0) list.splice(idx, 1);
    };
  }

  function once(topic, handler, tag) {
    var off = null;
    off = on(topic, function (payload) {
      if (off) off();
      handler(payload);
    }, tag);
    return off;
  }

  function emit(topic, payload) {
    var list = listeners[String(topic)];
    if (!list || !list.length) return 0;
    var snapshot = list.slice();
    var called = 0;
    for (var i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i].fn(payload);
        called++;
      } catch (err) {
        console.error('[薪火核心] 事件监听器异常 (' + topic + (snapshot[i].tag ? ':' + snapshot[i].tag : '') + '): ' + String(err));
      }
    }
    return called;
  }

  // -------------------- 2. 玩家偏好注册与读写 --------------------
  function definePref(key, meta) {
    var k = String(key);
    prefDefs[k] = {
      key: k,
      type: (meta && meta.type) || 'bool',
      defaultValue: meta && meta.defaultValue !== undefined ? meta.defaultValue : true,
      label: (meta && meta.label) || k,
      desc: (meta && meta.desc) || ''
    };
  }

  // 预注册全服基础偏好（未来新系统可随时调 XHCore.prefs.define 追加）
  definePref('xh_hud_enabled', {
    type: 'bool', defaultValue: true,
    label: '右侧薪火 HUD', desc: '在屏幕右侧显示阶位、等级、资产与当前目标'
  });
  definePref('xh_sfx_skill', {
    type: 'bool', defaultValue: true,
    label: '技能升级提示音', desc: '十六系技能升级时播放清脆提示音'
  });
  definePref('xh_mute_broadcast', {
    type: 'bool', defaultValue: false,
    label: '静音全服喜报', desc: '屏蔽他人的晋升、首杀与高阶淬火全服播报'
  });
  definePref('xh_confirm_threshold', {
    type: 'int', defaultValue: 100,
    label: '消费二次确认阈值', desc: '单笔花销达到该铜数时，按钮需点击两次确认'
  });

  function getBoolPref(p, key, fallback) {
    var def = prefDefs[key];
    var defVal = fallback !== undefined ? !!fallback : (def ? !!def.defaultValue : true);
    if (!p || !p.persistentData) return defVal;
    var pd = p.persistentData;
    if (!pd.contains(key)) return defVal;
    return pd.getByte(key) !== 0;
  }

  function setBoolPref(p, key, val) {
    if (!p || !p.persistentData) return;
    var b = !!val;
    p.persistentData.putByte(key, b ? 1 : 0);
    emit('player.settings_changed', { player: p, key: key, value: b });
  }

  function getIntPref(p, key, fallback) {
    var def = prefDefs[key];
    var defVal = fallback !== undefined ? Number(fallback) : (def ? Number(def.defaultValue) : 0);
    if (!p || !p.persistentData) return defVal;
    var pd = p.persistentData;
    if (!pd.contains(key)) return defVal;
    return Number(pd.getInt(key));
  }

  function setIntPref(p, key, val) {
    if (!p || !p.persistentData) return;
    var n = Math.floor(Number(val) || 0);
    p.persistentData.putInt(key, n);
    emit('player.settings_changed', { player: p, key: key, value: n });
  }

  function allPrefs(p) {
    var out = {};
    Object.keys(prefDefs).forEach(function (k) {
      var d = prefDefs[k];
      out[k] = d.type === 'int' ? getIntPref(p, k) : getBoolPref(p, k);
    });
    return out;
  }

  // -------------------- 3. 可扩展 HUD 追踪目标注册表 --------------------
  // priority 数值越小优先级越高（例如 10=试炼、20=研究、30=可晋升、40=每日委托、50=首领悬赏）
  // 未来新系统（世界事件、节日、新副本等）可注册任意 priority，自动接管侧边栏追踪行。
  function registerHudTracker(id, priority, resolver) {
    if (!id || typeof resolver !== 'function') return;
    var key = String(id);
    var prio = Number(priority);
    if (isNaN(prio)) prio = 50;
    for (var i = 0; i < hudTrackers.length; i++) {
      if (hudTrackers[i].id === key) {
        hudTrackers[i].priority = prio;
        hudTrackers[i].resolver = resolver;
        hudTrackers.sort(function (a, b) { return a.priority - b.priority; });
        return;
      }
    }
    hudTrackers.push({ id: key, priority: prio, resolver: resolver });
    hudTrackers.sort(function (a, b) { return a.priority - b.priority; });
  }

  function resolveHudGoal(p) {
    for (var i = 0; i < hudTrackers.length; i++) {
      try {
        var line = hudTrackers[i].resolver(p);
        if (line && String(line).length > 0) return String(line);
      } catch (err) {
        // 单个追踪源异常绝不拖垮侧边栏渲染
      }
    }
    return '§7▶ 探索原野与薪火录';
  }

  // -------------------- 4. 可扩展菜单页与路由别名注册表 --------------------
  function registerPage(pageId, def) {
    if (!pageId || !def || typeof def.render !== 'function') {
      throw Error('注册页面需要有效的 pageId 与 render 函数');
    }
    pageDefs[String(pageId)] = def;
  }

  function aliasPage(oldId, targetId, defaultParams) {
    if (!oldId || !targetId) return;
    pageAliases[String(oldId)] = { page: String(targetId), params: defaultParams || null };
  }

  function resolvePageRoute(rawId, rawParams) {
    var id = String(rawId || 'main');
    var params = rawParams || null;
    var guard = 0;
    while (pageAliases[id] && guard < 6) {
      var mapped = pageAliases[id];
      id = mapped.page;
      if (!params && mapped.params) params = mapped.params;
      guard++;
    }
    return { page: id, params: params, def: pageDefs[id] || null };
  }

  function listPages() {
    return Object.keys(pageDefs);
  }

  // -------------------- 5. 统一货币 / 排版 / 进度条 / 时长工具 --------------------
  // 10 铜 = 1 铁（本服玩家心智：100 铜 = 1 金，10 铜 = 1 铁）
  // 规则：>=100 铜优先用「X 金 Y 铜」呈现简洁易读，>=10000 铜可扩展翡翠/钻表达；
  // 严格对照 23a §3.4 / §7.2 规范（例如 185 铜 → "1 金 85 铜"，80 铜 → "80 铜"，200 铜 → "2 金"）。
  function formatCoins(copper) {
    var raw = Math.floor(Number(copper) || 0);
    var neg = raw < 0;
    var v = Math.abs(raw);
    if (v === 0) return '0 铜';
    var parts = [];
    if (v >= 100000) {
      var netherite = Math.floor(v / 100000);
      parts.push(netherite + ' 下界币');
      v -= netherite * 100000;
    }
    if (v >= 10000) {
      var diamond = Math.floor(v / 10000);
      parts.push(diamond + ' 钻');
      v -= diamond * 10000;
    }
    if (v >= 100) {
      var gold = Math.floor(v / 100);
      parts.push(gold + ' 金');
      v -= gold * 100;
    }
    if (v > 0 || parts.length === 0) {
      parts.push(v + ' 铜');
    }
    return (neg ? '-' : '') + parts.join(' ');
  }

  function stripColor(str) {
    return String(str || '').replace(/§[0-9a-fk-orA-FK-OR]/g, '');
  }

  // 中文/全角字符按 1 计，ASCII 半角字符按 0.5 计，与 23a §3.4「≤24 个中文字符」对齐
  function visualUnits(str) {
    var clean = stripColor(str);
    var units = 0;
    for (var i = 0; i < clean.length; i++) {
      var code = clean.charCodeAt(i);
      units += code > 0x7f ? 1.0 : 0.55;
    }
    return units;
  }

  function lastColorPrefix(str) {
    var matches = String(str || '').match(/§[0-9a-fk-orA-FK-OR]/g);
    if (!matches || !matches.length) return '';
    var prefix = '';
    for (var i = 0; i < matches.length; i++) {
      var tok = matches[i].toLowerCase();
      if (tok === '§r' || /^§[0-9a-f]$/.test(tok)) prefix = tok;
      else prefix += tok;
    }
    return prefix;
  }

  function wrapLore(text, maxChars) {
    var limit = Number(maxChars) > 0 ? Number(maxChars) : 24;
    var raw = String(text || '');
    if (!raw) return [];
    var paragraphs = raw.split('\n');
    var out = [];
    for (var pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      var line = paragraphs[pIdx];
      if (visualUnits(line) <= limit) {
        out.push(line);
        continue;
      }
      var cur = '';
      var curUnits = 0;
      var activeColor = '';
      var i = 0;
      while (i < line.length) {
        if (line.charAt(i) === '§' && i + 1 < line.length) {
          var code = line.slice(i, i + 2);
          cur += code;
          activeColor = lastColorPrefix(activeColor + code);
          i += 2;
          continue;
        }
        var ch = line.charAt(i);
        var w = ch.charCodeAt(0) > 0x7f ? 1.0 : 0.55;
        if (curUnits + w > limit && cur.length > 0) {
          out.push(cur);
          cur = activeColor + ch;
          curUnits = w;
        } else {
          cur += ch;
          curUnits += w;
        }
        i++;
      }
      if (cur.length > 0) out.push(cur);
    }
    return out;
  }

  function clampLore(lines, maxLines, maxChars) {
    var cap = Number(maxLines) > 0 ? Number(maxLines) : 6;
    var width = Number(maxChars) > 0 ? Number(maxChars) : 24;
    var expanded = [];
    for (var i = 0; i < (lines || []).length; i++) {
      var item = lines[i];
      if (item === null || item === undefined) continue;
      if (typeof item === 'string') {
        var wrapped = wrapLore(item, width);
        for (var j = 0; j < wrapped.length; j++) expanded.push(wrapped[j]);
      } else {
        expanded.push(item);
      }
    }
    if (expanded.length <= cap) return expanded;
    return expanded.slice(0, cap);
  }

  function progressBar(cur, max, len, fillColor, emptyColor) {
    var total = Number(len) > 0 ? Number(len) : 10;
    var m = Number(max) || 0;
    var c = Math.max(0, Number(cur) || 0);
    var filled = m > 0 ? Math.min(total, Math.floor((c * total) / m)) : total;
    var fc = fillColor || '§a';
    var ec = emptyColor || '§8';
    return fc + '▮'.repeat(filled) + ec + '▯'.repeat(total - filled);
  }

  function formatDurationSeconds(seconds) {
    var s = Math.max(0, Math.floor(Number(seconds) || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (h > 0) return h + ' 小时 ' + m + ' 分 ' + sec + ' 秒';
    if (m > 0) return m + ' 分 ' + sec + ' 秒';
    return sec + ' 秒';
  }

  // -------------------- 6. 安全命令权限隔离（严守 K3 红线） --------------------
  function playerName(p) {
    try {
      if (p && p.getGameProfile) return String(p.getGameProfile().getName());
      if (p && p.username) return String(p.username);
    } catch (err) {}
    return '';
  }

  // 玩家自身权限执行：用于 home/sethome/delhome/back/rtp/tpa/enderchest/trashcan/lcterminal/ftbchunks/ftbteams 等
  function runOwn(p, cmd) {
    if (!p || !p.server || !cmd) return false;
    var clean = String(cmd).replace(/^\/+/, '').trim();
    if (!clean) return false;
    try {
      p.server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), clean);
      return true;
    } catch (err) {
      console.error('[薪火核心] 玩家命令执行失败 (' + clean + '): ' + String(err));
      return false;
    }
  }

  // 受控白名单提权：仅允许面向玩家本人的只读开窗命令，严禁对任何交易/领地/传送/队伍提权
  function runElevated(p, cmd) {
    if (!p || !p.server || !cmd) return false;
    var clean = String(cmd).replace(/^\/+/, '').trim();
    var selfName = playerName(p);
    if (!selfName) return false;
    var allowed = false;
    for (var i = 0; i < ELEVATED_PREFIXES.length; i++) {
      var prefix = ELEVATED_PREFIXES[i];
      if (clean.indexOf(prefix) === 0) {
        var rest = clean.slice(prefix.length).trim();
        var firstToken = rest.split(/\s+/)[0];
        if (firstToken === selfName) {
          allowed = true;
          break;
        }
      }
    }
    if (!allowed) {
      console.error('[薪火核心] 拒绝非白名单提权命令：' + clean);
      return false;
    }
    try {
      p.server.runCommandSilent(clean);
      return true;
    } catch (err) {
      console.error('[薪火核心] 白名单开窗命令失败 (' + clean + '): ' + String(err));
      return false;
    }
  }

  // -------------------- 7. 扩展玩法模块登记 --------------------
  function registerModule(id, meta) {
    if (!id) return;
    moduleDefs[String(id)] = {
      id: String(id),
      name: (meta && meta.name) || String(id),
      version: (meta && meta.version) || '1.0',
      owner: (meta && meta.owner) || 'xinhuo'
    };
  }

  function listModules() {
    return Object.keys(moduleDefs).map(function (k) { return moduleDefs[k]; });
  }

  var api = {
    version: '2.0.0',
    events: { on: on, once: once, emit: emit },
    prefs: {
      define: definePref,
      getBool: getBoolPref,
      setBool: setBoolPref,
      getInt: getIntPref,
      setInt: setIntPref,
      all: allPrefs,
      defs: prefDefs
    },
    hudTrackers: {
      register: registerHudTracker,
      resolve: resolveHudGoal,
      list: function () { return hudTrackers.map(function (t) { return { id: t.id, priority: t.priority }; }); }
    },
    pages: {
      register: registerPage,
      alias: aliasPage,
      resolve: resolvePageRoute,
      list: listPages
    },
    text: {
      formatCoins: formatCoins,
      stripColor: stripColor,
      visualUnits: visualUnits,
      wrapLore: wrapLore,
      clampLore: clampLore,
      progressBar: progressBar,
      formatDurationSeconds: formatDurationSeconds
    },
    cmd: {
      playerName: playerName,
      runOwn: runOwn,
      runElevated: runElevated
    },
    modules: {
      register: registerModule,
      list: listModules
    }
  };

  registerModule('xh_core', { name: '薪火内核底座', version: '2.0' });
  return api;
})();
