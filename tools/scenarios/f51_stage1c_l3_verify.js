// PHASES: setup,wait:2,run,wait:2,finish
// F51 阶段1C（2A/2B/2C 剩余三项 L3 高风险真实事务短测）：
// 1) 2A WA1：工坊助手真实放置、存料、非空仓拒绝搬迁、失权不抹除库存、他人越权拦截
// 2) 2B XHEquipment/XHCombat/F43：零阶强穿钻石甲真实脱装守恒、抗性 VI 真实封顶至 IV、高低阶预算分界
// 3) 2C LP1/CP4/FS1/DS3：薪传项目三段真实扣料+幂等领奖防重复、协作清单防重认领、勘探/密室负面边界
var F51Stage1CL3 = {placedPos: null, pA: null, pB: null, carrier: null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
      var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
      var Access = Java.loadClass('cn.xinhuo.region.WorkshopAssistantAccess');
      var Move = Java.loadClass('cn.xinhuo.region.WorkshopAssistantMove');
      var EquipBridge = Java.loadClass('cn.xinhuo.compat.EquipmentAccess');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var FTBChunksAPI = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI');
      var FTBTeamsAPI = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
      var ChunkDimPos = Java.loadClass('dev.ftb.mods.ftblibrary.math.ChunkDimPos');

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }
      function countInv(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount());
        }
        return n;
      }
      function setStage(p, stg, lv) {
        var need = LDLevel.requiredXp(lv);
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putLong('ld_growth_xp', need);
        p.persistentData.putLong('ld_growth_retained_xp', need);
        var civ = p.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', stg);
        civ.putInt('verified_max', stg);
        p.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(p);
      }

      try {
        if (phase === 'setup') {
          var bx = 240, by = 80, bz = 240;
          w.setChunkForced(bx >> 4, bz >> 4, true);
          for (var fx = bx - 3; fx <= bx + 3; fx++) for (var fz = bz - 3; fz <= bz + 3; fz++) {
            w.setBlockAndUpdate(new Pos(fx, by - 1, fz), Blocks.STONE.defaultBlockState());
            w.setBlockAndUpdate(new Pos(fx, by, fz), Blocks.AIR.defaultBlockState());
            w.setBlockAndUpdate(new Pos(fx, by + 1, fz), Blocks.AIR.defaultBlockState());
            w.setBlockAndUpdate(new Pos(fx, by + 2, fz), Blocks.AIR.defaultBlockState());
          }
          var cA = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var connA = cA.connection.getConnection(); server.getPlayerList().remove(cA);
          var pA = LDTest.player(server, 'Stage1CL3A');
          pA.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(connA, pA, Cookie.createInitial(pA.getGameProfile(), false));
          pA.persistentData.putBoolean('ld_hub_seen', true);
          pA.setGameMode(GameType.SURVIVAL);
          pA['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, bx + 0.5, by, bz + 0.5, 0, 0);
          setStage(pA, 9, 250);

          var cB = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var connB = cB.connection.getConnection(); server.getPlayerList().remove(cB);
          var pB = LDTest.player(server, 'Stage1CL3B');
          pB.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(connB, pB, Cookie.createInitial(pB.getGameProfile(), false));
          pB.persistentData.putBoolean('ld_hub_seen', true);
          pB.setGameMode(GameType.SURVIVAL);
          pB['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, bx - 2 + 0.5, by, bz + 0.5, 0, 0);
          setStage(pB, 0, 1);

          F51Stage1CL3.pA = pA;
          F51Stage1CL3.pB = pB;
          F51Stage1CL3.base = new Pos(bx, by, bz);
          req('隔离高低阶生存玩家上线', Number(LDLevel.stage(pA)) === 9 && Number(LDLevel.stage(pB)) === 0 && String(pA.serverLevel().dimension) === 'minecraft:overworld');
        } else if (phase === 'run') {
          var pA = F51Stage1CL3.pA, pB = F51Stage1CL3.pB, base = F51Stage1CL3.base;

          // ===== 1) 2A WA1：未领地拒放 → 认领后真实放置、存料、非空仓拒搬迁、失权不抹除库存 =====
          var spot = base.offset(1, 0, 0), floorPos = base.offset(1, -1, 0);
          pA.getInventory().clearContent();
          pA.getInventory().selected = 0;
          pA.setItemInHand(Hand.MAIN_HAND, Item.of('xinhuo_region:workshop_assistant', 1));
          var placeHit = new Hit(new Vec3(floorPos.x + 0.5, floorPos.y + 1.0, floorPos.z + 0.5), Dir.UP, floorPos, false);
          pA.gameMode.useItemOn(pA, w, pA.getMainHandItem(), Hand.MAIN_HAND, placeHit);
          req('2A_WA1_未认领区块拒绝放置工坊助手', String(w.getBlock(spot.x, spot.y, spot.z).id) === 'minecraft:air');

          var team = FTBTeamsAPI.api().getManager().getPlayerTeamForPlayerID(pA.uuid).orElse(null);
          if (!team) throw Error('未取得 pA FTB 个人队伍');
          var teamData = FTBChunksAPI.api().getManager().getOrCreateData(team);
          var claimRes = String(teamData.claim(pA.createCommandSourceStack(), new ChunkDimPos(w, spot), false));

          pA.setItemInHand(Hand.MAIN_HAND, Item.of('xinhuo_region:workshop_assistant', 1));
          var mayBefore = Boolean(Access.mayPlace(pA, spot));
          var placeRes = String(pA.gameMode.useItemOn(pA, w, pA.getMainHandItem(), Hand.MAIN_HAND, placeHit));
          F51Stage1CL3.placedPos = spot;
          var placedId = String(w.getBlock(spot.x, spot.y, spot.z).id);
          var be = w.getBlockEntity(spot);
          notes.wa1Diag = {dim: String(pA.serverLevel().dimension), claimRes: claimRes, mayBefore: mayBefore, placeRes: placeRes, placedId: placedId};
          req('2A_WA1_个人领地真实放置工坊助手方块与实体', placedId === 'xinhuo_region:workshop_assistant' && !!be);

          // 校验燃料槽拒收非法物品，再放入合法燃料 minecraft:blaze_powder × 16
          be.setItem(0, Item.of('minecraft:iron_ingot', 16));
          req('2A_WA1_燃料槽拒收非燃料物品', be.getItem(0).isEmpty());
          be.setItem(0, Item.of('minecraft:blaze_powder', 16));
          var beforeMoveCount = Number(be.getItem(0).getCount());
          var moveRes = String(Move.request(pA, spot));
          var afterMoveBlock = String(w.getBlock(spot.x, spot.y, spot.z).id);
          var afterMoveCount = Number(w.getBlockEntity(spot).getItem(0).getCount());
          notes.wa1Move = {res: moveRes, block: afterMoveBlock, count: afterMoveCount};
          req('2A_WA1_非空仓搬迁被拒绝且原燃料16烈焰粉守恒',
            afterMoveBlock === 'xinhuo_region:workshop_assistant' && beforeMoveCount === 16 && afterMoveCount === 16);
          req('2A_WA1_非本人玩家越权被拒', !Access.allowed(pB, spot, pA.uuid));

          // 临时降级后恢复，核对原容器 16 烈焰粉完整保留不被抹除
          setStage(pA, 0, 1);
          setStage(pA, 9, 250);
          var countAfterRestore = Number(w.getBlockEntity(spot).getItem(0).getCount());
          req('2A_WA1_失权降级再恢复不抹除原容器库存', countAfterRestore === 16);

          // ===== 2) 2B XHEquipment + F43 药水上限 + XHCombat 高低阶预算 =====
          pB.getInventory().clearContent();
          pB.setItemSlot(Slot.CHEST, Item.of('minecraft:diamond_chestplate', 1));
          EquipBridge.reconcile(pB);
          var chestEmpty = pB.getItemBySlot(Slot.CHEST).isEmpty();
          var chestInInv = countInv(pB, 'minecraft:diamond_chestplate');
          var holdTag = pB.persistentData.getCompound('xinhuo_equipment_hold');
          var heldCount = holdTag && holdTag.contains('items', 9) ? Number(holdTag.getList('items', 10).size()) : 0;
          notes.equip = {chestEmpty: chestEmpty, chestInInv: chestInInv, heldCount: heldCount};
          req('2B_零阶强穿钻石甲被真实脱装且物品守恒不吞装', chestEmpty && (chestInInv + heldCount) === 1);

          pB.removeAllEffects();
          pB.addEffect(new MobEffectInstance(MobEffects.DAMAGE_RESISTANCE, 200, 5));
          var resInst = pB.getEffect(MobEffects.DAMAGE_RESISTANCE);
          var resAmp = resInst ? Number(resInst.getAmplifier()) : -1;
          notes.effectCap = {amp: resAmp};
          req('2B_F43_抗性VI被真实拦截并封顶至抗性IV', resAmp === 3);

          var sumLow = XHCombat.summary(pB), sumHigh = XHCombat.summary(pA);
          notes.combatBudget = {
            lowHearthLimited: sumLow.hearthLimited, lowArs: sumLow.ars.positiveMultiplierMax, lowHeal: sumLow.ars.healAvailable,
            highHearthLimited: sumHigh.hearthLimited, highArs: sumHigh.ars.positiveMultiplierMax, highHeal: sumHigh.ars.healAvailable
          };
          req('2B_XHCombat_十阶持续预算按阶递增且高阶解锁治疗',
            sumLow.hearthLimited === true && sumHigh.hearthLimited === true &&
            Number(sumHigh.ars.positiveMultiplierMax) > Number(sumLow.ars.positiveMultiplierMax) &&
            sumLow.ars.healAvailable === false && sumHigh.ars.healAvailable === true);

          // ===== 3) 2C LP1 薪传项目真实分段扣料与幂等领奖 + CP4 协作防重 + FS1/DS3 负面边界 =====
          var lowStartRejected = false;
          try { LDShop.transact(server, pB, 'project_start', 'workshop|0'); } catch (err) { lowStartRejected = true; }
          req('2C_LP1_低阶发起薪传项目被拒绝', lowStartRejected);

          pA.getInventory().clearContent();
          LDShop.transact(server, pA, 'project_start', 'workshop|0');
          var ledger = LDShop.getLedger();
          var act = ledger.players[String(pA.uuid)].legacy_project.active;
          req('2C_LP1_高阶成功开启薪传项目并冻结三段账单', !!act && act.id === 'workshop' && act.definition.phases.length === 3);

          // 逐段给精确材料+1控制件，验证每次精确扣料与重复交付拒绝
          var dupDeliverRejected = false;
          act.definition.phases.forEach(function (ph, pi) {
            ph.items.forEach(function (it, ii) {
              pA.getInventory().clearContent();
              pA.getInventory().setItem(0, Item.of(it.id, Number(it.count) + 1));
              var key = act.token + '|' + pi + '|' + ii;
              LDShop.transact(server, pA, 'project_deliver', key);
              if (countInv(pA, it.id) !== 1) throw Error('LP1扣料差额不符 ' + key);
              if (pi === 0 && ii === 0) {
                try { LDShop.transact(server, pA, 'project_deliver', key); } catch (err) { dupDeliverRejected = true; }
              }
            });
          });
          req('2C_LP1_三段逐项精确扣料且重复交付被拒绝', dupDeliverRejected);

          pA.getInventory().clearContent();
          var claimKey = act.token + '|claim|0';
          LDShop.transact(server, pA, 'project_claim', claimKey);
          var rewardItems = act.definition.rewards[0].items;
          var gotReward = rewardItems.every(function (r) { return countInv(pA, r.id) === Number(r.count); });
          var dupClaimRejected = false;
          try { LDShop.transact(server, pA, 'project_claim', claimKey); } catch (err) { dupClaimRejected = true; }
          var stillSameReward = rewardItems.every(function (r) { return countInv(pA, r.id) === Number(r.count); });
          req('2C_LP1_完工精准发奖且二次领奖幂等拦截不双发', gotReward && dupClaimRejected && stillSameReward && !LDShop.hasPending(pA));

          // CP4 协作清单：创建、认领、重复认领拦截、撤回
          var v0 = XHPlanning.view(pA, null);
          var tmpl = v0.templates.filter(function (t) { return t.id === 'steel_corner'; })[0];
          var created = XHPlanning.act(pA, {kind: 'create', templateId: 'steel_corner', solo: true, quote: tmpl.soloQuote});
          var v1 = XHPlanning.view(pA, created.ref);
          XHPlanning.act(pA, {kind: 'claim', ref: created.ref, line: 0, quote: v1.board.quote});
          var v2 = XHPlanning.view(pA, created.ref);
          var dupClaimBoardRejected = false;
          try { XHPlanning.act(pA, {kind: 'claim', ref: created.ref, line: 0, quote: v2.board.quote}); }
          catch (err) { dupClaimBoardRejected = true; }
          XHPlanning.act(pA, {kind: 'withdraw', ref: created.ref, line: 0, quote: v2.board.quote});
          var v3 = XHPlanning.view(pA, created.ref);
          req('2C_CP4_协作清单创建认领防重与撤回正常', dupClaimBoardRejected && v3.board.holders[0] === null);

          // FS1 & DS3 负面边界：主世界非采集带/非密室安全拒绝不崩溃
          XHFieldSurvey.beginFormal(pA);
          var dsRejected = false;
          try { XHTrialDungeon.start(pA, false); } catch (err) { dsRejected = true; }
          req('2C_FS1_DS3_非合格区域负面边界安全拒绝', dsRejected);
        } else if (phase === 'finish') {
          if (F51Stage1CL3.placedPos) {
            var sp = F51Stage1CL3.placedPos;
            var beF = w.getBlockEntity(sp);
            if (beF) beF.setItem(0, ItemStack.EMPTY);
            w.setBlockAndUpdate(sp, Blocks.AIR.defaultBlockState());
          }
          [F51Stage1CL3.pA, F51Stage1CL3.pB].forEach(function (pl) {
            if (pl && server.getPlayerList().getPlayers().contains(pl)) server.getPlayerList().remove(pl);
          });
          notes.cleanup = LDTest.cleanup(server);
          req('清理完成', notes.cleanup.length === 0);
        }
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
