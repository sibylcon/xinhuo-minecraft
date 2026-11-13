// PHASES: setup,wait:3,prepare,wait:2,run
// 仅验证晋升交付事务。等级/研究/材料/金币均为夹具准备，试炼内存桩不构成自然闭环。
var XH7Pay = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var checks = {}, notes = {}, error = '';
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Size = Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var p = XH7Pay.p;
      function balance() { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function inventory() { return LDShop.snapshot(p).map(stack => String(stack)); }
      function count(id) {
        var total = 0;
        LDShop.snapshot(p).forEach(stack => {
          if (String(stack.id) === id) total += Number(stack.getCount());
        });
        return total;
      }
      function path() { return String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat'; }
      function save() { IO.writeCompressed(p.saveWithoutId(new NBT()), path()); }
      function prepare() {
        p.getInventory().clearContent();
        var rule = LDLevel.cfg.civilization.promotions['1'];
        rule.items.forEach((row, i) => p.getInventory().setItem(i, Item.of(row.id, row.count)));
        p.getInventory().setItem(6, Item.of('lightmanscurrency:coin_gold', 2));
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(rule.level));
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putInt('liandong_level_claimed', rule.level);
        var awards = p.persistentData.getCompound('ld_level_awards');
        awards.putBoolean(LDLevel.cfg.growth.research_award, true); p.persistentData.put('ld_level_awards', awards);
        var civ = new NBT(); civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', 0); civ.putInt('verified_max', 0); p.persistentData.put('ld_civilization', civ);
        p.persistentData.remove('ld_civilization_evidence');
        var research = new NBT(), proof = new NBT(), id = rule.research_any[0];
        proof.putInt('version', LDLevel.cfg.civilization.version); proof.putBoolean('completed', true);
        proof.putString('player', String(p.uuid)); proof.putString('research', id);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind); proof.putString('receipt', 'xh7:payment_fixture/' + p.uuid);
        research.put(id, proof); p.persistentData.put('ld_research', research);
        XH7Pay.trial = true;
      }
      function rejectUnchanged(label, change) {
        prepare(); change();
        var before = JSON.stringify(inventory()), offered = XHPromotion.quote(p), rejected = false;
        try { LDShop.transact(server, p, 'promotion', offered.id, null, save); }
        catch (err) { rejected = true; notes[label] = String(err); }
        checks[label + '拒绝且不扣物钱'] = rejected && JSON.stringify(inventory()) === before && LDLevel.stage(p) === 0;
        checks[label + '不留支付提交'] = !LDLevel.validStageEvidence(p, 1) && !LDShop.getLedger().pending[String(p.uuid)];
      }
      try {
        if (phase === 'setup') {
          XH7Pay.p = LDTest.online(server, {stayInWorld: true});
          checks['原生连接已建立'] = true;
        } else if (phase === 'prepare') {
          p = LDTest.relogin(server, p); XH7Pay.p = p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          p.initInventoryMenu();
          checks['交付玩家是在线生存角色'] = !p.isCreative() && !p.isSpectator() && server.getPlayerList().getPlayers().contains(p);
        } else {
          XH7Pay.originalTrial = XHTrial.completed;
          XHTrial.completed = player => String(player.uuid) === String(p.uuid) && XH7Pay.trial;
          rejectUnchanged('缺等级', () => p.persistentData.putLong('ld_growth_retained_xp', 0));
          rejectUnchanged('缺本人研究', () => p.persistentData.remove('ld_research'));
          rejectUnchanged('缺本人试炼', () => { XH7Pay.trial = false; });
          rejectUnchanged('缺晋升材料', () => p.getInventory().setItem(0, Item.empty));
          rejectUnchanged('缺硬币', () => p.getInventory().setItem(6, Item.empty));
          rejectUnchanged('未来阶位存档', () => p.persistentData.getCompound('ld_civilization').putInt('version', LDLevel.cfg.civilization.version + 1));
          prepare();
          var offered = XHPromotion.quote(p), rule = LDLevel.cfg.civilization.promotions['1'], oldCoins = rule.coins;
          rule.coins = oldCoins + 1;
          var changedRejected = false;
          try { LDShop.transact(server, p, 'promotion', offered.id, null, save); } catch (err) { changedRejected = true; }
          rule.coins = oldCoins;
          checks['规则变化后旧确认被拒且不扣费'] = changedRejected && balance() === 200 && LDLevel.stage(p) === 0;
          prepare();
          LDGui.open(p, 'profile');
          p.containerMenu.clicked(1 * 9 + 7, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p);
          checks['档案真实点击可达晋升页'] = p.containerMenu !== p.inventoryMenu;
          p.containerMenu.clicked(3 * 9 + 2, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p);
          checks['真实菜单确认一次晋升'] = LDLevel.stage(p) === 1 && LDLevel.validStageEvidence(p, 1);
          checks['真实菜单只扣既定金币'] = balance() === 100;
          checks['真实菜单只扣一份晋升材料'] = rule.items.every(row => count(row.id) === 0);
          var committedInventory = JSON.stringify(inventory()), duplicateRejected = false;
          try { LDShop.transact(server, p, 'promotion', XHPromotion.quote(p).id, null, save); } catch (err) { duplicateRejected = true; }
          checks['重复交付拒绝且不再扣费'] = duplicateRejected && JSON.stringify(inventory()) === committedInventory;
          var disk = IO.readCompressed(path(), Size.unlimitedHeap()).getCompound('KubeJSPersistentData');
          checks['实际玩家磁盘阶位和付款凭证一致'] = disk.getCompound('ld_civilization').getInt('stage') === 1 &&
            disk.getCompound('ld_civilization_evidence').getCompound('1').getCompound('payment').getBoolean('committed');
          if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
          prepare(); save(); offered = XHPromotion.quote(p);
          var failedBefore = false;
          try { LDShop.transact(server, p, 'promotion', offered.id, null, () => { throw Error('交付存档前故障'); }); }
          catch (err) { failedBefore = String(err).indexOf('交付存档前故障') >= 0; }
          checks['保存前故障保持待恢复占用'] = failedBefore && !!LDShop.getLedger().pending[String(p.uuid)];
          p = LDTest.relogin(server, p); XH7Pay.p = p;
          checks['保存前故障正常下线写盘后只提交一次'] = LDLevel.stage(p) === 1 && balance() === 100 &&
            LDLevel.validStageEvidence(p, 1) && !LDShop.getLedger().pending[String(p.uuid)];
          prepare(); save(); offered = XHPromotion.quote(p);
          var failedCrash = false;
          try { LDShop.transact(server, p, 'promotion', offered.id, null, () => { throw Error('交付未落玩家盘'); }); }
          catch (err) { failedCrash = String(err).indexOf('交付未落玩家盘') >= 0; }
          var beforeCrash = IO.readCompressed(path(), Size.unlimitedHeap());
          p.load(beforeCrash); LDShop.recover(p);
          checks['保存前故障按实际旧磁盘恢复钱料和阶位'] = failedCrash && LDLevel.stage(p) === 0 && balance() === 200 &&
            rule.items.every(row => count(row.id) === row.count) && !LDShop.getLedger().pending[String(p.uuid)];
          prepare(); save(); offered = XHPromotion.quote(p);
          var failedAfter = false;
          try { LDShop.transact(server, p, 'promotion', offered.id, null, () => { save(); throw Error('交付存档后故障'); }); }
          catch (err) { failedAfter = String(err).indexOf('交付存档后故障') >= 0; }
          p = LDTest.relogin(server, p); XH7Pay.p = p;
          checks['保存后故障重登保留一次交付和晋升'] = failedAfter && LDLevel.stage(p) === 1 && balance() === 100 &&
            LDLevel.validStageEvidence(p, 1) && !LDShop.getLedger().pending[String(p.uuid)];
          notes['边界'] = '仅事务与菜单入口。测试中准备等级、研究、材料金币并临时替换本夹具玩家的试炼completed，finally恢复；不证明真实研究、试炼、自然晋升或耗时。';
        }
      } catch (err) { error = String(err); notes['堆栈'] = String(err.stack); }
      finally {
        if (phase === 'run' || error) {
          if (XH7Pay.originalTrial) XHTrial.completed = XH7Pay.originalTrial;
          try { if (p && p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); LDTest.cleanup(server); }
          catch (cleanupError) { notes['清理异常'] = String(cleanupError); }
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
