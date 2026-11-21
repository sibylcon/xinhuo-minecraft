// 薪火 · 菜单域一：总枢、档案、十阶晋升、典籍、技能、收藏、典藏、心火（#1–#10）
(function () {
  var U = LDGui.ui;

  function stageNameOf(idx) {
    var names = (LDLevel.cfg && LDLevel.cfg.stage_names) || [];
    return names[idx] || ('第' + (idx + 1) + '阶');
  }

  function invCountPlain(p, itemId) {
    var n = 0;
    try {
      var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var target = Item.of(itemId);
      for (var i = 0; i < 36; i++) {
        var s = p.getInventory().getItem(i);
        if (!s.isEmpty() && Stack.isSameItemSameComponents(s, target)) n += Number(s.getCount());
      }
    } catch (err) {}
    return n;
  }

  // ==================== #1 main — 薪火总枢 ====================
  XHCore.pages.register('main', {
    title: '薪火总枢',
    render: function (gui, st, p) {
      var lv = LDLevel.level(p);
      var stage = LDLevel.stage(p);
      var promo = typeof XHPromotion !== 'undefined' && XHPromotion.progress ? XHPromotion.progress(p) : null;
      var q = LDShop.quota(p);
      var ledger = LDShop.getLedger ? LDShop.getLedger() : null;
      var row = ledger && ledger.players ? ledger.players[String(p.uuid)] : null;
      var today = LDShop.today ? LDShop.today() : '';
      var doneOrders = row && row.day === today ? Number(row.orders || 0) : 0;
      var earnedToday = row && row.day === today ? Number(row.earned || 0) : 0;

      // 顶栏视觉中心（23a §3.1 白名单格）
      U.put(gui, st, p, 3, 0, U.ORANGE_FILLER, ' ', []);
      U.put(gui, st, p, 5, 0, U.ORANGE_FILLER, ' ', []);
      U.put(gui, st, p, 2, 0, U.head(U.nameOf(p)), '§6我的档案', [
        '§a薪火 Lv.' + lv + ' §7| §e' + stageNameOf(stage),
        '§7查看穿戴装备、配装对比与气候饮食',
        '§e左键：打开我的档案'
      ], { onLeft: function () { U.go(gui, st, p, 'profile'); } });

      var promoLines = [];
      if (promo && promo.rule) {
        promoLines.push('§a当前：' + stageNameOf(stage) + ' → 目标：' + stageNameOf(promo.target));
        promoLines.push((promo.level >= promo.rule.level ? '§a✔' : '§e○') + ' 等级 Lv.' + promo.level + '/' + promo.rule.level + '  ' + (promo.research ? '§a✔ 研究' : '§e○ 研究'));
        promoLines.push((promo.trial ? '§a✔ 试炼' : '§e○ 试炼') + '  ' + (promo.balance >= promo.rule.coins ? '§a✔ 铜钱' : '§c✗ 差 ' + U.formatCoins(promo.rule.coins - promo.balance)));
        promoLines.push('§e左键：查看晋升详情与点燃火台');
      } else {
        promoLines.push('§6已登顶 ' + stageNameOf(stage));
        promoLines.push('§7点击查看文明史览与终局目标');
      }
      U.put(gui, st, p, 4, 0, 'minecraft:nether_star', '§6§l文明晋升 · ' + stageNameOf(stage), promoLines, {
        glint: !!(promo && promo.ready),
        onLeft: function () { U.go(gui, st, p, 'promotion'); }
      });

      U.put(gui, st, p, 6, 0, 'minecraft:enchanted_book', '§6《薪火录》与典籍', [
        '§7收纳十阶之路、工业奥法与猎场全解',
        '§e左键：立即翻开《薪火录》',
        '§7右键：打开全部模组典籍书架'
      ], {
        glint: true,
        onLeft: function () { U.openChronicle(p); },
        onRight: function () { U.go(gui, st, p, 'books'); }
      });

      // 左侧四域色标导引条（只读）
      U.put(gui, st, p, 0, 1, 'minecraft:lime_stained_glass_pane', '§a成长与图志', ['§7技能、收藏、典藏、心火与十阶']);
      U.put(gui, st, p, 0, 2, 'minecraft:red_stained_glass_pane', '§c冒险与锻造', ['§7荒原猎场、秘境、讨伐门、首领与淬火']);
      U.put(gui, st, p, 0, 3, 'minecraft:yellow_stained_glass_pane', '§e商工与行旅', ['§7委托、百货、市场、工坊、工程与星图']);
      U.put(gui, st, p, 0, 4, 'minecraft:light_blue_stained_glass_pane', '§b随身与同盟', ['§7随身工台、家、同伴领地与偏好设置']);

      // y=1 成长与图志
      U.put(gui, st, p, 1, 1, 'minecraft:experience_bottle', '§a十六系技能', [
        '§7劳作、探索、魔法、战斗自然升级',
        '§7自动解锁被动属性与铜钱赏金',
        '§e左键：查看全部十六系进度'
      ], { onLeft: function () { U.go(gui, st, p, 'skills'); } });

      U.put(gui, st, p, 2, 1, 'minecraft:item_frame', '§a风物收藏', [
        '§7上交富余物产积累收藏点与薪火经验',
        '§7自动保护晋升用料，一键安全上交',
        '§e左键：打开风物收藏'
      ], { onLeft: function () { U.go(gui, st, p, 'collections'); } });

      U.put(gui, st, p, 3, 1, 'minecraft:bookshelf', '§a薪火典藏与图志', [
        '§7登记各地佳肴、鱼类、遗物与遗迹图志',
        '§7登记绝不消耗原物，累计赠饰品袋加成',
        '§e左键：打开典藏与图志'
      ], { onLeft: function () { U.go(gui, st, p, 'museum'); } });

      U.put(gui, st, p, 4, 1, 'kubejs:hearth', '§6心火炉', [
        '§7投入火种温养五系心火，永久提升战力',
        '§7当前行囊火种：§e' + (typeof LDHearth !== 'undefined' ? LDHearth.tinder(p) : 0) + ' 枚',
        '§e左键：打开心火炉'
      ], { onLeft: function () { U.go(gui, st, p, 'hearth'); } });

      U.put(gui, st, p, 6, 1, 'minecraft:knowledge_book', '§e十阶文明全览', [
        '§7一览一阶安身至十阶薪传全部解锁内容',
        '§e左键：打开十阶文明全览'
      ], { onLeft: function () { U.go(gui, st, p, 'promotion_overview'); } });

      var goalText = typeof XHCore !== 'undefined' ? XHCore.hudTrackers.resolve(p) : '§7▶ 探索原野与薪火录';
      var steps = U.nextSteps(p);
      var firstStep = steps[0] || { page: 'orders', title: '完成每日委托' };
      U.put(gui, st, p, 7, 1, 'minecraft:compass', '§b当前追踪目标', [
        goalText,
        '§7推荐行动：§f' + firstStep.title,
        '§e左键：直达对应指引页'
      ], {
        onLeft: function () {
          if (firstStep.page === 'books') U.openChronicle(p);
          else U.go(gui, st, p, firstStep.page || 'promotion');
        }
      });

      // y=2 冒险与锻造
      U.put(gui, st, p, 1, 2, 'minecraft:iron_sword', '§c荒原猎场', [
        '§7一至七区梯度生态猎场，专产淬火石',
        '§a新手首次前往一区·古原免通行费',
        '§e左键：选择猎场分区出发'
      ], { onLeft: function () { U.go(gui, st, p, 'hunting'); } });

      U.put(gui, st, p, 2, 2, 'minecraft:trial_key', '§c秘境试炼', [
        '§7开启普通/凶兆试炼密室评级挑战',
        '§7自动记录暮色森林三大遗迹探访',
        '§e左键：打开秘境试炼面板'
      ], { onLeft: function () { U.go(gui, st, p, 'dungeon'); } });

      U.put(gui, st, p, 3, 2, 'minecraft:ender_eye', '§c讨伐门与纪元', [
        '§7查看初阶/深层/首领门与终极纪元门缺口',
        '§e左键：打开讨伐门名录'
      ], { onLeft: function () { U.go(gui, st, p, 'gates'); } });

      U.put(gui, st, p, 4, 2, 'minecraft:wither_skeleton_skull', '§c首领悬赏录', [
        '§727 位首领击杀档案与核心掉落指引',
        '§e左键：打开首领悬赏录'
      ], { onLeft: function () { U.go(gui, st, p, 'bosses'); } });

      U.put(gui, st, p, 6, 2, 'minecraft:smithing_table', '§6淬火炉台', [
        '§7装备淬火推演与保底强化（永不掉级不碎装）',
        '§7潜行右键实体锻造台可直接连续挥锤锻打',
        '§e左键：打开淬火炉台'
      ], { onLeft: function () { U.go(gui, st, p, 'quench'); } });

      var bountyList = LDShop.bounties ? LDShop.bounties() : [];
      var canClaimBounty = bountyList.some(function (b) { return LDShop.bountyState(p, b.id) === '可领取'; });
      U.put(gui, st, p, 7, 2, 'minecraft:bell', '§e本周首领悬赏', [
        canClaimBounty ? '§a★ 有已完成的本周悬赏等待领取！' : '§7每周轮值三位悬赏首领，击败领骸骨印记',
        '§e左键：前往首领录领赏'
      ], { glint: canClaimBounty, onLeft: function () { U.go(gui, st, p, 'bosses'); } });

      // y=3 商工与行旅
      U.put(gui, st, p, 1, 3, 'minecraft:wheat', '§e每日委托与赏金', [
        '§a今日已交：' + doneOrders + ' / ' + q.daily_orders + ' 单 §7| §6已赚 ' + U.formatCoins(earnedToday),
        '§7交货赚取铜钱、技能经验与周活跃补回',
        '§e左键：打开每日委托'
      ], { onLeft: function () { U.go(gui, st, p, 'orders'); } });

      U.put(gui, st, p, 2, 3, 'minecraft:emerald', '§e薪火百货', [
        '§7购买常用物资或出售富余物产换铜钱',
        '§7自动合并结算钱包与主背包余额',
        '§e左键：购入物资  §7|  §e右键：出售杂物'
      ], {
        onLeft: function () { U.go(gui, st, p, 'shop', { tab: 'buy' }); },
        onRight: function () { U.go(gui, st, p, 'shop', { tab: 'sell' }); }
      });

      U.put(gui, st, p, 3, 3, 'lightmanscurrency:terminal', '§e玩家市场与拍卖', [
        '§7打开全服交易终端，逛好友商铺与拍卖行',
        '§e左键：打开交易终端'
      ], { onLeft: function () { U.close(p); U.run(p, 'market'); } });

      U.put(gui, st, p, 4, 3, 'mekanism:metallurgic_infuser', '§e共享工坊与助手', [
        '§7管理已登记共享机器、开关队伍共享与交接',
        '§7潜行空手右键机器也可直达此页',
        '§e左键：打开共享工坊'
      ], { onLeft: function () { U.go(gui, st, p, 'workshop'); } });

      U.put(gui, st, p, 5, 3, 'minecraft:scaffolding', '§e同盟大工程', [
        '§7参与西北岛共建工程与队友分工筹备清单',
        '§e左键：打开同盟大工程'
      ], { onLeft: function () { U.go(gui, st, p, 'coop'); } });

      U.put(gui, st, p, 7, 3, 'minecraft:ender_pearl', '§b行旅星图', [
        '§a民生免费：回主城 / 返野外 / 回家 / 回尸点',
        '§7远征直达：资源世界 / 荒原猎场 / 传送石碑',
        '§e左键：星图  §7|  §e右键：石碑  §7|  §eShift+左：我家'
      ], {
        onLeft: function () { U.go(gui, st, p, 'travel'); },
        onRight: function () { U.go(gui, st, p, 'waystones'); },
        onShiftLeft: function () { U.go(gui, st, p, 'homes'); }
      });

      // y=4 随身与同盟
      var canEnder = typeof LDAccess !== 'undefined' ? LDAccess.allowed(p, 2) : (stage >= 2);
      U.put(gui, st, p, 1, 4, 'minecraft:ender_chest', '§b随身末影箱', [
        canEnder ? '§a已解锁 · 随时随地存取末影箱' : '§c需达【三阶 · 精工】方可随身开启',
        canEnder ? '§e左键：打开随身末影箱' : '§7提升阶位后自动激活'
      ], {
        onLeft: function () {
          if (!canEnder) {
            var msg = '随身末影箱需达【三阶 · 精工】方可开启';
            U.setLast(p, false, msg);
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'denied', { message: '§c' + msg, throttleKey: 'enderchest' });
            U.refresh(gui, st, p);
            return;
          }
          U.close(p); U.run(p, 'enderchest');
        }
      });

      U.put(gui, st, p, 2, 4, 'minecraft:crafting_table', '§b随身工台', [
        '§7旅途随时可用的便携工匠台面',
        '§e左键：工作台  §7|  §e右键：切石机',
        '§eShift+左：铁砧  §7|  §eShift+右：锻造台'
      ], {
        onLeft: function () { U.close(p); U.run(p, 'crafting'); },
        onRight: function () { U.close(p); U.run(p, 'stonecutter'); },
        onShiftLeft: function () { U.close(p); U.run(p, 'anvil'); },
        onShiftRight: function () { U.close(p); U.run(p, 'smithing'); }
      });

      U.put(gui, st, p, 3, 4, 'minecraft:white_bed', '§b我的家', [
        '§7管理主家与多个远行点，民生传送永久免费',
        '§e左键：管理所有家  §7|  §e右键：直回主家'
      ], {
        onLeft: function () { U.go(gui, st, p, 'homes'); },
        onRight: function () {
          var hd = U.safe('主家检查', function () { return U.homeData(p); }, null);
          if (hd && hd.rows.some(function (r) { return r.name === 'home'; })) {
            U.close(p); U.run(p, 'home', 'home');
          } else {
            U.go(gui, st, p, 'homes');
          }
        }
      });

      U.putConfirmable(gui, st, p, 4, 4, 'minecraft:lava_bucket', '§c随身垃圾桶', [
        '§7快速清理无用杂物，投入后无法找回',
        '§e左键：二次确认后打开垃圾桶'
      ], 'trashcan', '打开随身垃圾桶', '投入垃圾桶的物品将被永久销毁', true, function () {
        U.close(p); U.run(p, 'trashcan');
      });

      U.put(gui, st, p, 5, 4, 'minecraft:white_banner', '§b同伴、领地与排行', [
        '§7在线同伴传送、队伍管理、圈地、榜单与日历',
        '§e左键：打开同盟与社交'
      ], { onLeft: function () { U.go(gui, st, p, 'social'); } });

      U.put(gui, st, p, 6, 4, 'minecraft:comparator', '§b个人偏好设置', [
        '§7开关右侧薪火 HUD、技能音效与全服喜报',
        '§7自定义大额消费二次确认阈值',
        '§e左键：打开偏好设置'
      ], { onLeft: function () { U.go(gui, st, p, 'settings'); } });

      var latestLog = (U.cfg.changelog && U.cfg.changelog[0]) || { version: '1.0.23', title: '薪火更新', lines: [] };
      U.put(gui, st, p, 7, 4, 'minecraft:writable_book', '§6版本札记 · v' + latestLog.version, [
        '§e' + latestLog.title
      ].concat((latestLog.lines || []).slice(0, 4).map(function (ln) { return '§7· ' + ln; })));
    }
  });

  // ==================== #2 profile — 我的档案 · 装备与战力 ====================
  XHCore.pages.register('profile', {
    title: '我的档案 · 装备与战力',
    render: function (gui, st, p) {
      var lv = LDLevel.level(p), stage = LDLevel.stage(p);
      var stData = U.statsData(p);
      var combat = typeof XHCombat !== 'undefined' && XHCombat.summary ? U.safe('战力摘要', function () { return XHCombat.summary(p); }, null) : null;
      st._headerIcon = U.head(U.nameOf(p));
      st._headerLines = ['§e' + U.nameOf(p) + ' · ' + stageNameOf(stage)];

      // 左侧 4 件穿戴护甲 + 主副手
      var armorSlots = [
        { slot: U.ES.HEAD, x: 1, y: 1, label: '头盔' },
        { slot: U.ES.CHEST, x: 1, y: 2, label: '胸甲' },
        { slot: U.ES.LEGS, x: 1, y: 3, label: '护腿' },
        { slot: U.ES.FEET, x: 1, y: 4, label: '靴子' },
        { slot: U.ES.MAINHAND, x: 2, y: 3, label: '主手' },
        { slot: U.ES.OFFHAND, x: 6, y: 3, label: '副手' }
      ];
      armorSlots.forEach(function (a) {
        var stack = p.getItemBySlot(a.slot);
        if (stack && !stack.isEmpty()) {
          var qLv = typeof LDQuench !== 'undefined' ? U.safe('查淬火', function () { return LDQuench.level(p.server, stack); }, -1) : -1;
          var lines = [];
          if (qLv >= 0) {
            var lim = combat ? combat.quenchLimit : 10;
            lines.push('§e淬火等级：+' + qLv + ' §7（本阶有效上限 +' + lim + '）');
            lines.push('§e左键：前往淬火炉台强化');
          } else {
            lines.push('§7当前穿戴 / 持有：' + a.label);
          }
          U.put(gui, st, p, a.x, a.y, stack, stack.getHoverName(), lines, {
            onLeft: qLv >= 0 ? function () { U.go(gui, st, p, 'quench'); } : null
          });
        } else {
          U.put(gui, st, p, a.x, a.y, 'minecraft:light_gray_stained_glass_pane', '§7未穿戴' + a.label, ['§8空位']);
        }
      });

      U.put(gui, st, p, 3, 1, 'minecraft:nether_star', '§6薪火等级 · Lv.' + lv, [
        '§a综合经验：' + LDLevel.xp(p) + ' / ' + LDLevel.maxXp(),
        '§7距下一级：' + (lv >= LDLevel.cfg.max_level ? '已满级' : (LDLevel.toNext(p) + ' 经验')),
        '§7在线 ' + stData.hours + ' 小时 · 击退 ' + stData.kills + ' 怪 · 倒地 ' + stData.deaths + ' 次'
      ]);

      var dirs = (LDLevel.directions ? U.safe('五向', function () { return LDLevel.directions(p); }, null) : null);
      var dirLines = dirs ? Object.keys(dirs).slice(0, 5).map(function (k) { return '§7' + k + '：§f' + dirs[k]; }) : ['§7战斗 / 魔法 / 工程 / 农业 / 探索均衡成长'];
      U.put(gui, st, p, 4, 1, 'minecraft:compass', '§e五向成长总览', dirLines);

      U.put(gui, st, p, 5, 1, 'minecraft:experience_bottle', '§a经验来源分布', [
        '§7主线研习与试炼 · 十六系技能升级',
        '§7首领首杀与秘境 · 典藏与遗迹探索',
        '§7日常委托与首作 · 风物收藏积累'
      ]);

      U.put(gui, st, p, 3, 2, 'minecraft:golden_apple', '§c体魄与气候状态', [
        '§a生命上限：' + Math.round(Number(p.getMaxHealth())) + '  §7|  §f护甲：' + Math.round(Number(p.getArmorValue())),
        '§b当前体温：' + U.temperature(p),
        '§7极端寒暑区域记得备好冷热茶饮与御寒装'
      ]);

      U.put(gui, st, p, 4, 2, 'farmersdelight:chicken_sandwich', '§e饮食多样化', [
        '§a当前饮食多样性：' + U.diet(p),
        '§7品尝不同农夫乐事与酒茶佳肴可永久提升血量',
        '§7支持自动记录多种料理，越高档加成越丰厚'
      ]);

      var nextConv = LDLevel.nextConvenience ? LDLevel.nextConvenience(p) : null;
      U.put(gui, st, p, 5, 2, 'minecraft:chest', '§6下档便利与里程碑', [
        nextConv ? ('§aLv.' + nextConv.level + ' 可存 ' + nextConv.homes + ' 个家（还差 ' + nextConv.xp + ' 经验）') : '§a全部基础家位便利已解锁',
        '§7每阶晋升同步提升技能上限与淬火上限'
      ]);

      var snapA = st.profileSnapA || null;
      U.put(gui, st, p, 7, 1, 'minecraft:spyglass', '§b记录配装快照 A', [
        snapA ? '§a已记录快照 A，换装后可在下方对照差值' : '§7记录当前一身装备战力，换装后对比提升',
        '§e左键：记录当前快照 A  §7|  §e右键：清除'
      ], {
        glint: !!snapA,
        onLeft: function () {
          st.profileSnapA = {
            hp: Math.round(Number(p.getMaxHealth())),
            armor: Math.round(Number(p.getArmorValue())),
            quench: combat ? combat.quenchLimit : 0
          };
          U.setLast(p, true, '已记录当前配装快照 A');
          U.refresh(gui, st, p);
        },
        onRight: function () { st.profileSnapA = null; U.setLast(p, true, '已清空快照 A'); U.refresh(gui, st, p); }
      });

      var hpNow = Math.round(Number(p.getMaxHealth()));
      var armNow = Math.round(Number(p.getArmorValue()));
      var cmpLines = [
        '§a生命：' + hpNow + (snapA ? (' §7(' + (hpNow - snapA.hp >= 0 ? '§a+' : '§c') + (hpNow - snapA.hp) + '§7)') : ''),
        '§b护甲：' + armNow + (snapA ? (' §7(' + (armNow - snapA.armor >= 0 ? '§a+' : '§c') + (armNow - snapA.armor) + '§7)') : ''),
        '§f当前淬火有效上限：§e+' + (combat ? combat.quenchLimit : 0),
        '§7换装后点下方晶石即可立即刷新对比'
      ];
      U.put(gui, st, p, 7, 2, 'minecraft:diamond_sword', '§6当前有效战力对比', cmpLines);

      U.put(gui, st, p, 7, 3, 'minecraft:amethyst_shard', '§e立即重采当前战力', [
        '§7换好新装备后点击立即刷新面板数值',
        '§e左键：刷新当前战力'
      ], { onLeft: function () { U.setLast(p, true, '已刷新当前战力数值'); U.refresh(gui, st, p); } });

      var wsCount = U.waystones(p).length;
      U.put(gui, st, p, 3, 4, 'minecraft:filled_map', '§a世界足迹', [
        U.footprints(p),
        '§7已点亮传送石碑：§b' + wsCount + ' 座'
      ]);

      U.put(gui, st, p, 4, 4, 'minecraft:name_tag', '§e文明进度与便利特权', [
        '§a当前阶位：' + stageNameOf(stage),
        '§7我的家上限：' + LDLevel.homeLimit(p) + ' 处',
        '§7淬火上限：+' + (combat ? combat.quenchLimit : 0)
      ]);

      U.put(gui, st, p, 5, 4, 'minecraft:campfire', '§6前往文明晋升', [
        '§7查看下一阶四项门槛并点燃文明之火',
        '§e左键：打开文明晋升'
      ], { onLeft: function () { U.go(gui, st, p, 'promotion'); } });
    }
  });

  // ==================== #3 promotion — 文明晋升 · 十阶之路 ====================
  XHCore.pages.register('promotion', {
    title: function (st, p) {
      var promo = typeof XHPromotion !== 'undefined' && XHPromotion.progress ? XHPromotion.progress(p) : null;
      return promo && promo.rule ? ('文明晋升 · ' + stageNameOf(promo.target)) : '文明晋升 · 十阶已成';
    },
    render: function (gui, st, p) {
      var stage = LDLevel.stage(p);
      var promo = typeof XHPromotion !== 'undefined' && XHPromotion.progress ? XHPromotion.progress(p) : null;
      st._headerIcon = 'minecraft:nether_star';
      st._headerLines = ['§7当前阶位：§e' + stageNameOf(stage)];

      if (!promo || !promo.rule) {
        U.put(gui, st, p, 4, 2, 'minecraft:nether_star', '§6§l十阶 · 薪传已圆融', [
          '§a你已点燃全部十阶文明薪火！',
          '§7可前往「讨伐门与纪元」挑战终局三王连战',
          '§7或参与「同盟大工程」共建薪火灯塔'
        ], { glint: true });
        U.put(gui, st, p, 3, 4, 'minecraft:knowledge_book', '§e十阶文明全览', ['§e左键：回顾十阶历程'], { onLeft: function () { U.go(gui, st, p, 'promotion_overview'); } });
        U.put(gui, st, p, 5, 4, 'minecraft:ender_eye', '§c前往终局纪元门', ['§e左键：打开讨伐门与纪元'], { onLeft: function () { U.go(gui, st, p, 'gates', { tab: 'epoch' }); } });
        return;
      }

      var rule = promo.rule;
      var lvOk = promo.level >= rule.level;
      var resOk = !!promo.research;
      var triOk = !!promo.trial;
      var itemsOk = (promo.items || []).every(function (r) { return !r.missing; });
      var moneyOk = promo.balance >= rule.coins;
      var matMoneyOk = itemsOk && moneyOk;
      var doneCount = (lvOk ? 1 : 0) + (resOk ? 1 : 0) + (triOk ? 1 : 0) + (matMoneyOk ? 1 : 0);

      U.put(gui, st, p, 2, 1, 'minecraft:campfire', '§7当前：' + stageNameOf(stage), [
        '§7薪火等级 Lv.' + promo.level,
        '§7家位上限：' + LDLevel.homeLimit(p) + ' 处'
      ]);

      U.put(gui, st, p, 4, 1, 'minecraft:lantern', '§6晋升总进度（' + doneCount + ' / 4）', [
        XHCore.text.progressBar(doneCount, 4, 8) + '  §e' + Math.round((doneCount / 4) * 100) + '%',
        promo.ready ? '§a四项齐备！点击下方火台立即点燃' : '§7逐项完成下方四格门槛即可点燃新阶'
      ], { glint: promo.ready });

      U.put(gui, st, p, 6, 1, 'minecraft:soul_lantern', '§e下一阶：' + stageNameOf(promo.target), [
        '§7点燃后立即解锁本阶科技、奥法与维度',
        '§7同时提高十六系技能与淬火强化上限'
      ]);

      // y=2 四大门槛卡片
      U.put(gui, st, p, 1, 2, 'minecraft:experience_bottle', (lvOk ? '§a✔ ' : '§e① ') + '薪火等级', [
        (lvOk ? '§a' : '§e') + '当前 Lv.' + promo.level + ' / 需要 Lv.' + rule.level,
        lvOk ? '§a等级门槛已达成！' : ('§7还差 ' + (rule.level - promo.level) + ' 级，挖矿委托试炼皆可涨'),
        '§e左键：查看十六系技能与升级途径'
      ], { glint: lvOk, onLeft: function () { U.go(gui, st, p, 'skills'); } });

      var resLines = typeof XHResearch !== 'undefined' && XHResearch.lines ? XHResearch.lines(p).slice(0, 3).map(function (s) { return '§7' + s; }) : [];
      U.put(gui, st, p, 3, 2, 'create:water_wheel', (resOk ? '§a✔ ' : '§e② ') + '工艺研习', [
        resOk ? '§a本阶工艺研习已悟道！' : '§e任选机械或魔法路线亲手造出指定设备'
      ].concat(resLines).concat(['§e左键：翻开《薪火录》研习指引']), {
        glint: resOk,
        onLeft: function () { U.openChronicle(p); }
      });

      U.put(gui, st, p, 5, 2, 'minecraft:iron_sword', (triOk ? '§a✔ ' : '§e③ ') + '个人试炼', [
        triOk ? '§a本阶个人试炼已证！' : '§e前往对应猎场或维度完成个人试炼',
        '§e左键：前往荒原猎场 / 首领录'
      ], {
        glint: triOk,
        onLeft: function () { U.go(gui, st, p, promo.target <= 5 ? 'hunting' : 'bosses'); }
      });

      var matLines = [];
      (promo.items || []).slice(0, 4).forEach(function (r) {
        var mark = r.missing ? '§c✗ ' : '§a✔ ';
        matLines.push(Text.of(mark).append(U.itemName(r.id)).append(Text.of(' §f' + r.count + '/' + r.required)));
      });
      matLines.push((moneyOk ? '§a✔ ' : '§c✗ ') + '费用：' + U.formatCoins(rule.coins) + ' §7(已有 ' + U.formatCoins(promo.balance) + ')');
      U.put(gui, st, p, 7, 2, 'minecraft:chest', (matMoneyOk ? '§a✔ ' : '§e④ ') + '晋升材料与铜钱', matLines, {
        glint: matMoneyOk,
        onLeft: function () { if (!moneyOk) U.go(gui, st, p, 'orders'); }
      });

      // y=3 本阶核心解锁预览 + 十阶全览入口
      var detail = (LDLevel.cfg.civilization && LDLevel.cfg.civilization.details && LDLevel.cfg.civilization.details[promo.target]) || {};
      U.put(gui, st, p, 2, 3, 'create:mechanical_press', '§e工业解锁预告', ['§7' + (detail.technology || '更高阶机械与自动化设备')]);
      U.put(gui, st, p, 3, 3, 'ars_nouveau:source_gem', '§d奥法解锁预告', ['§7' + (detail.magic || '更高阶魔艺与铁魔法体系')]);
      U.put(gui, st, p, 4, 3, 'minecraft:diamond_sword', '§c冒险与上限预告', ['§7' + (detail.trial_direction || '解锁更高猎场分区与强化上限')]);
      U.put(gui, st, p, 6, 3, 'minecraft:knowledge_book', '§6十阶文明全览', ['§7查看全部一至十阶路线蓝图', '§e左键：打开十阶全览'], {
        onLeft: function () { U.go(gui, st, p, 'promotion_overview'); }
      });

      // y=4 点燃火台（强制双态确认！）+ 查阅《薪火录》
      st.promotionQuote = XHPromotion.quote ? XHPromotion.quote(p) : null;
      if (promo.ready) {
        U.putConfirmable(gui, st, p, 4, 4, 'minecraft:soul_campfire', '§6§l🔥 点燃【' + stageNameOf(promo.target) + '】', [
          '§a四项门槛全部齐备！',
          '§6将交付材料与 ' + U.formatCoins(rule.coins) + '（钱包自动结算）',
          '§e左键：二次确认后点燃文明新阶！'
        ], 'promote_' + promo.target, '点燃【' + stageNameOf(promo.target) + '】',
        '将扣除晋升材料与 ' + U.formatCoins(rule.coins), true, function () {
          var qObj = st.promotionQuote;
          var targetName = stageNameOf(promo.target);
          var ok = U.act(gui, st, p, function () {
            if (!qObj) throw Error('请重新打开晋升页确认条件');
            return LDShop.transact(p.server, p, 'promotion', qObj.id);
          });
          if (ok) {
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'promotion', { stageName: targetName });
            if (typeof XHCore !== 'undefined') XHCore.events.emit('promotion.completed', { player: p, stage: promo.target });
          }
        }, { glint: true });
      } else {
        U.put(gui, st, p, 4, 4, 'minecraft:campfire', '§7尚未齐备 · 待点燃', [
          '§c仍需完成：'
        ].concat((promo.missing || []).slice(0, 4).map(function (m) { return '§e· ' + m; })), {
          onLeft: function () {
            var hint = (promo.missing && promo.missing[0]) || '请先完成全部四项晋升条件';
            U.setLast(p, false, hint);
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'denied', { message: '§c' + hint, throttleKey: 'promo_wait' });
            U.refresh(gui, st, p);
          }
        });
      }

      U.put(gui, st, p, 5, 4, 'minecraft:enchanted_book', '§b查阅本阶攻略', [
        '§7翻开《薪火录》十阶文明之路章节',
        '§e左键：立即翻开《薪火录》'
      ], { onLeft: function () { U.openChronicle(p); } });
    }
  });

  // ==================== #4 promotion_overview — 十阶文明全览 ====================
  XHCore.pages.register('promotion_overview', {
    title: '十阶文明全览',
    render: function (gui, st, p) {
      var curStage = LDLevel.stage(p);
      var sel = st.tab !== null && st.tab !== undefined ? Number(st.tab) : Math.min(9, curStage + 1);
      if (isNaN(sel) || sel < 0 || sel > 9) sel = 0;
      st.tab = sel;
      st._headerIcon = 'minecraft:knowledge_book';
      st._headerLines = ['§7点击任意阶位勋章展开详情'];

      var icons = [
        'minecraft:campfire', 'create:water_wheel', 'create:mechanical_mixer', 'ars_nouveau:source_gem',
        'mekanism:metallurgic_infuser', 'ae2:drive', 'minecraft:ender_eye', 'fluxnetworks:flux_core',
        'mekanism:ultimate_control_circuit', 'minecraft:nether_star'
      ];
      for (var i = 0; i < 10; i++) {
        (function (idx) {
          var x = 2 + (idx % 5), y = idx < 5 ? 1 : 2;
          var done = idx <= curStage, next = idx === curStage + 1;
          var reqLv = Number(LDLevel.cfg.stages[idx] || 0);
          var prefix = done ? '§a✔ ' : next ? '§e▶ ' : '§7';
          U.put(gui, st, p, x, y, icons[idx], prefix + stageNameOf(idx), [
            '§7建议等级：Lv.' + reqLv,
            done ? '§a已点燃该阶' : next ? '§e你的下一阶目标' : '§8后续阶位',
            '§e左键：在下方展开本阶详览'
          ], {
            glint: idx === sel || done,
            onLeft: function () { st.tab = idx; U.refresh(gui, st, p); }
          });
        })(i);
      }

      var det = (LDLevel.cfg.civilization && LDLevel.cfg.civilization.details && LDLevel.cfg.civilization.details[sel]) || {};
      var rule = LDLevel.cfg.civilization && LDLevel.cfg.civilization.promotions ? LDLevel.cfg.civilization.promotions[String(sel)] : null;
      U.put(gui, st, p, 2, 3, 'minecraft:experience_bottle', '§6' + stageNameOf(sel) + ' · 等级与费用', [
        '§e需要等级：Lv.' + Number(LDLevel.cfg.stages[sel] || 0),
        rule ? ('§6晋升费用：' + U.formatCoins(rule.coins)) : '§a起始阶位无需晋升费用'
      ]);
      U.put(gui, st, p, 3, 3, 'minecraft:iron_sword', '§e研究与试炼方向', [
        '§7研习：' + (det.research_direction || '自由起步'),
        '§7试炼：' + (det.trial_direction || '荒原与遗迹试炼')
      ]);
      U.put(gui, st, p, 4, 3, 'minecraft:chest', '§a本阶核心解锁', [
        '§7工业：' + (det.technology || '基础工具'),
        '§7魔法：' + (det.magic || '基础奥法')
      ]);
      var skillCap = [10, 15, 20, 25, 32, 40, 48, 54, 60, 60][sel] || 60;
      U.put(gui, st, p, 5, 3, 'minecraft:enchanted_book', '§b本阶能力上限', [
        '§7十六系技能上限：§aLv.' + skillCap,
        '§7淬火上限随阶位步步提升至 +10'
      ]);
      U.put(gui, st, p, 6, 3, 'minecraft:book', '§6翻开《薪火录》详阅', [
        '§7查看该阶位详细图文教程与推荐路线',
        '§e左键：翻开《薪火录》'
      ], { onLeft: function () { U.openChronicle(p); } });

      U.put(gui, st, p, 4, 4, 'minecraft:soul_campfire', '§6前往文明晋升', [
        '§e左键：打开当前阶位晋升火台'
      ], { onLeft: function () { U.go(gui, st, p, 'promotion'); } });
    }
  });

  // ==================== #5 books — 薪火录与模组典籍 ====================
  XHCore.pages.register('books', {
    title: '薪火录与模组典籍',
    render: function (gui, st, p) {
      st._headerIcon = 'minecraft:enchanted_book';
      st._headerLines = ['§7全部图文典籍均可零占格远程翻阅'];

      var books = U.cfg.books || [];
      books.forEach(function (b, i) {
        if (i >= 14) return;
        var x = 1 + (i % 7), y = 1 + Math.floor(i / 7);
        var isMain = b.patchouli === 'patchouli:xinhuo_chronicle';
        U.put(gui, st, p, x, y, b.icon || 'minecraft:book', (isMain ? '§6§l' : '§e') + b.name, [
          isMain ? '§6薪火整合包专属图文大典（7 章 35 篇）' : '§7模组原版官方图文手册',
          b.give ? '§e左键：领取 1 本随身翻阅' : '§e左键：立即远程翻阅（不占背包）'
        ], {
          glint: isMain,
          onLeft: function () {
            if (b.give) {
              if (invCountPlain(p, b.give) > 0) {
                U.setLast(p, true, '行囊中已有「' + b.name + '」，右键翻开即可');
                U.refresh(gui, st, p);
                return;
              }
              p.give(Item.of(b.give, 1));
              U.setLast(p, true, '已发放「' + b.name + '」到你的背包');
              U.refresh(gui, st, p);
              return;
            }
            var cmd = U.bookCommand(p, b);
            if (cmd) { U.close(p); U.runElevated(p, cmd); }
          }
        });
      });

      // y=3 近期旅途札记（承接原 hints 页）
      var hints = typeof LDHints !== 'undefined' && LDHints.recent ? U.safe('提示记录', function () { return LDHints.recent(p); }, []) : [];
      if (hints && hints.length) {
        hints.slice(0, 7).forEach(function (h, i) {
          var txt = typeof h === 'string' ? h : (h.text || h.title || String(h));
          U.put(gui, st, p, 1 + i, 3, 'minecraft:paper', '§e旅途札记 #' + (i + 1), ['§7' + txt]);
        });
      } else {
        U.put(gui, st, p, 4, 3, 'minecraft:paper', '§7旅途才刚启程', ['§7冒险中触发的关键贴士会自动收录在此']);
      }

      U.put(gui, st, p, 4, 4, 'minecraft:writable_book', '§6关于典籍阅读', [
        '§7主菜单顶栏右键也可随时回到本页',
        '§7想查具体合成配料，在 JEI 指向物品按 R / U'
      ]);
    }
  });

  // ==================== #6 skills — 十六系技能（0 踩底栏 y=5！） ====================
  XHCore.pages.register('skills', {
    title: '十六系技能',
    render: function (gui, st, p) {
      var layout = [
        // y=1：生活采集 6 系
        { id: 'mining', x: 1, y: 1 }, { id: 'foraging', x: 2, y: 1 }, { id: 'farming', x: 3, y: 1 },
        { id: 'fishing', x: 5, y: 1 }, { id: 'husbandry', x: 6, y: 1 }, { id: 'cuisine', x: 7, y: 1 },
        // y=2：工坊与奥法 5 系
        { id: 'engineering', x: 2, y: 2 }, { id: 'crafting', x: 3, y: 2 }, { id: 'enchanting', x: 4, y: 2 },
        { id: 'sorcery', x: 5, y: 2 }, { id: 'spellcraft', x: 6, y: 2 },
        // y=3：战斗与秘境 5 系
        { id: 'combat', x: 2, y: 3 }, { id: 'hunting', x: 3, y: 3 }, { id: 'alchemy', x: 4, y: 3 },
        { id: 'runecrafting', x: 5, y: 3 }, { id: 'dungeoneering', x: 6, y: 3 }
      ];
      var selectedId = st.tab || 'mining';
      var selectedInfo = null;
      var sumLv = 0, cnt = 0;

      layout.forEach(function (slot) {
        var info = U.safe('技能 ' + slot.id, function () { return LDSkills.info(p, slot.id); }, null);
        if (!info) return;
        sumLv += Number(info.level || 0); cnt++;
        var isSel = slot.id === selectedId;
        if (isSel) selectedInfo = info;
        var eff = typeof LDSkills.effectiveLevel === 'function' ? LDSkills.effectiveLevel(p, slot.id) : info.level;
        var cur = Number(info.current || 0), need = Number(info.required || 0);
        var lines = [
          '§a等级：Lv.' + info.level + (eff < info.level ? (' §7（本阶有效 Lv.' + eff + '）') : ''),
          need > 0 ? ('§7进度：' + XHCore.text.progressBar(cur, need, 8) + ' ' + cur + '/' + need) : '§6已达当前最高级',
          info.bonus ? ('§f生效：' + info.bonus) : '§7随等级稳步提升对应专长收益',
          '§e左键：在下方展开本系涨级窍门'
        ];
        U.put(gui, st, p, slot.x, slot.y, U.CAT_ICON[slot.id] || 'minecraft:paper', (isSel ? '§6§l▶ ' : '§e') + info.name, lines, {
          glint: isSel,
          onLeft: function () { st.tab = slot.id; U.refresh(gui, st, p); }
        });
      });

      st._headerIcon = 'minecraft:experience_bottle';
      st._headerLines = ['§7平均等级：§aLv.' + (cnt ? (sumLv / cnt).toFixed(1) : '0.0') + ' §7（共 16 系）'];

      // y=4 选中技能详览 + 首作记录 + 上限阶梯
      var tipLines = selectedInfo && selectedInfo.how ? ['§f' + selectedInfo.how] : ['§7从事对应采集、制作、施法或战斗即可自然升级'];
      U.put(gui, st, p, 2, 4, 'minecraft:paper', '§6如何精进：' + (selectedInfo ? selectedInfo.name : '采矿'), tipLines.concat([
        '§7升级自动获得铜钱与专属属性，无需手动加点'
      ]));

      U.put(gui, st, p, 4, 4, 'minecraft:crafting_table', '§e工艺与料理首作记录', [
        '§7首次亲手制作新工艺或烹饪新佳肴均获额外经验',
        '§7多尝试各模组特色配方与美食吧！'
      ]);

      U.put(gui, st, p, 6, 4, 'minecraft:nether_star', '§b阶位技能上限说明', [
        '§7一至十阶有效上限随文明步步放开至 Lv.60',
        '§7超出本阶上限的积累经验绝不浪费，晋升即释放'
      ]);
    }
  });

  // ==================== #7 collections — 风物收藏（含一键安全上交） ====================
  function promotionReservedMap(p) {
    var map = {};
    try {
      if (typeof LDCollections !== 'undefined' && LDCollections.reservation) {
        var r = LDCollections.reservation(p);
        if (r) Object.keys(r).forEach(function (k) { map[k] = Number(r[k] || 0); });
      }
    } catch (err) {}
    return map;
  }

  function scanSurplusCollections(p) {
    var reserved = promotionReservedMap(p);
    var list = [];
    if (typeof LDCollections === 'undefined' || !LDCollections.cfg || !LDCollections.cfg.items) return list;
    Object.keys(LDCollections.cfg.items).forEach(function (key) {
      var def = LDCollections.cfg.items[key];
      var have = invCountPlain(p, def.item);
      var keep = Number(reserved[def.item] || 0);
      var surplus = Math.max(0, have - keep);
      if (surplus > 0) {
        list.push({ key: key, item: def.item, name: def.name || key, have: have, keep: keep, surplus: surplus, skill: def.skill });
      }
    });
    return list;
  }

  XHCore.pages.register('collections', {
    title: '风物收藏',
    render: function (gui, st, p) {
      var pts = typeof LDCollections !== 'undefined' ? LDCollections.points(p) : 0;
      var maxPts = typeof LDCollections !== 'undefined' ? LDCollections.maxPoints() : 0;
      st._headerIcon = 'minecraft:item_frame';
      st._headerLines = ['§a收藏点：' + pts + ' / ' + maxPts];

      var skills = ['mining', 'engineering', 'farming', 'combat', 'fishing', 'husbandry', 'sorcery'];
      skills.forEach(function (sk, i) {
        var name = LDCollections.skillName ? LDCollections.skillName(sk) : sk;
        U.put(gui, st, p, 1 + i, 1, U.CAT_ICON[sk] || 'minecraft:chest', '§e' + name + '收藏', [
          '§7查看本系全部风物收藏与直交进度',
          '§e左键：进入「' + name + '」收藏详情'
        ], { onLeft: function () { U.go(gui, st, p, 'collection_detail', { tab: sk }); } });
      });

      // y=2..3 10 档收藏点里程碑（消化原 col_points 页）
      var milestones = LDCollections.milestones ? LDCollections.milestones() : [];
      var claimedCount = LDCollections.claimedMilestones ? LDCollections.claimedMilestones(p) : 0;
      milestones.slice(0, 10).forEach(function (m, i) {
        var x = 2 + (i % 5), y = i < 5 ? 2 : 3;
        var isClaimed = i < claimedCount;
        var canClaim = !isClaimed && pts >= Number(m.points || 0);
        var icon = isClaimed ? 'minecraft:lime_dye' : canClaim ? 'minecraft:gold_ingot' : 'minecraft:gray_dye';
        U.put(gui, st, p, x, y, icon, (isClaimed ? '§a✔ ' : canClaim ? '§6★ ' : '§7') + '里程碑 #' + (i + 1) + '（' + m.points + ' 点）', [
          '§7奖励：' + (m.label || ('铜钱 ' + U.formatCoins(m.coins || 0))),
          isClaimed ? '§a已领取' : canClaim ? '§a已达标！自动计入奖励' : ('§7还差 ' + (m.points - pts) + ' 收藏点')
        ], { glint: canClaim });
      });

      // y=4 一键安全上交全部富余（自动锁定晋升用料 + 双态确认）
      var surplus = scanSurplusCollections(p);
      var totalCount = surplus.reduce(function (acc, r) { return acc + r.surplus; }, 0);
      var previewNames = surplus.slice(0, 3).map(function (r) { return r.name + '×' + r.surplus; }).join('、');
      if (surplus.length > 0) {
        U.putConfirmable(gui, st, p, 4, 4, 'minecraft:hopper', '§6一键上交富余收藏（' + surplus.length + ' 项）', [
          '§a检测到背包可交富余：共 ' + totalCount + ' 份',
          '§7包含：' + previewNames + (surplus.length > 3 ? ' 等' : ''),
          '§6🔒 已自动保留晋升所需材料',
          '§e左键：二次确认后一键上交'
        ], 'col_bulk_all', '一键上交全部富余收藏', '将上交 ' + surplus.length + ' 种富余收藏（共 ' + totalCount + ' 份，晋升料已保留）', true, function () {
          U.act(gui, st, p, function () {
            var done = 0, sum = 0;
            surplus.forEach(function (r) {
              try {
                var q = LDCollections.quote(p, r.key, r.surplus);
                if (q && q.amount > 0) { LDCollections.deposit(p, q); done++; sum += q.amount; }
              } catch (err) {}
            });
            if (!done) throw Error('当前没有可上交的富余收藏');
            return '已上交 ' + done + ' 种收藏（共 ' + sum + ' 份），晋升料已完整保留';
          });
        }, { glint: true });
      } else {
        U.put(gui, st, p, 4, 4, 'minecraft:hopper', '§7一键上交富余收藏', [
          '§7当前背包暂无可上交的富余收藏品',
          '§6🔒 当前晋升所需材料会自动锁定保护'
        ]);
      }
    }
  });

  // ==================== #8 collection_detail — 收藏 · <系名>（2 步直交） ====================
  XHCore.pages.register('collection_detail', {
    title: function (st) {
      var sk = st.tab || 'mining';
      var name = (typeof LDCollections !== 'undefined' && LDCollections.skillName) ? LDCollections.skillName(sk) : sk;
      return '收藏 · ' + name;
    },
    render: function (gui, st, p) {
      var skills = ['mining', 'engineering', 'farming', 'combat', 'fishing', 'husbandry', 'sorcery'];
      var curSkill = st.tab && skills.indexOf(st.tab) >= 0 ? st.tab : 'mining';
      st.tab = curSkill;
      if (!st.unlockedProtect) st.unlockedProtect = {};

      // y=1 7 系快速切换标签
      skills.forEach(function (sk, i) {
        var nm = LDCollections.skillName ? LDCollections.skillName(sk) : sk;
        U.put(gui, st, p, 1 + i, 1, U.CAT_ICON[sk] || 'minecraft:chest', (sk === curSkill ? '§6§l▶ ' : '§e') + nm, [
          '§e左键：切换至「' + nm + '」收藏'
        ], {
          glint: sk === curSkill,
          onLeft: function () { st.tab = sk; st.pageIdx = 0; st.confirm = null; U.refresh(gui, st, p); }
        });
      });

      var reserved = promotionReservedMap(p);
      var allKeys = Object.keys(LDCollections.cfg.items || {}).filter(function (k) {
        return LDCollections.cfg.items[k].skill === curSkill;
      });
      var pageSize = 21;
      var totalPages = Math.max(1, Math.ceil(allKeys.length / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;
      var slice = allKeys.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize);

      slice.forEach(function (key, i) {
        var def = LDCollections.cfg.items[key];
        var info = U.safe('收藏项 ' + key, function () { return LDCollections.info(p, key); }, { count: 0, tier: 0, next: 0 });
        var have = invCountPlain(p, def.item);
        var keep = st.unlockedProtect[key] ? 0 : Number(reserved[def.item] || 0);
        var canGive = Math.max(0, have - keep);
        var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
        var lockMark = keep > 0 ? ' §6🔒' : '';
        var tName = LDCollections.tierName ? LDCollections.tierName(info.tier || 0) : ('T' + (info.tier || 0));
        var lines = [
          '§a当前：' + tName + '（已交 ' + (info.count || 0) + (info.next ? (' / ' + info.next) : ' · 满档') + '）',
          '§7背包持有：' + have + (keep > 0 ? ('  §6🔒 晋升预留：' + keep) : ''),
          canGive > 0 ? ('§a可交富余：' + canGive + ' 份') : '§8暂无可交富余',
          '§e左键：交 1 份  §7|  §eShift+左：交全部富余'
        ];
        if (reserved[def.item] > 0) {
          lines.push(st.unlockedProtect[key] ? '§c右键：恢复晋升留料保护' : '§7右键：临时解除本品预留锁');
        }
        var doDeposit = function (amount) {
          U.act(gui, st, p, function () {
            if (amount <= 0) throw Error(keep > 0 ? '背包余量均已锁定给文明晋升（右键可临时解锁）' : '背包里没有这项物品');
            var q = LDCollections.quote(p, key, amount);
            if (!q || q.amount <= 0) throw Error('当前无法上交该项收藏');
            LDCollections.deposit(p, q);
            return '已上交 ' + (def.name || key) + ' ×' + q.amount;
          });
        };
        U.put(gui, st, p, x, y, def.item, Text.of('§e').append(U.itemName(def.item)).append(Text.of(lockMark)), lines, {
          glint: (info.tier || 0) >= 5,
          onLeft: function () { doDeposit(Math.min(1, canGive)); },
          onShiftLeft: function () {
            if (canGive >= 64) {
              U.confirmGate(gui, st, p, 'col_shift_' + key, '批量上交 ' + (def.name || key) + ' ×' + canGive, '将一次性上交 ' + canGive + ' 份', function () { doDeposit(canGive); });
            } else {
              doDeposit(canGive);
            }
          },
          onRight: reserved[def.item] > 0 ? function () {
            st.unlockedProtect[key] = !st.unlockedProtect[key];
            U.setLast(p, true, st.unlockedProtect[key] ? '已临时解除该品晋升留料保护' : '已恢复该品晋升留料保护');
            U.refresh(gui, st, p);
          } : null
        });
      });
    }
  });

  // ==================== #9 museum — 薪火典藏与图志 ====================
  XHCore.pages.register('museum', {
    title: '薪火典藏与图志',
    render: function (gui, st, p) {
      var cats = (typeof LDMuseum !== 'undefined' && LDMuseum.status) ? LDMuseum.status(p) : [];
      var curTab = st.tab || (cats[0] ? cats[0].id : 'food');
      st.tab = curTab;
      var onlyMissing = st.onlyMissing !== false; // 默认优先显示未登记，点页头可切换

      var totalReg = 0, totalAll = 0;
      cats.forEach(function (r) { totalReg += Number(r.registered || 0); totalAll += Number(r.total || 0); });
      var bag = typeof LDMuseum !== 'undefined' ? LDMuseum.bagStatus(p) : { count: 0, total: 0, bonus: '无' };
      st._headerIcon = 'minecraft:bookshelf';
      st._headerLines = [
        '§a总登记：' + totalReg + ' / ' + totalAll + '  §7|  §e饰品袋：' + bag.count + ' 件',
        '§f饰品袋加成：' + bag.bonus,
        '§7当前筛选：' + (onlyMissing ? '仅看未登记' : '查看全部')
      ];

      // y=1 5 类典藏 + 图志 + 一键登记
      var tabIcons = {
        food: 'farmersdelight:chicken_sandwich', fish: 'minecraft:cod',
        spell: 'irons_spellbooks:common_ink', relic: 'minecraft:amethyst_shard', creature: 'minecraft:bone'
      };
      cats.slice(0, 5).forEach(function (r, i) {
        U.put(gui, st, p, 1 + i, 1, tabIcons[r.id] || 'minecraft:paper', (curTab === r.id ? '§6§l▶ ' : '§e') + r.name, [
          '§a已登记：' + r.registered + ' / ' + r.total,
          '§7还差：' + r.missing.length + ' 种',
          '§e左键：切换查看此分类'
        ], {
          glint: curTab === r.id,
          onLeft: function () { st.tab = r.id; st.pageIdx = 0; U.refresh(gui, st, p); }
        });
      });

      U.put(gui, st, p, 6, 1, 'minecraft:filled_map', (curTab === 'atlas' ? '§6§l▶ ' : '§e') + '遗迹图志与筛选', [
        '§7查看已探访的实地遗迹与秘境发现',
        '§e左键：打开遗迹图志  §7|  §e右键：切换筛选(未登/全部)'
      ], {
        glint: curTab === 'atlas',
        onLeft: function () { st.tab = 'atlas'; st.pageIdx = 0; U.refresh(gui, st, p); },
        onRight: function () { st.onlyMissing = !onlyMissing; st.pageIdx = 0; U.refresh(gui, st, p); }
      });

      var unlocked = typeof LDMuseum !== 'undefined' && LDMuseum.unlocked(p);
      U.put(gui, st, p, 7, 1, unlocked ? 'minecraft:glow_item_frame' : 'minecraft:barrier', '§6一键登记背包藏品', [
        unlocked ? '§a扫描背包登记全部未收录藏品与饰品' : ('§c' + (LDMuseum.unlockText ? LDMuseum.unlockText(p) : '等级未达')),
        '§7只录入名册，绝不消耗原物品',
        unlocked ? '§e左键：一键登记（免确认）' : '§8升级后解锁'
      ], {
        glint: unlocked,
        onLeft: unlocked ? function () {
          U.act(gui, st, p, function () {
            var beforeBag = LDMuseum.bagStatus(p).count;
            var added = LDMuseum.register(p);
            var xp = added.reduce(function (n, r) { return n + r.xp; }, 0);
            var bagDiff = LDMuseum.bagStatus(p).count - beforeBag;
            var msg = [];
            if (added.length) msg.push('新登记 ' + added.length + ' 种藏品（+' + xp + ' 经验）');
            if (bagDiff) msg.push('饰品袋新收 ' + bagDiff + ' 件');
            return msg.length ? (msg.join('，') + '，原物保留') : '当前背包没有新的未登记藏品';
          });
        } : null
      });

      // y=2..4 分页内容
      if (curTab === 'atlas') {
        var dg = typeof XHDungeonStudy !== 'undefined' ? U.safe('地牢统计', function () { return XHDungeonStudy.progress(p); }, null) : null;
        if (dg && dg.names) {
          dg.names.forEach(function (nm, i) {
            U.put(gui, st, p, 2 + i * 2, 2, 'minecraft:filled_map', '§e暮色遗迹 · ' + nm, [
              '§a已实地发现：' + dg.counts[i] + ' / 20 处',
              '§7踏入遗迹核心自动记入，每处 +120 地牢经验'
            ]);
          });
        }
        U.put(gui, st, p, 4, 3, 'minecraft:compass', '§6世界足迹总览', [U.footprints(p)]);
        return;
      }

      var curCat = cats.filter(function (c) { return c.id === curTab; })[0];
      if (!curCat) return;
      var cfgCat = (LDMuseum.cfg.categories || []).filter(function (c) { return c.id === curTab; })[0];
      var list = onlyMissing ? curCat.missing : (cfgCat ? cfgCat.items : curCat.missing);
      var pageSize = 21;
      var totalPages = Math.max(1, Math.ceil(list.length / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;
      var missingSet = {};
      curCat.missing.forEach(function (id) { missingSet[id] = true; });
      if (!list.length) {
        U.put(gui, st, p, 4, 3, 'minecraft:emerald', '§a本分类已全部典藏圆融！', ['§7右键右上「遗迹图志」可切换查看全部已登记名录'], { glint: true });
        return;
      }
      list.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (id, i) {
        var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
        var isMiss = !!missingSet[id];
        U.put(gui, st, p, x, y, id, Text.of(isMiss ? '§e' : '§a✔ ').append(U.itemName(id)), [
          isMiss ? '§7尚未登记 · 放入背包点右上角一键登记' : '§a已录入薪火典藏名册',
          '§7登记只记名册，绝不消耗原物'
        ], { glint: !isMiss });
      });
    }
  });

  // ==================== #10 hearth — 心火炉 ====================
  XHCore.pages.register('hearth', {
    title: '心火炉',
    render: function (gui, st, p) {
      var minLv = Number(LDHearth.cfg.min_level || 60);
      var curLv = Number(LDLevel.level(p) || 0);
      var missingLv = Math.max(0, minLv - curLv);
      var tinder = LDHearth.tinder(p);
      st._headerIcon = 'kubejs:hearth';
      st._headerLines = ['§7行囊火种：§e' + tinder + ' 枚'];

      U.put(gui, st, p, 4, 1, 'kubejs:tinder', '§6行囊火种：' + tinder + ' 枚', [
        missingLv > 0 ? ('§c薪火 Lv.' + minLv + ' 开炉（还差 ' + missingLv + ' 级）') : '§a心火炉已开！点击下方五系投火温养',
        '§7五系独立叠加，永久生效不随死亡清零'
      ]);

      LDHearth.BRANCHES.forEach(function (key, i) {
        var b = LDHearth.cfg.branches[key];
        var n = LDHearth.level(p, key);
        var eff = XHCombat.hearthLevel(p, n);
        var canInvest = XHCombat.hearthLevel(p, n + 1) >= n + 1;
        var need = LDHearth.cost(n + 1);
        var pct = (LDHearth.effect(key, eff) * 100).toFixed(2) + '%';
        var nextPct = (LDHearth.effect(key, n + 1) * 100).toFixed(2) + '%';
        var lines = [
          '§a当前：Lv.' + n + (eff < n ? (' §7（本阶有效 Lv.' + eff + '）') : ''),
          '§f已生效：' + b.label + ' +' + pct
        ];
        if (!canInvest) {
          lines.push('§c已达本阶心火上限，晋升后开放更高档');
        } else {
          lines.push('§7下一级：' + b.label + ' +' + nextPct + '（需 ' + need + ' 火种）');
          lines.push(missingLv > 0 ? ('§cLv.' + minLv + ' 开炉后可投') : '§e左键：投入 ' + need + ' 枚火种温养 1 级');
        }
        U.put(gui, st, p, 2 + i, 2, b.icon, '§6' + b.name + ' · 心火 Lv.' + n, lines, {
          glint: n > 0,
          onLeft: (canInvest && missingLv === 0) ? function () {
            var reason = LDHearth.invest(p, key);
            var ok = reason === null;
            var nextLv = LDHearth.level(p, key);
            var msg = ok ? (b.name + ' · 心火升至 Lv.' + nextLv) : reason;
            U.setLast(p, ok, msg);
            if (ok && typeof XHFx !== 'undefined') XHFx.play(p, 'hearth', { branch: b.name, level: nextLv });
            else if (!ok && typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + msg);
            U.refresh(gui, st, p);
          } : null
        });

        // y=3 节点里程碑预览
        var nodeLines = (b.nodes || []).map(function (node) {
          return (eff >= Number(node.level) ? '§a✔ ' : '§7○ ') + 'Lv.' + node.level + '：' + node.label;
        });
        var allNodes = (b.nodes || []).length > 0 && (b.nodes || []).every(function (nd) { return eff >= Number(nd.level); });
        U.put(gui, st, p, 2 + i, 3, 'minecraft:soul_lantern', '§e' + b.name + ' · 节点加成', nodeLines, { glint: allNodes });
      });

      U.put(gui, st, p, 4, 4, 'kubejs:hearth', '§6心火温养说明', [
        '§7每次点击投入 1 级火种，免二次确认',
        '§7超本阶上限的投入会完整保留，晋升自动生效'
      ]);
    }
  });
})();
