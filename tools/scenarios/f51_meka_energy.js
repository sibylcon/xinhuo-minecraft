// PHASES: setup,wait:20,run,wait:2,module_prepare,wait:10,module_run,wait:2,finish
// F51 能源甲真实受击短测：四件套满能、普通伤害入口、核0.60吸收与能量扣除；不靠裸身摔伤。
var F51Meka = {p: null, world: null, hb: null, energyBefore: 0, energyAfter: 0, hpBefore: 0, hpAfter: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Storage = Java.loadClass('mekanism.common.util.StorageUtils');
      var MekaAccess = Java.loadClass('cn.xinhuo.compat.MekaDefenseAccess');
      var KeepOut = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
      var KeepIn = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
      var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
      var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
      var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      var slots = [
        ['HEAD', 'mekanism:mekasuit_helmet'],
        ['CHEST', 'mekanism:mekasuit_bodyarmor'],
        ['LEGS', 'mekanism:mekasuit_pants'],
        ['FEET', 'mekanism:mekasuit_boots']
      ];

      function scanConn(p) {
        if (!p || !p.connection || !F51Meka.hb) return;
        var conn = p.connection.getConnection(), latest = null;
        var inspect = function (packet) {
          if (packet instanceof PositionOut) latest = Number(packet.getId());
          else if (packet instanceof KeepOut) {
            var id = String(packet.getId());
            if (!F51Meka.hb.seen[id]) {
              F51Meka.hb.seen[id] = true;
              p.connection.handleKeepAlive(new KeepIn(packet.getId()));
            }
          } else if (packet instanceof Bundle) {
            var it = packet.subPackets().iterator();
            while (it.hasNext()) inspect(it.next());
          }
        };
        var it = conn.channel().outboundMessages().iterator();
        while (it.hasNext()) inspect(it.next());
        if (latest !== null && !F51Meka.hb.positions[String(latest)]) {
          F51Meka.hb.positions[String(latest)] = true;
          p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
        }
      }

      function energy(p) {
        var total = 0, rows = [];
        slots.forEach(function (row) {
          var stack = p.getItemBySlot(Slot[row[0]]), c = stack.isEmpty() ? null : Storage.getEnergyContainer(stack, 0);
          var value = c ? Number(c.getEnergy()) : 0;
          total += value;
          rows.push({slot: row[0], id: String(stack.id), energy: value, max: c ? Number(c.getMaxEnergy()) : 0});
        });
        return {total: total, rows: rows};
      }

      function charged(id) {
        var stack = Item.of(id), c = Storage.getEnergyContainer(stack, 0);
        if (!c) throw Error('能源甲没有可充电容器: ' + id);
        c.setEnergy(c.getMaxEnergy());
        return stack;
      }

      try {
        if (phase === 'setup') {
          var world = server.overworld();
          F51Meka.world = world;
          var p = LDTest.relogin(server, LDTest.online(server, {stayInWorld: true, tickConnection: true}));
          F51Meka.p = p;
          F51Meka.setupTick = Number(server.tickCount);
          F51Meka.hb = {active: true, seen: {}, positions: {}};
          p.setGameMode(GameType.SURVIVAL);
          p.initInventoryMenu();
          p.persistentData.putBoolean('ld_hub_seen', true);
          p.getInventory().clearContent();
          p.removeAllEffects();
          p.setHealth(p.getMaxHealth());
          p.getFoodData().setFoodLevel(20);
          p.invulnerableTime = 0;
          p.setAbsorptionAmount(0);
          var spawn = world.getSharedSpawnPos();
          var sx = Number(spawn.getX()) + 0.5, sy = Number(spawn.getY()) + 1.0, sz = Number(spawn.getZ()) + 0.5;
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world, sx, sy, sz, 0, 0);
          var pulse = function () {
            if (!F51Meka.hb || !F51Meka.hb.active) return;
            try { scanConn(F51Meka.p); } catch (_) {}
            if (F51Meka.hb.active) server.scheduleInTicks(20, pulse);
          };
          server.scheduleInTicks(20, pulse);
          checks['普通生存玩家上线'] = !!p && server.getPlayerList().getPlayers().contains(p) &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          checks['四件能源甲均为满能'] = (function () {
            var ok = true;
            slots.forEach(function (row) {
              var stack = charged(row[1]);
              var c = Storage.getEnergyContainer(stack, 0);
              if (!c || Number(c.getEnergy()) < Number(c.getMaxEnergy())) ok = false;
              p.setItemSlot(Slot[row[0]], stack);
            });
            return ok;
          })();
          var equipped = energy(p);
          checks['四件能源甲已实际穿戴'] = equipped.rows.every(row => row.energy > 0 && row.energy === row.max);
          notes['装备能量'] = equipped;
          notes['准备边界'] = '主世界已加载出生点、满能能源甲和生存玩家为夹具；伤害入口使用原版 generic，目标本人为实际在线 ServerPlayer。';
        } else if (phase === 'run') {
          var p = F51Meka.p, world = F51Meka.world;
          checks['受击前仍在线生存'] = !!p && server.getPlayerList().getPlayers().contains(p) &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          if (!checks['受击前仍在线生存']) throw Error('受击前玩家已离线或死亡');
          // ServerPlayer 初始有60 tick出生无敌，墙钟等待必须核原生tick确已推进。
          var elapsedTicks = Number(server.tickCount) - F51Meka.setupTick;
          checks['受击前已自然推进至少65tick'] = elapsedTicks >= 65;
          notes['准备后原生tick'] = elapsedTicks;
          if (!checks['受击前已自然推进至少65tick']) throw Error('出生保护尚未自然到期');
          var view = MekaAccess.view(p);
          F51Meka.view = {limited: Boolean(view.limited()), absorptionMax: Number(view.absorptionMax()),
            ordinaryEnergyCostFloor: Number(view.ordinaryEnergyCostFloor())};
          F51Meka.energyBefore = energy(p).total;
          p.removeAllEffects();
          p.setHealth(20);
          p.getFoodData().setFoodLevel(20);
          p.setAbsorptionAmount(0);
          p.invulnerableTime = 0;
          F51Meka.hpBefore = Number(p.getHealth());
          var hurtSource = world.damageSources().generic();
          // Rhino 的 player.hurt 会被同名布尔属性遮住；踩坑记录指定用 KubeJS
          // entity.attack(damageSource, amount) 进入原生伤害管线。
          var hurtResult = p.attack(hurtSource, 20.0);
          F51Meka.hpAfter = Number(p.getHealth());
          var after = energy(p);
          F51Meka.energyAfter = after.total;
          var healthLoss = F51Meka.hpBefore - F51Meka.hpAfter;
          notes['受击结果'] = {view: F51Meka.view, healthBefore: F51Meka.hpBefore, healthAfter: F51Meka.hpAfter,
            healthLoss: healthLoss, energyBefore: F51Meka.energyBefore, energyAfter: F51Meka.energyAfter,
            hurtResult: hurtResult, energyDrop: F51Meka.energyBefore - F51Meka.energyAfter, equipment: after.rows,
            source: 'minecraft:generic', amount: 20};
          checks['HA1_view_limit_true且上限0.60'] = F51Meka.view.limited && Math.abs(F51Meka.view.absorptionMax - 0.60) < 1e-9;
          // 四件套还有护甲/保护减伤，不能把最终生命损失硬套成20×0.40。
          // 只要真实受击入口返回、生命确实下降且未死亡，就记录本次入口；吸收比例另看能量扣减。
          checks['HA1_普通伤害实际扣除生命'] = healthLoss > 0 && F51Meka.hpAfter > 0;
          checks['HA1_能源甲实际扣除能量'] = F51Meka.energyBefore > F51Meka.energyAfter && F51Meka.energyBefore - F51Meka.energyAfter >= 100000;
          checks['HA1_受击后四件仍在'] = after.rows.every(row => row.id !== 'minecraft:air');
          checks['HA1_至少一件能源甲实际扣能'] = after.rows.some(row => row.energy < row.max);
          notes['未证'] = '只证一次普通伤害入口和四件满能；未证首领技能、魔法/近战全类型、换装、飞行、长期能源、多人或端人久。';
        } else if (phase === 'module_prepare') {
          var p = F51Meka.p;
          var helper = Java.loadClass('mekanism.common.content.gear.ModuleHelper').get();
          var moduleType = Java.loadClass('mekanism.common.registries.MekanismModules').INHALATION_PURIFICATION_UNIT;
          var helmet = p.getItemBySlot(Slot.HEAD);
          var container = helper.getModuleContainer(helmet);
          if (!container || !container.canInstall(helmet, moduleType)) throw Error('头盔不能安装吸入净化模块');
          var installed = Number(container.addModule(server.registryAccess(), helmet, moduleType, 1));
          container = helper.getModuleContainer(helmet);
          var module = container.get(moduleType);
          var source = F51Meka.world.damageSources().magic();
          var info = module ? module.getCustomInstance().getDamageAbsorbInfo(module, source) : null;
          checks['吸入净化模块安装启用且匹配魔法伤害'] = installed === 1 && !!module && module.isEnabled() &&
            !!info && Number(info.absorptionRatio().getAsFloat()) > 0;
          notes['模块准备'] = {installed: installed, enabled: !!module && module.isEnabled(),
            ratio: info ? Number(info.absorptionRatio().getAsFloat()) : null,
            source: 'minecraft:magic'};
          if (!checks['吸入净化模块安装启用且匹配魔法伤害']) throw Error('模块准备条件不成立');
        } else if (phase === 'module_run') {
          var p = F51Meka.p, world = F51Meka.world;
          checks['模块受击前玩家在线生存'] = !!p && server.getPlayerList().getPlayers().contains(p) &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          if (!checks['模块受击前玩家在线生存']) throw Error('模块受击前玩家已离线或死亡');
          p.removeAllEffects();
          p.setHealth(20);
          p.setAbsorptionAmount(0);
          var remainingInvulnerability = Number(p.invulnerableTime);
          notes['模块受击前冷却'] = remainingInvulnerability;
          checks['模块受击前原生冷却已结束'] = isFinite(remainingInvulnerability) && remainingInvulnerability === 0;
          if (!checks['模块受击前原生冷却已结束']) throw Error('模块受击前原生冷却尚未结束或不可读取');
          var before = energy(p), healthBefore = Number(p.getHealth());
          var hurtResult = p.attack(world.damageSources().magic(), 20.0);
          var after = energy(p), healthAfter = Number(p.getHealth());
          notes['模块受击结果'] = {source: 'minecraft:magic', amount: 20, hurtResult: hurtResult,
            healthBefore: healthBefore, healthAfter: healthAfter, energyBefore: before.total,
            energyAfter: after.total, energyDrop: before.total - after.total,
            helmetBefore: before.rows[0].energy, helmetAfter: after.rows[0].energy};
          checks['净化模块魔法受击实际扣血且存活'] = !!hurtResult && healthAfter < healthBefore && healthAfter > 0;
          checks['净化模块所在头盔实际扣能'] = after.rows[0].energy < before.rows[0].energy;
          checks['模块受击后四件仍在'] = after.rows.every(row => row.id !== 'minecraft:air');
        } else if (phase === 'finish') {
          var p = F51Meka.p;
          if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
          if (F51Meka.hb) F51Meka.hb.active = false;
          notes['清理'] = LDTest.cleanup(server);
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        if (F51Meka.hb) F51Meka.hb.active = false;
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
