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
  var rule = Disk.ruleFingerprint(JSON.stringify(LDLevel.cfg));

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
  function replaceable(root, uuid) {
    return !!root && (!root.contains(uuid) || (root.contains(uuid, 10) &&
      root.getCompound(uuid).contains('version', 3) && root.getCompound(uuid).getInt('version') === 1));
  }
  function invalidate(server, uuid) {
    generations[uuid] = (generations[uuid] || 0) + 1;
    [CERTIFICATES, INTENTS].forEach(key => {
      var root = records(server, key);
      if (!replaceable(root, uuid)) return;
      root.remove(uuid);
      server.persistentData.put(key, root);
    });
  }
  function stageFor(server, uuid) {
    var id;
    try { id = UUID.fromString(String(uuid)); } catch (err) { return unavailable('INVALID_UUID'); }
    if (String(id) !== String(uuid)) return unavailable('INVALID_UUID');
    var player = server.getPlayerList().getPlayer(id);
    if (player) return real(player) ? {status: 'ONLINE', stage: Number(LDLevel.stage(player))} : unavailable('INELIGIBLE_PLAYER');
    var certificates = records(server, CERTIFICATES);
    if (!certificates) return unavailable('INVALID_CERTIFICATE_STORE');
    var certificate = certificates.getCompound(String(uuid));
    if (!certificate.contains('version', 3) || certificate.getInt('version') !== 1 || String(certificate.getString('rule')) !== String(rule) ||
        String(certificate.getString('player')) !== String(uuid) || !certificate.contains('stage', 3)) return unavailable('NO_CURRENT_CERTIFICATE');
    // 不缓存离线许可。每次提交使用同一份实际文件字节的指纹和数据，外部改档会使旧证失效。
    var disk = Disk.readOffline(server, String(uuid));
    if (String(disk.getString('status')) !== 'READ_OK') return unavailable(String(disk.getString('status')));
    if (String(disk.getString('sha256')) !== String(certificate.getString('sha256'))) return unavailable('FILE_CHANGED');
    var stage = Number(certificate.getInt('stage'));
    return supports(disk.getCompound('data'), stage) ? {status: 'OFFLINE_VERIFIED', stage: stage} : unavailable('LOWER_BOUND_UNAVAILABLE');
  }
  function publish(server, uuid) {
    if (server.getPlayerList().getPlayer(UUID.fromString(uuid))) return true;
    var intents = records(server, INTENTS), certificates = records(server, CERTIFICATES);
    if (!intents || !replaceable(certificates, uuid)) return true;
    var intent = intents.getCompound(uuid);
    if (!intent.contains('version', 3) || intent.getInt('version') !== 1 || String(intent.getString('rule')) !== String(rule) ||
        String(intent.getString('player')) !== uuid || !intent.contains('stage', 3)) return true;
    IO.waitUntilIOWorkerComplete();
    var disk = Disk.readOffline(server, uuid), stage = Number(intent.getInt('stage'));
    if (String(disk.getString('status')) !== 'READ_OK' || !supports(disk.getCompound('data'), stage)) return false;
    var certificate = intent.copy();
    certificate.putString('sha256', String(disk.getString('sha256')));
    certificates.put(uuid, certificate);
    server.persistentData.put(CERTIFICATES, certificates);
    intents.remove(uuid);
    server.persistentData.put(INTENTS, intents);
    return true;
  }
  function prepare(player) {
    if (!real(player)) return null;
    var server = player.server, id = player.getGameProfile().getId(), uuid = String(id);
    if (!identical(server.getPlayerList().getPlayer(id), player)) return null;
    var stage = Number(LDLevel.stage(player));
    invalidate(server, uuid);
    var root = records(server, INTENTS);
    if (!replaceable(root, uuid)) return null;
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
        if (generations[intent.uuid] !== intent.generation) return;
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
