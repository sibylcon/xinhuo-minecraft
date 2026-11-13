// PHASES: run
// Y5：下一步格按等级与背包给三条，点击直达对应页；档案页不再放推荐。
// 物品触发的建议也要逐条点击，并核对目标页确有与建议对应的内容，而不是只看标题。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var Stats = Java.loadClass('net.minecraft.stats.Stats');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var oldReady = LDLevel.snapshot.ready;
    checks['场景执行完成'] = false;
    function run(label, fn) {
      try { fn(); }
      catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
    function open(page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成菜单：' + page);
      return p.containerMenu.data;
    }
    function item(g, x, y) { return g.getSlot(x, y).getItem(); }
    function name(g, x, y) { return String(item(g, x, y).getHoverName().getString()); }
    function title(g, x, y) { var s = item(g, x, y); return s.isEmpty() ? '' : name(g, x, y); }
    function lore(g, x, y) {
      var rows = [], component = item(g, x, y).get(Components.LORE);
      if (component) {
        var it = component.lines().iterator();
        while (it.hasNext()) rows.push(String(it.next().getString()));
      }
      return rows;
    }
    // 整个页面可见的文字，用来核对页面内容是否对得上建议。
    function allText(g) {
      var parts = [];
      for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) {
        if (item(g, x, y).isEmpty()) continue;
        parts.push(name(g, x, y));
        lore(g, x, y).forEach(function (line) { parts.push(line); });
      }
      return parts.join('\n');
    }
    function click(x, y) { p.containerMenu.clicked(y * 9 + x, 0, Click.PICKUP, p); }
    function clearBag() {
      p.getInventory().clearContent();
      p.inventoryMenu.broadcastChanges();
    }
    function giveCount(id, total) {
      p.getInventory().clearContent();
      var left = Number(total), slot = 0;
      while (left > 0 && slot < 36) {
        var n = Math.min(64, left);
        p.getInventory().setItem(slot++, Item.of(id, n));
        left -= n;
      }
      p.inventoryMenu.broadcastChanges();
    }
    function setLevel(lv) {
      p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      p.persistentData.putLong('ld_growth_xp', 0); p.persistentData.putLong('ld_legacy_xp', 0); p.persistentData.putLong('ld_growth_retained_xp', 0);
      var raw = Number(LDLevel.xp(p));
      p.persistentData.putLong('ld_growth_retained_xp', Math.max(0, Number(LDLevel.requiredXp(lv)) - raw));
      p.persistentData.putInt('liandong_level_claimed', 9999);
      LDLevel.refresh(p);
      if (Number(LDLevel.level(p)) !== Number(lv)) throw Error('等级设置失败：' + LDLevel.level(p) + ' != ' + lv);
    }
    function labels(g) { return [title(g, 2, 2), title(g, 4, 2), title(g, 6, 2)]; }
    function same(a, b) {
      return a.length === b.length && a.every(function (s, i) { return String(s) === String(b[i]); });
    }
    function stepIndex(steps, id) {
      for (var i = 0; i < steps.length; i++) if (String(steps[i].id) === String(id)) return i;
      return -1;
    }
    // 标记为字符串时要求出现；标记为数组时任一出现即可。
    function hasMark(text, mark) {
      if (typeof mark === 'string') return text.indexOf(mark) >= 0;
      for (var i = 0; i < mark.length; i++) if (text.indexOf(mark[i]) >= 0) return true;
      return false;
    }
    var PAGE_TITLE = {main: '联动菜单', atlas: '图鉴', challenge: '挑战', social: '伙伴与领地', next: '下一步',
      profile: '我的档案', skills: '技能', orders: '委托', shop: '系统商店 · 买', shop_sell: '系统商店 · 卖',
      travel: '传送', homes: '我的家', tools: '随身工具', players: '在线玩家',
      team: '队伍', claim: '领地', bosses: '首领录', gates: '讨伐门', books: '指南书', hints: '提示记录',
      calendar: '日历', top: '排行榜', collections: '收藏', col_mining: '收藏 · 采矿',
      col_engineering: '收藏 · 工程', col_farming: '收藏 · 农耕', col_combat: '收藏 · 战斗',
      col_fishing: '收藏 · 垂钓', col_husbandry: '收藏 · 畜牧', col_points: '收藏点', museum: '典藏',
      col_sorcery:'收藏 · 魔艺', promotion:'文明晋升', handbook_research:'本人研究', handbook_materials:'晋升材料', handbook_trial:'猎场试炼',
      epoch: '纪元 · 终极门', hearth: '心火炉'};
    try {
      p = LDTest.online(server);
      LDLevel.snapshot.ready = true;
      clearBag();

      // 物品名在专用服务器上按服务端语言表取，这里也在同一环境现取，避免写死中文。
      var itemName = function (id) { return String(Item.of(id).getHoverName().getString()); };
      var STEP_MARK = {level:['怎么涨：'], research:['两路任选'], materials:['晋升材料'], coins:['交货：'], trial:['本人试炼'], trial_wait:['怎么涨：'], ready:['材料'], blocked:['本人研究'], promotion:['本人研究'], stage_done:['当前阶位'], travel:['随机远行'],

        stone_bed: ['（home）'], start_mining: ['怎么涨：'], guide_note: ['新生魔艺笔记'],
        home_second: ['（home）'], cobble_sell: ['左键卖一份'], wheat_orders: ['交货：'],
        alloy_keep: ['怎么涨：'], marks_bone: ['讨伐印记'], gate_pearl_marks: ['讨伐印记'],
        water_wheel: ['按住 W 看思索演示'], magic_start: ['新生魔艺笔记'], gate_bone: ['钥匙：'],
        enchantment_industry_start: ['JEI 搜经验舱口'], ae2_start: ['应用能源指南'],
        diesel_start: ['JEI 搜生物柴油'], excavation_start: ['JEI 搜矿脉钻机'],
        token_bone: ['讨伐令兑换', itemName('apotheosis:sigil_of_socketing')],
        source_gem: ['上交'], boss_record: [['击败', '建议 Lv', '还没打过']],
        explore: ['随机远行'], leaderboard: ['在线时长'], gate_try: ['钥匙：'],
        rot_marks: ['讨伐印记'], nether_trip: ['随机远行'], hearth_page: ['下一级花费'],
        nether_rod: [itemName('cataclysm:ignitium_ingot'), '材料按背包现有数量统计'],
        nether_supply: ['随机远行'], hearth_58: ['下一级花费'],
        coins_30: ['左键买一份'], coins_80: ['左键买一份'],
        epoch_cook: ['材料按背包现有数量统计'],
        hearth_place: ['下一级花费'], epoch_two: ['材料按背包现有数量统计'],
        epoch_three: ['材料按背包现有数量统计'], tinder_100: ['下一级花费'],
        museum_unlock: ['一键登记'], gates_page: ['钥匙：'], deep_gate: ['钥匙：'],
        epoch_page: ['材料按背包现有数量统计'],
        refined_obsidian: [itemName('mekanism:ingot_refined_obsidian'), '钥匙：'],
        ender_eye: [itemName('minecraft:ender_eye'), '钥匙：'],
        resonant_two: ['共鸣构件怎么用'], relic_slot: ['遗物怎么用', '纪元遗物'],
        fusion: ['怎么涨：'], col_points_page: [['已领取', '还差', '补发']],
        void_token: ['讨伐令兑换', itemName('apotheosis:timeworn_fabric')],
        tinder_300: ['下一级花费'], resonant_four: ['共鸣构件怎么用'],
        collection_full: ['典藏'], collection_unread: ['上交'],
        more_books: ['新生魔艺笔记'], more_skills: ['怎么涨：'], more_top: ['在线时长']
      };
      var marksFor = function (id, page) {
        if (STEP_MARK[String(id)]) return STEP_MARK[String(id)];
        if (String(id).indexOf('collection:') === 0) {
          return page === 'collections' ? ['上交'] : [['下一级：', '已满']];
        }
        return [];
      };
      // 点第 i 条：标题必须是目标页，且目标页要出现与该条建议对应的内容。
      var checkStep = function (label, steps, i) {
        var s = steps[i], g = open('next');
        click(2 + i * 2, 2);
        checks[label + '开页正确（' + s.page + '）'] = name(g, 4, 0) === PAGE_TITLE[s.page];
        var text = allText(g), marks = marksFor(s.id, s.page);
        // 我的家页靠 FTB Essentials 读家数据，假玩家读不到，内容只记静态（夹具降级），标题照核。
        if (s.page === 'homes') { notes['我的家内容未核 ' + label] = '夹具：假玩家无 FTB 家数据'; p.doCloseContainer(); return; }
        var ok = marks.length > 0 && marks.every(function (m) { return hasMark(text, m); });
        checks[label + '目标页含对应内容'] = ok;
        if (!ok) notes['内容不符 ' + label] = {id: String(s.id), page: s.page,
          pageTitle: name(g, 4, 0), marks: marks, text: text.substring(0, 300)};
        p.doCloseContainer();
      }

      run('各等级三类目标及真实点击', function () {
        [5,10,30,58,70,100].forEach(function(lv) {
          clearBag(); setLevel(lv);
          var steps=LDGui.nextSteps(p), g=open('next'), rows=labels(g);
          checks['Lv'+lv+'三类内容一致且落点不同']=steps.length===3 && steps.every(function(v,i){return !!v.page && String(v.title)===rows[i];}) &&
            steps[0].page!==steps[1].page && steps[0].page!==steps[2].page && steps[1].page!==steps[2].page;
          p.doCloseContainer();
          steps.forEach(function(v,i){checkStep('Lv'+lv+'第'+(i+1)+'类',steps,i);});
        });
      });
      run('首页入口与档案移除', function () {
        clearBag(); setLevel(15);
        var first=String(LDGui.nextSteps(p)[0].title), g=open('main');
        checks['首页下一步悬停第一条']=name(g,2,1)==='下一步' && lore(g,2,1)[0]===first;
        click(2,1); checks['首页点下一步进入下一步页']=name(g,4,0)==='下一步' && title(g,2,2)===first;
        p.doCloseContainer(); g=open('profile');
        checks['档案页三格不再放推荐']=item(g,2,2).isEmpty() && item(g,4,2).isEmpty() && item(g,6,2).isEmpty();
        p.doCloseContainer();
      });
      run('收藏不可读仍保留三类和有效落点', function () {
        clearBag(); setLevel(30); var original=LDCollections.info, steps=[];
        LDCollections.info=function(){throw Error('场景模拟收藏不可读');};
        try { steps=LDGui.nextSteps(p); } finally { LDCollections.info=original; }
        checks['收藏不可读时仍有三类']=steps.length===3 && steps[1].id==='collection_unread' && steps.every(function(v){return !!v.page;});
        checks['收藏不可读时保留其他目标']=steps[0].id!=='collection_unread' && steps[2].id!=='collection_unread';
      });
      run('收藏满档仍可点击', function () {
        clearBag(); setLevel(30);
        var harvest=p.persistentData.getCompound('liandong_col_harvest'), deposit=p.persistentData.getCompound('liandong_col_deposit');
        harvest.putInt('wheat',8000); deposit.putInt('andesite_alloy',8000); deposit.putInt('source_gem',2000);
        p.persistentData.put('liandong_col_harvest',harvest); p.persistentData.put('liandong_col_deposit',deposit);
        p.getStats().add(Stats.BLOCK_MINED.get(Reg.BLOCK.get(RL.parse('minecraft:stone'))),15000);
        p.getStats().add(Stats.BLOCK_MINED.get(Reg.BLOCK.get(RL.parse('minecraft:oak_log'))),8000);
        var steps=LDGui.nextSteps(p);
        checks['收藏满档仍有三类及有效落点']=steps.length===3 && steps.every(function(v){return !!v.page;});
        checks['收藏满档显示图鉴替补']=steps[1].id==='collection_full' && steps[1].page==='atlas';
        var g=open('next'); checks['收藏满档页面三格有内容']=labels(g).every(function(v){return !!v;}); p.doCloseContainer();
        steps.forEach(function(v,i){checkStep('收藏满档第'+(i+1)+'类',steps,i);});
      });

      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      LDLevel.snapshot.ready = oldReady;
      if (p) {
        try {
          if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
          p.getAdvancements().stopListening();
        } catch (err) { notes['玩家清理异常'] = String(err); }
      }
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
