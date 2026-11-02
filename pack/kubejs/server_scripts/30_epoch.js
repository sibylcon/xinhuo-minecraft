// 纪元：只统计主背包；首获榜独立存于服务器 NBT，不写账本或技能。
var LDEpoch = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_epoch.json')));
  var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Hooks = Java.loadClass('net.neoforged.neoforge.server.ServerLifecycleHooks');
  var LocalDate = Java.loadClass('java.time.LocalDate');
  var ZoneId = Java.loadClass('java.time.ZoneId');

  function owners(server) {
    server = server || Hooks.getCurrentServer();
    var out = [];
    if (!server) return out;
    var list = server.persistentData.getCompound('ld_epoch').getList(String(cfg.epoch), 10);
    for (var i = 0; i < list.size(); i++) {
      var row = list.getCompound(i);
      out.push({name: String(row.getString('name')), date: String(row.getString('date'))});
    }
    return out;
  }
  function record(p) {
    var data = p.server.persistentData, name = String(p.getGameProfile().getName());
    var root = data.getCompound('ld_epoch').copy();
    var list = root.getList(String(cfg.epoch), 10).copy();
    for (var i = 0; i < list.size(); i++) if (String(list.getCompound(i).getString('name')) === name) return;
    var row = new NBT();
    row.putString('name', name);
    row.putString('date', String(LocalDate.now(ZoneId.of('Asia/Shanghai'))));
    list.add(row);
    root.put(String(cfg.epoch), list);
    data.put('ld_epoch', root);
  }
  function progress(p) {
    var inv = p.getInventory(), ready = 0;
    var materials = cfg.key.map(function (key) {
      var held = 0;
      // 0–35 包含快捷栏；不额外读主手，不计盔甲、副手和末影箱。
      for (var i = 0; i < 36; i++) {
        var stack = inv.getItem(i);
        if (!stack.isEmpty() && String(stack.id) === key.id) held += Number(stack.getCount());
      }
      var enough = held >= Number(key.count);
      if (enough) ready++;
      return {id: key.id, line: key.line, held: held, need: Number(key.count), enough: enough};
    });
    return {ready: ready, total: materials.length, materials: materials};
  }
  // 只由真实进度事件登记；不对外提供直接塞榜的接口。
  PlayerEvents.advancement(function (e) {
    if (String(e.advancement.id) === 'liandong:epoch/relic_' + cfg.epoch) record(e.player);
  });
  return {cfg: cfg, owners: owners, progress: progress};
})();
