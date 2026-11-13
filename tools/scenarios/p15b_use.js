// PHASES: setup,wait:3,run
// 隔离探针：用玩家服务端实际右键对照，探明通用事件能否取消放置及手持穿戴；不代表所有入口封闭。
ServerEvents.commandRegistry((e) =>
  e.register(
    e.commands.literal("ld-scenario").then(
      e.commands
        .argument(
          "phase",
          Java.loadClass(
            "com.mojang.brigadier.arguments.StringArgumentType",
          ).word(),
        )
        .requires((s) => s.hasPermission(2))
        .executes((ctx) => {
          var server = ctx.source.server,
            world = server.overworld(),
            checks = {},
            notes = {},
            error = "";
          var phase = String(
            Java.loadClass(
              "com.mojang.brigadier.arguments.StringArgumentType",
            ).getString(ctx, "phase"),
          );
          var BP = Java.loadClass("net.minecraft.core.BlockPos"),
            Hand = Java.loadClass("net.minecraft.world.InteractionHand");
          var Hit = Java.loadClass("net.minecraft.world.phys.BlockHitResult"),
            Vec = Java.loadClass("net.minecraft.world.phys.Vec3"),
            Dir = Java.loadClass("net.minecraft.core.Direction");
          var sp = world.getSharedSpawnPos(),
            x = sp.x + 8,
            y = 220,
            z = sp.z + 8;
          if (phase === "setup") {
            world.setChunkForced(x >> 4, z >> 4, true);
            world.getBlock(x, y - 1, z).set("minecraft:stone");
            JsonIO.write("kubejs/exported/scenario.json", {
              checks: { 场地准备: true },
              notes: {},
              error: "",
            });
            return 1;
          }
          var p = null,
            bus = Java.loadClass(
              "net.neoforged.neoforge.common.NeoForge",
            ).EVENT_BUS,
            listeners = [];
          try {
            var Priority = Java.loadClass(
                "net.neoforged.bus.api.EventPriority",
              ),
              Consumer = Java.loadClass("java.util.function.Consumer");
            var RightBlock = Java.loadClass(
              "net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock",
            );
            var RightItem = Java.loadClass(
              "net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem",
            );
            var Slot = Java.loadClass(
              "net.minecraft.world.entity.EquipmentSlot",
            );
            p = LDTest.player(server, "LDP15bUse");
            p.setPos(x + 2.5, y, z + 0.5);
            var listen = function (clazz, fn) {
              var c = new Consumer({ accept: fn });
              bus.addListener(Priority.HIGHEST, clazz, c);
              listeners.push(c);
              return c;
            };
            var unlisten = function (c) {
              bus.unregister(c);
              listeners = listeners.filter((q) => q !== c);
            };
            var place = function () {
              p.setItemInHand(
                Hand.MAIN_HAND,
                Item.of("create:mechanical_press"),
              );
              return String(
                p.gameMode.useItemOn(
                  p,
                  world,
                  p.getMainHandItem(),
                  Hand.MAIN_HAND,
                  new Hit(
                    new Vec(x + 0.5, y, z + 0.5),
                    Dir.UP,
                    new BP(x, y - 1, z),
                    false,
                  ),
                ),
              );
            };
            world.getBlock(x, y, z).set("minecraft:air");
            var a = place();
            checks["对照玩家右键可放机械动力压板"] =
              String(world.getBlock(x, y, z).id) === "create:mechanical_press";
            world.getBlock(x, y, z).set("minecraft:air");
            var blockCount = 0,
              c = listen(RightBlock, function (ev) {
                if (ev.getEntity() === p) {
                  blockCount++;
                  ev.setCanceled(true);
                }
              });
            var b = place();
            unlisten(c);
            checks["取消右键方块阻止该机器放置"] =
              blockCount > 0 &&
              String(world.getBlock(x, y, z).id) === "minecraft:air";
            notes["放置返回与事件"] = { 对照: a, 取消: b, 次数: blockCount };
            var wear = function () {
              p.setItemInHand(
                Hand.MAIN_HAND,
                Item.of("minecraft:diamond_chestplate"),
              );
              return String(
                p.gameMode.useItem(
                  p,
                  world,
                  p.getMainHandItem(),
                  Hand.MAIN_HAND,
                ),
              );
            };
            var empty = Java.loadClass(
              "net.minecraft.world.item.ItemStack",
            ).EMPTY;
            p.setItemSlot(Slot.CHEST, empty);
            var c0 = wear();
            checks["对照玩家右键可穿胸甲"] =
              String(p.getItemBySlot(Slot.CHEST).id) ===
              "minecraft:diamond_chestplate";
            p.setItemSlot(Slot.CHEST, empty);
            var itemCount = 0,
              d = listen(RightItem, function (ev) {
                if (ev.getEntity() === p) {
                  itemCount++;
                  ev.setCanceled(true);
                }
              });
            var c1 = wear();
            unlisten(d);
            checks["取消右键物品阻止该胸甲穿戴"] =
              itemCount > 0 && p.getItemBySlot(Slot.CHEST).isEmpty();
            notes["穿戴返回与事件"] = { 对照: c0, 取消: c1, 次数: itemCount };
            notes["范围"] =
              "只证服务端玩家右键对应入口；背包拖装备、发射器、机械手、换手及已穿戴效果均未测。";
          } catch (err) {
            error = String(err);
          } finally {
            listeners.forEach((c) => bus.unregister(c));
            LDTest.cleanup(server);
          }
          JsonIO.write("kubejs/exported/scenario.json", {
            checks: checks,
            notes: notes,
            error: error,
          });
          return 1;
        }),
    ),
  ),
);
