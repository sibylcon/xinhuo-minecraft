// 首作凭证与 Pufferfish 同一笔事务；不扫描背包、不推断历史。
var LDCraftDiscovery = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_craft_discovery.json')));
  var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
  var NbtSize = Java.loadClass('net.minecraft.nbt.NbtAccounter');
  var LevelResource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var IO = Java.loadClass('net.neoforged.neoforge.common.IOUtilities');
  var Objects = Java.loadClass('java.util.Objects');
  var byId = {}, queued = {};
  cfg.targets.forEach(r => { byId[r.id] = r; });
  function done(p, id) { return p.persistentData.getCompound('ld_craft_discoveries_v1').getBoolean(id); }
  function count(p) { return cfg.targets.filter(r => done(p, r.id)).length; }
  function eligible(p) { return p && p.isPlayer() && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  // 与公会订单采用同一 pending 日志、技能快照、落盘顺序和登录恢复，不建经验账本。
  function commit(p, ids) {
    var server = p.server, ledger = LDShop.getLedger();
    if (!ledger) { LDShop.load(server); ledger = LDShop.getLedger(); }
    var uuid = String(p.uuid);
    if (ledger.pending[uuid]) throw Error('已有待恢复事务，请重新连接');
    ids = ids.filter(id => byId[id] && !done(p, id));
    if (!ids.length) return;
    var before = JSON.parse(JSON.stringify(ledger.players[uuid] || {day:'',earned:0,orders:0,used:{},trained:{}}));
    var oldSkills = new Compound(); API.exportPlayerData(p, oldSkills);
    var oldData = p.persistentData.copy();
    var tx = String(Java.loadClass('java.util.UUID').randomUUID());
    ledger.pending[uuid] = {tx:tx, before:before, beforeSkills:String(oldSkills), kind:'craft_discovery', key:ids.join(',')};
    try { LDShop.persist(); }
    catch (err) { throw err; } // 写入结果不确定时保留内存锁，交登录恢复。
    var committed = false, pending = ledger.pending[uuid];
    try {
      var records = p.persistentData.getCompound('ld_craft_discoveries_v1');
      ids.forEach(id => records.putBoolean(id, true));
      p.persistentData.put('ld_craft_discoveries_v1', records);
      LDSkills.experience('crafting').addTotal(p, cfg.xp_each * ids.length);
      p.persistentData.putString('liandong_shop_tx', tx);
      server.overworld().getDataStorage().save(); IO.waitUntilIOWorkerComplete();
      var expected = new Compound(); API.exportPlayerData(p, expected);
      var saved = NbtIo.readCompressed(String(server.getWorldPath(LevelResource.ROOT)) + '/data/puffish_skills.dat', NbtSize.unlimitedHeap());
      if (!saved.getCompound('data').getCompound('players').getCompound(uuid).equals(expected)) throw Error('技能存档未确认');
      LDShop.savePlayer(server, p); committed = true;
      delete ledger.pending[uuid]; LDShop.persist();
    } catch (err) {
      // 玩家和技能均确认后，清理日志失败也不回滚已提交事务。
      if (committed) { ledger.pending[uuid] = pending; throw err; }
      // 保留已落盘 pending，复用公会的登录恢复；本次内存先回滚。
      API.importPlayerData(p, oldSkills);
      var data = p.persistentData, keys = []; data.getAllKeys().forEach(k => keys.push(String(k)));
      keys.forEach(k => data.remove(k)); data.merge(oldData);
      throw err;
    }
    LDSkillFeedback.later(p);
    p.tell('§a工艺发现 +' + ids.length + '：制作经验 +' + (cfg.xp_each * ids.length) + '，技能页可查看其他选择。');
  }
  function crafted(e) {
    var p = e.player, id = String(e.item.id);
    if (!eligible(p) || !byId[id] || done(p, id)) return;
    var key = String(p.uuid), job = queued[key];
    if (job && Objects.equals(job.player, p)) { job.ids[id] = true; return; }
    job = {player:p, ids:{}}; job.ids[id] = true; queued[key] = job;
    // 等合成取物结束，避免在工作台中途保存玩家物品。
    p.server.scheduleInTicks(1, () => {
      if (queued[key] !== job) return;
      delete queued[key];
      var current = p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
      if (!current || !Objects.equals(current, p) || !eligible(current)) return;
      try { commit(current, Object.keys(job.ids)); }
      catch (err) { console.error('[工艺发现] 事务待恢复 ' + key + ': ' + err); current.tell('§c工艺记录暂未确认，请重新连接以恢复事务。'); }
    });
  }
  return {cfg:cfg, done:done, count:count, crafted:crafted};
})();
ItemEvents.crafted(e => LDCraftDiscovery.crafted(e));
