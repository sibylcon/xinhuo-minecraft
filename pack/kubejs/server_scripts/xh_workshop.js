// 两种设备的主动登记和队伍协作；不接管原生生产、物流或旧机器。
var XHWorkshop = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Pos = Java.loadClass('net.minecraft.core.BlockPos');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var Teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
  var KEY = 'xh_workshop_v1', offers = {};
  var ids = {'mekanism:metallurgic_infuser': true, 'mekanism:enrichment_chamber': true};
  function real(p) { return p instanceof Player && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function uuid(p) { return String(p.getGameProfile().getId()); }
  function team(p) {
    var t = Teams.api().getManager().getTeamForPlayer(p);
    return t.isPresent() && t.get().isValid() && t.get().isPartyTeam() ? t.get() : null;
  }
  function valid(b) { return b.contains('version', 3) && b.getInt('version') === 1 && b.hasUUID('placer') && b.hasUUID('manager'); }
  function placed(e) {
    var p = e.entity, block = e.block;
    if (!real(p) || !ids[String(block.id)]) return;
    var level = block.level, pos = block.pos, entity = level.getBlockEntity(pos);
    if (!entity || entity.getPersistentData().contains(KEY)) return;
    var same = new Identity(); same.put(entity, true);
    var id = p.getGameProfile().getId();
    p.server.scheduleInTicks(1, () => {
      if (!same.containsKey(level.getBlockEntity(pos)) || entity.getPersistentData().contains(KEY)) return;
      var b = new Tag(); b.putInt('version', 1); b.putUUID('placer', id); b.putUUID('manager', id); b.putBoolean('registered', false);
      entity.getPersistentData().put(KEY, b); entity.setChanged();
    });
  }
  function state(entity) { return entity.getPersistentData().getCompound(KEY); }
  function eligibleOwner(entity, b) {
    var required = LDAccess.itemStage(Item.of(String(entity.getLevel().getBlock(entity.getBlockPos()).id)));
    var server = entity.getLevel().getServer();
    if (XHMachineAccess.stageFor(server, String(b.getUUID('manager'))).stage >= required) return true;
    if (!b.hasUUID('team')) return false;
    var found = Teams.api().getManager().getTeamByID(b.getUUID('team'));
    if (!found.isPresent() || !found.get().isValid() || !found.get().isPartyTeam() || !found.get().getMembers().contains(b.getUUID('manager'))) return false;
    var permitted = false;
    found.get().getMembers().forEach(member => {
      if (!permitted && XHMachineAccess.stageFor(server, String(member)).stage >= required) permitted = true;
    });
    return permitted;
  }
  function teammate(p, b) {
    if (!b.hasUUID('team')) return false;
    var t = team(p);
    return !!t && String(t.getId()) === String(b.getUUID('team')) && t.getMembers().contains(b.getUUID('manager'));
  }
  // 仅放宽本项目阶位交互门，原生安全模式、领地与容器规则仍自行决定。
  function sharedInteraction(p, entity) {
    if (!real(p) || !entity || !ids[String(entity.getLevel().getBlock(entity.getBlockPos()).id)]) return false;
    var b = state(entity);
    return valid(b) && b.getBoolean('registered') && teammate(p, b) && eligibleOwner(entity, b);
  }
  function target(p, x, y, z) {
    if (!real(p)) throw Error('请真实生存玩家操作。');
    var dx = p.getX() - x - 0.5, dy = p.getY() - y - 0.5, dz = p.getZ() - z - 0.5;
    if (dx*dx + dy*dy + dz*dz > 64) throw Error('请靠近设备至8格内。');
    var level = p.serverLevel(), pos = new Pos(x, y, z);
    if (!level.hasChunkAt(pos)) throw Error('区块未加载。');
    if (!ids[String(level.getBlock(pos).id)]) throw Error('仅支持冶金灌注机和富集室。');
    var entity = level.getBlockEntity(pos); if (!entity) throw Error('设备实体暂不可用。');
    return entity;
  }
  // 准星选中真实方块实体；提交时再核同一实体、维度、距离与身份。
  function select(p) {
    if (!real(p)) throw Error('请真实生存玩家选择设备。');
    var hit = p.pick(8.0, 1.0, false);
    var BlockHit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    if (!(hit instanceof BlockHit) || String(hit.getType()) !== 'BLOCK') throw Error('请先看准8格内的灌注机或富集室，再打开工坊。');
    var pos = hit.getBlockPos(), x = Number(pos.getX()), y = Number(pos.getY()), z = Number(pos.getZ());
    var entity = target(p, x, y, z), identity = new Identity(); identity.put(entity, true);
    return {x:x, y:y, z:z, dimension:String(p.serverLevel().dimension), identity:identity,
      kind:String(p.serverLevel().getBlock(pos).id)};
  }
  function selectedAction(p, selection, op, name) {
    if (!selection) throw Error('未选中设备；关掉菜单，看准设备后重新打开。');
    if (!real(p) || String(p.serverLevel().dimension) !== selection.dimension) throw Error('玩家或维度已变化；请重新选设备。');
    var e = target(p, selection.x, selection.y, selection.z);
    if (!selection.identity.containsKey(e)) throw Error('设备已变化；请重新选设备。');
    return action(p, op, selection.x, selection.y, selection.z, name || '');
  }
  function save(entity, b) { entity.getPersistentData().put(KEY, b); entity.setChanged(); }
  function clearOffers(entity) { Object.keys(offers).forEach(id => { if (offers[id].identity.containsKey(entity)) delete offers[id]; }); }
  function action(p, op, x, y, z, name) {
    var e = target(p, x, y, z), b = state(e), id = uuid(p);
    if (!valid(b)) throw Error('没有可核实的新放置记录；旧机器保持原状，不可认领。');
    var owner = String(b.getUUID('manager')) === id;
    if (op === 'status') {
      var r = XHMachineAccess.stageFor(p.server, String(b.getUUID('manager')));
      var lines = ['登记：' + (b.getBoolean('registered') ? '已登记' : '待放置者登记') + '；你是' + (owner ? '管理者' : teammate(p, b) ? '共享队员' : '其他玩家') + '。',
        '管理者资格：' + r.status + '，阶位索引 ' + r.stage + '；设备资格：' + (eligibleOwner(e, b) ? '管理者或共享队伍中有合格成员。' : '无可核实合格成员；离线旧证须本人上线核定后正常下线重签。'),
        '队伍共享：' + (b.hasUUID('team') ? '已启用，仅绑定队伍的当前成员，且管理者仍须属于该队伍。' : '关闭。') + ' 原生安全模式和领地权限仍生效。',
        '这只管理右键交互，不控制机器持续生产、管线和材料归属；本人研究仍须本人完成。'];
      return lines;
    }
    if (op === 'accept') {
      var offer = offers[id];
      if (!offer || Date.now() > offer.until || !offer.identity.containsKey(e) || offer.owner !== String(b.getUUID('manager')) || !b.getBoolean('registered')) throw Error('没有有效交接邀请；邀请60秒内有效且双方须在设备附近。');
      var from = p.server.getPlayerList().getPlayer(b.getUUID('manager'));
      if (!real(from) || String(from.serverLevel().dimension) !== String(p.serverLevel().dimension)) throw Error('原管理者须在线并在同维度附近。');
      target(from, x, y, z);
      if (!teammate(p, b) || !LDAccess.allowed(p, LDAccess.itemStage(Item.of(String(p.serverLevel().getBlock(new Pos(x,y,z)).id))))) throw Error('接收者须是当前共享队员且本人达到设备资格。');
      b.putUUID('manager', p.getGameProfile().getId()); save(e, b); clearOffers(e);
      return ['交接完成：你现在管理该设备。队伍共享设置沿用；物品与原生安全设置未改变。'];
    }
    if (!owner) throw Error('仅记录中的管理者可操作；不能凭附近位置认领。');
    if (op === 'register') {
      if (b.getBoolean('registered')) throw Error('设备已经登记。');
      if (!LDAccess.allowed(p, LDAccess.itemStage(Item.of(String(p.serverLevel().getBlock(new Pos(x,y,z)).id))))) throw Error('本人尚未达到设备资格。');
      b.putBoolean('registered', true); save(e, b); return ['登记完成。使用 share 开启当前队伍共享；默认关闭。'];
    }
    if (!b.getBoolean('registered')) throw Error('请先 register 登记。');
    if (op === 'share') {
      var t = team(p); if (!t) throw Error('请先使用 FTB Teams 建立或加入队伍，并邀请队员。');
      clearOffers(e); b.putUUID('team', t.getId()); save(e, b); return ['已绑定当前队伍；当前队员可在管理者或队伍成员资格有效时交互。通过 FTB Teams 邀请或移除成员，或使用 unshare 撤销。'];
    }
    if (op === 'unshare') { clearOffers(e); b.remove('team'); save(e, b); return ['已关闭队伍共享。已有打开的界面及原生物流不由此强制关闭。']; }
    if (op === 'offer') {
      var recipient = p.server.getPlayerList().getPlayerByName(name);
      if (!real(recipient) || !teammate(recipient, b)) throw Error('接收者须在线且属于已共享的当前队伍。');
      if (uuid(recipient) === id) throw Error('不能向自己交接。');
      var identity = new Identity(); identity.put(e, true);
      offers[uuid(recipient)] = {identity:identity, owner:id, until:Date.now()+60000};
      recipient.sendSystemMessage(Text.of('工坊交接邀请：60秒内看准同一设备，用 /ld-workshop open 接受交接；或输入 /ld-workshop accept ' + x + ' ' + y + ' ' + z));
      return ['已向在线队员发送60秒交接邀请；完成前你仍是管理者。'];
    }
    throw Error('未知操作。');
  }
  return {placed:placed, sharedInteraction:sharedInteraction, action:action, select:select, selectedAction:selectedAction};
})();
BlockEvents.placed(e => XHWorkshop.placed(e));
ServerEvents.commandRegistry(e => {
  var C = e.commands, I = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType');
  var S = Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType');
  function command(op) {
    function run(ctx, name) {
      try { XHWorkshop.action(ctx.source.getEntity(), op, I.getInteger(ctx,'x'), I.getInteger(ctx,'y'), I.getInteger(ctx,'z'), name).forEach(line => ctx.source.sendSystemMessage(Text.of(line))); return 1; }
      catch (err) { ctx.source.sendFailure(Text.of(String(err.message || err))); return 0; }
    }
    var z = C.argument('z', I.integer(-30000000,30000000));
    if (op === 'offer') z = z.then(C.argument('player', S.word()).executes(ctx => run(ctx, S.getString(ctx,'player'))));
    else z = z.executes(ctx => run(ctx, ''));
    return C.literal(op).then(C.argument('x', I.integer(-30000000,30000000)).then(C.argument('y', I.integer(-2048,2048)).then(z)));
  }
  var root = C.literal('ld-workshop').executes(ctx => { ctx.source.sendSystemMessage(Text.of('看准设备用 /ld-workshop open 打开工坊；坐标命令：/ld-workshop status|register|share|unshare|accept <x> <y> <z>；交接：offer <x> <y> <z> <在线队员名>。先由本人新放置并登记，再通过 FTB Teams 管理成员。')); return 1; });
  ['status','register','share','unshare','offer','accept'].forEach(op => { root = root.then(command(op)); });
  root = root.then(C.literal('open').executes(ctx => {
    try { LDGui.open(ctx.source.getEntity(), 'workshop'); return 1; }
    catch (err) { ctx.source.sendFailure(Text.of('请真实玩家看准设备后打开工坊。')); return 0; }
  }));
  e.register(root);
});
