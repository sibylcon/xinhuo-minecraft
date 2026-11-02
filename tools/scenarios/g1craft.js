// PHASES: setup,wait:3,grant,wait:3,check
// G1：原生工作台菜单中的控制器配方，仅使用临时世界。
var G1Craft = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks = {}, notes = {}, error = '';
      try {
        if (phase === 'setup') {
          var p = LDTest.online(server), id = 'liandong:ld_stage_1'; G1Craft.p = p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          checks['初始无阶段'] = !p.stages.has(id);
          var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu');
          var access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess').create(server.overworld(), new (Java.loadClass('net.minecraft.core.BlockPos'))(0, 100, 0));
          var menu = new Menu(1, p.getInventory(), access); G1Craft.menu = menu; p.containerMenu = menu;
          var ingredients = ['ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:engineering_processor','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block'];
          for (var i=0; i<9; i++) menu.getSlot(i+1).set(Item.of(ingredients[i]));
          menu.getSlot(1).setChanged();
        } else if (phase === 'grant') {
          var p1 = G1Craft.p, m1 = G1Craft.menu, slot1 = m1.getSlot(0);
          notes['无阶段产物'] = String(slot1.getItem().id); notes['无阶段可取'] = slot1.mayPickup(p1);
          m1.clicked(0, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p1);
          notes['无阶段点击后手持'] = String(m1.getCarried().id);
          G1Craft.took = String(m1.getCarried().id) === 'ae2:controller';
          m1.setCarried(Item.of('minecraft:air'));
          notes['授予返回'] = String(p1.stages.add('liandong:ld_stage_1'));
          var ingredients2 = ['ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:engineering_processor','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block'];
          for (var j=0; j<9; j++) m1.getSlot(j+1).set(Item.of(ingredients2[j]));
        } else {
          var p2 = G1Craft.p, slot2 = G1Craft.menu.getSlot(0);
          notes['有阶段产物'] = String(slot2.getItem().id); notes['有阶段可取'] = slot2.mayPickup(p2);
          G1Craft.menu.clicked(0, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p2);
          notes['有阶段点击后手持'] = String(G1Craft.menu.getCarried().id);
          checks['无阶段不能取出'] = !G1Craft.took;
          checks['有阶段能取出'] = String(G1Craft.menu.getCarried().id) === 'ae2:controller';
        }
      } catch (err) { error = String(err); }
      finally { if (phase === 'check' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
