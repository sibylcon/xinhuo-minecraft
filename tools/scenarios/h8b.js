// PHASES: enter,wait:8,check
// H8b：六座方向岛各站一个师傅（村民），右键开本岛专卖；islebuy 只在主城岛上买得到。
// 运行：python3 tools/scripts/scenario.py h8b --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1
var H8B = {fakes: [], step: '未开始'};
// 面包屑：命令源不回显 JS 异常堆栈，只能靠日志里的步骤名定位（h8b-1108-1319 一次跑空的原因）。
function step(name) { H8B.step = name; console.info('[h8b] ' + name); }
// 同 h2：无连接假玩家一旦被别的维度 tick 会崩服，登记下来跑完统一移除。
function fake(server, name, lv) { var p = LDTest.player(server, name, null, lv); H8B.fakes.push(p); return p; }
function dropFakes() {
  var R = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason'), n = 0;
  H8B.fakes.forEach(function (p) { try { p.serverLevel().removePlayerImmediately(p, R.DISCARDED); n++; } catch (err) {} });
  H8B.fakes = [];
  return n;
}
function h8bLevel(server) {
  var found = null;
  server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') found = l; });
  return found;
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var checks = {}, notes = {}, error = '', server = null, phase = '';
    try {
      step('开跑');
      server = ctx.source.server;
      phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      H8B.step = phase + '·读配置';
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      // 交易要核玩家存档提交标记，必须把假玩家的 .dat 真写出去（同 k3/x1 的写法）。
      var save = p => NbtIo.writeCompressed(p.saveWithoutId(new NBT()),
        String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat');
      var tx = (p, key) => LDShop.transact(server, p, 'islebuy', key, null, save);
      var balance = p => LDShop.balance(LDShop.snapshot(p));
      var count = function(p, id) {
        var n = 0;
        LDShop.snapshot(p).forEach(s => { if (String(s.id) === id) n += Number(s.getCount()); });
        return n;
      };
      var fresh = function(name, lv) {
        var p = fake(server, name, lv);
        LDSkills.CATS.forEach(c => API.getCategory(RL.parse('liandong:' + c)).get().unlock(p));
        p.getInventory().clearContent();
        return p;
      };
      var ISLES = ['fishing', 'farming', 'husbandry', 'mining', 'engineering', 'arcana'];
      step(phase + '·取维度与配置');
      var hub = h8bLevel(server), ow = server.overworld(), isleCfg = LDShop.cfg.island || {};
      var npcs = LDHub.cfg.npcs.filter(n => String(n.page || '').indexOf('isle_') === 0);
      checks['主城维度已加载'] = hub != null;
      if (phase === 'enter') {
        step('enter·数据核对');
        checks['六岛专卖数据齐全'] = ISLES.every(k => !!isleCfg[k] && !!isleCfg[k].goods && Object.keys(isleCfg[k].goods).length === 6);
        checks['六个师傅写进主城配置且页名对上'] = npcs.length === 6 &&
          ISLES.every(k => npcs.some(n => String(n.name) === String(isleCfg[k].npc) && String(n.page) === 'isle_' + k));
        step('enter·站位碰撞');
        // 站位：脚下一格实心、脚站与头位两格无碰撞（村民 2 格高）。
        var badStand = [], standInfo = [];
        npcs.forEach(function(n) {
          var under = new BP(n.x, n.y - 1, n.z), feet = new BP(n.x, n.y, n.z), head = new BP(n.x, n.y + 1, n.z);
          if (hub.getBlockState(under).getCollisionShape(hub, under).isEmpty()) badStand.push(n.name + '脚下是空的');
          if (!hub.getBlockState(feet).getCollisionShape(hub, feet).isEmpty()) badStand.push(n.name + '脚站位置有方块');
          if (!hub.getBlockState(head).getCollisionShape(hub, head).isEmpty()) badStand.push(n.name + '头位有方块');
          // 需总监时要能直接看出是「地面低一格」还是「悬空」：记 y-2/y-1/y/y+1 与东侧 pad 列。
          var col = [];
          [-2, -1, 0, 1].forEach(function(dy) { col.push(String(hub.getBlock(n.x, n.y + dy, n.z).id)); });
          var padCol = [];
          [-2, -1, 0, 1].forEach(function(dy) { padCol.push(String(hub.getBlock(n.x + 2, n.y + dy, n.z).id)); });
          standInfo.push(n.name + ' @(' + n.x + ',' + n.y + ',' + n.z + ') y-2..y+1=' + col.join(',') +
            ' ；东边2格(x+2)=' + padCol.join(','));
        });
        notes['站位方块'] = standInfo;
        // 站位不真的岛要指出最近的可站位置（脚下实心、脚站与头位两格空），不在被测逻辑里改坐标。
        var scan = [];
        npcs.forEach(function(n) {
          var picks = [];
          for (var dx = -4; dx <= 4 && picks.length < 6; dx++) for (var dz = -4; dz <= 4 && picks.length < 6; dz++)
            for (var dy = -1; dy <= 1 && picks.length < 6; dy++) {
              var bx = new BP(n.x + dx, n.y + dy - 1, n.z + dz), fx = new BP(n.x + dx, n.y + dy, n.z + dz),
                hx = new BP(n.x + dx, n.y + dy + 1, n.z + dz);
              if (hub.getBlockState(bx).getCollisionShape(hub, bx).isEmpty()) continue;
              if (!hub.getBlockState(fx).getCollisionShape(hub, fx).isEmpty()) continue;
              if (!hub.getBlockState(hx).getCollisionShape(hub, hx).isEmpty()) continue;
              picks.push('(' + (n.x + dx) + ',' + (n.y + dy) + ',' + (n.z + dz) + ')=' +
                String(hub.getBlock(bx.getX(), bx.getY(), bx.getZ()).id));
            }
          scan.push(n.name + ' 附近可站：' + (picks.length ? picks.join(' ') : '9×9×3 内没有'));
        });
        notes['可选站位'] = scan;
        notes['站位不符'] = badStand;
        checks['六个师傅站位脚下实心且两格可过'] = npcs.length === 6 && badStand.length === 0;
        step('enter·主城交易');
        // 主城岛上买得到：128 铜，第一件货扣钱给货。
        var firstKey = Object.keys(isleCfg.fishing.goods)[0], g = isleCfg.fishing.goods[firstKey];
        var pIn = fresh('H8BIn', hub);
        pIn.getInventory().setItem(5, Item.of('lightmanscurrency:coin_copper', 64));
        pIn.getInventory().setItem(6, Item.of('lightmanscurrency:coin_copper', 64));
        var b0 = balance(pIn), c0 = count(pIn, g.item), msg = tx(pIn, 'fishing/' + firstKey);
        notes['主城交易'] = firstKey + ' → ' + msg + '；铜 ' + b0 + '→' + balance(pIn) + '；货 ' + c0 + '→' + count(pIn, g.item);
        checks['主城师傅买得到且扣钱给货'] = msg === '购买成功。' &&
          count(pIn, g.item) === c0 + Number(g.count) && balance(pIn) === b0 - Number(g.cost);
        step('enter·主世界被拒');
        // 主世界买不了：报错且一分钱不扣。
        var pOut = fresh('H8BOut', ow);
        pOut.getInventory().setItem(5, Item.of('lightmanscurrency:coin_copper', 64));
        pOut.getInventory().setItem(6, Item.of('lightmanscurrency:coin_copper', 64));
        var bO = balance(pOut), cO = count(pOut, g.item), errOut = '';
        try { tx(pOut, 'fishing/' + firstKey); } catch (err) { errOut = String(err); }
        notes['主世界交易'] = errOut;
        checks['主世界买不了且不扣钱'] = errOut.indexOf('只有在主城') >= 0 &&
          balance(pOut) === bO && count(pOut, g.item) === cO;
        step('enter·缺货被拒');
        // 没有这件货要拦下，且不动钱。
        var b1 = balance(pIn), errMiss = '';
        try { tx(pIn, 'fishing/nope'); } catch (err) { errMiss = String(err); }
        notes['缺货'] = errMiss;
        checks['没有这件货会拦下'] = errMiss.indexOf('没有这件货') >= 0 && balance(pIn) === b1;
        step('enter·强制加载并补位');
        // 区块加载后补位生成师傅（远岛上的 NPC 靠走近才生成）。
        npcs.forEach(function(n) { server.runCommandSilent('execute in liandong:hub run forceload add ' + n.x + ' ' + n.z); });
        H8B.added = LDHub.ensureNpcs(server);
        notes['本次补位生成数'] = H8B.added;
      } else if (phase === 'check') {
        step('check·数师傅');
        var found = [];
        hub.getAllEntities().forEach(function(en) {
          if (!en.getTags().contains('ld_hub_npc')) return;
          var arr = en.getTags().toArray(), page = null;
          for (var i = 0; i < arr.length; i++) {
            var s = String(arr[i]);
            if (s.indexOf('ld_hub_page_isle_') === 0) page = s.substring('ld_hub_page_'.length);
          }
          if (page) found.push(page);
        });
        notes['岛上师傅'] = found;
        checks['六个师傅已在岛上生成'] = found.length === 6 && ISLES.every(k => found.indexOf('isle_' + k) >= 0);
        step('check·撤加载');
        npcs.forEach(function(n) { server.runCommandSilent('execute in liandong:hub run forceload remove ' + n.x + ' ' + n.z); });
        step('check·开师傅页');
        // 师傅页只核能打开不抛错，界面长相交发布卡冒烟（AGENTS 7·1a）。
        var onlinePlayer = LDTest.online(server);
        try { LDGui.open(onlinePlayer, 'isle_fishing'); checks['师傅页能打开'] = true; }
        catch (err) { checks['师傅页能打开'] = false; notes['师傅页错误'] = String(err); }
      } else {
        throw Error('未知阶段：' + phase);
      }
    } catch (err) {
      error = String(err);
      try { console.error('[h8b] 在「' + H8B.step + '」出错：' + err + ' / 堆栈 ' + (err && err.stack ? err.stack : '无')); } catch (e2) {}
    }
    try {
      if (phase === 'check' || error) { notes['移除假玩家'] = dropFakes(); notes['夹具清理'] = LDTest.cleanup(server); }
    } catch (e3) {
      notes['清理失败'] = String(e3);
      try { console.error('[h8b] 清理失败：' + e3); } catch (e4) {}
    }
    try {
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      console.info('[h8b] 结果已写出；失败项 ' + Object.keys(checks).filter(k => checks[k] !== true).join('、'));
    } catch (e5) {
      try { console.error('[h8b] 写结果失败：' + e5); } catch (e6) {}
    }
    return 1;
  }))));
