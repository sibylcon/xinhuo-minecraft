// FS1 练习不发奖励；可选正式勘探单次撤出，内存会话在脚本重载时作废。
var XHFieldSurvey = (() => {
  var Survey = Java.loadClass('cn.xinhuo.region.FieldSurvey');
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var generation = Survey.newEpoch();
  function eligible(p) {
    if (!(p instanceof Player) || p instanceof Fake) return false;
    var area = XHHunting.position(p), route = XHHunting.sector(area,p.blockPosition());
    return !!area && area.id === 'hunting_5' && XHHunting.allowed(p,area) && !XHHunting.safe(p.level,p.blockPosition(),area) && !!route && route.id === 'foraging';
  }
  function begin(p) {
    if (!eligible(p)) { p.tell('§c须本人达到猎场V资格，身处采集带并远离安全落点。'); return; }
    p.tell('§e' + String(Survey.begin(p,generation)));
  }
  function beginFormal(p) {
    if (!eligible(p)) { p.tell('§c须本人达到猎场V资格，身处采集带并远离安全落点。'); return; }
    p.tell('§e' + String(Survey.beginFormal(p,generation)));
  }
  function extract(p,choice) {
    if (!eligible(p)) { p.tell('§c本人资格或采集带位置不可用，未领取。'); return; }
    p.tell('§e' + String(Survey.extract(p,generation,choice)));
  }
  function deepen(p) {
    if (!eligible(p)) { p.tell('§c本人资格或采集带位置不可用，未开始深入。'); return; }
    p.tell('§e' + String(Survey.deepen(p,generation)));
  }
  function stop(p) { if (p instanceof Player && !(p instanceof Fake)) p.tell('§e' + String(Survey.stop(p,generation))); }
  function update(p) { if (!(p instanceof Player) || p instanceof Fake) return; var msg=String(Survey.update(p,generation)); if (msg) p.tell('§e'+msg); }
  return {begin:begin, beginFormal:beginFormal, deepen:deepen, extract:extract, stop:stop, update:update, epoch:function(server) { Survey.epoch(server,generation); }};
})();
ServerEvents.tick(e => {
  XHFieldSurvey.epoch(e.server);
  if (Number(e.server.tickCount) % 10 === 0) {
    e.server.getPlayerList().getPlayers().forEach(p => XHFieldSurvey.update(p));
  }
});
PlayerEvents.loggedOut(e => XHFieldSurvey.stop(e.player));
PlayerEvents.respawned(e => XHFieldSurvey.stop(e.player));
