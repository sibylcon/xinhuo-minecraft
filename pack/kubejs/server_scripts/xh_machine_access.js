// 机械压机归属与有效阶。在线读取唯一 LDLevel.stage，离线读取真实玩家文件的已签下界。
var XHMachineAccess = (() => {
  var UUID = Java.loadClass('java.util.UUID');
  var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
  var Disk = Java.loadClass('cn.xinhuo.compat.OfflineStageData');
  var Press = Java.loadClass('cn.xinhuo.compat.PressAccess');
  var IO = Java.loadClass('net.neoforged.neoforge.common.IOUtilities');
  var DEVICE = 'xh11_press_owner_v1', CERTIFICATES = 'xh11_machine_certificates_v1';
  var INTENTS = 'xh11_machine_certificate_intents_v1';
  var generations = {};
  // 独立 Java 桥核精确批准版本；失败不写证书或意向。
  var legacyCompatibility = false, rule = '', installedMode = null;
  function modeCurrent() {
    try { return !!installedMode && typeof XHMaintenance !== 'undefined' && XHMaintenance.isDisabled(installedMode); }
    catch (err) { return false; }
  }
  var oldConfig = '';
  function boundRule() {
    return String(Disk.masteryDisabledRuleFingerprint(JSON.stringify(LDLevel.cfg), oldConfig, 'DISABLED', installedMode));
  }
  function rulesCurrent() {
    try { return legacyCompatibility && modeCurrent() && boundRule() === rule && modeCurrent(); }
    catch (err) { return false; }
  }
  try {
    if (typeof XHMaintenance !== 'undefined') installedMode = XHMaintenance.token();
    if (!modeCurrent()) throw Error('维护模式不可核');
    // 使用原加载路径相同的 JSON 解析/序列化，桥独立核对两份固定源码配置。
    oldConfig = JSON.stringify(JSON.parse(String(JsonIO.readString('kubejs/config/xh_skill_mastery_legacy_level_config.json'))));
    rule = boundRule();
    legacyCompatibility = modeCurrent();
  } catch (err) { console.warn('[薪火] 旧证兼容基准不可核，离线资格暂停；保留证书和意向。'); }
  function resolveBase(base) {
    try {
      if (typeof XHMaintenance !== 'undefined') {
        var decision = XHMaintenance.resolve({enabled:false, baseStage:base});
        if (decision && decision.status === 'DISABLED' && decision.stage === base) return decision.stage;
      }
    } catch (err) { /* 原有资格规则 */ }
    return base;
  }

  function identical(a, b) {
    var references = new Identity();
    references.put(a, true);
    return references.containsKey(b);
  }
  function real(p) { return p instanceof Player && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function unavailable(reason) { return {status: reason, stage: -1}; }
  function currentVersions(data) {
    return LDLevel.snapshot.ready && data.contains('ld_civilization', 10) &&
      data.getCompound('ld_civilization').contains('version', 3) &&
      Number(data.getCompound('ld_civilization').getInt('version')) === Number(LDLevel.cfg.civilization.version) &&
      data.contains('ld_growth_version', 3) && Number(data.getInt('ld_growth_version')) === Number(LDLevel.cfg.growth.version) &&
      data.contains('ld_migration_version', 3) && Number(data.getInt('ld_migration_version')) === Number(LDLevel.cfg.migration.version);
  }
  function supports(data, stage) {
    if (!currentVersions(data) || (!isFinite(stage) || Math.floor(stage) !== stage) || stage < 0 || stage >= LDLevel.cfg.stages.length) return false;
    var civ = data.getCompound('ld_civilization');
    return civ.contains('stage', 3) && civ.contains('verified_max', 3) && data.contains('ld_growth_xp', 4) &&
      Number(civ.getInt('stage')) >= stage && Number(civ.getInt('verified_max')) >= stage &&
      Number(data.getLong('ld_growth_xp')) >= LDLevel.requiredXp(LDLevel.cfg.stages[stage]);
  }
  function records(server, key) {
    var data = server.persistentData;
    if (data.contains(key) && !data.contains(key, 10)) return null;
    return data.getCompound(key);
  }
  // 仅识别本接口自己生成的精确 v1 结构；未知扩展一律保留，旧规则 v1 可经重新登录登出替换为现行规则。
  function replaceable(root, uuid, kind) {
    if (!root) return false;
    if (!root.contains(uuid)) return true;
    if (!root.contains(uuid, 10)) return false;
    var row = root.getCompound(uuid), keys = row.getAllKeys();
    var expected = kind === 'certificate' ? ['version','player','rule','stage','sha256'] : ['version','player','rule','stage'];
    if (keys.size() !== expected.length || expected.some(k => !row.contains(k))) return false;
    if (!row.contains('version', 3) || row.getInt('version') !== 1 || !row.contains('stage', 3) ||
        !row.contains('player', 8) || !row.contains('rule', 8) || String(row.getString('player')) !== String(uuid) ||
        !/^[0-9a-f]{64}$/.test(String(row.getString('rule')))) return false;
    var stage = Number(row.getInt('stage'));
    if (stage < 0 || stage >= LDLevel.cfg.stages.length) return false;
    return kind !== 'certificate' || (row.contains('sha256', 8) && /^[0-9a-f]{64}$/.test(String(row.getString('sha256'))));
  }
  function invalidate(server, uuid) {
    generations[uuid] = (generations[uuid] || 0) + 1;
    if (!rulesCurrent()) return false;
    var certificates = records(server, CERTIFICATES), intents = records(server, INTENTS);
    if (!replaceable(certificates, uuid, 'certificate') || !replaceable(intents, uuid, 'intent') || !rulesCurrent()) return false;
    certificates.remove(uuid); server.persistentData.put(CERTIFICATES, certificates);
    intents.remove(uuid); server.persistentData.put(INTENTS, intents);
    return true;
  }
  function stageFor(server, uuid) {
    var id;
    try { id = UUID.fromString(String(uuid)); } catch (err) { return unavailable('INVALID_UUID'); }
    if (String(id) !== String(uuid)) return unavailable('INVALID_UUID');
    if (!modeCurrent()) return unavailable('RULE_COMPAT_UNAVAILABLE');
    var player = server.getPlayerList().getPlayer(id);
    if (player) return real(player) ? {status: 'ONLINE', stage: resolveBase(Number(LDLevel.stage(player)))} : unavailable('INELIGIBLE_PLAYER');
    if (!rulesCurrent()) return unavailable('RULE_COMPAT_UNAVAILABLE');
    var certificates = records(server, CERTIFICATES);
    if (!certificates) return unavailable('INVALID_CERTIFICATE_STORE');
    if (!replaceable(certificates, String(uuid), 'certificate')) return unavailable('NO_CURRENT_CERTIFICATE');
    var certificate = certificates.getCompound(String(uuid));
    if (!certificate.contains('version', 3) || certificate.getInt('version') !== 1 || String(certificate.getString('rule')) !== String(rule) ||
        String(certificate.getString('player')) !== String(uuid) || !certificate.contains('stage', 3)) return unavailable('NO_CURRENT_CERTIFICATE');
    // 不缓存离线许可。每次提交使用同一份实际文件字节的指纹和数据，外部改档会使旧证失效。
    var disk = Disk.readOffline(server, String(uuid));
    if (String(disk.getString('status')) !== 'READ_OK') return unavailable(String(disk.getString('status')));
    if (String(disk.getString('sha256')) !== String(certificate.getString('sha256'))) return unavailable('FILE_CHANGED');
    var stage = Number(certificate.getInt('stage'));
    if (!rulesCurrent()) return unavailable('RULE_COMPAT_UNAVAILABLE');
    return supports(disk.getCompound('data'), stage) ? {status: 'OFFLINE_VERIFIED', stage: resolveBase(stage)} : unavailable('LOWER_BOUND_UNAVAILABLE');
  }
  function publish(server, uuid) {
    if (!rulesCurrent()) return false;
    if (server.getPlayerList().getPlayer(UUID.fromString(uuid))) return true;
    var intents = records(server, INTENTS), certificates = records(server, CERTIFICATES);
    if (!replaceable(intents, uuid, 'intent') || !replaceable(certificates, uuid, 'certificate')) return true;
    var intent = intents.getCompound(uuid).copy(), certificateSnapshot = certificates.copy();
    var expectedGeneration = generations[uuid] || 0;
    if (!intent.contains('version', 3) || intent.getInt('version') !== 1 || String(intent.getString('rule')) !== String(rule) ||
        String(intent.getString('player')) !== uuid || !intent.contains('stage', 3)) return true;
    IO.waitUntilIOWorkerComplete();
    var disk = Disk.readOffline(server, uuid), stage = Number(intent.getInt('stage'));
    if (String(disk.getString('status')) !== 'READ_OK' || !/^[0-9a-f]{64}$/.test(String(disk.getString('sha256'))) ||
        !supports(disk.getCompound('data'), stage)) return false;
    var currentIntents = records(server, INTENTS), currentCertificates = records(server, CERTIFICATES);
    if (!rulesCurrent() || (generations[uuid] || 0) !== expectedGeneration ||
        server.getPlayerList().getPlayer(UUID.fromString(uuid)) || !currentIntents || !currentCertificates ||
        !currentIntents.getCompound(uuid).equals(intent) || !currentCertificates.equals(certificateSnapshot)) return false;
    intents = currentIntents; certificates = currentCertificates;
    var certificate = intent.copy();
    certificate.putString('sha256', String(disk.getString('sha256')));
    certificates.put(uuid, certificate);
    server.persistentData.put(CERTIFICATES, certificates);
    intents.remove(uuid);
    server.persistentData.put(INTENTS, intents);
    return true;
  }
  function prepare(player) {
    if (!rulesCurrent() || !real(player)) return null;
    var server = player.server, id = player.getGameProfile().getId(), uuid = String(id);
    if (!identical(server.getPlayerList().getPlayer(id), player)) return null;
    var stage = Number(LDLevel.stage(player));
    if (!isFinite(stage) || Math.floor(stage) !== stage || stage < 0 || stage >= LDLevel.cfg.stages.length) return null;
    if (!invalidate(server, uuid)) return null;
    var root = records(server, INTENTS);
    if (!rulesCurrent() || !identical(server.getPlayerList().getPlayer(id), player) || !replaceable(root, uuid, 'intent')) return null;
    var intent = new Tag();
    intent.putInt('version', 1);
    intent.putString('player', uuid);
    intent.putString('rule', rule);
    intent.putInt('stage', stage);
    root.put(uuid, intent);
    server.persistentData.put(INTENTS, root);
    return {server: server, uuid: uuid, generation: generations[uuid]};
  }
  function logout(player) {
    var intent = prepare(player);
    if (!intent) return;
    // 首次下一 tick，失败后最多重试三次；每次仍走完整的落盘和下界核验。
    var delays = [1, 20, 100, 400];
    function attempt(index) {
      intent.server.scheduleInTicks(delays[index], () => {
        if (!modeCurrent() || generations[intent.uuid] !== intent.generation) return;
        var done = false;
        try { done = publish(intent.server, intent.uuid); }
        catch (err) { console.warn('[薪火] 离线设备资格暂不可核实 玩家=' + intent.uuid + ' 原因=' + err); }
        if (!done && index + 1 < delays.length) attempt(index + 1);
      });
    }
    attempt(0);
  }
  function stopping(server) {
    // 停服后可能没有下一tick，先保留已在线核实的签发意图，启动后核最终真实文件再签。
    server.getPlayerList().getPlayers().forEach(player => prepare(player));
  }
  function loaded(server) {
    var intents = records(server, INTENTS);
    if (!intents) return;
    var ids = []; intents.getAllKeys().forEach(id => ids.push(String(id)));
    ids.forEach(uuid => {
      try { if (String(UUID.fromString(uuid)) === uuid) publish(server, uuid); }
      catch (err) { console.warn('[薪火] 离线设备资格暂不可核实 玩家=' + uuid + ' 原因=' + err); }
    });
  }
  function placed(event) {
    var player = event.entity, block = event.block;
    if (!real(player) || String(block.id) !== 'create:mechanical_press') return;
    var level = block.level, pos = block.pos, entity = level.getBlockEntity(pos);
    if (!entity || entity.getPersistentData().contains(DEVICE)) return;
    var owner = player.getGameProfile().getId();
    var team = Teams.api().getManager().getTeamForPlayer(player);
    var party = team.isPresent() && team.get().isPartyTeam() ? team.get().getId() : null;
    var identities = new Identity(); identities.put(entity, true);
    player.server.scheduleInTicks(1, () => {
      if (!identities.containsKey(level.getBlockEntity(pos)) || entity.getPersistentData().contains(DEVICE)) return;
      var binding = new Tag();
      binding.putInt('version', 1);
      binding.putUUID('device', UUID.randomUUID());
      binding.putUUID('placed_by', owner);
      binding.putString('kind', party ? 'team' : 'player');
      binding.putUUID('owner', party || owner);
      entity.getPersistentData().put(DEVICE, binding);
      entity.setChanged();
    });
  }
  function allowed(entity) {
    if (!entity || !entity.getLevel() || entity.getLevel().isClientSide()) return false;
    var binding = entity.getPersistentData().getCompound(DEVICE);
    if (!binding.contains('version', 3) || binding.getInt('version') !== 1 || !binding.hasUUID('device') || !binding.hasUUID('owner')) return false;
    var server = entity.getLevel().getServer();
    var required = Number(LDAccess.itemStage(Item.of('create:mechanical_press')));
    var owner = binding.getUUID('owner'), kind = String(binding.getString('kind'));
    if (kind === 'player') return stageFor(server, String(owner)).stage >= required;
    if (kind !== 'team') return false;
    var team = Teams.api().getManager().getTeamByID(owner);
    if (!team.isPresent() || !team.get().isValid() || !team.get().isPartyTeam()) return false;
    var permitted = false;
    team.get().getMembers().forEach(member => {
      if (!permitted && stageFor(server, String(member)).stage >= required) permitted = true;
    });
    return permitted;
  }
  Press.install(new (Java.loadClass('java.util.function.Predicate'))({test: allowed}));
  return {allowed: allowed, placed: placed, logout: logout, stageFor: stageFor, invalidate: invalidate,
    loaded: loaded, stopping: stopping, binding: entity => entity.getPersistentData().getCompound(DEVICE).copy(), rule: rule};
})();
BlockEvents.placed(event => XHMachineAccess.placed(event));
PlayerEvents.loggedIn(event => XHMachineAccess.invalidate(event.player.server, String(event.player.uuid)));
PlayerEvents.loggedOut(event => XHMachineAccess.logout(event.player));
ServerEvents.loaded(event => XHMachineAccess.loaded(event.server));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.server.ServerStoppingEvent'),
  event => XHMachineAccess.stopping(event.getServer()));
