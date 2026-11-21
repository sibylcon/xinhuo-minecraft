// 服务只保存行程凭证。扣费和退款复用账房两槽事务及玩家提交标记。
var LDServices = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_services.json')));
  var UUID = Java.loadClass('java.util.UUID');
  var Pos = Java.loadClass('net.minecraft.core.BlockPos');
  var Direction = Java.loadClass('net.minecraft.core.Direction');
  var Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
  var TeleportPos = Java.loadClass('dev.ftb.mods.ftbessentials.util.TeleportPos');
  var RECEIPT = 'liandong_service_receipt', quotes = {};

  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function receipt(p) {
    var raw = String(p.getPersistentData().getString(RECEIPT));
    if (!raw) return null;
    var value = JSON.parse(raw);
    if (value.version !== 1 || ['paid', 'travelling', 'delivered', 'refunded', 'closed'].indexOf(value.state) < 0)
      throw Error('行程存档版本无效，请联系维护者');
    return value;
  }
  function record(p, value) { p.getPersistentData().putString(RECEIPT, JSON.stringify(value)); }
  function cost(base, level) {
    if (!Number.isSafeInteger(base) || base < 0 || base > 1000000) throw Error('服务价格无效');
    if (!Number.isFinite(level) || level < 0) throw Error('当前等级暂时读不到');
    return Math.ceil(base * Math.max(cfg.minimum_multiplier, 1 - cfg.discount_per_level * level));
  }
  function firstHuntingFree(p, key) {
    return key === 'hunting_1' && !!p && !!p.getPersistentData && !p.getPersistentData().getBoolean('xh_hunting1_free_used');
  }
  function effectiveCost(p, key, base, level) {
    if (firstHuntingFree(p, key)) return 0;
    return cost(base, level);
  }
  function row(p, key) {
    if (LDLevel.isFake(p)) throw Error('请由玩家本人使用旅行服务');
    var service = cfg.services[key];
    if (!service) throw Error('没有这项服务');
    if (!service.enabled) throw Error(service.reason || '这条路线尚未开放');
    if (LDLevel.stage(p) < service.stage) throw Error('文明阶位不足，尚未开放这条路线');
    return service;
  }
  function findLevel(server, dim) {
    var found = null;
    server.getAllLevels().forEach(level => { if (String(level.dimension) === dim) found = level; });
    if (!found) throw Error('目的地暂时不可用，请稍后再试');
    return found;
  }
  function destination(p, key, service) {
    var point = service.destination;
    if (!point) throw Error('这条路线尚未开放');
    var level = findLevel(p.server, point.dim), x, y, z;
    if (point.dim === 'liandong:resource') {
      if (typeof XHResourceWorld === 'undefined') throw Error('资源世界目的地暂时不可用');
      y = Number(XHResourceWorld.requireReady(level));
      x = 0; z = 0;
    } else if (point.dim === 'liandong:hunting') {
      if (typeof XHHunting === 'undefined') throw Error('猎场目的地暂时不可用');
      x = point.x; z = point.z;
      y = Number(XHHunting.requireLandingY(level, key));
    } else if (point.type === 'spawn') {
      var spawn = level.getSharedSpawnPos();
      x = Number(spawn.getX()); z = Number(spawn.getZ());
      level.getChunk(x >> 4, z >> 4);
      y = Number(level.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, x, z));
      if (y <= level.getMinBuildHeight()) y = Number(spawn.getY());
    } else if (point.type === 'fixed') {
      x = point.x; y = point.y; z = point.z;
    } else throw Error('目的地配置无效');
    if (![x, y, z].every(Number.isSafeInteger)) throw Error('目的地坐标无效');
    var feet = new Pos(x, y, z), floor = feet.below();
    if (!level.getWorldBorder()['isWithinBounds(net.minecraft.core.BlockPos)'](feet) || y < level.getMinBuildHeight() + 1 || y + 1 >= level.getMaxBuildHeight())
      throw Error('目的地超出可用范围');
    // 资源世界与猎场前哨预热已保证中心石台就绪；查询阶段不读未加载区块，避免主线程等待生成。
    if (point.dim !== 'liandong:resource' && point.dim !== 'liandong:hunting' &&
        (!level.getBlockState(floor).isFaceSturdy(level, floor, Direction.UP) ||
        !level.getFluidState(floor).isEmpty() || !level.getBlockState(feet).isAir() || !level.getBlockState(feet.above()).isAir()))
      throw Error('目的地落脚点不安全，请稍后再试');
    return {dim: point.dim, x: x + 0.5, y: y, z: z + 0.5};
  }
  function arrived(dimension, x, y, z, point) {
    return dimension === point.dim &&
      Math.pow(x - point.x, 2) + Math.pow(y - point.y, 2) + Math.pow(z - point.z, 2) < 1;
  }
  function at(p, point) {
    return arrived(String(p.serverLevel().dimension), p.getX(), p.getY(), p.getZ(), point);
  }
  function preview(p, key) {
    var service = cfg.services[key];
    if (!service) throw Error('没有这项服务');
    var level = LDLevel.level(p), result = {key: key, name: service.name, icon: service.icon,
      base: service.base, cost: effectiveCost(p, key, service.base, level), freeFirst: firstHuntingFree(p, key),
      level: level, available: false, reason: ''};
    try { row(p, key); result.available = true; }
    catch (err) { result.reason = String(err.message || err); }
    return result;
  }
  function quote(p, key) {
    if (LDShop.getLedger().pending[String(p.uuid)]) throw Error('有待恢复交易，请重新连接后再使用');
    var prior = receipt(p);
    if (prior && (prior.state === 'paid' || prior.state === 'travelling')) throw Error('还有已付款行程，请先继续行程或退款');
    var service = row(p, key), point = destination(p, key, service);
    if (at(p, point)) throw Error('你已经在目的地附近');
    var request = {id: String(UUID.randomUUID()), key: key, name: service.name,
      cost: effectiveCost(p, key, service.base, LDLevel.level(p)), destination: point, expires: Date.now() + cfg.quote_seconds * 1000};
    quotes[String(p.uuid)] = request;
    return copy(request);
  }
  function validate(p, token) {
    var request = quotes[String(p.uuid)];
    if (!request || request.id !== token || Date.now() > request.expires) throw Error('报价已失效，请重新选择路线');
    var prior = receipt(p);
    if (prior && (prior.state === 'paid' || prior.state === 'travelling')) throw Error('还有已付款行程，请先继续行程或退款');
    var service = row(p, request.key), point = destination(p, request.key, service);
    if (request.cost !== effectiveCost(p, request.key, service.base, LDLevel.level(p)) || JSON.stringify(point) !== JSON.stringify(request.destination))
      throw Error('价格或目的地已变化，请重新报价');
    if (at(p, point)) throw Error('你已经在目的地附近');
    return copy(request);
  }
  function paid(p, request) {
    var value = copy(request); value.version = 1; value.state = 'paid';
    if (request.key === 'hunting_1' && request.cost === 0) {
      p.getPersistentData().putBoolean('xh_hunting1_free_used', true);
    }
    record(p, value);
  }
  function refundable(p, token) {
    var value = receipt(p);
    if (!value || value.id !== token || value.state !== 'paid') throw Error('没有可退款的行程');
    if (!Number.isSafeInteger(value.cost) || value.cost < 0 || value.cost > 1000000) throw Error('行程金额异常，请联系维护者');
    if (at(p, value.destination)) throw Error('已经到达目的地，请确认完成行程');
    return value;
  }
  function refunded(p, value) { value.state = 'refunded'; record(p, value); }
  function saveCompleted(p, value, saveAdapter, checkPosition) {
    var before = String(p.getPersistentData().getString(RECEIPT));
    record(p, value);
    try {
      var saved = LDShop.savePlayer(p.server, p, saveAdapter);
      if (checkPosition) {
        var position = saved.getList('Pos', 6);
        if (!arrived(String(saved.getString('Dimension')), position.getDouble(0),
            position.getDouble(1), position.getDouble(2), value.destination))
          throw Error('行程位置存档未确认，请重连后继续行程');
      }
    } catch (err) {
      // 保存结果不明时保留内存占用，重试或重登核盘后再释放报价。
      p.getPersistentData().putString(RECEIPT, before);
      throw err;
    }
    delete quotes[String(p.uuid)];
  }
  function finish(p, value, saveAdapter, maintenance) {
    // 若上次已传送、尚未来得及确认存盘，则只补存完成标记。
    if (!at(p, value.destination)) {
      var service = row(p, value.key), point = destination(p, value.key, service);
      if (JSON.stringify(point) !== JSON.stringify(value.destination)) throw Error(value.state === 'paid' ? '目的地已变化，可退回原行程费用' : '已派发行程的目的地已变化，请稍后继续或联系维护者');
      var level = findLevel(p.server, point.dim);
      value.state = 'travelling';
      if (maintenance) value.maintenance = maintenance;
      record(p, value);
      LDShop.savePlayer(p.server, p, saveAdapter);
      var facing = new TeleportPos(p).write();
      p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
        level, point.x, point.y, point.z, facing.getFloat('yRot'), facing.getFloat('xRot'));
      if (!at(p, point)) throw Error('传送尚未完成，可重试已付款行程');
    }
    value.state = 'delivered';
    if (maintenance) value.maintenance = maintenance;
    saveCompleted(p, value, saveAdapter, true);
    return '已到达' + value.name + '，费用 ' + value.cost + ' 铜。';
  }
  function confirm(p, token, saveAdapter) {
    if (LDShop.getLedger().pending[String(p.uuid)]) throw Error('有待恢复交易，请重新连接后再使用');
    var value = receipt(p);
    if (value && value.id === token) {
      if (value.state === 'delivered') {
        LDShop.savePlayer(p.server, p, saveAdapter);
        return '这趟行程已完成，没有重复扣费。';
      }
      if (value.state === 'refunded') return '这趟行程已退款，请重新选择路线。';
      if (value.state === 'closed') return '这趟行程已由维护者收尾，原费用已结算，可重新选择路线。';
    } else {
      LDShop.transact(p.server, p, 'service', token, null, saveAdapter);
      value = receipt(p);
    }
    return finish(p, value, saveAdapter);
  }
  function refund(p, token, saveAdapter) {
    if (LDShop.getLedger().pending[String(p.uuid)]) throw Error('有待恢复交易，请重新连接后再使用');
    var value = receipt(p);
    if (value && value.id === token && value.state === 'refunded') return '这趟行程已退款，没有重复返还。';
    return LDShop.transact(p.server, p, 'service_refund', token, null, saveAdapter);
  }
  function maintain(source, p, token, action, reason, saveAdapter) {
    if (!source.hasPermission(2)) throw Error('需要旅行维护权限');
    if (LDShop.getLedger().pending[String(p.uuid)]) throw Error('有待恢复交易，请重新连接后再维护行程');
    var value = receipt(p);
    if (!value || value.id !== token) throw Error('行程令牌不匹配，请先核对当前凭证');
    if (['complete', 'resume', 'close'].indexOf(action) < 0) throw Error('维护动作应为 complete、resume 或 close');
    reason = String(reason).trim();
    if (!reason || reason.length > 240 || /[\u0000-\u001f\u007f]/.test(reason)) throw Error('请填写有效核据理由，长度不超过240字');
    if (value.state === 'delivered' || value.state === 'refunded' || value.state === 'closed')
      return '此令牌已结算，维持现有凭证与费用。';
    var audit = {action: action, actor: String(source.getTextName()), reason: reason, time: Date.now()};
    var message;
    if (action === 'close') {
      if (value.state !== 'travelling') throw Error('未派发行程请继续或按原流程退款');
      if (at(p, value.destination)) throw Error('玩家已到达原落点，请使用 complete 补完成');
      value.state = 'closed'; value.maintenance = audit;
      saveCompleted(p, value, saveAdapter, false);
      message = '异常行程已按核据理由收尾，保留原费用，可重新选择路线。';
    } else {
      if (action === 'complete' && !at(p, value.destination)) throw Error('当前位置无法证明已到达原落点');
      message = finish(p, value, saveAdapter, audit);
    }
    console.info('[旅行维护] ' + JSON.stringify({player: String(p.uuid), token: token, audit: audit, state: receipt(p).state}));
    p.tell(message);
    return message;
  }
  return {cfg: cfg, cost: cost, preview: preview, quote: quote, validate: validate, receipt: receipt,
    checkedDestination: (p, key) => destination(p, key, row(p, key)),
    paid: paid, refundable: refundable, refunded: refunded, confirm: confirm, refund: refund,
    maintain: maintain,
    forget: p => { delete quotes[String(p.uuid)]; }};
})();

