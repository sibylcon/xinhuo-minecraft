// PHASES: run
// G8b：原生属性、真实菜单点击、NBT 存读与死亡重生；由主机调度器运行。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', tracked = [];
    var oldReady = LDLevel.snapshot.ready;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var Curios = Java.loadClass('top.theillusivec4.curios.api.CuriosApi');
    var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var tiers = LDMuseum.cfg.bag.tiers, ids = LDMuseum.cfg.bag.items;
    var minimum = LDLevel.cfg.stages[LDMuseum.cfg.min_stage];
    checks['场景执行完成'] = false;
    function run(label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
    function init(p, level) {
      tracked.push(p);
      LDSkills.CATS.forEach(c => API.getCategory(RL.parse('liandong:' + c)).get().unlock(p));
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      p.persistentData.putInt('liandong_level_claimed', 10000);
      p.persistentData.putLong('ld_legacy_xp', level * LDLevel.cfg.xp_per_level);
      p.getInventory().clearContent();
      LDLevel.refresh(p); LDSkills.apply(p); LDMuseum.applyBag(p);
      return p;
    }
    function fresh(name, level, profile) { return init(LDTest.player(server, name, profile), level); }
    function attr(p, id) { return p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse(id)).get()); }
    function modifier(p, i) { return attr(p, tiers[i].attr).getModifier(RL.parse('liandong:bag_' + (i + 1))); }
    function bagModifiers(p, count) {
      return tiers.every((t, i) => {
        var m = modifier(p, i);
        return count >= t.count ? !!m && Number(m.amount()) === t.add && m.operation().equals(Op.ADD_VALUE) : !m;
      });
    }
    function snapshot(p) {
      var out = []; for (var i = 0; i < 41; i++) out.push(p.getInventory().getItem(i).copy()); return out;
    }
    function unchanged(p, before) { return before.every((s, i) => Stack.matches(s, p.getInventory().getItem(i))); }
    function open(p) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, 'museum');
      if (!p.containerMenu.data) throw Error('没有生成典藏菜单');
      return p.containerMenu.data;
    }
    function item(g, x, y) { return g.getSlot(x, y).getItem(); }
    function lore(g, x, y) {
      var out = [], v = item(g, x, y).get(Components.LORE);
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) out.push(String(it.next().getString())); }
      return out.join('\n');
    }
    function click(p) { p.containerMenu.clicked(3 * 9 + 4, 0, Click.PICKUP, p); }
    try {
      LDLevel.snapshot.ready = true;
      run('清单和属性注册', function () {
        var seen = {}, valid = true;
        ids.forEach(id => { valid = valid && !seen[id] && Reg.ITEM.containsKey(RL.parse(id)); seen[id] = true; });
        checks['饰品清单无重复且物品全部注册'] = valid && ids.length >= 50;
        var expectedCounts = [5, 10, 20, 35, 50], expectedAdds = [2, 1, 4, 2, 4];
        var expectedAttrs = ['minecraft:generic.max_health', 'minecraft:generic.attack_damage',
          'minecraft:generic.max_health', 'minecraft:generic.armor', 'minecraft:generic.max_health'];
        // 逐字段比较实际值，避免把 JSON 序列化文本的格式差异算成配置错误。
        checks['五档门槛和累计数值正确'] = Number(tiers.length) === 5 && tiers.every((t, i) =>
          Number(t.count) === expectedCounts[i] && Number(t.add) === expectedAdds[i] &&
          String(t.attr) === expectedAttrs[i]);
        checks['属性均在真实注册表'] = tiers.every(t => Reg.ATTRIBUTE.getHolder(RL.parse(t.attr)).isPresent());
        notes['配置'] = {items: ids.length, tiers: tiers};
      });
      run('等级门槛', function () {
        var p = fresh('LDG8bLocked', minimum - 1);
        p.getInventory().setItem(0, Item.of(ids[0]));
        var before = snapshot(p), g = open(p); click(p);
        checks['未解锁按钮锁定且直接登记也不写饰品记录'] = String(item(g, 4, 3).id) === 'minecraft:barrier' &&
          LDMuseum.register(p).length === 0 && !p.persistentData.contains('ld_bag_seen') &&
          LDMuseum.bagStatus(p).count === 0 && unchanged(p, before) && bagModifiers(p, 0);
        checks['未解锁也能看到饰品下一档及解锁等级'] = lore(g, 6, 3).indexOf('下一档还差 5 件：生命上限 +2') >= 0 &&
          lore(g, 6, 3).indexOf('还差 1 级解锁登记') >= 0;
        p.doCloseContainer();
      });
      run('菜单登记五件与重进', function () {
        // 使用不在典藏经验表里的 Ars 饰品，隔离角色升级对总血量的影响。
        var museumItems = {};
        LDMuseum.cfg.categories.forEach(c => c.items.forEach(id => { museumItems[id] = true; }));
        var samples = ids.filter(id => id.indexOf('ars_nouveau:') === 0 && !museumItems[id]).slice(0, 6);
        if (samples.length < 6) throw Error('缺少隔离经验的饰品样本');
        var p = fresh('LDG8bRegister', minimum);
        p.getInventory().setItem(0, Item.of('minecraft:nether_star').withCustomName(Text.gold('联动菜单')));
        samples.slice(0, 4).forEach((id, i) => p.getInventory().setItem(9 + i, Item.of(id)));
        p.getInventory().setItem(35, Item.of(samples[4]));
        p.getInventory().setItem(13, Item.of(samples[0]));
        p.getInventory().setItem(36, Item.of(samples[5]));
        p.getInventory().setItem(40, Item.of(samples[5]));
        var before = snapshot(p), health = Number(p.getMaxHealth()), xp = LDLevel.xp(p), g = open(p);
        checks['空袋提示五件加血和登记方法'] = lore(g, 6, 3).indexOf('下一档还差 5 件：生命上限 +2') >= 0 &&
          lore(g, 6, 3).indexOf('一键登记') >= 0;
        click(p);
        checks['真实点击五种饰品总血量恰好加二'] = LDMuseum.bagStatus(p).count === 5 &&
          Number(p.getMaxHealth()) === health + 2 && LDLevel.xp(p) === xp && bagModifiers(p, 5);
        checks['重复饰品以及盔甲副手不增加种类'] = p.persistentData.getList('ld_bag_seen', 8).size() === 5;
        checks['饰品袋菜单显示当前加成和下一档'] = String(item(g, 6, 3).getHoverName().getString()) === '饰品袋 · 已收 5 件' &&
          lore(g, 6, 3).indexOf('生命上限 +2') >= 0 && lore(g, 6, 3).indexOf('下一档还差 5 件：攻击伤害 +1') >= 0;
        checks['只新增饰品也有明确成功反馈'] = lore(g, 4, 5).indexOf('饰品袋新收录 5 件，累计 5 件') >= 0;
        click(p); LDMuseum.register(p); LDMuseum.applyBag(p);
        checks['重复点击重复应用不叠加且物品组件数量不变'] = LDMuseum.bagStatus(p).count === 5 &&
          Number(p.getMaxHealth()) === health + 2 && bagModifiers(p, 5) && unchanged(p, before) && LDGui.isMenu(p.getMainHandItem());
        p.doCloseContainer();
        var path = 'scenario-tmp/g8b-player.dat';
        IO.writeCompressed(p.saveWithoutId(new NBT()), path);
        p.getAdvancements().stopListening();
        var q = fresh('LDG8bRegister', 0, p.getGameProfile());
        q.load(IO.readCompressed(path, Acc.unlimitedHeap()));
        // 登录事件是一行 applyBag；此处在真实 NBT 重建后调用同一函数。
        LDMuseum.applyBag(q); LDMuseum.applyBag(q);
        checks['原生存读重建后记录物品和永久加成保留不叠加'] = LDMuseum.bagStatus(q).count === 5 &&
          Number(q.getMaxHealth()) === health + 2 && bagModifiers(q, 5) && unchanged(q, before);
        q.getInventory().clearContent(); LDMuseum.register(q);
        checks['取下并移走所有饰品后仍保留属性'] = LDMuseum.bagStatus(q).count === 5 && Number(q.getMaxHealth()) === health + 2;
        notes['重进验证范围'] = '原生 NBT 存读重建与登录同一加成函数；完整网络重新登录未测';
      });
      run('各档边界与累计', function () {
        var p = fresh('LDG8bTiers', minimum), filled = 0;
        [4, 5, 9, 10, 19, 20, 34, 35, 49, 50, ids.length].forEach(target => {
          while (filled < target) {
            p.getInventory().clearContent();
            var batch = Math.min(36, target - filled);
            for (var i = 0; i < batch; i++) p.getInventory().setItem(i, Item.of(ids[filled + i]));
            LDMuseum.register(p); filled += batch;
          }
          LDMuseum.applyBag(p); LDMuseum.applyBag(p);
          var state = LDMuseum.bagStatus(p), next = tiers.filter(t => t.count > target)[0];
          checks['收集' + target + '件门槛累计正确且重复应用不叠加'] = state.count === target && bagModifiers(p, target) &&
            (next ? state.next.remaining === next.count - target : state.next === null);
        });
        var g = open(p);
        checks['满档菜单显示血量十攻击一护甲二与满档提示'] = lore(g, 6, 3).indexOf('生命上限 +10') >= 0 &&
          lore(g, 6, 3).indexOf('攻击伤害 +1') >= 0 && lore(g, 6, 3).indexOf('护甲 +2') >= 0 &&
          lore(g, 6, 3).indexOf('全部属性档位已解锁') >= 0;
        p.doCloseContainer();
      });
      run('Curios登记与原生重生', function () {
        var p = init(LDTest.online(server), minimum), cap = Curios.getCuriosInventory(p);
        if (!cap.isPresent()) throw Error('原生在线玩家没有 Curios 能力');
        var ring = cap.get().getStacksHandler('ring');
        if (!ring.isPresent() || ring.get().getStacks().getSlots() < 1) throw Error('原生玩家没有可用戒指槽');
        var stacks = ring.get().getStacks(), id = 'ars_nouveau:jump_ring';
        stacks.setStackInSlot(0, Item.of(id));
        var equipped = stacks.getStackInSlot(0).copy();
        LDMuseum.register(p);
        checks['背包为空也可登记Curios功能槽且不扣物'] = LDMuseum.bagStatus(p).count === 1 &&
          Stack.matches(equipped, stacks.getStackInSlot(0));
        p.getInventory().setItem(0, Item.of(id)); LDMuseum.register(p);
        checks['背包和Curios同种饰品只计一次'] = LDMuseum.bagStatus(p).count === 1;
        stacks.setStackInSlot(0, Item.empty);
        var cosmetic = ring.get().getCosmeticStacks();
        if (cosmetic.getSlots() < 1) throw Error('原生玩家没有外观戒指槽');
        cosmetic.setStackInSlot(0, Item.of('ars_nouveau:ring_of_lesser_discount'));
        var appearance = cosmetic.getStackInSlot(0).copy();
        LDMuseum.register(p);
        checks['Curios外观槽也能登记且不扣物'] = LDMuseum.bagStatus(p).count === 2 && Stack.matches(appearance, cosmetic.getStackInSlot(0));
        cosmetic.setStackInSlot(0, Item.empty);
        var saved = ['ars_nouveau:jump_ring', 'ars_nouveau:ring_of_lesser_discount'];
        var more = ids.filter(x => saved.indexOf(x) < 0).slice(0, 3);
        p.getInventory().clearContent(); more.forEach((x, i) => p.getInventory().setItem(i, Item.of(x)));
        LDMuseum.register(p); p.getInventory().clearContent();
        if (LDMuseum.bagStatus(p).count !== 5 || !bagModifiers(p, 5)) throw Error('重生前未达到五件');
        p.setHealth(0); p.die(server.overworld().damageSources().genericKill());
        var q = LDTest.respawn(server, p); tracked.push(q);
        // 不手动 applyBag，直接验真实重生事件是否恢复固定修饰。
        checks['原生死亡重生后五件记录和血量加成保留'] = q !== p && !q.isDeadOrDying() &&
          LDMuseum.bagStatus(q).count === 5 && bagModifiers(q, 5);
        LDMuseum.applyBag(q); LDMuseum.applyBag(q);
        checks['重生后再应用仍只有原档位加成'] = LDMuseum.bagStatus(q).count === 5 && bagModifiers(q, 5);
      });
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      tracked.forEach(p => { try {
        if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
        p.getAdvancements().stopListening();
      } catch (err) { notes['玩家清理'] = String(err); } });
      LDLevel.snapshot.ready = oldReady;
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
