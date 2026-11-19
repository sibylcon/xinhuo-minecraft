// 两种设备可信登记/队伍协作、GUI当前资格及原生消费前生产资格；旧机与物流沿原规则。
var XHWorkshop = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Pos = Java.loadClass('net.minecraft.core.BlockPos');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var Teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
  var LiveAccess = Java.loadClass('cn.xinhuo.compat.WorkshopMenuAccess');
  var Production = Java.loadClass('cn.xinhuo.compat.WorkshopProductionAccess');
  var productionSearches = new (Java.loadClass('java.util.WeakHashMap'))();
  // 重载初始化失败时不沿用上一闭包的生产资格政策。
  Production.install(null);
  var KEY = 'xh_workshop_v1', offers = {};
  var ids = {'mekanism:metallurgic_infuser': true, 'mekanism:enrichment_chamber': true};
  function real(p) { return p instanceof Player && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function uuid(p) { return String(p.getGameProfile().getId()); }
  function team(p) {
    var t = Teams.api().getManager().getTeamForPlayer(p);
    return t.isPresent() && t.get().isValid() && t.get().isPartyTeam() ? t.get() : null;
  }
  function valid(b) { return b.contains('version', 3) && b.getInt('version') === 1 && b.hasUUID('placer') && b.hasUUID('manager') &&
    b.contains('registered', 1) && (b.getByte('registered') === 0 || b.getByte('registered') === 1) && (!b.contains('team') || b.hasUUID('team')); }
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
  // 原资格接口仍逐次核在线身份、离线证和文件；关闭态决策不能改变原结果。
  function maintenanceStageFor(server, member) {
    var evidence = XHMachineAccess.stageFor(server, member);
    try {
      if (typeof XHMaintenance !== 'undefined') {
        var result = XHMaintenance.resolve({enabled:false, baseStage:evidence.stage});
        if (result && result.status === 'DISABLED' && result.stage === evidence.stage) return evidence;
      }
    } catch (err) { /* 保留原规则 */ }
    return evidence;
  }
  function eligibleOwner(entity, b) {
    var required = LDAccess.itemStage(Item.of(String(entity.getLevel().getBlock(entity.getBlockPos()).id)));
    var server = entity.getLevel().getServer();
    if (maintenanceStageFor(server, String(b.getUUID('manager'))).stage >= required) return true;
    if (!b.hasUUID('team')) return false;
    var found = Teams.api().getManager().getTeamByID(b.getUUID('team'));
    if (!found.isPresent() || !found.get().isValid() || !found.get().isPartyTeam() || !found.get().getMembers().contains(b.getUUID('manager'))) return false;
    var permitted = false;
    found.get().getMembers().forEach(member => {
      if (!permitted && maintenanceStageFor(server, String(member)).stage >= required) permitted = true;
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
  // 纯事实判定；事实必须来自本次消费读取，不可作为打开时许可缓存。
  function liveDecision(personal, shared, member, qualified) {
    if (personal) return '';
    if (!shared) return '本人未达设备阶位，且该设备当前未开启队伍共享。';
    if (!member) return '本人未达设备阶位；你或当前管理者已不在该设备绑定的队伍。';
    if (!qualified) return '本人未达设备阶位，当前管理者和共享队伍均无可核实的合格成员；旧离线证须本人上线核定并正常下线重签。';
    return '';
  }
  // 每次消费现读，不沿用打开时的资格、队伍、管理者或合格成员快照。
  function liveDenial(p, entity) {
    var b = state(entity);
    if (!valid(b) || !b.getBoolean('registered')) return '';
    var required = LDAccess.itemStage(Item.of(String(entity.getLevel().getBlock(entity.getBlockPos()).id)));
    if (LDAccess.allowed(p, required)) return liveDecision(true, false, false, false);
    if (!real(p)) return '当前玩家不能使用设备共享资格。';
    var shared = b.hasUUID('team'), member = shared && teammate(p, b);
    return liveDecision(false, shared, member, member && eligibleOwner(entity, b));
  }
  // 每次原生生产栈仅调用一次；此WeakHashMap只存搜索位置/候选UUID，不存stage、文件或许可。
  // 每次候选都重新stageFor，离线仍核规则、真实文件字节SHA、版本与已证下界。
  function productionFacts(entity, advanceSearch) {
    var b = state(entity), server = entity.getLevel().getServer();
    var required = Number(LDAccess.itemStage(Item.of(String(entity.getLevel().getBlock(entity.getBlockPos()).id))));
    if (!isFinite(required) || Math.floor(required) !== required || required < 0) throw Error('设备阶位不可核');
    var manager = String(b.getUUID('manager')), members = [manager], teamKey = '';
    if (b.hasUUID('team')) {
      teamKey = String(b.getUUID('team'));
      var found = Teams.api().getManager().getTeamByID(b.getUUID('team'));
      if (found.isPresent() && found.get().isValid() && found.get().isPartyTeam() && found.get().getMembers().contains(b.getUUID('manager'))) {
        var others = [];
        found.get().getMembers().forEach(member => { if (String(member) !== manager) others.push(String(member)); });
        others.sort(); members = members.concat(others);
      }
    }
    var binding = manager + '/' + teamKey + '/' + required;
    var old = productionSearches.get(entity);
    var search = old && old.binding === binding ? {binding:binding, hint:old.hint, cursor:old.cursor} : {binding:binding, hint:'', cursor:0};
    function saveSearch() { if (advanceSearch) productionSearches.put(entity, search); }
    function ready(id, evidence) {
      search.hint = id; saveSearch();
      return {allowed:true, code:'READY', reason:'当前管理者或合法共享成员资格已核实（' + evidence.status + '）；原生供能、配方与安全规则仍须满足。', authority:id};
    }
    var offline = [], uuids = Java.loadClass('java.util.UUID');
    // 在线事实现读；先找在线合格者，不因离线管理者缺证误拒绝合法共有人。
    for (var i = 0; i < members.length; i++) {
      var id = members[i];
      if (server.getPlayerList().getPlayer(uuids.fromString(id))) {
        var current = maintenanceStageFor(server, id);
        if (current.stage >= required) return ready(id, current);
      } else offline.push(id);
    }
    // 只读诊断绝不读离线文件，也不把历史结果当本次许可/停机结论。
    if (!advanceSearch && offline.length) return {allowed:false, code:'PROOF_NOT_RECHECKED', authority:'',
      reason:'此为只读诊断，离线文件未重新核验，不能据此判断设备已停或可用；实际加工会现核证据，合格则按原生继续。'};
    var checked = {}, reads = 0, inspected = 0;
    function check(id) {
      checked[id] = true; reads++;
      var current = maintenanceStageFor(server, id);
      return current.stage >= required ? ready(id, current) : null;
    }
    // hint只减少查找量；成员/管理者绑定已现核，文件每次实读，不是上一tick许可。
    if (search.hint && offline.indexOf(String(search.hint)) >= 0) {
      var hit = check(String(search.hint)); if (hit) return hit;
    }
    search.hint = '';
    var cursor = Number(search.cursor) || 0;
    while (reads < 2 && inspected < offline.length) {
      var id = offline[cursor % offline.length]; cursor++; inspected++;
      if (checked[id]) continue;
      search.cursor = cursor;
      var hit = check(id); if (hit) return hit;
    }
    search.cursor = offline.length ? cursor % offline.length : 0; saveSearch();
    var pending = Object.keys(checked).length < offline.length;
    return {allowed:false, code:pending ? 'OFFLINE_CHECK_PENDING' : 'NO_QUALIFIED_AUTHORITY', authority:'',
      reason:pending ? '离线成员正在分批核实，本次暂缓加工；材料、能量和已投入进度保留。' : '当前管理者和合法共享成员均无可核实合格资格；暂缓加工并保留资产。旧离线证须本人上线核定后正常下线重签。'};
  }
  function productionTag(entity, advanceSearch) {
    var facts = productionFacts(entity, String(advanceSearch) === 'true'), out = new Tag();
    out.putBoolean('allowed', facts.allowed); out.putString('code', facts.code);
    out.putString('reason', facts.reason); out.putString('authority', facts.authority);
    return out;
  }
  function productionState(entity) {
    var out = Production.inspect(entity);
    return {supported:out.getBoolean('supported'), managed:out.getBoolean('managed'), allowed:out.getBoolean('allowed'),
      code:String(out.getString('code')), reason:String(out.getString('reason')), authority:String(out.getString('authority'))};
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
  function selectedEntity(p, selection) {
    if (!selection) throw Error('未选中设备；关掉菜单，看准设备后重新打开。');
    if (!real(p) || String(p.serverLevel().dimension) !== selection.dimension) throw Error('玩家或维度已变化；请重新选设备。');
    var e = target(p, selection.x, selection.y, selection.z);
    if (!selection.identity.containsKey(e)) throw Error('设备已变化；请重新选设备。');
    return e;
  }
  function selectedAction(p, selection, op, name) {
    selectedEntity(p, selection);
    return action(p, op, selection.x, selection.y, selection.z, name || '');
  }
  function selectedState(p, selection) { return managementState(p, selectedEntity(p, selection)); }
  function invitationState(p, entity, b, personal) {
    var none = {code:'NONE', present:false, acceptAllowed:false, remainingSeconds:0, from:'', reason:'当前设备没有发给你的有效交接邀请。'};
    var offer = offers[uuid(p)];
    if (!offer || !offer.identity.containsKey(entity)) return none;
    var now = Date.now(), left = Math.max(0, Math.ceil((offer.until - now) / 1000));
    var out = {code:'EXPIRED', present:true, acceptAllowed:false, remainingSeconds:left, from:offer.owner, reason:'交接邀请已过期，请当前管理者重新邀请。'};
    if (now > offer.until) return out;
    function deny(code, reason) { out.code = code; out.reason = reason; return out; }
    if (!valid(b) || !b.getBoolean('registered') || offer.owner !== String(b.getUUID('manager')))
      return deny('DEVICE_CHANGED', '设备登记或管理者已变化，请重新邀请。');
    var from = p.server.getPlayerList().getPlayer(b.getUUID('manager'));
    if (!real(from)) return deny('FROM_OFFLINE', '原管理者须在线并在设备同维度附近，邀请尚未完成交接。');
    if (String(from.serverLevel().dimension) !== String(p.serverLevel().dimension))
      return deny('FROM_OTHER_DIMENSION', '原管理者须回到设备同维度附近。');
    try { var pos = entity.getBlockPos(); target(from, Number(pos.getX()), Number(pos.getY()), Number(pos.getZ())); }
    catch (err) { return deny('FROM_TOO_FAR', '原管理者须回到设备8格内，邀请尚未完成交接。'); }
    if (!teammate(p, b)) return deny('NOT_TEAMMATE', '接收者须仍是该设备绑定队伍的当前队员。');
    if (!personal) return deny('PERSONAL_REQUIRED', '接收者须本人达到设备阶位；共享资格不能替代接收资格。');
    out.code = 'READY'; out.acceptAllowed = true; out.reason = '邀请有效，当前可尝试接受；提交时仍复查双方、距离、设备和资格。';
    return out;
  }
  // 仅给已绑定选择上下文的界面读取；名字只用当前在线真实档案，离线不猜名字。
  function managementState(p, entity) {
    var b = state(entity), known = valid(b);
    var required = Number(LDAccess.itemStage(Item.of(String(entity.getLevel().getBlock(entity.getBlockPos()).id))));
    var personal = !!LDAccess.allowed(p, required), member = known && teammate(p, b);
    var manager = known ? String(b.getUUID('manager')) : '';
    var online = known ? p.server.getPlayerList().getPlayer(b.getUUID('manager')) : null;
    var managerName = online && !(online instanceof Fake) ? String(online.getGameProfile().getName()) : '';
    return {recordKnown:known, registered:known && b.getBoolean('registered'), manager:manager,
      managerName:managerName, managerNameSource:managerName ? 'ONLINE_PROFILE' : 'UNAVAILABLE',
      role:known && manager === uuid(p) ? 'MANAGER' : member ? 'MEMBER' : 'OTHER',
      personalAllowed:personal, requiredStage:required, teamShared:known && b.hasUUID('team'), member:!!member,
      invitation:invitationState(p, entity, b, personal), production:productionState(entity)};
  }
  function save(entity, b) { entity.getPersistentData().put(KEY, b); entity.setChanged(); }
  function clearOffers(entity) { Object.keys(offers).forEach(id => { if (offers[id].identity.containsKey(entity)) delete offers[id]; }); }
  function action(p, op, x, y, z, name) {
    var e = target(p, x, y, z), b = state(e), id = uuid(p);
    if (!valid(b)) throw Error('没有可核实的新放置记录；旧机器保持原状，不可认领。');
    var owner = String(b.getUUID('manager')) === id;
    if (op === 'status') {
      var view = managementState(p, e);
      var lines = ['登记：' + (b.getBoolean('registered') ? '已登记' : '待放置者登记') + '；你是' + (owner ? '管理者' : teammate(p, b) ? '共享队员' : '其他玩家') + '。',
        '管理者：' + (view.managerName || '离线名称不可核实') + '；UUID ' + view.manager + '。本人设备资格：' + (view.personalAllowed ? '已达到。' : '未达到；合法队伍共享仅放宽交互，不替代本人研究。'),
        '待接交接：' + view.invitation.reason + (view.invitation.present ? ' 剩余约' + view.invitation.remainingSeconds + '秒。' : ''),
        '生产资格：' + view.production.reason,
        '队伍共享：' + (b.hasUUID('team') ? '已启用，仅绑定队伍的当前成员，且管理者仍须属于该队伍。' : '关闭。') + ' 原生安全模式和领地权限仍生效。',
        '已登记两设备的界面供取、按钮和已接配置/滴管操作会复查当前资格，失权后关闭或拒绝；机内材料保留，由当前合格玩家取回或恢复资格后操作。已登记设备的持续加工另按管理者或合法共享成员现核，失权暂缓并保留材料、能量、进度和产物，资格恢复后继续；管线准入及材料归属沿原有规则，本人研究仍须本人完成。'];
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
    if (op === 'unshare') { clearOffers(e); b.remove('team'); save(e, b); return ['已关闭队伍共享。失去操作资格的已登记设备界面将在原生下一次检查时关闭，后续已接玩家操作会拒绝；本人已达阶仍可使用。机内材料保留，可由合格玩家取回；持续加工另核管理者或合法共享成员资格，无合格者即暂停；物流仍沿原规则。']; }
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
  LiveAccess.install(new (Java.loadClass('java.util.function.BiFunction'))({apply: liveDenial}));
  Production.install(new (Java.loadClass('java.util.function.BiFunction'))({apply: productionTag}));
  return {placed:placed, sharedInteraction:sharedInteraction, action:action, select:select, selectedAction:selectedAction, selectedState:selectedState, productionState:productionState};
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
