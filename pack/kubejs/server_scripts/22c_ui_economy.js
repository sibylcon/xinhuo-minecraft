// 薪火 · 菜单域三：每日委托、薪火百货、共享工坊、同盟大工程、主城摆渡/商铺/行会专卖（#15–#18, #25–#27）
(function () {
  var U = LDGui.ui;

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

  // ==================== #15 orders — 每日委托与赏金 ====================
  XHCore.pages.register('orders', {
    title: '每日委托与赏金',
    render: function (gui, st, p) {
      var q = LDShop.quota(p);
      var ledger = LDShop.getLedger ? LDShop.getLedger() : null;
      var row = ledger && ledger.players ? ledger.players[String(p.uuid)] : null;
      var today = LDShop.today ? LDShop.today() : '';
      var doneOrders = row && row.day === today ? Number(row.orders || 0) : 0;
      var earnedToday = row && row.day === today ? Number(row.earned || 0) : 0;
      var usedMap = (row && row.day === today && row.used) || {};

      st._headerIcon = 'minecraft:wheat';
      st._headerLines = ['§a今日进度：' + doneOrders + '/' + q.daily_orders + ' 单 · 已赚 ' + U.formatCoins(earnedToday)];

      U.put(gui, st, p, 2, 1, 'minecraft:paper', '§6今日委托额度', [
        '§a已完成：' + doneOrders + ' / ' + q.daily_orders + ' 单',
        '§6今日收入：' + U.formatCoins(earnedToday) + ' / ' + U.formatCoins(q.daily_copper),
        '§7每日北京时间 00:00 自动换新'
      ]);

      var wk = U.safe('周补回', function () { return LDShop.weeklyView(p); }, null);
      if (wk) {
        var canWk = !!wk.available && !wk.pending && !wk.claimed;
        U.put(gui, st, p, 4, 1, canWk ? 'minecraft:chest' : 'minecraft:bundle',
          canWk ? ('§6★ 领取本周活跃赏金（' + U.formatCoins(wk.coins) + '）') : '§e本周活跃补回赏金', [
            '§7本周活跃行动：' + wk.weekActions + ' 项  §8|  §7上周活跃：' + wk.previousActiveDays + ' 天',
            wk.claimed ? '§a✔ 本周赏金已领取' : canWk ? '§a可立即领取，直入钱包且不占今日额度！' : '§7上周有活跃、本周满 2 项即可领补回铜钱',
            canWk ? '§e左键：一键领取周赏' : ''
          ], {
            glint: canWk,
            onLeft: canWk ? function () {
              U.act(gui, st, p, function () { return LDShop.transact(p.server, p, 'weekly_claim', 'catchup'); });
            } : null
          });
      }

      var pv = LDShop.projectView ? LDShop.projectView(p) : null;
      var compTotal = 0;
      if (pv && pv.completed) Object.keys(pv.completed).forEach(function (k) { compTotal += Number(pv.completed[k] || 0); });
      U.put(gui, st, p, 6, 1, 'minecraft:nether_star', '§e薪传专精筹备', [
        '§7已累计完成：§a' + compTotal + ' 项长期专精',
        pv && pv.active ? ('§e进行中：' + pv.active.definition.name) : '§7十阶薪传可开启长期三段筹备项目'
      ]);

      // y=2..3 最多 14 个今日委托格
      var list = LDShop.todayOrders(p) || [];
      list.slice(0, 14).forEach(function (key, i) {
        var o = LDShop.cfg.orders[key];
        if (!o) return;
        var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
        var done = (usedMap[key] || 0) >= 1;
        var full = done || doneOrders >= q.daily_orders || (earnedToday + o.pay > q.daily_copper);
        var have = invCountPlain(p, o.item);
        var skillLabel = (LDShop.cfg.skill_names && LDShop.cfg.skill_names[o.skill]) || o.skill;
        var lines = [
          (have >= o.count ? '§a需要：' : '§c需要：') + (o.item_name || o.name) + ' ×' + o.count + ' §7(背包 ' + have + ')',
          '§6报酬：' + U.formatCoins(o.pay) + ' §7+ ' + skillLabel + '经验',
          done ? '§a✔ 今日已完成此单' : full ? '§8今日委托额度已满' : '§e左键：立即交货领赏（直入钱包）'
        ];
        U.put(gui, st, p, x, y, done ? 'minecraft:lime_dye' : o.item,
          (done ? '§a✔ ' : '§6') + o.name + ' · ' + U.formatCoins(o.pay), lines, {
            count: done ? 1 : Math.min(64, o.count),
            glint: !full && have >= o.count,
            onLeft: !full ? function () {
              U.act(gui, st, p, function () { return LDShop.transact(p.server, p, 'sell', key); });
            } : null
          });
      });

      U.put(gui, st, p, 4, 4, 'minecraft:clock', '§7委托小贴士', [
        '§7交货自动保留已附魔或改名的贵重物品不误收',
        '§7报酬铜钱优先自动存入你的随身钱包'
      ]);
    }
  });

  // ==================== #16 shop — 薪火百货 · 购入 / 出售（分页彻底根治第 30 件溢出！） ====================
  XHCore.pages.register('shop', {
    title: function (st) {
      return st.tab === 'sell' ? '薪火百货 · 出售' : '薪火百货 · 购入';
    },
    render: function (gui, st, p) {
      var tab = st.tab === 'sell' ? 'sell' : 'buy';
      st.tab = tab;
      var threshold = U.confirmThreshold(p);
      st._headerIcon = tab === 'buy' ? 'minecraft:emerald' : 'lightmanscurrency:coin_copper';
      st._headerLines = ['§7自动联算钱包与主背包 · 找零自动入钱包'];

      U.put(gui, st, p, 2, 1, 'minecraft:emerald', (tab === 'buy' ? '§6§l▶ ' : '§e') + '购入基础物资', [
        '§7购买日常建材、实用道具与补给',
        '§e左键：切换至购入货架'
      ], {
        glint: tab === 'buy',
        onLeft: function () { st.tab = 'buy'; st.pageIdx = 0; st.confirm = null; U.refresh(gui, st, p); }
      });

      U.put(gui, st, p, 3, 1, 'lightmanscurrency:coin_copper', (tab === 'sell' ? '§6§l▶ ' : '§e') + '出售富余杂物', [
        '§7出售多余矿产、农产与战利品换铜钱',
        '§e左键：切换至收购货架'
      ], {
        glint: tab === 'sell',
        onLeft: function () { st.tab = 'sell'; st.pageIdx = 0; st.confirm = null; U.refresh(gui, st, p); }
      });

      var feat = LDShop.featured ? LDShop.featured() : [];
      var featNames = feat.map(function (k) {
        var o = LDShop.cfg.system.sell[k];
        return o ? (o.name || k) : k;
      }).join('、');
      U.put(gui, st, p, 5, 1, 'minecraft:sunflower', '§6今日高价收购特惠', [
        '§a今日特惠：§f' + (featNames || '常规收购'),
        '§7特惠品类出售可享额外溢价'
      ]);

      U.put(gui, st, p, 6, 1, 'minecraft:emerald_block', '§e玩家市场直通', [
        '§7想买玩家摆摊好货或拍卖珍品？',
        '§e左键：直开全服交易终端'
      ], { onLeft: function () { U.close(p); U.run(p, 'market'); } });

      // y=2..4 严格每页 21 格分页（22 买 = 21+1，30 卖 = 21+9，0 溢出！）
      var dict = tab === 'buy' ? (LDShop.cfg.system.buy || {}) : (LDShop.cfg.system.sell || {});
      var keys = Object.keys(dict);
      var pageSize = 21;
      var totalPages = Math.max(1, Math.ceil(keys.length / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;
      var slice = keys.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize);

      if (tab === 'buy') {
        slice.forEach(function (k, i) {
          var g = dict[k];
          var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
          var singleNeed = Number(g.cost || 0) >= threshold;
          var quadCost = Number(g.cost || 0) * 4;
          var doBuy = function (times) {
            U.act(gui, st, p, function () {
              var done = 0;
              for (var t = 0; t < times; t++) {
                try { LDShop.transact(p.server, p, 'sysbuy', k); done++; }
                catch (err) { if (done === 0) throw err; break; }
              }
              return '购入成功：' + (g.name || k) + ' ×' + (done * g.count) + '（共花 ' + U.formatCoins(done * g.cost) + '）';
            });
          };
          U.putConfirmable(gui, st, p, x, y, g.item, '§e' + (g.name || k) + ' ×' + g.count, [
            '§6单份价格：' + U.formatCoins(g.cost),
            '§7四份批量：' + U.formatCoins(quadCost),
            '§e左键：买 1 份  §7|  §eShift+左：买 4 份'
          ], 'sysbuy_' + k, '购入 ' + (g.name || k), '将花费 ' + U.formatCoins(g.cost), singleNeed, function () { doBuy(1); }, {
            count: Math.min(64, g.count),
            onShiftLeft: function () {
              if (quadCost >= threshold) {
                U.confirmGate(gui, st, p, 'sysbuy4_' + k, '批量购入 4 份 ' + (g.name || k), '将花费 ' + U.formatCoins(quadCost), function () { doBuy(4); });
              } else doBuy(4);
            }
          });
        });
      } else {
        slice.forEach(function (k, i) {
          var o = dict[k];
          var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
          var curPrice = LDShop.price(k);
          var isFeat = feat.indexOf(k) >= 0;
          var have = invCountPlain(p, o.item);
          var packs = Math.floor(have / o.count);
          var doSell = function (times) {
            U.act(gui, st, p, function () {
              var done = 0;
              for (var t = 0; t < times; t++) {
                try { LDShop.transact(p.server, p, 'syssell', k); done++; }
                catch (err) { if (done === 0) throw err; break; }
              }
              return '出售成功：共售出 ' + done + ' 份（铜钱已入钱包）';
            });
          };
          U.put(gui, st, p, x, y, o.item, (isFeat ? '§6★ ' : '§e') + (o.name || k) + ' ×' + o.count, [
            '§a现价：' + U.formatCoins(curPrice) + (isFeat ? ' §6[今日特惠]' : ''),
            '§7背包可售：' + have + ' 个（共 ' + packs + ' 份）',
            '§e左键：卖 1 份  §7|  §eShift+左：卖全部 ' + packs + ' 份'
          ], {
            count: Math.min(64, o.count),
            glint: isFeat || packs > 0,
            onLeft: function () { doSell(1); },
            onShiftLeft: function () { doSell(Math.max(1, packs)); }
          });
        });
      }
    }
  });

  // ==================== #17 workshop — 共享工坊与助手 ====================
  XHCore.pages.register('workshop', {
    title: '共享工坊与助手',
    render: function (gui, st, p) {
      var sel = st.params && st.params.selection ? st.params.selection : null;
      var view = sel ? U.safe('工坊状态', function () { return XHWorkshop.selectedState(p, sel); }, null) : null;
      var owned = typeof XHWorkshop !== 'undefined' && XHWorkshop.listOwned ? XHWorkshop.listOwned(p) : [];
      var inHandoff = st.tab === 'handoff';
      st._headerIcon = 'mekanism:metallurgic_infuser';
      st._headerLines = ['§7潜行空手右键灌注机/富集室直达此页'];

      if (sel && view) {
        var roleLabel = view.role === 'MANAGER' ? '管理者' : view.role === 'MEMBER' ? '共享队友' : '访客';
        U.put(gui, st, p, 2, 1, sel.kind, Text.of('§6聚焦：').append(U.itemName(sel.kind)), [
          '§a状态：' + (view.registered ? '已登记' : '待登记') + ' · 身份：' + roleLabel,
          '§7管理者：' + (view.managerName || '当前离线'),
          '§7坐标：' + U.dimName(sel.dimension) + ' (' + sel.x + ', ' + sel.y + ', ' + sel.z + ')',
          '§f队伍共享：' + (view.teamShared ? '§a已开启' : '§7未开启')
        ], { glint: view.teamShared });

        if (view.role === 'MANAGER') {
          var opName = !view.registered ? 'register' : (view.teamShared ? 'unshare' : 'share');
          var btnTitle = !view.registered ? '§a一键登记此设备' : (view.teamShared ? '§e关闭队伍共享' : '§a开启队伍共享');
          U.put(gui, st, p, 4, 1, view.teamShared ? 'minecraft:lime_dye' : 'minecraft:gray_dye', btnTitle, [
            !view.registered ? '§7登记为本人管理后即可开启队伍共享' : (view.teamShared ? '§7关闭后仅达阶玩家可操作，机内物品保留' : '§7开启后同队伙伴可共同使用此机器'),
            '§e左键：立即执行'
          ], {
            glint: view.teamShared,
            onLeft: function () {
              U.act(gui, st, p, function () { return XHWorkshop.selectedAction(p, sel, opName).join(' '); });
            }
          });

          U.put(gui, st, p, 6, 1, 'minecraft:name_tag', inHandoff ? '§6▶ 返回设备列表' : '§e将本机交接给队友', [
            '§7将管理权安全转交给在线同队伙伴',
            '§e左键：' + (inHandoff ? '切回名下设备列表' : '选择在线队友')
          ], {
            glint: inHandoff,
            onLeft: function () { st.tab = inHandoff ? null : 'handoff'; U.refresh(gui, st, p); }
          });
        } else if (view.invitation && view.invitation.acceptAllowed) {
          U.put(gui, st, p, 4, 1, 'minecraft:lime_dye', '§a接受设备交接邀请', [
            '§7剩余有效时间：' + view.invitation.remainingSeconds + ' 秒',
            '§e左键：立即接管这台设备'
          ], {
            glint: true,
            onLeft: function () { U.act(gui, st, p, function () { return XHWorkshop.selectedAction(p, sel, 'accept').join(' '); }); }
          });
        }
      } else {
        U.put(gui, st, p, 2, 1, 'minecraft:paper', '§e尚未聚焦单台设备', [
          '§7潜行+空手右键灌注机或富集室可直开管理',
          '§7下方列出你近期放置的工坊设备坐标'
        ]);
      }

      if (inHandoff && sel && view && view.role === 'MANAGER') {
        var others = [];
        p.server.players.forEach(function (pl) { if (String(pl.uuid) !== String(p.uuid)) others.push(pl); });
        if (!others.length) {
          U.put(gui, st, p, 4, 3, 'minecraft:paper', '§7暂无在线队友可交接', ['§7请让队友上线并与你处于同一队伍']);
        } else {
          others.slice(0, 20).forEach(function (pl, i) {
            var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
            var nm = U.nameOf(pl);
            U.putConfirmable(gui, st, p, x, y, U.head(nm), '§e交接给：' + nm, [
              '§7发出 60 秒交接邀请，对方确认后转移管理权',
              '§e左键：二次确认后发送邀请'
            ], 'handoff_' + nm, '交接设备给 ' + nm, '将向 ' + nm + ' 发起设备管理权交接', true, function () {
              U.act(gui, st, p, function () { return XHWorkshop.selectedAction(p, sel, 'offer', nm).join(' '); });
            });
          });
        }
      } else {
        var pageSize = 20;
        var totalPages = Math.max(1, Math.ceil(Math.max(1, owned.length) / pageSize));
        st._totalPages = totalPages;
        var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
        st.pageIdx = pageIdx;
        if (!owned.length) {
          U.put(gui, st, p, 4, 3, 'minecraft:paper', '§7名下暂无已记录的共享机器', [
            '§7放下新的冶金灌注机或富集室会自动录入此处',
            '§7潜行空手右键机器可一键登记并开启队伍共享'
          ]);
        } else {
          owned.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (m, i) {
            var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
            var isFocused = sel && sel.x === m.x && sel.y === m.y && sel.z === m.z && sel.dimension === m.dim;
            U.put(gui, st, p, x, y, m.kind, Text.of(isFocused ? '§6▶ ' : '§e').append(U.itemName(m.kind)), [
              '§7坐标：' + U.dimName(m.dim) + ' (' + m.x + ', ' + m.y + ', ' + m.z + ')',
              m.loaded ? ('§f状态：' + (m.registered ? (m.teamShared ? '§a队伍共享中' : '§e已登记') : '§7待登记')) : '§8所在区块未加载',
              '§e左键：靠近至 8 格内时一键聚焦管理'
            ], {
              glint: isFocused || m.teamShared,
              onLeft: function () {
                try {
                  var nextSel = XHWorkshop.selectAt(p, m.x, m.y, m.z);
                  st.params = Object.assign({}, st.params || {}, { selection: nextSel });
                  U.refresh(gui, st, p);
                } catch (err) {
                  U.setLast(p, false, U.failureMessage(err));
                  U.refresh(gui, st, p);
                }
              }
            });
          });
        }
      }

      U.put(gui, st, p, 7, 4, 'minecraft:chest', '§6工坊助手快捷贴士', [
        '§7支持 Shift 快捷存取材料与产物',
        '§7潜行空手右键空箱工坊助手可一键打包搬迁'
      ]);
    }
  });

  // ==================== #18 coop — 同盟大工程 ====================
  XHCore.pages.register('coop', {
    title: '同盟大工程 · 林间共建',
    render: function (gui, st, p) {
      var coop = typeof XHCooperative !== 'undefined' && XHCooperative.view ? U.safe('协作视图', function () { return XHCooperative.view(p); }, null) : null;
      st._headerIcon = 'minecraft:scaffolding';
      st._headerLines = ['§7与全服伙伴齐心共建西北岛，解锁珍品货架'];

      U.put(gui, st, p, 2, 1, 'minecraft:beacon', '§6西北岛同盟大工程', [
        coop && coop.active ? ('§a当前工程：' + coop.active.name) : '§e随时可发起同盟协作筹备',
        '§7大家齐心筹料建成后，西北岛常驻灯火并开珍品铺'
      ]);

      U.put(gui, st, p, 4, 1, 'minecraft:lantern', '§e共建常驻奖励与光环', [
        '§7点亮西北岛林间灯饰与「林间秘宝工坊」',
        '§7个人捐献累计贡献度并赠薪火经验'
      ]);

      U.put(gui, st, p, 6, 1, 'minecraft:writable_book', '§b开启 / 切换协作目标', [
        '§7支持 3–5 位好友自由选择共同目标分工筹备',
        '§e左键：查看可选协作模板'
      ], { onLeft: function () { st.tab = st.tab === 'templates' ? null : 'templates'; U.refresh(gui, st, p); } });

      if (st.tab === 'templates' && typeof XHCooperative !== 'undefined' && XHCooperative.templates) {
        var tpls = XHCooperative.templates() || [];
        tpls.slice(0, 5).forEach(function (tpl, i) {
          U.putConfirmable(gui, st, p, 2 + i, 2, tpl.icon || 'minecraft:scaffolding', '§6发起：' + tpl.name, [
            '§7' + (tpl.summary || '团队协作筹备目标'),
            '§e左键：二次确认后开启此项协作'
          ], 'coop_start_' + tpl.id, '开启协作 ' + tpl.name, '将开启此项同盟协作筹备', true, function () {
            U.act(gui, st, p, function () { return LDShop.transact(p.server, p, 'coop_start', tpl.id); });
          });
        });
      } else if (coop && coop.active && coop.active.items) {
        coop.active.items.slice(0, 5).forEach(function (it, i) {
          var have = invCountPlain(p, it.id);
          var rem = Math.max(0, Number(it.required || 0) - Number(it.delivered || 0));
          U.put(gui, st, p, 2 + i, 2, it.id, Text.of('§e捐献：').append(U.itemName(it.id)), [
            '§a进度：' + (it.delivered || 0) + ' / ' + (it.required || 0),
            '§7背包持有：' + have + ' 份',
            rem > 0 ? '§e左键：交付 1 份' : '§a✔ 此项材料已凑齐'
          ], {
            glint: rem === 0,
            onLeft: rem > 0 ? function () {
              U.act(gui, st, p, function () { return LDShop.transact(p.server, p, 'coop_deliver', coop.active.token + '|' + i); });
            } : null
          });
        });
        if (coop.active.readyToClaim) {
          U.put(gui, st, p, 4, 3, 'minecraft:nether_star', '§6★ 领取本次共建成果', [
            '§a全部材料已齐备！点击领取你的共建成果',
            '§e左键：立即领取'
          ], {
            glint: true,
            onLeft: function () { U.act(gui, st, p, function () { return LDShop.transact(p.server, p, 'coop_claim', coop.active.token); }); }
          });
        }
      } else {
        U.put(gui, st, p, 4, 2, 'minecraft:paper', '§7当前暂无进行中的同盟工程', [
          '§7点击右上角「开启协作目标」挑选一项开始',
          '§7也可前往西北岛「林间秘宝工坊」逛逛珍品'
        ]);
      }

      // 历史旧托管资产领回：仅当确有旧记录时显示，否则完全留白不打扰玩家
      var legacy = (typeof XHCooperative !== 'undefined' && XHCooperative.legacyList) ? U.safe('旧托管', function () { return XHCooperative.legacyList(p); }, []) : [];
      if (legacy && legacy.length > 0) {
        U.put(gui, st, p, 4, 4, 'minecraft:chest', '§e历史托管资产领回（' + legacy.length + ' 项）', [
          '§7检测到你曾有历史协作托管物资尚未取回',
          '§e左键：联系或安全领回本人历史资产'
        ]);
      }
    }
  });

  // ==================== #25 hub_warp — 云舟摆渡（NPC 专用） ====================
  XHCore.pages.register('hub_warp', {
    title: '云舟摆渡 · 薪火十四岛',
    render: function (gui, st, p) {
      st._headerIcon = 'minecraft:feather';
      st._headerLines = ['§7免费乘云舟畅游薪火主城十四座空岛'];

      var warps = (typeof LDHub !== 'undefined' && LDHub.cfg && LDHub.cfg.warps) || [];
      warps.slice(0, 14).forEach(function (w, i) {
        var x = 1 + (i % 7), y = 1 + Math.floor(i / 7);
        var dx = p.getX() - w.x - 0.5, dy = p.getY() - w.y, dz = p.getZ() - w.z - 0.5;
        var here = LDHub.isHub(p) && dx * dx + dy * dy + dz * dz <= 32 * 32;
        var tp = typeof LDHubTreasure !== 'undefined' ? U.safe('灵萤', function () { return LDHubTreasure.progress(p, w.id); }, null) : null;
        var lines = [
          '§7' + (w.has || '主城空岛'),
          tp ? ('§b岛上灵萤：' + tp.done + ' / ' + tp.total) : '',
          here ? '§a你正身处此岛' : '§e左键：免费乘云舟前往'
        ];
        U.put(gui, st, p, x, y, w.icon || 'minecraft:feather', (here ? '§a● ' : '§6') + w.name, lines, {
          glint: here,
          onLeft: here ? null : function () {
            U.close(p);
            try {
              var msg = String(LDHub.warp(p, w.id));
              U.setLast(p, true, msg);
              if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: w.name, subtitle: w.has || '薪火主城' });
            } catch (err) {
              var m = U.failureMessage(err);
              if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + m);
            }
          }
        });
      });

      // (7,3) 快捷返野按钮
      U.put(gui, st, p, 7, 3, 'minecraft:oak_sapling', '§a返回生存原野（免费）', [
        '§7离开主城，直接回到进城前的野外位置',
        '§e左键：免费返回野外'
      ], {
        onLeft: function () {
          U.close(p);
          try {
            var msg = String(LDHub.fromHub(p));
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: '生存原野' });
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 1, 30, '§a' + msg);
          } catch (err) {
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + U.failureMessage(err));
          }
        }
      });

      // y=4 已开张玩家商铺列表（支持翻页逛店！）
      var openShops = [];
      ((typeof LDHub !== 'undefined' && LDHub.plots) || []).forEach(function (pl) {
        var o = LDHub.plotOwner(p.server, pl.id);
        if (o) openShops.push({ plot: pl, owner: o });
      });
      var pageSize = 7;
      var totalPages = Math.max(1, Math.ceil(Math.max(1, openShops.length) / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;
      if (!openShops.length) {
        U.put(gui, st, p, 4, 4, 'minecraft:oak_sign', '§7尚无开张的玩家商铺', ['§7去中央广场找商铺主事·沈墨即可领楼开铺']);
      } else {
        openShops.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (entry, i) {
          U.put(gui, st, p, 1 + i, 4, U.head(entry.owner.name), '§e' + entry.owner.name + ' 的商铺 · ' + entry.plot.name, [
            '§7位于：' + entry.plot.isle,
            '§e左键：免费前往门口逛店'
          ], {
            onLeft: function () {
              U.close(p);
              try {
                var msg = String(LDHub.plotVisit(p, entry.plot.id));
                if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: entry.owner.name + ' 的商铺' });
                if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 1, 30, '§a' + msg);
              } catch (err) {
                if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + U.failureMessage(err));
              }
            }
          });
        });
      }
    }
  });

  // ==================== #26 hub_plot — 主城商铺租赁（NPC 房管沈墨专用） ====================
  XHCore.pages.register('hub_plot', {
    title: '主城商铺租赁 · 十二楼',
    render: function (gui, st, p) {
      var mine = LDHub.plotOf(p);
      var plots = LDHub.plots || [];
      st._headerIcon = 'minecraft:oak_door';
      st._headerLines = [mine ? ('§a你的商铺：' + mine.name) : '§7每人可领 1 栋商铺自由摆摊装修'];

      U.put(gui, st, p, 1, 1, 'minecraft:gold_block', '§6甲级大阁', ['§7宽敞视野佳，适合大型商行']);
      U.put(gui, st, p, 1, 2, 'minecraft:iron_block', '§f乙级中铺', ['§7格局方正，位置便利']);
      U.put(gui, st, p, 1, 3, 'minecraft:copper_block', '§e丙级雅摊', ['§7轻巧雅致，新人开店首选']);

      var coords = [
        [3, 1], [4, 1], [5, 1],
        [3, 2], [4, 2], [5, 2],
        [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3]
      ];
      plots.slice(0, 12).forEach(function (plot, i) {
        var xy = coords[i];
        var o = LDHub.plotOwner(p.server, plot.id);
        var isMine = !!(o && o.uuid === String(p.uuid));
        if (isMine) {
          U.putConfirmable(gui, st, p, xy[0], xy[1], 'minecraft:oak_door', '§a★ ' + plot.name + '（你的商铺）', [
            '§7位于：' + plot.isle,
            '§e左键：免费传送回自己商铺',
            '§c右键：二次确认退房（需先清走自放方块）'
          ], 'release_' + plot.id, '退租 ' + plot.name, '退铺前请先拆走你摆放的贵重物品与售货机', true, function () {
            U.close(p);
            try { LDHub.plotBack(p); } catch (err) { U.setLast(p, false, U.failureMessage(err)); }
          }, {
            glint: true,
            onLeft: function () {
              U.close(p);
              try {
                var msg = String(LDHub.plotBack(p));
                if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: plot.name });
                if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 1, 30, '§a' + msg);
              } catch (err) {
                if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + U.failureMessage(err));
              }
            },
            onRight: function () {
              U.confirmGate(gui, st, p, 'release_' + plot.id, '退租商铺 ' + plot.name, '请确认已拆干净自己摆放的方块', function () {
                U.act(gui, st, p, function () { return LDHub.releasePlot(p, plot.id); });
              });
            }
          });
        } else if (o) {
          U.put(gui, st, p, xy[0], xy[1], U.head(o.name), '§e' + plot.name + '（' + o.name + '）', [
            '§7位于：' + plot.isle + ' · 房主：' + o.name,
            '§e左键：免费传送过去逛店'
          ], {
            onLeft: function () {
              U.close(p);
              try { LDHub.plotVisit(p, plot.id); }
              catch (err) { if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + U.failureMessage(err)); }
            }
          });
        } else {
          U.putConfirmable(gui, st, p, xy[0], xy[1], 'minecraft:spruce_door', '§6' + plot.name + '（待租）', [
            '§7位于：' + plot.isle,
            mine ? ('§8你已拥有「' + mine.name + '」') : '§e左键：二次确认后领下这栋商铺'
          ], 'claim_plot_' + plot.id, '领下商铺 ' + plot.name, '将为你登记「' + plot.name + '」产权', !mine, function () {
            if (mine) return;
            U.act(gui, st, p, function () { return LDHub.claimPlot(p, plot.id); });
          });
        }
      });

      U.put(gui, st, p, 4, 4, 'minecraft:paper', '§6开铺与产权须知', [
        '§7领楼后可在自己商铺内自由装修与摆设售货机',
        '§7原有建筑框架受保护，退房前请先收回自放设施'
      ]);
    }
  });

  // ==================== #27 isle_shop — 行会专卖（覆盖 6 岛 + 西北岛工坊） ====================
  var ISLE_META = {
    fishing: { title: '渔港行会专卖', master: '渔翁 · 老沧', tip: '雨天与开阔水域出珍稀鱼的几率更高，别忘了把新鱼拿去典藏！', gift: { id: 'minecraft:cod', count: 4, name: '鲜鱼饵料 ×4' }, linkPage: 'collection_detail', linkTab: 'fishing' },
    farming: { title: '农庄行会专卖', master: '农师 · 麦香', tip: '应季作物长得飞快，多种几样佳肴还能涨饮食多样化生命上限。', gift: { id: 'minecraft:wheat_seeds', count: 8, name: '精选麦种 ×8' }, linkPage: 'collection_detail', linkTab: 'farming' },
    husbandry: { title: '牧场行会专卖', master: '牧人 · 阿古', tip: '勤喂牛羊与蜂巢，优质肉品与蜂蜜都是高阶料理的抢手货。', gift: { id: 'minecraft:wheat', count: 8, name: '牧草小麦 ×8' }, linkPage: 'collection_detail', linkTab: 'husbandry' },
    mining: { title: '矿崖行会专卖', master: '矿长 · 石刚', tip: '资源世界群系丰富，想大批量采矿记得带够火把与背包。', gift: { id: 'minecraft:coal', count: 8, name: '精选块煤 ×8' }, linkPage: 'collection_detail', linkTab: 'mining' },
    engineering: { title: '工坊行会专卖', master: '大匠 · 公输', tip: '安山合金与水车是机械起步的根基，留足用料再交多余收藏。', gift: { id: 'create:andesite_alloy', count: 4, name: '安山合金 ×4' }, linkPage: 'collection_detail', linkTab: 'engineering' },
    arcana: { title: '灵亭行会专卖', master: '术士 · 白薇', tip: '魔源罐连上灌注室就能炼魔源宝石，闲暇多翻《新生魔艺笔记》。', gift: { id: 'ars_nouveau:sourceberry_bush', count: 4, name: '魔源浆果 ×4' }, linkPage: 'museum', linkTab: 'spell' },
    nw_project: { title: '西北岛 · 林间秘宝工坊', master: '总管 · 鲁衡', tip: '全服同盟共建越兴旺，秘宝工坊的货架越琳琅满目。', gift: null, linkPage: 'coop', linkTab: null }
  };

  XHCore.pages.register('isle_shop', {
    title: function (st) {
      var key = (st.params && st.params.island) || 'fishing';
      return (ISLE_META[key] && ISLE_META[key].title) || '行会专卖';
    },
    render: function (gui, st, p) {
      var key = (st.params && st.params.island) || 'fishing';
      var meta = ISLE_META[key] || ISLE_META.fishing;
      var isleCfg = LDShop.cfg && LDShop.cfg.island && LDShop.cfg.island[key];
      var goods = isleCfg ? (isleCfg.goods || {}) : (key === 'nw_project' && LDShop.cfg.project_shop ? (LDShop.cfg.project_shop.goods || {}) : {});
      var threshold = U.confirmThreshold(p);

      st._headerIcon = 'minecraft:emerald';
      st._headerLines = ['§7掌柜：§e' + meta.master + ' · 支持钱包直接结算'];

      U.put(gui, st, p, 2, 1, 'minecraft:book', '§e' + meta.master + ' · 行会秘传', [
        '§7听听师傅的行会实用窍门',
        '§e左键：请教今日秘诀'
      ], {
        onLeft: function () {
          if (typeof XHUiBus !== 'undefined') {
            XHUiBus.chatThrottled(p, 'isle_tip_' + key, 100, 'whisper', '§e' + meta.master + '：§f「' + meta.tip + '」');
          } else p.tell('§e' + meta.master + '：§f「' + meta.tip + '」');
          U.setLast(p, true, '已听取师傅秘传');
          U.refresh(gui, st, p);
        }
      });

      if (meta.gift) {
        var today = LDShop.today ? LDShop.today() : '';
        var giftKey = 'xh_isle_gift_' + key;
        var claimedToday = String(p.persistentData.getString(giftKey) || '') === today;
        var lvOk = LDLevel.level(p) >= 3;
        U.put(gui, st, p, 4, 1, claimedToday ? 'minecraft:gray_dye' : 'minecraft:bundle',
          claimedToday ? '§7今日行会小礼已领' : '§a每日行会小礼（免费）', [
            '§7内含：§f' + meta.gift.name + '（需薪火 Lv.3+）',
            claimedToday ? '§8明日 00:00 刷新，常来逛逛' : lvOk ? '§e左键：免费领取今日赠礼' : '§c薪火 Lv.3 后即可领取'
          ], {
            glint: !claimedToday && lvOk,
            onLeft: (!claimedToday && lvOk) ? function () {
              U.act(gui, st, p, function () {
                p.persistentData.putString(giftKey, today);
                p.give(Item.of(meta.gift.id, meta.gift.count));
                return '领到了 ' + meta.master + ' 赠予的 ' + meta.gift.name + '！';
              });
            } : null
          });
      } else {
        U.put(gui, st, p, 4, 1, 'minecraft:beacon', '§6查看全服大工程进度', [
          '§e左键：前往同盟大工程'
        ], { onLeft: function () { U.go(gui, st, p, 'coop'); } });
      }

      U.put(gui, st, p, 6, 1, U.CAT_ICON[key] || 'minecraft:item_frame', '§b前往本系收藏 / 典藏', [
        '§e左键：一键直达关联页面'
      ], { onLeft: function () { U.go(gui, st, p, meta.linkPage, meta.linkTab ? { tab: meta.linkTab } : null); } });

      var gKeys = Object.keys(goods);
      var pageSize = 14;
      var totalPages = Math.max(1, Math.ceil(Math.max(1, gKeys.length) / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;

      if (!gKeys.length) {
        U.put(gui, st, p, 4, 2, 'minecraft:paper', '§7秘宝货架正在补货', ['§7完成西北岛同盟工程后将陆续上架稀有珍品']);
      } else {
        gKeys.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (gk, i) {
          var g = goods[gk];
          var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
          var singleNeed = Number(g.cost || 0) >= threshold;
          var quadCost = Number(g.cost || 0) * 4;
          var doIsleBuy = function (times) {
            U.act(gui, st, p, function () {
              var done = 0;
              for (var t = 0; t < times; t++) {
                try { LDShop.transact(p.server, p, 'islebuy', key + '/' + gk); done++; }
                catch (err) { if (done === 0) throw err; break; }
              }
              return '已购入 ' + (g.name || gk) + ' ×' + (done * g.count);
            });
          };
          U.putConfirmable(gui, st, p, x, y, g.item, '§e' + (g.name || gk) + ' ×' + g.count, [
            '§6单份价格：' + U.formatCoins(g.cost),
            '§7四份批量：' + U.formatCoins(quadCost),
            '§e左键：买 1 份  §7|  §eShift+左：买 4 份'
          ], 'isle_' + key + '_' + gk, '购入 ' + (g.name || gk), '将花费 ' + U.formatCoins(g.cost), singleNeed, function () { doIsleBuy(1); }, {
            count: Math.min(64, g.count),
            onShiftLeft: function () {
              if (quadCost >= threshold) {
                U.confirmGate(gui, st, p, 'isle4_' + key + '_' + gk, '批量购入 4 份 ' + (g.name || gk), '将花费 ' + U.formatCoins(quadCost), function () { doIsleBuy(4); });
              } else doIsleBuy(4);
            }
          });
        });
      }

      U.put(gui, st, p, 4, 4, 'minecraft:lantern', '§6专卖说明', [
        '§7行会专卖只在本岛有售，支持随身钱包自动结算'
      ]);
    }
  });
})();
