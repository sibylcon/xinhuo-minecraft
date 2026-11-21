// W7：女仆可继续照料田亩与仓房，个人研究、试炼和首杀只认玩家本人。
var XHMaid = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var KEY = 'xh_maid_boundary_hint_v1';
  function interacted(e) {
    var p = e.player, target = e.target;
    if (!(p instanceof ServerPlayer) || !target || String(target.type) !== 'touhou_little_maid:maid') return;
    if (p.persistentData.getBoolean(KEY)) return;
    p.persistentData.putBoolean(KEY, true);
    p.displayClientMessage(Text.of('§7[低语] 女仆能替你打理田亩与仓房，但登阶的试炼与首杀，仍需你亲手执剑。'), true);
  }
  return {interacted: interacted};
})();
ItemEvents.entityInteracted(e => XHMaid.interacted(e));
