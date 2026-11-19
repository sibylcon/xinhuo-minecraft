// 机械压机只读恢复帮助。独立于资格指纹脚本，提示修改不使既有离线证书失效。
var XHMachineHelp = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Pos = Java.loadClass('net.minecraft.core.BlockPos');
  var Teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
  var CERTIFICATES = 'xh11_machine_certificates_v1';
  var reasons = {
    RULE_COMPAT_UNAVAILABLE: '旧证兼容基准不可核；离线资格暂停，旧证与意向保留，请管理员核对本包文件。',
    FILE_CHANGED: '存档已变化，旧证书不能沿用；须本人上线核定资格后正常下线重签。',
    LOWER_BOUND_UNAVAILABLE: '当前存档无法证明证书记载的资格下界；须本人上线核定，不能按旧阶恢复。',
    INVALID_CERTIFICATE_STORE: '证书记录结构异常；请管理员保留记录排查，不可清空记录强行放行。',
    FILE_MISSING: '离线存档缺失；请管理员核对存档，不可新造档案或证书。',
    FILE_READ_ERROR: '离线存档暂不可读；请稍后查询，持续失败请管理员排查。',
    FILE_TOO_LARGE: '离线存档超过安全读取上限；请管理员排查，当前拒绝。',
    NBT_INVALID: '离线存档格式异常；请管理员保留原档排查。',
    UUID_MISMATCH: '存档身份与所有者不一致；请管理员核对，当前拒绝。',
    KUBEJS_DATA_MISSING: '存档缺少可核实的资格数据；须本人上线核定，不能按旧阶补发。',
    INELIGIBLE_PLAYER: '所有者当前身份不属于可授权的真实生存玩家。'
  };
  function realPlayer(p) { return p instanceof Player && !(p instanceof Fake); }
  function help() {
    return [
      '机械压机停机帮助：/ld-machine status <x> <y> <z> 查询当前维度、8格内已加载压机。',
      '离线证书随规则和存档核验；规则变化后须所有者本人上线核定资格，再正常下线重签；当前队伍其他合格成员也可维持权限。',
      '无归属旧机保持拒绝：请管理员核对原放置/迁移记录及原归属。没有可靠证据时继续保留机器与材料，不凭附近玩家或首次点击认主。',
      '管理员只读诊断：/ld-machine inspect <x> <y> <z>（权限2，可用 execute in 指定维度）。本入口不会认领、重签或更改机器。',
      '持续生产权限当前只接机械压机；其他机器的使用门槛不代表持续生产已受保护。'
    ];
  }
  function memberReason(server, uuid, required) {
    var result = XHMachineAccess.stageFor(server, uuid), status = String(result.status);
    if ((status === 'ONLINE' || status === 'OFFLINE_VERIFIED') && Number(result.stage) >= required)
      return '资格可核实';
    if (status === 'ONLINE' || status === 'OFFLINE_VERIFIED')
      return '可核实阶位不足，需要文明' + String(LDLevel.cfg.stage_names[required]) + '；须按现行晋升要求取得资格。';
    if (status === 'NO_CURRENT_CERTIFICATE') {
      var data = server.persistentData;
      // 这里只解释原核权返回的拒绝，不将旧证转换为当前许可，也不重签。
      if (data.contains(CERTIFICATES, 10)) {
        var root = data.getCompound(CERTIFICATES), certificate = root.getCompound(uuid);
        if (root.contains(uuid, 10) && certificate.contains('version', 3) && certificate.getInt('version') === 1 &&
            String(certificate.getString('player')) === uuid && certificate.contains('stage', 3) &&
            certificate.contains('rule', 8) && String(certificate.getString('rule')) !== String(XHMachineAccess.rule))
          return '规则已变化，旧离线证书失效；须本人上线按新规则核定资格，再正常下线重签。';
      }
      return '缺少当前有效离线证书；须本人上线核定资格，再正常下线重签。正常下线已有有界重试，仍失败请管理员排查。';
    }
    return reasons[status] || '资格暂不可核实（' + status + '），当前拒绝；稍后查询，持续失败请管理员排查。';
  }
  function diagnose(entity, details) {
    var server = entity.getLevel().getServer(), binding = XHMachineAccess.binding(entity);
    var lines = [], valid = binding.contains('version', 3) && binding.getInt('version') === 1 &&
      binding.hasUUID('device') && binding.hasUUID('owner');
    if (!valid) {
      lines.push('压机归属缺失或记录异常，持续生产保持拒绝。请管理员核对原归属证据；本入口不会自动认领。');
      lines.push('请保留原机与材料，等待核对归属；本入口不提供迁移或强制认领。');
      return lines;
    }
    var kind = String(binding.getString('kind')), owner = String(binding.getUUID('owner'));
    if (details) lines.push('归属类型=' + kind + '；所有者UUID=' + owner + '；设备UUID=' + String(binding.getUUID('device')));
    var required = Number(LDAccess.itemStage(Item.of('create:mechanical_press')));
    if (XHMachineAccess.allowed(entity)) {
      lines.push('当前持续权限允许；若仍停机，请检查动力、配方与输入输出。此状态不代表加工已经完成。');
      return lines;
    }
    lines.push('当前持续权限拒绝；材料与设备归属不会由本次查询更改。');
    if (kind === 'player') {
      lines.push('个人所有者：' + memberReason(server, owner, required));
    } else if (kind === 'team') {
      var team = Teams.api().getManager().getTeamByID(binding.getUUID('owner'));
      if (!team.isPresent() || !team.get().isValid() || !team.get().isPartyTeam()) {
        lines.push('原队伍已不存在或不属于有效队伍；请管理员核对原归属，不自动改绑当前队伍。');
      } else {
        var count = 0, seen = {};
        team.get().getMembers().forEach(member => {
          count++;
          var uuid = String(member), reason = memberReason(server, uuid, required);
          if (details) lines.push('队员UUID=' + uuid + '：' + reason);
          else if (!seen[reason]) { seen[reason] = true; lines.push('当前队员：' + reason); }
        });
        if (!count) lines.push('当前队伍没有成员；请管理员核对原归属。');
        lines.push('仅认当前队员；任一合格成员可维持，离队成员不再参与核权。');
      }
    } else lines.push('归属类型无法识别；请管理员保留记录排查，不自动覆盖。');
    return lines;
  }
  function query(source, x, y, z, details) {
    if (details && !source.hasPermission(2)) throw Error('需要管理员权限2。');
    var p = source.getEntity();
    if (!details && !realPlayer(p)) throw Error('请真实玩家在压机附近查询；控制台可用管理员inspect。');
    if (!details) {
      var dx = p.getX() - (x + 0.5), dy = p.getY() - (y + 0.5), dz = p.getZ() - (z + 0.5);
      if (dx * dx + dy * dy + dz * dz > 64) throw Error('请靠近压机至8格内再查询。');
    }
    // 普通查询始终使用玩家实际维度；只有管理员inspect跟随execute in的命令源维度。
    var level = details ? source.getLevel() : p.serverLevel(), pos = new Pos(x, y, z);
    if (!level.hasChunkAt(pos)) throw Error('目标区块尚未加载；本入口不会加载区块。');
    if (String(level.getBlock(pos).id) !== 'create:mechanical_press') throw Error('目标不是机械压机；其他机器持续权限未在此接入。');
    var entity = level.getBlockEntity(pos);
    if (!entity) throw Error('压机实体暂不可用，请稍后查询。');
    return diagnose(entity, details);
  }
  return {help: help, query: query};
})();

ServerEvents.commandRegistry(e => {
  var C = e.commands, Int = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType');
  var coordinateCommand = function (name, details) {
    var root = C.literal(name);
    if (details) root = root.requires(source => source.hasPermission(2));
    return root.then(C.argument('x', Int.integer(-30000000, 30000000))
      .then(C.argument('y', Int.integer(-2048, 2048))
        .then(C.argument('z', Int.integer(-30000000, 30000000)).executes(ctx => {
          try {
            XHMachineHelp.query(ctx.source, Int.getInteger(ctx, 'x'), Int.getInteger(ctx, 'y'), Int.getInteger(ctx, 'z'), details)
              .forEach(line => ctx.source.sendSystemMessage(Text.of(line)));
            return 1;
          } catch (err) {
            ctx.source.sendFailure(Text.of(String(err.message || err)));
            return 0;
          }
        }))));
  };
  e.register(C.literal('ld-machine').executes(ctx => {
    XHMachineHelp.help().forEach(line => ctx.source.sendSystemMessage(Text.of(line)));
    return 1;
  }).then(coordinateCommand('status', false)).then(coordinateCommand('inspect', true)));
});
