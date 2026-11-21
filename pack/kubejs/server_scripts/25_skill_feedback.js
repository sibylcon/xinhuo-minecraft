// 经验即时反馈与升级奖励提示。
// 借鉴 Hypixel SkyBlock：经验显示进度，升级自动加属性和发铜币。
// 不逐 tick：挖/砍/杀/合成后下一 tick 比对；其余来源（钓鱼、繁殖、驯服）靠每 40 tick 一次的兜底扫描。
var LDSkillFeedback = (() => {
  var Skills = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var IdentityMap = Java.loadClass('java.util.IdentityHashMap');
  var CATS = LDSkills.CATS;
  var NAMES = {}; CATS.forEach(id => { NAMES[id] = LDSkills.cfg.cats[id].name; });
  var BAR = 10;
  var seen = {}, last = {}, pending = {};
  function samePlayer(a, b) { if (!a || !b) return false; var refs = new IdentityMap(); refs.put(a, true); return refs.containsKey(b); }

  function cat(id) {
    var opt = Skills.getCategory(RL.parse('liandong:' + id));
    return opt.isPresent() ? opt.get() : null;
  }
  function bar(cur, need) {
    var n = need > 0 ? Math.min(BAR, Math.floor(cur * BAR / need)) : BAR;
    return Text.green('▮'.repeat(n)).append(Text.darkGray('▮'.repeat(BAR - n)));
  }
  function show(p, id, gained, xp, leveled, reward) {
    var lv = xp.getLevel(p), cur = xp.getCurrent(p), need = xp.getRequired(p, lv);
    var line;
    if (leveled) {
      line = Text.gold(NAMES[id] + ' 升到 ' + lv + ' 级！').bold(true)
        .append(Text.gray(' ')).append(Text.green(reward));
      if (typeof XHUiBus !== 'undefined') XHUiBus.chat(p, 'xinhuo', line);
      else p.tell(line);
    } else {
      line = Text.aqua('+' + gained + ' ' + NAMES[id]);
      line = line.append(Text.gray('  ' + lv + '级 ')).append(bar(cur, need));
      line = line.append(Text.gray(need > 0 ? ' ' + cur + '/' + need : ' 满级'));
    }
    last[String(p.uuid)] = line.getString();
    // P2 技能经验条走 XHUiBus 仲裁，绝不顶掉正在显示的 P0 门禁警告或 P1 试炼/淬火提示；升级走 P1。
    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.action(p, leveled ? 1 : 2, leveled ? 30 : 0, line);
    } else {
      p.setStatusMessage(line);
    }
    if (leveled) {
      var sfxOn = typeof XHCore === 'undefined' || XHCore.prefs.getBool(p, 'xh_sfx_skill', true);
      if (sfxOn) {
        if (typeof XHFx !== 'undefined') XHFx.sound(p, 'minecraft:entity.player.levelup', 0.6, 1.2);
        else p.server.runCommandSilent('playsound minecraft:entity.player.levelup player ' + p.username + ' ' + p.x + ' ' + p.y + ' ' + p.z + ' 0.6 1.2');
      }
      if (typeof XHCore !== 'undefined') {
        XHCore.events.emit('skill.levelup', { player: p, skill: id, level: lv, reward: reward });
        XHCore.events.emit('hud.invalidate', { player: p, force: false });
      }
    }
  }
  function check(p) {
    if (!p || !p.isPlayer() || LDShop.hasPending(p)) return;
    LDSkills.migrate(p);
    LDSkills.payPending(p);
    var key = String(p.uuid), old = seen[key], now = {};
    CATS.forEach(id => {
      var c = cat(id);
      var xp = c ? c.getExperience().orElse(null) : null;
      if (!xp) return;
      var total = xp.getTotal(p), lv = xp.getLevel(p);
      var effective = LDSkills.effectiveLevel(p, id);
      now[id] = {total: total, level: lv, effective: effective};
      var previous = old && old[id];
      if (!previous) {
        // 登出前跨级但尚未执行延迟检查时，按持久已发档位补结算；沿用 onLevel 的原去重和价格。
        var paid = p.persistentData.getCompound('liandong_skill_reward_levels').getInt(id);
        if (effective > paid) LDSkills.onLevel(p, id, paid, lv);
        return;
      }
      var leveled = lv > previous.level, changed = effective !== previous.effective;
      // 经验反馈与阶位结算独立判断，同次扫描只结算一次。
      var reward = leveled || changed ? LDSkills.onLevel(p, id, previous.level, lv) : '';
      if (total > previous.total) show(p, id, total - previous.total, xp, leveled, reward);
      if (changed && !leveled && effective > previous.effective)
        p.tell(Text.green(NAMES[id] + ' 阶位收益已生效 · ' + reward));
    });
    seen[key] = now;
  }
  function later(p) {
    if (!p || !p.isPlayer()) return;
    var key = String(p.uuid), server = p.server, id = p.getGameProfile().getId();
    if (pending[key] && samePlayer(pending[key].player, p)) return;
    var task = {player: p}; pending[key] = task;
    server.scheduleInTicks(1, () => {
      if (pending[key] !== task) return;
      delete pending[key];
      var current = server.getPlayerList().getPlayer(id);
      if (current && samePlayer(current, task.player)) check(current);
    });
  }
  function forget(p) {
    var key = String(p.uuid), current = p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
    if (current && !samePlayer(current, p)) return;
    if (pending[key] && samePlayer(pending[key].player, p)) delete pending[key];
    delete seen[key]; delete last[key];
  }
  return {check: check, later: later, lastLine: p => last[String(p.uuid)] || '', forget: forget};
})();

PlayerEvents.loggedIn(e => LDSkillFeedback.check(e.player));
PlayerEvents.loggedOut(e => LDSkillFeedback.forget(e.player));
PlayerEvents.respawned(e => LDSkillFeedback.later(e.player));
BlockEvents.broken(e => LDSkillFeedback.later(e.player));
EntityEvents.death(e => LDSkillFeedback.later(e.source.player));
ItemEvents.crafted(e => LDSkillFeedback.later(e.player));
ServerEvents.tick(e => {
  if (e.server.tickCount % 40 === 0) {
    e.server.players.forEach(p => {
      LDSkillFeedback.check(p);
      if (typeof XHUiBus !== 'undefined') XHUiBus.syncHud(p, false);
    });
  }
});