// 重登保留已付款行程，由传送页继续或退款，避免自动移动刚上线的玩家。
PlayerEvents.loggedOut(e => LDServices.forget(e.player));

ServerEvents.commandRegistry(e => {
  var StringArg = Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType');
  var Players = Java.loadClass('net.minecraft.commands.arguments.EntityArgument');
  var commands = e.commands;
  var inspect = commands.literal('inspect').then(commands.argument('player', Players.player()).executes(ctx => {
    var p = Players.getPlayer(ctx, 'player');
    ctx.source.sendSystemMessage(Text.of(JSON.stringify(LDServices.receipt(p))));
    return 1;
  }));
  var resolve = commands.literal('resolve').then(commands.argument('player', Players.player())
    .then(commands.argument('token', StringArg.word())
      .then(commands.argument('action', StringArg.word())
        .then(commands.argument('reason', StringArg.greedyString()).executes(ctx => {
          try {
            var message = LDServices.maintain(ctx.source, Players.getPlayer(ctx, 'player'),
              String(StringArg.getString(ctx, 'token')), String(StringArg.getString(ctx, 'action')),
              String(StringArg.getString(ctx, 'reason')));
            ctx.source.sendSystemMessage(Text.of(message));
            return 1;
          } catch (err) {
            ctx.source.sendFailure(Text.of(String(err.message || err)));
            return 0;
          }
        })))));
  e.register(commands.literal('ld-travel').requires(source => source.hasPermission(2)).then(inspect).then(resolve));
});
