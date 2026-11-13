// G4：技能经验仍由Pufferfish保存；只桥接模组公开施法事件，不扫描机器、不冒领自动化经验。
var LDArcane = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var IronCast = Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellOnCastEvent');
  var ArsCast = Java.loadClass('com.hollingsworth.arsnouveau.api.event.SpellCastEvent');
  var seen = {};
  function gain(p, cat) {
    cat = cat || 'spellcraft';
    var cfg = LDSkills.cfg.arcane_cast;
    if (!cfg.enabled || !(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator()) return 0;
    LDSkills.migrate(p);
    var key = String(p.uuid) + '/' + cat, now = Number(p.server.tickCount);
    if (seen[key] !== undefined && now - seen[key] < Number(cfg.cooldown_ticks)) return 0;
    var xp = LDSkills.experience(cat);
    if (xp.getLevel(p) >= LDSkills.cfg.cats[cat].max_level) return 0;
    seen[key] = now;
    xp.addTotal(p, Number(cfg.xp)); LDSkillFeedback.later(p);
    return Number(cfg.xp);
  }
  function iron(e) {
    if (Number(e.getManaCost()) > 0) gain(e.getEntity(), 'spellcraft');
  }
  function ars(e) {
    var p = e.getEntity();
    if (!(p instanceof ServerPlayer) || !e.context || e.context.castingTile) return;
    // SpellCastEvent可被更晚的监听器取消，等事件分发完再判，且只算玩家本人施法。
    p.server.scheduleInTicks(1, () => { if (!e.isCanceled() && !e.context.isCanceled()) gain(p, 'sorcery'); });
  }
  return {gain: gain, iron: iron, ars: ars, IronCast: IronCast, ArsCast: ArsCast,
    forget: p => { ['sorcery', 'spellcraft'].forEach(cat => { delete seen[String(p.uuid) + '/' + cat]; }); }};
})();
NativeEvents.onEvent(LDArcane.IronCast, e => LDArcane.iron(e));
NativeEvents.onEvent(LDArcane.ArsCast, e => LDArcane.ars(e));
PlayerEvents.loggedOut(e => LDArcane.forget(e.player));
