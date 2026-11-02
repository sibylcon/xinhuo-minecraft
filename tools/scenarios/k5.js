// PHASES: run
// K5 发布冒烟：只补最终文字、六门原生合成和一次右键开门；既有全套场景不重复。
// 首轮10/11；第二轮在出生常驻区块右键，分别记录实体数、耗珠与玩家模式，避免远处区块未进入实体可见状态。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Input = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput');
    var List = Java.loadClass('java.util.ArrayList');
    var Pearl = Java.loadClass('dev.shadowsoffire.gateways.item.GatePearlItem');
    var Gate = Java.loadClass('dev.shadowsoffire.gateways.entity.GatewayEntity');
    var Box = Java.loadClass('net.minecraft.world.phys.AABB');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
    var Pos = Java.loadClass('net.minecraft.core.BlockPos');
    var Dir = Java.loadClass('net.minecraft.core.Direction');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var p = null, gateStack = null;
    var run = function (label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
    };
    var item = (g, x, y) => g.getSlot(x, y).getItem();
    var name = (g, x, y) => String(item(g, x, y).getHoverName().getString());
    var lore = function (g, x, y) {
      var v = item(g, x, y).get(Components.LORE), a = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) a.push(String(it.next().getString())); }
      return a.join('\n');
    };
    var open = function (page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成真实菜单');
      return p.containerMenu.data;
    };
    try {
      p = LDTest.player(server, 'LDK5');
      run('最终菜单文字', function () {
        var g = open('travel');
        checks['返回按钮与back含义一致'] = name(g,5,1) === '回到上一个位置' && lore(g,5,1).indexOf('死亡或传送后') >= 0;
        g = open('bosses');
        checks['首领录说明右键开门'] = lore(g,7,5).indexOf('右键') >= 0 && lore(g,7,5).indexOf('扔') < 0;
        g = open('gates');
        checks['六门说明均为对方块右键'] = [1,2,3,4,5,6].every(x => lore(g,x,1).indexOf('方块右键') >= 0 && lore(g,x,1).indexOf('扔') < 0);
        p.doCloseContainer();
      });
      var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
      cfg.gates.forEach(function (id) {
        run('原生合成 ' + id, function () {
          var key = id.split(':')[1];
          var data = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/' + key + '.json')));
          var stacks = new List();
          data.pattern.forEach(row => row.split('').forEach(ch => stacks.add(ch === ' ' ? Item.of('minecraft:air') : Item.of(data.key[ch].item))));
          var input = Input.of(3, 3, stacks);
          var found = server.getRecipeManager().byKey(RL.parse('liandong:gateways/' + key));
          if (!found.isPresent()) throw Error('运行时缺配方');
          var recipe = found.get().value(), result = recipe.assemble(input, server.registryAccess());
          var holder = Pearl.getGate(result);
          checks['合成与门绑定 ' + id] = recipe.matches(input, world) && String(result.id) === 'gateways:gate_pearl' &&
            result.getCount() === 1 && holder.isBound() && String(holder.getId()) === id;
          notes[id] = {物品: String(result), 门已加载: holder.isBound()};
          if (id === 'liandong:rot_1') gateStack = result;
        });
      });
      run('原生右键开门', function () {
        if (!gateStack) throw Error('没有合成可用的门珍珠');
        var sp = world.getSharedSpawnPos(), x = sp.x, y = 200, z = sp.z;
        // 只操作 scenario.py 复制的临时世界，给模组留足空间；不运行波次或验证 Boss AI。
        server.runCommandSilent('forceload add ' + (x-16) + ' ' + (z-16) + ' ' + (x+16) + ' ' + (z+16));
        server.runCommandSilent('fill ' + (x-12) + ' ' + (y+1) + ' ' + (z-12) + ' ' + (x+12) + ' ' + (y+16) + ' ' + (z+12) + ' minecraft:air');
        server.runCommandSilent('fill ' + (x-12) + ' ' + y + ' ' + (z-12) + ' ' + (x+12) + ' ' + y + ' ' + (z+12) + ' minecraft:stone');
        p.setPos(x + 0.5, y + 1, z + 2.5);
        p.setItemInHand(Hand.MAIN_HAND, gateStack);
        var box = new Box(x-16,y,z-16,x+16,y+20,z+16);
        var before = world.getEntitiesOfClass(Gate, box).size();
        var hit = new Hit(new Vec(x+0.5,y+1,z+0.5),Dir.UP,new Pos(x,y,z),false);
        var result = p.gameMode.useItemOn(p,world,p.getMainHandItem(),Hand.MAIN_HAND,hit);
        checks['真实右键生成一扇门并消耗珍珠'] = world.getEntitiesOfClass(Gate,box).size() === before+1 && p.getMainHandItem().isEmpty();
        notes['右键结果'] = {返回: String(result), 开门前: before, 开门后: world.getEntitiesOfClass(Gate,box).size(), 剩余珍珠: p.getMainHandItem().getCount(), 创造模式: p.isCreative(), 玩家模式: String(p.gameMode.getGameModeForPlayer())};
        var entities = world.getEntitiesOfClass(Gate,box).iterator();
        while (entities.hasNext()) entities.next().discard();
      });
      server.runCommandSilent('guild-audit');
      var audit = JsonIO.read('kubejs/exported/liandong-economy-audit.json');
      checks['经济审计无失败'] = audit.failed.length === 0;
    } catch (err) { error = String(err); }
    finally {
      if (p && p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
