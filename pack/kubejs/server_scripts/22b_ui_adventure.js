// 薪火 · 菜单域二：荒原猎场、秘境试炼、讨伐门与纪元、首领悬赏录、淬火炉台（#11–#14, #22）
(function () {
  var U = LDGui.ui;

  // ==================== #11 hunting — 荒原猎场 ====================
  XHCore.pages.register('hunting', {
    title: '荒原猎场 · 一至七区',
    render: function (gui, st, p) {
      st._headerIcon = 'minecraft:iron_sword';
      st._headerLines = ['§7七区梯度猎场 · 钱包与背包自动联算通行费'];

      var zones = [
        { key: 'hunting_1', x: 1, y: 1, icon: 'minecraft:iron_sword', fallbackName: '一区 · 古原前哨', tip: '一阶起步 · 产淬火石 I · 营地有免费回城碑' },
        { key: 'hunting_2', x: 3, y: 1, icon: 'minecraft:shield', fallbackName: '二区 · 迷雾幽林', tip: '二阶开拓 · 亡灵与林妖 · 产淬火石 II–III' },
        { key: 'hunting_3', x: 5, y: 1, icon: 'minecraft:blaze_powder', fallbackName: '三区 · 赤岩裂谷', tip: '三阶精工 · 高温地带备冷饮 · 产淬火石 IV' },
        { key: 'hunting_4', x: 7, y: 1, icon: 'minecraft:ender_pearl', fallbackName: '四区 · 瘴泽遗城', tip: '四阶启灵 · 剧毒沼泽备解毒茶 · 产淬火石 V' },
        { key: 'hunting_5', x: 2, y: 2, icon: 'minecraft:snowball', fallbackName: '五区 · 双线霜瘴原', tip: '五阶远征 · 北寒南瘴 · 产淬火石 VI–VII' },
        { key: 'hunting_6', x: 4, y: 2, icon: 'minecraft:netherite_axe', fallbackName: '六区 · 重甲荒原', tip: '六阶御能 · 高阶重甲集群 · 产淬火石 VIII' },
        { key: 'hunting_7', x: 6, y: 2, icon: 'minecraft:netherite_sword', fallbackName: '七区 · 烬界禁地', tip: '八阶化境 · 终局深渊猎场 · 产淬火石 IX–X' }
      ];
      var servicesCfg = (typeof LDServices !== 'undefined' && LDServices.cfg && LDServices.cfg.services) || {};
      var threshold = U.confirmThreshold(p);

      zones.forEach(function (z) {
        if (!servicesCfg[z.key]) {
          U.put(gui, st, p, z.x, z.y, z.icon, '§7' + z.fallbackName, [
            '§7' + z.tip,
            '§8该猎场分区即将开放'
          ]);
          return;
        }
        var offer = U.safe('猎场报价 ' + z.key, function () { return LDServices.preview(p, z.key); }, null);
        if (!offer) return;
        var cost = Number(offer.cost || 0);
        var needConfirm = cost >= threshold;
        var lines = [
          '§7' + z.tip,
          cost === 0 ? '§a★ 本次免费出发！' : ('§6费用：' + U.formatCoins(cost) + ' §7（原价 ' + U.formatCoins(offer.base) + '，含等级折扣）'),
          offer.available ? (needConfirm ? '§e左键：二次确认后出发' : '§e左键：立即出发前往营地') : ('§c' + (offer.reason || '暂不可前往'))
        ];
        if (!offer.available) {
          U.put(gui, st, p, z.x, z.y, z.icon, '§c' + offer.name, lines);
          return;
        }
        U.putConfirmable(gui, st, p, z.x, z.y, offer.icon || z.icon, '§6' + offer.name, lines,
          'hunt_' + z.key, '前往 ' + offer.name, '将扣除通行费 ' + U.formatCoins(cost) + '（自动联算钱包）',
          needConfirm, function () {
            U.close(p);
            try {
              var q = LDServices.quote(p, z.key);
              var msg = String(LDServices.confirm(p, q.id));
              U.setLast(p, true, msg);
              if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: offer.name, subtitle: '祝猎途顺遂，营地石碑可免费回城' });
            } catch (err) {
              var m = U.failureMessage(err);
              U.setLast(p, false, m);
              if (typeof XHFx !== 'undefined') XHFx.play(p, 'denied', { message: '§c' + m, throttleKey: 'hunt_go' });
              else p.tell(U.red(m));
            }
          }, { glint: cost === 0 });
      });

      U.put(gui, st, p, 2, 4, 'cold_sweat:filled_waterskin', '§b远征战前提醒', [
        '§7三区炎热备冷饮，四区瘴毒备解毒茶，五区极寒备热汤',
        '§7各区营地均配有床、工作台与免费回主城石碑',
        '§7猎场内禁设家与私放石碑'
      ]);

      var pending = typeof LDServices !== 'undefined' && LDServices.receipt ? LDServices.receipt(p) : null;
      if (pending && (pending.state === 'paid' || pending.state === 'travelling')) {
        U.put(gui, st, p, 4, 4, 'minecraft:ender_pearl', '§a继续未完行程 / 退回票款', [
          '§f行程：' + pending.name + '（已付 ' + U.formatCoins(pending.cost) + '）',
          '§e左键：继续出发（不再扣费）',
          pending.state === 'paid' ? '§7右键：取消并全额退回钱包' : '§8已出发无法退款'
        ], {
          glint: true,
          onLeft: function () {
            U.close(p);
            try {
              var msg = String(LDServices.confirm(p, pending.id));
              U.setLast(p, true, msg);
              if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: pending.name });
            } catch (err) {
              var m = U.failureMessage(err);
              if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + m);
            }
          },
          onRight: pending.state === 'paid' ? function () {
            U.act(gui, st, p, function () { return LDServices.refund(p, pending.id); });
          } : null
        });
      }

      U.put(gui, st, p, 6, 4, 'minecraft:enchanted_book', '§6翻阅猎场生态图鉴', [
        '§7查看各区怪物出没、掉落与备品指南',
        '§e左键：翻开《薪火录》'
      ], { onLeft: function () { U.openChronicle(p); } });
    }
  });

  // ==================== #12 dungeon — 秘境试炼 ====================
  XHCore.pages.register('dungeon', {
    title: '秘境试炼',
    render: function (gui, st, p) {
      var v = typeof XHTrialDungeon !== 'undefined' && XHTrialDungeon.view ? U.safe('密室状态', function () { return XHTrialDungeon.view(p); }, null) : null;
      var dg = typeof XHDungeonStudy !== 'undefined' ? U.safe('暮色遗迹', function () { return XHDungeonStudy.progress(p); }, null) : null;
      st._headerIcon = 'minecraft:trial_key';
      st._headerLines = ['§7今日密室成长场次：§e' + (v ? v.dailyCount : 0) + ' / ' + (v ? v.dailyMax : 5)];

      if (v && v.active) {
        U.put(gui, st, p, 4, 1, v.ominous ? 'minecraft:ominous_trial_key' : 'minecraft:trial_key',
          '§a进行中 · ' + (v.ominous ? '凶兆试炼密室' : '常规试炼密室'), [
            '§f已清区段：§e' + v.cleared + ' / ' + v.roomsTotal + '  §7|  疾风人：' + (v.breeze ? '§a已击败' : '§e待击败'),
            '§7已耗时：§f' + v.elapsedText + '  §7|  倒地：§f' + v.deaths + ' 次',
            '§7队伍人数：§f' + v.members + ' / ' + v.maxPlayers + '  §7|  寻宝支线：' + (v.side ? '§a已完成' : '§7可选')
          ], { glint: true });
      } else {
        U.put(gui, st, p, 4, 1, 'minecraft:trial_key', '§e随时可开启秘境试炼', [
          '§7进入主世界试炼密室后，点击下方按钮即可开局',
          '§7无需手敲任何命令，全队共享评级与成长经验'
        ]);
      }

      U.put(gui, st, p, 2, 2, 'minecraft:trial_key', '§a开启常规秘境试炼', [
        '§7适合单人或好友小队常规攻克试炼密室',
        '§7完成 2 处不同区段刷怪笼并开常规宝库结算',
        '§e左键：立即开启常规试炼'
      ], {
        onLeft: function () {
          U.close(p);
          try { XHTrialDungeon.start(p, false); }
          catch (err) {
            var m = U.failureMessage(err);
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + m);
            else p.tell(U.red(m));
          }
        }
      });

      U.put(gui, st, p, 4, 2, 'minecraft:ominous_trial_key', '§6开启凶兆秘境试炼', [
        '§6高阶挑战 · 额外 +90 地牢经验与高阶宝库战利品',
        '§7请先备好试炼之兆或凶兆钥匙',
        '§e左键：立即开启凶兆试炼'
      ], {
        onLeft: function () {
          U.close(p);
          try { XHTrialDungeon.start(p, true); }
          catch (err) {
            var m = U.failureMessage(err);
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + m);
            else p.tell(U.red(m));
          }
        }
      });

      if (v && v.active && !v.away) {
        U.putConfirmable(gui, st, p, 6, 2, 'minecraft:red_dye', '§c安全撤离当前试炼', [
          '§7放弃本场评级结算并退出挑战队列',
          '§7你在密室里开出的原生物品完整保留',
          '§e左键：二次确认后撤离'
        ], 'dungeon_leave', '撤离当前秘境试炼', '撤离后本场挑战将立即结束', true, function () {
          U.act(gui, st, p, function () { XHTrialDungeon.leave(p); return '已安全退出本场秘境试炼'; });
        });
      } else {
        U.put(gui, st, p, 6, 2, 'minecraft:ender_pearl', v && v.away ? '§a续接中断的试炼' : '§b加入附近队友的试炼', [
          v && v.away ? '§a检测到你有暂离中的秘境挑战，点击立即续接' : '§7靠近发起者 12 格内且首间未开打前可一键加入',
          '§e左键：立即' + (v && v.away ? '续接' : '加入')
        ], {
          glint: !!(v && v.away),
          onLeft: function () {
            U.close(p);
            try {
              if (v && v.away) XHTrialDungeon.resume(p);
              else XHTrialDungeon.join(p);
            } catch (err) {
              var m = U.failureMessage(err);
              if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + m);
              else p.tell(U.red(m));
            }
          }
        });
      }

      // y=3 暮色森林三大遗迹自动探访进度
      var ruins = [
        { x: 2, icon: 'twilightforest:naga_scale', name: '娜迦庭院', count: dg ? dg.counts[0] : 0 },
        { x: 4, icon: 'minecraft:skeleton_skull', name: '巫妖塔', count: dg ? dg.counts[1] : 0 },
        { x: 6, icon: 'minecraft:chiseled_stone_bricks', name: '黑暗高塔', count: dg ? dg.counts[2] : 0 }
      ];
      ruins.forEach(function (r) {
        U.put(gui, st, p, r.x, 3, r.icon, '§e暮色遗迹 · ' + r.name, [
          '§a已自动记录：' + r.count + ' / 20 处',
          '§7踏入遗迹核心自动入账 +120 地牢探索经验',
          '§7无需输入任何指令，每处独立计分'
        ], { glint: r.count >= 20 });
      });

      U.put(gui, st, p, 4, 4, 'minecraft:gold_ingot', '§6秘境试炼评级规则', [
        '§7基础 100 分：10 分钟内通关保满分，倒地每次 -10 分',
        '§7A / B / C 评级赠 240 / 210 / 180 经验',
        '§7协作 +60 · 凶兆 +90 · 寻宝支线 +60（每日最多 5 场）'
      ]);
    }
  });

  // ==================== #13 gates — 讨伐门与纪元挑战 ====================
  XHCore.pages.register('gates', {
    title: '讨伐门与纪元挑战',
    render: function (gui, st, p) {
      var curTab = st.tab || 'starter';
      st.tab = curTab;
      st._headerIcon = 'minecraft:ender_eye';
      st._headerLines = ['§7合成门珍珠后于开阔空地右键地面开启波次讨伐'];

      var tabs = [
        { id: 'starter', x: 1, icon: 'kubejs:mark_bone', name: '初阶讨伐门' },
        { id: 'deep', x: 2, icon: 'minecraft:ender_eye', name: '深层与远征门' },
        { id: 'boss', x: 3, icon: 'minecraft:wither_skeleton_skull', name: '首领召唤门' },
        { id: 'epoch', x: 4, icon: 'kubejs:epoch_relic_1', name: '初纪与无尽纪元' }
      ];
      tabs.forEach(function (t) {
        U.put(gui, st, p, t.x, 1, t.icon, (curTab === t.id ? '§6§l▶ ' : '§e') + t.name, [
          '§e左键：切换查看「' + t.name + '」'
        ], {
          glint: curTab === t.id,
          onLeft: function () { st.tab = t.id; st.pageIdx = 0; U.refresh(gui, st, p); }
        });
      });

      U.put(gui, st, p, 6, 1, 'kubejs:token_bone', '§e印记与讨伐令用途', [
        '§76 枚骸骨/腐朽/虚空印记可合初阶门珍珠',
        '§7通关所获 4 枚讨伐令可换镶孔符石、经验瓶与珍材'
      ]);
      U.put(gui, st, p, 7, 1, 'minecraft:paper', '§b如何开启讨伐门', [
        '§7在 JEI 搜「讨伐门」查钥匙珍珠配方',
        '§7找一片宽敞平坦空地右键地面即可开启挑战'
      ]);

      if (curTab === 'epoch') {
        var ep = typeof LDEpoch !== 'undefined' && LDEpoch.status ? U.safe('纪元门', function () { return LDEpoch.status(p); }, null) : null;
        var epLines = ['§6十阶终局试炼 · 三王连战'];
        if (ep && ep.materials) {
          ep.materials.slice(0, 4).forEach(function (m) {
            epLines.push((m.missing ? '§c✗ ' : '§a✔ ') + (m.name || m.id) + ' ' + m.have + '/' + m.need);
          });
        } else {
          epLines.push('§7需要精密构件、奥术锭、星级主菜与焰魔锭');
        }
        epLines.push('§7通关掉落「初纪遗物·烬心」与顶级重锻珍材');
        U.put(gui, st, p, 2, 2, 'kubejs:epoch_relic_1', '§6§l初纪 · 终极三王门', epLines, { glint: true });
        U.put(gui, st, p, 4, 2, 'minecraft:nether_star', '§e无尽纪元 · 英雄连战', [
          '§7十阶「薪传」开启的多王连战玩法',
          '§7产出顶级重锻素材与全服荣誉纪录'
        ]);
        U.put(gui, st, p, 6, 2, 'minecraft:dragon_head', '§c无尽纪元 · 神话连战', [
          '§7面向十阶毕业神装的极限首领连战',
          '§7推荐携满级心火、+10 淬火与好友协同挑战'
        ]);
        return;
      }

      var allGates = U.cfg.gates || [];
      var filtered = allGates.filter(function (id) {
        if (curTab === 'starter') return /_(1|2)$/.test(id) && id.indexOf('boss_') < 0;
        if (curTab === 'boss') return id.indexOf('boss_') >= 0;
        return !/_(1|2)$/.test(id) && id.indexOf('boss_') < 0;
      });
      var pageSize = 21;
      var totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;

      filtered.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (gid, i) {
        var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
        var keyName = gid.replace(':', '.');
        var icon = curTab === 'boss' ? 'minecraft:wither_skeleton_skull' : curTab === 'deep' ? 'minecraft:ender_eye' : 'gateways:gate_pearl';
        U.put(gui, st, p, x, y, icon, Text.of('§6').append(Text.translate(keyName)), [
          '§7在 JEI 搜索本门名可看具体合成钥匙配方',
          '§7合成珍珠后于开阔空地右键地面开启波次'
        ]);
      });
    }
  });

  // ==================== #14 bosses — 首领悬赏录 ====================
  XHCore.pages.register('bosses', {
    title: '首领悬赏录',
    render: function (gui, st, p) {
      var rows = U.bossRows(p);
      var killedTypes = rows.filter(function (r) { return r.count > 0; }).length;
      st._headerIcon = 'minecraft:wither_skeleton_skull';
      st._headerLines = ['§a已首杀：' + killedTypes + ' / ' + rows.length + ' 位首领'];

      // y=1 本周三位轮值悬赏首领（可一键领赏！）
      var bounties = LDShop.bounties ? LDShop.bounties() : [];
      bounties.slice(0, 3).forEach(function (b, i) {
        var state = LDShop.bountyState(p, b.id);
        var loc = LDShop.bountyLocation ? LDShop.bountyLocation(b.id) : '野外探索';
        var canClaim = state === '可领取';
        var claimed = state === '已领取';
        var icon = canClaim ? 'minecraft:gold_ingot' : claimed ? 'minecraft:lime_dye' : 'minecraft:bell';
        var lines = [
          '§7所在：§f' + (loc || '对应维度'),
          '§6本周赏金：骸骨印记 ×' + Number((U.levelCfg.bounty && U.levelCfg.bounty.reward && U.levelCfg.bounty.reward.count) || 3),
          canClaim ? '§a★ 已击败！点击立即领取本周悬赏' : claimed ? '§a✔ 本周赏金已领取' : '§e击败该首领后回到这里领赏'
        ];
        U.put(gui, st, p, 2 + i * 2, 1, icon, '§6本周悬赏 #' + (i + 1) + '：' + b.name, lines, {
          glint: canClaim,
          onLeft: canClaim ? function () {
            var ok = U.act(gui, st, p, function () { return LDShop.transact(p.server, p, 'bounty', b.id); });
            if (ok && typeof XHFx !== 'undefined') XHFx.play(p, 'boss_first_kill', { name: b.name, broadcast: false });
          } : null
        });
      });

      // y=2..4 27 位首领档案（按建议等级升序分页：21 + 6）
      var sorted = rows.slice().sort(function (a, b) { return (a.level || 0) - (b.level || 0); });
      var pageSize = 21;
      var totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;

      sorted.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (r, i) {
        var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
        var key = 'entity.' + r.id.replace(':', '.');
        var killed = r.count > 0;
        var loc = LDShop.bountyLocation ? LDShop.bountyLocation(r.id) : '';
        U.put(gui, st, p, x, y, killed ? 'minecraft:nether_star' : 'minecraft:wither_skeleton_skull',
          Text.of(killed ? '§a✔ ' : '§e').append(Text.translate(key)), [
            '§7建议薪火等级：§fLv.' + (r.level || 15),
            loc ? ('§7出没：§f' + loc) : '§7出没：世界探索',
            killed ? ('§a个人已击退：' + r.count + ' 次（首杀已得）') : '§e尚未首杀 · 首次击败赠丰厚薪火经验'
          ], { glint: killed });
      });
    }
  });

  // ==================== #22 quench — 淬火炉台（终结 40 次蹲右键！） ====================
  function nearSmithingTable(p, tablePos) {
    if (tablePos) {
      var dx = Number(p.x) - Number(tablePos.x);
      var dy = Number(p.y) - Number(tablePos.y);
      var dz = Number(p.z) - Number(tablePos.z);
      if (dx * dx + dy * dy + dz * dz <= 49) return true;
    }
    try {
      var bp = p.blockPosition();
      var lvl = p.serverLevel();
      for (var ox = -5; ox <= 5; ox++) {
        for (var oy = -3; oy <= 3; oy++) {
          for (var oz = -5; oz <= 5; oz++) {
            if (String(lvl.getBlock(bp.offset(ox, oy, oz)).id) === 'minecraft:smithing_table') return true;
          }
        }
      }
    } catch (err) {}
    return false;
  }

  XHCore.pages.register('quench', {
    title: '淬火炉台 · 锻造强化',
    render: function (gui, st, p) {
      var tablePos = st.params && st.params.tablePos ? st.params.tablePos : null;
      var atForge = nearSmithingTable(p, tablePos);
      var inspect = LDQuench.guiInspect(p, st.quenchSlot, st.quenchMode);
      st._headerIcon = 'minecraft:smithing_table';
      st._headerLines = [atForge ? '§a炉火正旺 · 可连续挥锤锻打' : '§e方案预演 · 靠近锻造台即可开锻'];

      var limit = inspect && !inspect.empty ? inspect.limit : 0;
      U.put(gui, st, p, 4, 1, 'minecraft:anvil', '§6当前阶位淬火上限：+' + limit, [
        '§a护肝铁律：失败绝不掉级、绝不碎装、绝不损耐久',
        '§7+1~+3 百分百稳成，+4 起每次失败自动累计保底',
        '§7晋升更高文明阶位可逐步解锁至 +10'
      ]);

      if (!inspect || inspect.empty) {
        U.put(gui, st, p, 2, 2, 'minecraft:barrier', '§c未找到可淬火装备', [
          '§7请将可强化的武器、工具或护甲放入主背包',
          '§7支持剑、斧、弓、法杖与四件护甲'
        ]);
        U.put(gui, st, p, 4, 4, 'minecraft:gray_dye', '§7暂无法锻打', ['§7先携带一件可淬火装备再来吧']);
        return;
      }

      st.quenchSlot = inspect.slot;
      var cands = inspect.candidates || [];
      var curIdx = 0;
      for (var ci = 0; ci < cands.length; ci++) {
        if (cands[ci].slot === inspect.slot) { curIdx = ci; break; }
      }

      // (2,2) 待淬装备（左/右一键切换背包中所有可淬装备！）
      U.put(gui, st, p, 2, 2, inspect.gear, inspect.gear.getHoverName(), [
        '§e当前淬火：+' + inspect.level + '  §7（共 ' + cands.length + ' 件可淬装备）',
        '§7位于背包第 ' + (inspect.slot + 1) + ' 格',
        cands.length > 1 ? '§e左键：下一件装备  §7|  §e右键：上一件' : '§7自动载入当前可淬装备'
      ], {
        glint: inspect.level > 0,
        onLeft: cands.length > 1 ? function () {
          st.quenchSlot = cands[(curIdx + 1) % cands.length].slot;
          st.quenchMode = null;
          U.refresh(gui, st, p);
        } : null,
        onRight: cands.length > 1 ? function () {
          st.quenchSlot = cands[(curIdx - 1 + cands.length) % cands.length].slot;
          st.quenchMode = null;
          U.refresh(gui, st, p);
        } : null
      });

      // (4,2) 淬火推演卡
      var kindNames = { attack: '§c赤焰 · 攻击', defense: '§9苍铁 · 防御', magic: '§d星芒 · 魔法' };
      if (inspect.maxed) {
        U.put(gui, st, p, 4, 2, 'minecraft:nether_star', '§6§l已臻满级 +10！', [
          '§a专精：' + (kindNames[inspect.kind] || inspect.kind),
          '§6这件神兵已达十重淬火巅峰'
        ], { glint: true });
      } else {
        var pityBar = XHCore.text.progressBar(inspect.failures, inspect.cap, 5, '§e', '§8');
        var chancePct = Math.round(inspect.chance * 100);
        U.put(gui, st, p, 4, 2, inspect.ready ? 'minecraft:blaze_powder' : 'minecraft:paper',
          '§6淬火推演：+' + inspect.level + ' → +' + inspect.nextLevel, [
            '§7专精：' + (kindNames[inspect.kind] || inspect.kind),
            '§f成功率：' + (chancePct >= 100 ? '§a100% 必成' : ('§e' + chancePct + '%')) + '  §7|  保底：' + pityBar + ' §7(' + inspect.failures + '/' + inspect.cap + ')',
            '§6手续费：' + U.formatCoins(inspect.fee) + ' §7(余额 ' + U.formatCoins(inspect.balance) + ')',
            inspect.lockedByStage ? ('§c当前阶位上限 +' + inspect.limit + '，晋升新阶后可续锻') : '§a失败不掉级、不损耐久，保底自动累积'
          ], { glint: inspect.guaranteed });
      }

      // (6,2) 所用淬火石（支持专精石 ↔ 鎏金通用石一键切换）
      if (!inspect.maxed && inspect.chosenStoneId) {
        var hasBoth = inspect.specCount > 0 && inspect.univCount > 0;
        var stLines = [
          inspect.chosenCount > 0 ? ('§a背包持有：' + inspect.chosenCount + ' 颗（每次耗 1 颗）') : '§c背包缺少此档淬火石！',
          '§7专精石：' + inspect.specCount + ' 颗  §8|  §7鎏金通用石：' + inspect.univCount + ' 颗',
          hasBoth ? '§e左键：在专精石与通用石间切换' : '§7自动扫描背包与副手，无需手塞副手'
        ];
        U.put(gui, st, p, 6, 2, inspect.chosenStoneId, Text.of('§e所用淬石：').append(U.itemName(inspect.chosenStoneId)), stLines, {
          glint: inspect.chosenCount > 0,
          onLeft: hasBoth ? function () {
            st.quenchMode = inspect.useUniversal ? inspect.kind : 'universal';
            U.refresh(gui, st, p);
          } : null
        });
      }

      // (3,3)/(5,3) +0 武器定专精按钮（赤焰攻 / 星芒魔）
      if (inspect.canSwitchMagic) {
        var isMagic = inspect.kind === 'magic';
        U.put(gui, st, p, 3, 3, 'kubejs:enhancement_attack_1', (isMagic ? '§7' : '§c§l▶ ') + '定专精：赤焰 · 攻击', [
          '§7提升近战与物理武器攻击伤害',
          '§e左键：选定赤焰攻击专精'
        ], { glint: !isMagic, onLeft: function () { st.quenchMode = 'attack'; U.refresh(gui, st, p); } });

        U.put(gui, st, p, 5, 3, 'kubejs:enhancement_magic_1', (isMagic ? '§d§l▶ ' : '§7') + '定专精：星芒 · 魔法', [
          '§7提升铁魔法主手法术强度（与攻击专精互斥）',
          '§e左键：选定星芒魔法专精'
        ], { glint: isMagic, onLeft: function () { st.quenchMode = 'magic'; U.refresh(gui, st, p); } });
      }

      U.put(gui, st, p, 2, 4, 'minecraft:shield', '§a护肝保底说明', [
        '§7钱包与背包自动联合扣费，无需取币',
        '§7连点锻打绝不因整理背包或捡物而失效'
      ]);

      // (4,4) 开始锻打主按钮（在锻造台旁允许丝滑连点！）
      var canHammer = atForge && inspect.ready;
      if (canHammer) {
        U.put(gui, st, p, 4, 4, 'minecraft:smithing_table', '§6§l🔨 开始锻打（冲击 +' + inspect.nextLevel + '）', [
          '§a条件齐全！钱包与淬火石均已就绪',
          '§7本次消耗：淬火石 ×1 + ' + U.formatCoins(inspect.fee),
          '§e左键：立即挥锤锻打（可连续点击）'
        ], {
          glint: true,
          onLeft: function () {
            U.act(gui, st, p, function () {
              var res = LDQuench.guiForge(p, inspect.slot, inspect.useUniversal ? 'universal' : inspect.kind, tablePos);
              return res.success
                ? ('淬火成功！升至 +' + res.level + '（耗 ' + U.formatCoins(res.fee) + '）')
                : ('火候稍欠，装备完好无损（保底 ' + res.failures + '/' + res.cap + '）');
            });
          }
        });
      } else {
        var why = inspect.maxed ? '已达满级 +10'
          : !atForge ? '请靠近任意锻造台（或潜行右键锻造台）开锻'
          : inspect.lockedByStage ? ('当前阶位上限 +' + inspect.limit)
          : inspect.chosenCount < 1 ? '背包缺少对应档位淬火石'
          : ('余额不足，需 ' + U.formatCoins(inspect.fee));
        U.put(gui, st, p, 4, 4, 'minecraft:gray_dye', '§7暂不可锻打', ['§c' + why, '§7可先在此预览属性、保底与所需材料']);
      }

      U.put(gui, st, p, 6, 4, 'minecraft:enchanted_book', '§b翻阅淬火与神化指南', [
        '§7查看各档淬火石产地与神化词条搭配',
        '§e左键：翻开《薪火录》'
      ], { onLeft: function () { U.openChronicle(p); } });
    }
  });
})();
