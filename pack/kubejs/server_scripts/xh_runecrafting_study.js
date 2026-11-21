// 铁魔法铭刻研习（W2 无感自动结算版）：
// 玩家在铭刻台完成铭刻并关闭界面归还物品时自动结算首证与每日练习经验，无需手敲 /rune_confirm。
var XHRunecraftingStudy = (() => {
  var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var names = { 'irons_spellbooks:firebolt': '火矢 · 远程攻击', 'irons_spellbooks:heal': '治疗 · 自我恢复' };
  var pending = {};

  function same(a, b) { if (!a || !b) return false; var m = new Identity(); m.put(a, true); return m.containsKey(b); }
  function eligible(p) { return p instanceof SP && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator() && same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p); }

  function records(row) {
    if (row === undefined) return {};
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('玩家账本异常');
    var v = row.xh_runecrafting_study_v1;
    if (v === undefined) return {};
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => !Object.prototype.hasOwnProperty.call(names, k) || v[k] !== true))
      throw Error('铭刻记录异常');
    return v;
  }

  function settle(p, silentIfEmpty) {
    if (!eligible(p)) { if (!silentIfEmpty) throw Error('仅在线生存玩家可结算'); return false; }
    var u = String(p.uuid), job = pending[u];
    if (!job || !same(job.player, p) || !job.ready || Number(p.server.tickCount) > job.until) {
      delete pending[u];
      if (!silentIfEmpty) throw Error('铭刻在关闭铭刻台时已自动结算，无需手动确认');
      return false;
    }
    var l = LDShop.getLedger();
    if (!l || l.pending[u]) { if (!silentIfEmpty) throw Error('交易待恢复，请重连后再试'); return false; }
    var prior = l.players[u];
    if (prior !== undefined && (!prior || typeof prior !== 'object' || Array.isArray(prior))) return false;
    var before = JSON.parse(JSON.stringify(prior === undefined ? { day: '', earned: 0, orders: 0, used: {}, trained: {} } : prior));
    var next = JSON.parse(JSON.stringify(before)), marks = records(next);
    var ids = Object.keys(job.ids).filter(id => names[id] && !marks[id]);
    var actions = job.actions;
    delete pending[u];
    ids.forEach(id => { marks[id] = true; });
    next.xh_runecrafting_study_v1 = marks;
    var practice = LDSkills.masteryPractice(
      next, 'runecrafting',
      LDSkills.level(p, 'runecrafting') >= LDSkills.cfg.cats.runecrafting.max_level ? 0 : actions,
      LDSkills.level(p, 'runecrafting')
    );
    var amount = 120 * ids.length + practice;
    LDSkills.migrate(p);
    if (l.pending[u]) return false;
    var reward = LDShop.skillReward(p, 'runecrafting', amount);
    if (!reward) {
      if (!silentIfEmpty) {
        if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 1, 30, '§e今日铭刻练习额度已满');
        else p.tell('§e今日铭刻练习额度已满。');
      }
      return false;
    }
    var tx = String(Java.loadClass('java.util.UUID').randomUUID());
    l.players[u] = next;
    l.pending[u] = { version: 2, tx: tx, before: before, kind: 'runecrafting_study', key: ids.join(','), skillReward: reward };
    LDShop.persist();
    p.persistentData.putString('liandong_shop_tx', tx);
    LDShop.savePlayer(p.server, p);
    LDShop.completeReward(p, l.pending[u]);
    LDSkillFeedback.later(p);
    if (ids.length > 0 && typeof XHFx !== 'undefined') {
      XHFx.play(p, 'research', { name: '符文铭刻首证', xp: amount });
    } else if (typeof XHUiBus !== 'undefined') {
      XHUiBus.action(p, 1, 30, '§a符文铭刻完成，符文经验 +' + amount);
    } else {
      p.tell('§a符文铭刻完成，符文经验 +' + amount + '。');
    }
    return true;
  }

  function event(e) {
    var p = e.getPlayer(), key = String(p.uuid), menu = e.getMenu(), job = pending[key];
    if (!eligible(p)) { delete pending[key]; return; }
    if (e.isReturned()) {
      if (job && same(job.player, p) && same(job.menu, menu) && Number(p.server.tickCount) <= job.until) {
        job.ready = true;
        // 下一 tick 自动结算，零手动确认步骤
        var server = p.server, pid = p.getGameProfile().getId();
        server.scheduleInTicks(1, () => {
          var cur = server.getPlayerList().getPlayer(pid);
          if (cur && same(cur, p)) {
            try { settle(cur, true); } catch (err) { console.error('[铭刻研习] 自动结算异常：' + err); }
          }
        });
      }
      return;
    }
    var id = String(e.getSpell());
    if (!names[id] || !same(p.containerMenu, menu) || !LDAccess.allowed(p, 1)) return;
    if (!job || !same(job.player, p) || !same(job.menu, menu) || job.ready || Number(p.server.tickCount) > job.until) {
      job = { player: p, menu: menu, ids: {}, actions: 0, ready: false, until: Number(p.server.tickCount) + 12000 };
    }
    job.ids[id] = true;
    job.actions = Math.min(10, job.actions + 1);
    pending[key] = job;
    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.action(p, 1, 30, '§a已铭刻「' + names[id] + '」，关闭铭刻台将自动结算经验');
    }
  }

  function progress(p) {
    var l = LDShop.getLedger(), u = String(p.uuid);
    if (!l || l.pending[u]) throw Error('账本待恢复');
    var v = records(l.players[u]);
    return Object.keys(names).map(k => ({ id: k, name: names[k], done: v[k] === true }));
  }

  function show(p) {
    var msg = '§6符文铭刻研习：§7关闭铭刻台即自动结算首证与每日练习经验（最多 10 次/日）。';
    if (typeof XHUiBus !== 'undefined') XHUiBus.chat(p, 'xinhuo', msg);
    else p.tell(msg);
    progress(p).forEach(r => p.tell((r.done ? '§a✔ 已完成 ' : '§e○ 待铭刻 ') + r.name));
  }

  function confirm(p) { return settle(p, false); }
  function forget(p) { var u = String(p.uuid), j = pending[u]; if (j && same(j.player, p)) delete pending[u]; }
  return { event: event, progress: progress, show: show, confirm: confirm, forget: forget };
})();

NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST, Java.loadClass('cn.xinhuo.region.InscriptionStudyEvent'), e => XHRunecraftingStudy.event(e));
PlayerEvents.loggedOut(e => XHRunecraftingStudy.forget(e.player));
ServerEvents.commandRegistry(e => {
  e.register(e.commands.literal('rune_study').executes(c => {
    var p = c.source.getPlayerOrException();
    try { XHRunecraftingStudy.show(p); return 1; } catch (err) { p.tell('§c' + String(err.message || err)); return 0; }
  }));
  e.register(e.commands.literal('rune_confirm').executes(c => {
    var p = c.source.getPlayerOrException();
    try { XHRunecraftingStudy.confirm(p); return 1; }
    catch (err) {
      if (typeof XHUiBus !== 'undefined') XHUiBus.chat(p, 'xinhuo', '§e' + String(err.message || err));
      else p.tell('§e' + String(err.message || err));
      return 1;
    }
  }));
});
