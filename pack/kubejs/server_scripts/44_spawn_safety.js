// F8 出生点安全区：出生点 radius 格内不自然刷敌对怪；每次重生给几秒抗性，免得刚复活就被围死。
// 只拦 cancel_spawn_types 里的生成方式（自然/区块生成/巡逻/僵尸增援）；指令、刷怪蛋、刷怪笼、讨伐门、首领召唤都不受影响。
// 原版和模组都没有「出生点不刷怪」的数据开关，只能挂 NeoForge FinalizeSpawn（KubeJS checkSpawn）。enabled=false 即整段停用。
var LDSpawnSafety = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_spawn_safety.json');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  // 只在当前运行期记连死；重生换玩家对象，仍按 UUID 续上，不写玩家存档。
  var chains = {};

  // safe_dimensions 整个维度都不自然刷怪：主城群系的 spawners 虽为空，Born in Chaos 用 neoforge:any 给所有群系（含主城）都加了怪。
  var safeDims = cfg.safe_dimensions || [];

  function protectedAt(level, x, z) {
    var dim = String(level.dimension);
    if (safeDims.indexOf(dim) >= 0) return true;
    if (dim !== 'minecraft:overworld') return false;
    var sp = level.getSharedSpawnPos(), r = Number(cfg.radius);
    var dx = x - sp.x, dz = z - sp.z;
    return dx * dx + dz * dz < r * r;
  }

  function checkSpawn(e) {
    if (!cfg.enabled || !e.entity.monster) return;
    if (cfg.cancel_spawn_types.indexOf(String(e.type)) < 0) return;
    if (protectedAt(e.level, e.entity.x, e.entity.z)) e.cancel();
  }

  function died(p) {
    if (!cfg.enabled) return;
    var key = String(p.uuid), now = Date.now(), prev = chains[key];
    var n = prev && now - prev.at <= Number(cfg.chain_window_seconds) * 1000 ? prev.n : 0;
    chains[key] = {n: n + 1, at: now};
  }

  function respawned(p) {
    if (!cfg.enabled) return;
    var chain = chains[String(p.uuid)];
    var extended = chain && chain.n >= Number(cfg.chain_start);
    var seconds = extended ? cfg.chain_resistance_seconds : cfg.respawn_resistance_seconds;
    var message = extended ? String(cfg.chain_message).replace(/%n/g, String(chain.n)) : cfg.respawn_message;
    // 直接加效果，不走 effect 命令：命令按名字/UUID 找人，刚重生的新玩家对象可能还查不到。
    p.addEffect(new MobEffectInstance(MobEffects.DAMAGE_RESISTANCE, Number(seconds) * 20,
      Number(cfg.respawn_resistance_amplifier), false, true));
    p.setStatusMessage(Text.green(message));
    p.tell(Text.green(message));
  }

  return {cfg: cfg, chains: chains, protectedAt: protectedAt, checkSpawn: checkSpawn, died: died, respawned: respawned};
})();
EntityEvents.checkSpawn(e => LDSpawnSafety.checkSpawn(e));
PlayerEvents.respawned(e => LDSpawnSafety.respawned(e.player));
EntityEvents.death('minecraft:player', e => LDSpawnSafety.died(e.entity));
