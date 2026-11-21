// 薪火 · 菜单域四：行旅星图、我的家、传送石碑名录、同伴领地排行日历、个人偏好设置（#19–#21, #23–#24）
(function () {
  var U = LDGui.ui;

  // ==================== #19 travel — 行旅星图 ====================
  XHCore.pages.register('travel', {
    title: '行旅星图',
    render: function (gui, st, p) {
      var inHub = typeof LDHub !== 'undefined' && LDHub.isHub(p);
      var curDim = String(p.serverLevel().dimension);
      var threshold = U.confirmThreshold(p);
      st._headerIcon = 'minecraft:ender_pearl';
      st._headerLines = ['§a民生传送永久免费 · 远征扣费自动联算钱包'];

      // y=1 免费民生区
      U.put(gui, st, p, 1, 1, 'minecraft:bell', '§a回薪火主城（免费）', [
        '§7传回主城中央广场，自动记忆当前野外坐标',
        '§e左键：免费回主城'
      ], {
        onLeft: function () {
          U.close(p);
          try {
            var msg = String(LDHub.toHub(p));
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: '薪火主城', subtitle: '欢迎归来' });
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 1, 30, '§a' + msg);
          } catch (err) {
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + U.failureMessage(err));
          }
        }
      });

      U.put(gui, st, p, 2, 1, 'minecraft:oak_sapling', '§a返回生存野外（免费）', [
        '§7返回离城前的野外落脚点（无记录回床或出生点）',
        '§e左键：免费返野'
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

      // (3,1) 返回最近遗体处 / 上一个位置（免费）
      var deathTag = p.persistentData && p.persistentData.contains('ld_last_death') ? p.persistentData.getCompound('ld_last_death') : null;
      var hasFreeDeath = !!(deathTag && deathTag.getBoolean('free_ready'));
      var deathCoord = hasFreeDeath
        ? (U.dimName(deathTag.getString('dim')) + ' (' + Math.round(deathTag.getDouble('x')) + ', ' + Math.round(deathTag.getDouble('y')) + ', ' + Math.round(deathTag.getDouble('z')) + ')')
        : '';
      U.put(gui, st, p, 3, 1, hasFreeDeath ? 'minecraft:recovery_compass' : 'minecraft:compass', '§a返回遗体 / 上一位置（免费）', [
        hasFreeDeath ? ('§a已记录倒下位置：§f' + deathCoord) : '§7死亡或长途传送后，可免费一键回到上一个位置',
        hasFreeDeath ? '§7免费返回 1 次，落地附 8 秒无伤缓冲' : '§e左键：免费返回上一个位置',
        hasFreeDeath ? '§e左键：立即免费回返遗体附近' : ''
      ], {
        glint: hasFreeDeath,
        onLeft: function () {
          U.close(p);
          if (hasFreeDeath && typeof LDHub !== 'undefined' && LDHub.backToDeath) {
            try {
              var msg = String(LDHub.backToDeath(p));
              if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: '遗体附近', subtitle: '已附短暂无伤缓冲，快拾回行囊吧' });
              if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 1, 40, '§a' + msg);
              return;
            } catch (err) {}
          }
          U.run(p, 'back');
        }
      });

      var hd = U.safe('家概况', function () { return U.homeData(p); }, { rows: [], used: 0, max: LDLevel.homeLimit(p) });
      U.put(gui, st, p, 4, 1, 'minecraft:white_bed', '§a我的家（' + hd.used + ' / ' + hd.max + '）', [
        '§7随时管理全部家位与远行点，永久免费回家',
        '§e左键：管理所有家  §7|  §e右键：直回主家'
      ], {
        onLeft: function () { U.go(gui, st, p, 'homes'); },
        onRight: function () {
          if (hd.rows.some(function (r) { return r.name === 'home'; })) {
            U.close(p); U.run(p, 'home', 'home');
          } else U.go(gui, st, p, 'homes');
        }
      });

      var mine = typeof LDHub !== 'undefined' && LDHub.plotOf ? LDHub.plotOf(p) : null;
      U.put(gui, st, p, 5, 1, mine ? 'minecraft:oak_door' : 'minecraft:oak_sign', '§e我的主城商铺（免费）', [
        mine ? ('§a你的商铺：' + mine.name + '（' + mine.isle + '）') : '§7尚未领铺 · 去主城中央广场找房管沈墨领楼',
        mine ? '§e左键：免费直回商铺' : '§8领铺后可随时一键传送'
      ], {
        onLeft: mine ? function () {
          U.close(p);
          try {
            LDHub.plotBack(p);
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: mine.name });
          } catch (err) {
            if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c' + U.failureMessage(err));
          }
        } : null
      });

      var canRtp = curDim === 'minecraft:overworld';
      U.put(gui, st, p, 6, 1, 'minecraft:spyglass', '§b生存主世界随机远行（免费）', [
        canRtp ? '§7在生存主世界随机传送至全新未探索旷野' : '§c仅在生存主世界可使用随机远行',
        canRtp ? '§e左键：出发随机远行' : '§7请先返回生存主世界'
      ], {
        onLeft: function () {
          if (!canRtp) {
            var msg = '随机远行仅限在生存主世界使用';
            U.setLast(p, false, msg);
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'denied', { message: '§c' + msg, throttleKey: 'rtp_dim' });
            U.refresh(gui, st, p);
            return;
          }
          U.close(p); U.run(p, 'rtp');
        }
      });

      // y=3 远征与跨维星门
      var resOffer = (typeof LDServices !== 'undefined' && LDServices.cfg && LDServices.cfg.services && LDServices.cfg.services.resource_world)
        ? U.safe('资源界报价', function () { return LDServices.preview(p, 'resource_world'); }, null) : null;
      if (resOffer) {
        var rCost = Number(resOffer.cost || 0);
        var rNeedConfirm = rCost >= threshold;
        U.putConfirmable(gui, st, p, 2, 3, 'minecraft:diamond_pickaxe', '§6前往资源世界', [
          '§7多群系矿产丰富，放开手脚尽情开采',
          '§6费用：' + U.formatCoins(rCost) + ' §7（原价 ' + U.formatCoins(resOffer.base) + '，含等级折扣）',
          resOffer.available ? (rNeedConfirm ? '§e左键：二次确认后出发' : '§e左键：立即前往资源世界') : ('§c' + resOffer.reason)
        ], 'travel_resource', '前往资源世界', '将扣除通行费 ' + U.formatCoins(rCost), rNeedConfirm && resOffer.available, function () {
          if (!resOffer.available) return;
          U.close(p);
          try {
            var q = LDServices.quote(p, 'resource_world');
            LDServices.confirm(p, q.id);
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: '资源世界', subtitle: '丰饶矿脉静候发掘' });
          } catch (err) {
            if (typeof XHFx !== 'undefined') XHFx.play(p, 'denied', { message: '§c' + U.failureMessage(err), throttleKey: 'res_go' });
          }
        });
      }

      U.put(gui, st, p, 4, 3, 'minecraft:iron_sword', '§c前往荒原猎场（一至七区）', [
        '§7专产各档淬火石与高阶首领掉落',
        '§a新手首次前往一区免费',
        '§e左键：选择猎场分区'
      ], { onLeft: function () { U.go(gui, st, p, 'hunting'); } });

      var wsCount = U.waystones(p).length;
      U.put(gui, st, p, 6, 3, 'waystones:waystone', '§b传送石碑名录（已点亮 ' + wsCount + ' 座）', [
        '§7按维度筛选并支持无限分页，不再截断！',
        '§e左键：打开传送石碑名录'
      ], { onLeft: function () { U.go(gui, st, p, 'waystones'); } });

      // y=4 主城云舟摆渡快捷入口（仅在主城内显示）+ 行旅说明
      if (inHub) {
        U.put(gui, st, p, 2, 4, 'minecraft:feather', '§6主城云舟摆渡', [
          '§7免费飞往主城 14 座空岛与玩家商铺',
          '§e左键：打开云舟摆渡'
        ], { glint: true, onLeft: function () { U.go(gui, st, p, 'hub_warp'); } });
      }

      U.put(gui, st, p, 6, 4, 'lightmanscurrency:coin_gold', '§6行旅与费用说明', [
        '§a回城、返野、回家、回尸点、摆渡永久免费',
        '§7远征通行费自动联算钱包与主背包，猎场与资源界禁设家'
      ]);
    }
  });

  // ==================== #20 homes — 我的家与远行点（双态确认，告别 3 层确认页！） ====================
  XHCore.pages.register('homes', {
    title: '我的家与远行点',
    render: function (gui, st, p) {
      var data = U.safe('读家', function () { return U.homeData(p); }, { rows: [], used: 0, max: LDLevel.homeLimit(p) });
      var curPt = U.currentPoint(p);
      var dim = String(p.serverLevel().dimension);
      var forbidHere = dim === 'liandong:hub' || dim === 'liandong:hunting' || dim === 'liandong:resource';
      st._headerIcon = 'minecraft:white_bed';
      st._headerLines = ['§a已设定 ' + data.used + ' / ' + data.max + ' 个家位'];

      U.put(gui, st, p, 4, 1, 'minecraft:compass', '§e你当前所在位置', [
        '§f' + U.pointLine(curPt),
        forbidHere ? '§c当前维度（主城/猎场/资源界）不可设家' : '§a当前位置可随时保存为家或远行点'
      ]);

      // 整合已有家 + 默认空槽，最多 7 槽展示在 y=2 (1..7)
      var slots = data.rows.slice();
      U.HOME_NAMES.forEach(function (def) {
        if (slots.length < 7 && !slots.some(function (r) { return r.name === def.id; })) {
          slots.push({ name: def.id, label: def.name + ' (' + def.id + ')', existing: false, safe: true });
        }
      });

      for (var i = 0; i < 7; i++) {
        (function (idx) {
          var r = slots[idx];
          var x = 1 + idx;
          if (!r) {
            U.put(gui, st, p, x, 2, 'minecraft:gray_stained_glass_pane', '§8空位', []);
            return;
          }
          var locked = !r.existing && data.used >= data.max;
          if (locked) {
            U.put(gui, st, p, x, 2, 'minecraft:gray_stained_glass_pane', '§7未解锁家位 #' + (idx + 1), [
              '§7当前最多保存 ' + data.max + ' 个家',
              '§7提升薪火等级与文明阶位即可解锁更多家位'
            ]);
            return;
          }
          if (r.existing) {
            var owKey = 'ow_home_' + r.name;
            var delKey = 'del_home_' + r.name;
            var owAct = U.isConfirmActive(st, owKey);
            var delAct = U.isConfirmActive(st, delKey);
            var title = owAct ? ('§e§l▶ 再次右键确认覆盖：' + r.label) : delAct ? ('§c§l▶ 再次 Shift+右确认删除：' + r.label) : ('§a' + r.label);
            var lines = owAct
              ? ['§c将用当前脚下坐标覆盖原位置', '§e5 秒内再次右键确认覆盖']
              : delAct
              ? ['§c将永久删除此家坐标记录', '§e5 秒内再次 Shift+右键确认删除']
              : [
                '§7位置：§f' + U.pointLine(r.point),
                '§e左键：免费传送回家',
                r.safe ? '§7右键：覆盖为当前位置  |  Shift+右：删除' : '§c特殊名称请用 /homes 管理'
              ];
            U.put(gui, st, p, x, 2, 'minecraft:white_bed', title, lines, {
              glint: owAct || delAct || r.name === 'home',
              onLeft: r.safe ? function () { U.close(p); U.run(p, 'home', r.name); } : null,
              onRight: r.safe ? function () {
                U.confirmGate(gui, st, p, owKey, '覆盖家 ' + r.label, '将覆盖旧坐标', function () {
                  U.act(gui, st, p, function () {
                    var req = U.prepareHomeSave(p, r.name);
                    U.saveHome(p, req);
                    return '已将「' + r.label + '」更新为当前位置';
                  });
                });
              } : null,
              onShiftRight: r.safe ? function () {
                U.confirmGate(gui, st, p, delKey, '删除家 ' + r.label, '将删除此家', function () {
                  U.act(gui, st, p, function () {
                    U.run(p, 'delhome', r.name);
                    return '已删除家「' + r.label + '」';
                  });
                });
              } : null
            });
          } else {
            U.put(gui, st, p, x, 2, 'minecraft:light_gray_bed', '§e空家位：' + r.label, [
              forbidHere ? '§c当前维度不可设家' : '§7尚未设定坐标',
              forbidHere ? '§8回到主世界或异界后再设定' : '§e左键：直接将脚下设为「' + r.label + '」'
            ], {
              onLeft: function () {
                U.act(gui, st, p, function () {
                  var req = U.prepareHomeSave(p, r.name);
                  U.saveHome(p, req);
                  return '已设定「' + r.label + '」于当前位置！';
                });
              }
            });
          }
        })(i);
      }

      var next = LDLevel.nextConvenience ? LDLevel.nextConvenience(p) : null;
      U.put(gui, st, p, 4, 4, 'minecraft:nether_star', '§6家位扩容说明', [
        '§a当前家位上限：' + data.max + ' 处',
        next ? ('§7达到 Lv.' + next.level + ' 可扩容至 ' + next.homes + ' 处（还差 ' + next.xp + ' 经验）') : '§a全部等级家位便利已解锁'
      ]);
    }
  });

  // ==================== #21 waystones — 传送石碑名录（无限分页，破除 21 座截断！） ====================
  XHCore.pages.register('waystones', {
    title: '传送石碑名录',
    render: function (gui, st, p) {
      var all = U.waystones(p);
      var curDim = String(p.serverLevel().dimension);
      var filter = st.tab || 'all';
      st.tab = filter;
      st._headerIcon = 'waystones:waystone';
      st._headerLines = ['§b已点亮石碑：' + all.length + ' 座 · 支持全维度分页'];

      var dims = [
        { id: 'all', x: 1, icon: 'waystones:waystone', name: '全部石碑' },
        { id: 'minecraft:overworld', x: 2, icon: 'minecraft:grass_block', name: '生存世界' },
        { id: 'minecraft:the_nether', x: 3, icon: 'minecraft:netherrack', name: '下界' },
        { id: 'twilightforest:twilight_forest', x: 4, icon: 'minecraft:oak_leaves', name: '暮色森林' },
        { id: 'undergarden:undergarden', x: 5, icon: 'minecraft:deepslate', name: '幽暗花园' },
        { id: 'minecraft:the_end', x: 6, icon: 'minecraft:end_stone', name: '末地' }
      ];
      dims.forEach(function (d) {
        U.put(gui, st, p, d.x, 1, d.icon, (filter === d.id ? '§6§l▶ ' : '§e') + d.name, [
          '§e左键：筛选「' + d.name + '」石碑'
        ], {
          glint: filter === d.id,
          onLeft: function () { st.tab = d.id; st.pageIdx = 0; U.refresh(gui, st, p); }
        });
      });

      var list = filter === 'all' ? all : all.filter(function (w) { return String(w.getDimension().location()) === filter; });
      var pageSize = 21;
      var totalPages = Math.max(1, Math.ceil(Math.max(1, list.length) / pageSize));
      st._totalPages = totalPages;
      var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
      st.pageIdx = pageIdx;

      if (!list.length) {
        U.put(gui, st, p, 4, 3, 'minecraft:paper', '§7暂无符合条件的已点亮石碑', [
          '§7在野外找到传送石碑右键激活后，会自动收录在此'
        ]);
        return;
      }

      list.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (w, i) {
        var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
        var wDim = String(w.getDimension().location());
        var pos = w.getPos();
        var sameDim = wDim === curDim;
        var wName = String(w.getName().getString() || '无名石碑');
        U.put(gui, st, p, x, y, 'waystones:waystone', (sameDim ? '§a' : '§b') + wName, [
          '§7维度：§f' + U.dimName(wDim) + ' (' + pos.getX() + ', ' + pos.getY() + ', ' + pos.getZ() + ')',
          sameDim ? '§a同维度传送' : '§e跨维度传送（遵循石碑跨维消耗）',
          '§e左键：前往此座石碑'
        ], {
          glint: sameDim,
          onLeft: function () {
            U.close(p);
            try {
              var WS = Java.loadClass('net.blay09.mods.waystones.api.WaystonesAPI');
              var Flags = Java.loadClass('net.blay09.mods.waystones.api.TeleportFlags');
              var r = WS.createDefaultTeleportContext(p, w, function (ctx) { ctx.addFlag(Flags.INVENTORY_BUTTON); });
              if (r.left().isPresent() && !WS.tryTeleport(r.left().get()).right().isPresent()) {
                if (typeof XHFx !== 'undefined') XHFx.play(p, 'teleport', { title: wName });
                return;
              }
              if (typeof XHFx !== 'undefined') XHFx.play(p, 'denied', { message: '§c暂时无法传送（石碑冷却中或条件不足）', throttleKey: 'ws_fail' });
            } catch (err) {
              if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 40, '§c石碑传送失败：' + U.failureMessage(err));
            }
          }
        });
      });
    }
  });

  // ==================== #23 social — 同伴、领地与排行 ====================
  XHCore.pages.register('social', {
    title: '同伴、领地与排行',
    render: function (gui, st, p) {
      var tab = st.tab || 'players';
      st.tab = tab;
      st._headerIcon = 'minecraft:white_banner';
      st._headerLines = ['§7在线同伴、组队协作、领地区块、榜单与节气'];

      var tabs = [
        { id: 'players', x: 1, icon: U.head(U.nameOf(p)), name: '在线同伴' },
        { id: 'team', x: 2, icon: 'minecraft:white_banner', name: '队伍管理' },
        { id: 'claim', x: 3, icon: 'minecraft:grass_block', name: '领地区块' },
        { id: 'top', x: 4, icon: 'minecraft:gold_ingot', name: '薪火榜单' },
        { id: 'calendar', x: 5, icon: 'minecraft:clock', name: '四季与月相' }
      ];
      tabs.forEach(function (t) {
        U.put(gui, st, p, t.x, 1, t.icon, (tab === t.id ? '§6§l▶ ' : '§e') + t.name, [
          '§e左键：切换至「' + t.name + '」'
        ], {
          glint: tab === t.id,
          onLeft: function () { st.tab = t.id; st.pageIdx = 0; st.confirm = null; U.refresh(gui, st, p); }
        });
      });
      U.put(gui, st, p, 7, 1, 'lightmanscurrency:terminal', '§e玩家市场与拍卖', [
        '§7与好友安全换物或逛全服摊位',
        '§e左键：打开交易终端'
      ], { onLeft: function () { U.close(p); U.run(p, 'market'); } });

      if (tab === 'players') {
        var others = [];
        p.server.players.forEach(function (pl) { if (String(pl.uuid) !== String(p.uuid)) others.push(pl); });
        var pageSize = 21;
        var totalPages = Math.max(1, Math.ceil(Math.max(1, others.length) / pageSize));
        st._totalPages = totalPages;
        var pageIdx = Math.max(0, Math.min(totalPages - 1, Number(st.pageIdx) || 0));
        st.pageIdx = pageIdx;
        if (!others.length) {
          U.put(gui, st, p, 4, 3, 'minecraft:paper', '§7当前只有你独自在原野探索', ['§7好友上线后将在此显示，可一键传送或邀入队']);
          return;
        }
        others.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize).forEach(function (pl, i) {
          var x = 1 + (i % 7), y = 2 + Math.floor(i / 7);
          var nm = U.nameOf(pl);
          var stageNm = (LDLevel.cfg.stage_names && LDLevel.cfg.stage_names[LDLevel.stage(pl)]) || '旅人';
          U.put(gui, st, p, x, y, U.head(nm), '§e' + nm, [
            '§a' + stageNm + '  §7|  薪火 Lv.' + LDLevel.level(pl),
            '§7所在：' + U.dimName(pl.serverLevel().dimension),
            '§e左键：请求传送  §7|  §e右键：邀请入队',
            '§eShift+左键：打开玩家市场交易'
          ], {
            onLeft: function () { U.close(p); U.run(p, 'tpa', nm); },
            onRight: function () { U.act(gui, st, p, function () { U.run(p, 'teamInvite', nm); return '已向 ' + nm + ' 发出入队邀请'; }); },
            onShiftLeft: function () { U.close(p); U.run(p, 'market'); }
          });
        });
      } else if (tab === 'team') {
        var td = U.teamData(p);
        if (!td || !td.team) {
          U.put(gui, st, p, 4, 3, 'minecraft:white_banner', '§a创建我的冒险小队', [
            '§7建队后可共享领地权限与共享工坊机器',
            '§e左键：一键建队'
          ], {
            glint: true,
            onLeft: function () { U.act(gui, st, p, function () { U.run(p, 'teamCreate'); return '已创建冒险小队！在「在线同伴」右键好友即可邀请'; }); }
          });
        } else {
          var team = td.team;
          var members = [];
          team.getMembers().forEach(function (uid) {
            var pl = p.server.getPlayerList().getPlayer(uid);
            members.push({ name: pl ? U.nameOf(pl) : '离线队友', online: !!pl, dim: pl ? U.dimName(pl.serverLevel().dimension) : '离线' });
          });
          members.slice(0, 7).forEach(function (m, i) {
            U.put(gui, st, p, 1 + i, 2, m.online ? U.head(m.name) : 'minecraft:skeleton_skull', (m.online ? '§a' : '§7') + m.name, [
              m.online ? ('§7所在：' + m.dim) : '§8当前离线'
            ]);
          });
          U.putConfirmable(gui, st, p, 4, 4, 'minecraft:red_dye', '§c离开当前队伍', [
            '§7当前队伍：§f' + String(team.getName().getString()) + '（' + members.length + ' 人）',
            '§e左键：二次确认后离开队伍'
          ], 'team_leave', '离开当前队伍', '离开后将失去该队伍的共享领地与工坊权限', true, function () {
            U.act(gui, st, p, function () { U.run(p, 'teamLeave'); return '已离开当前队伍'; });
          });
        }
      } else if (tab === 'claim') {
        var cnt = U.claimed(p);
        U.put(gui, st, p, 2, 3, 'minecraft:lime_dye', '§a认领脚下区块', [
          '§7保护你脚下这块 16×16 领地免受外人破坏',
          '§e左键：立即认领脚下区块'
        ], { onLeft: function () { U.act(gui, st, p, function () { U.run(p, 'claim'); return '已认领脚下区块（当前共 ' + U.claimed(p) + ' 块）'; }); } });

        U.put(gui, st, p, 4, 3, 'minecraft:grass_block', '§6我的领地概况', [
          '§a当前已认领：' + cnt + ' 个区块',
          '§7领地扩容可在聊天栏使用 /lcclaims buy claim（每块 2 金）'
        ]);

        U.put(gui, st, p, 6, 3, 'minecraft:red_dye', '§c取消认领脚下区块', [
          '§7释放脚下这块已认领的领地',
          '§e左键：取消认领'
        ], { onLeft: function () { U.act(gui, st, p, function () { U.run(p, 'unclaim'); return '已取消认领脚下区块（当前共 ' + U.claimed(p) + ' 块）'; }); } });
      } else if (tab === 'top') {
        var sub = st.topTab || 'level';
        U.put(gui, st, p, 2, 2, 'minecraft:nether_star', (sub === 'level' ? '§6▶ ' : '§e') + '薪火等级榜', ['§e左键：按薪火等级排行'], { glint: sub === 'level', onLeft: function () { st.topTab = 'level'; U.refresh(gui, st, p); } });
        U.put(gui, st, p, 4, 2, 'minecraft:clock', (sub === 'hours' ? '§6▶ ' : '§e') + '在线时长榜', ['§e左键：按在线时长排行'], { glint: sub === 'hours', onLeft: function () { st.topTab = 'hours'; U.refresh(gui, st, p); } });
        U.put(gui, st, p, 6, 2, 'minecraft:iron_sword', (sub === 'kills' ? '§6▶ ' : '§e') + '征讨击杀榜', ['§e左键：按怪物击杀排行'], { glint: sub === 'kills', onLeft: function () { st.topTab = 'kills'; U.refresh(gui, st, p); } });

        var board = [];
        p.server.players.forEach(function (pl) {
          var s = U.statsData(pl);
          board.push({ name: U.nameOf(pl), level: LDLevel.level(pl), hours: Number(s.hours), kills: s.kills });
        });
        board.sort(function (a, b) { return b[sub] - a[sub]; });
        board.slice(0, 14).forEach(function (row, i) {
          var x = 1 + (i % 7), y = 3 + Math.floor(i / 7);
          var val = sub === 'level' ? ('Lv.' + row.level) : sub === 'hours' ? (row.hours.toFixed(1) + ' 小时') : (row.kills + ' 击杀');
          U.put(gui, st, p, x, y, U.head(row.name), '§6#' + (i + 1) + ' ' + row.name, ['§a成绩：' + val]);
        });
      } else if (tab === 'calendar') {
        var sd = U.seasonData(p);
        var dayNum = Math.floor(Number(p.server.overworld().getDayTime()) / 24000) + 1;
        U.put(gui, st, p, 2, 3, sd.icon, '§a当前节气：' + sd.name, [
          '§7世界已历第 ' + dayNum + ' 日',
          '§7顺应四季耕作可获更佳作物生长速率'
        ]);
        U.put(gui, st, p, 4, 3, 'cold_sweat:filled_waterskin', '§b体温与气候提示', [
          '§f你当前体温：' + U.temperature(p),
          '§7冬寒夏暑或入下界霜原，记得备好茶饮与保暖装'
        ]);
        U.put(gui, st, p, 6, 3, 'minecraft:ender_eye', Text.of('§d今夜月相：').append(U.currentMoon(p)), [
          '§7特殊月相会带来更活跃的夜色与额外收获',
          '§7夜晚外出探索请注意补给与照明'
        ]);
      }
    }
  });

  // ==================== #24 settings — 个人偏好设置 ====================
  XHCore.pages.register('settings', {
    title: '个人偏好设置',
    render: function (gui, st, p) {
      var hudOn = XHCore.prefs.getBool(p, 'xh_hud_enabled', true);
      var sfxOn = XHCore.prefs.getBool(p, 'xh_sfx_skill', true);
      var muteBc = XHCore.prefs.getBool(p, 'xh_mute_broadcast', false);
      var strict = XHCore.prefs.getBool(p, 'xh_confirm_strict', false);
      st._headerIcon = 'minecraft:comparator';
      st._headerLines = ['§7全部偏好自动保存，重登与重启永久生效'];

      U.put(gui, st, p, 2, 2, hudOn ? 'minecraft:lime_dye' : 'minecraft:gray_dye', '§6右侧状态栏 HUD', [
        hudOn ? '§a当前状态：已开启' : '§7当前状态：已关闭',
        '§7在屏幕右侧精简展示阶位、资产与当前目标',
        '§7仅数值变动时轻刷新，零红字不遮挡视野',
        '§e左键：立即' + (hudOn ? '关闭' : '开启') + '右侧状态栏'
      ], {
        glint: hudOn,
        onLeft: function () {
          XHCore.prefs.setBool(p, 'xh_hud_enabled', !hudOn);
          U.setLast(p, true, !hudOn ? '已开启右侧薪火状态栏 HUD' : '已关闭右侧状态栏 HUD');
          U.refresh(gui, st, p);
        }
      });

      U.put(gui, st, p, 4, 2, sfxOn ? 'minecraft:lime_dye' : 'minecraft:gray_dye', '§6技能升级与提示音效', [
        sfxOn ? '§a当前状态：已开启' : '§7当前状态：已静音',
        '§7关闭后不再播放十六系技能升级叮咚音',
        '§e左键：切换技能音效开关'
      ], {
        glint: sfxOn,
        onLeft: function () {
          XHCore.prefs.setBool(p, 'xh_sfx_skill', !sfxOn);
          U.setLast(p, true, !sfxOn ? '已开启技能升级提示音' : '已静音技能升级提示音');
          U.refresh(gui, st, p);
        }
      });

      U.put(gui, st, p, 6, 2, muteBc ? 'minecraft:red_dye' : 'minecraft:lime_dye', '§6全服捷报播报', [
        muteBc ? '§c当前状态：已静音他人播报' : '§a当前状态：正常接收全服喜报',
        '§7开启静音后将屏蔽他人的晋升、首杀与高阶淬火公告',
        '§e左键：切换全服喜报静音'
      ], {
        glint: !muteBc,
        onLeft: function () {
          XHCore.prefs.setBool(p, 'xh_mute_broadcast', !muteBc);
          U.setLast(p, true, !muteBc ? '已开启全服喜报静音' : '已恢复接收全服喜报');
          U.refresh(gui, st, p);
        }
      });

      U.put(gui, st, p, 3, 3, strict ? 'minecraft:shield' : 'minecraft:gold_ingot', '§6大额消费二次确认阈值', [
        strict ? '§e当前模式：严格保护（单笔 ≥20 铜即需二次确认）' : '§a当前模式：常规流畅（单笔 ≥1 金即需二次确认）',
        '§7防手滑误花大钱，可随时在两档之间切换',
        '§e左键：切换确认阈值'
      ], {
        glint: strict,
        onLeft: function () {
          XHCore.prefs.setBool(p, 'xh_confirm_strict', !strict);
          U.setLast(p, true, !strict ? '已切换为严格保护模式（≥20 铜二次确认）' : '已切换为常规模式（≥1 金二次确认）');
          U.refresh(gui, st, p);
        }
      });

      U.put(gui, st, p, 5, 3, 'minecraft:paper', '§e重置当前菜单会话缓存', [
        '§7清空残留确认态与临时翻页状态',
        '§a绝不影响任何物品、等级或资产',
        '§e左键：立即重置会话缓存'
      ], {
        onLeft: function () {
          st.confirm = null; st.stack = []; st.pageIdx = 0; st.profileSnapA = null;
          U.setLast(p, true, '已清空本次菜单会话缓存');
          U.refresh(gui, st, p);
        }
      });
    }
  });
})();
