// PHASES: setup,wait:3,run
// 隔离探针：玩家原生近战 + AttackEntityEvent 取消与不取消对照。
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
            error = "",
            mobs = [],
            listener = null;
          var phase = String(
              Java.loadClass(
                "com.mojang.brigadier.arguments.StringArgumentType",
              ).getString(ctx, "phase"),
            ),
            spawn = world.getSharedSpawnPos(),
            x = (spawn.x >> 4) * 16 + 4,
            z = (spawn.z >> 4) * 16 + 4,
            y = 220;
          if (phase === "setup") {
            world.setChunkForced(x >> 4, z >> 4, true);
            JsonIO.write("kubejs/exported/scenario.json", {
              checks: { 场地准备: true },
              notes: {},
              error: "",
            });
            return 1;
          }
          var bus = Java.loadClass(
            "net.neoforged.neoforge.common.NeoForge",
          ).EVENT_BUS;
          try {
            var Hand = Java.loadClass("net.minecraft.world.InteractionHand"),
              Consumer = Java.loadClass("java.util.function.Consumer"),
              Priority = Java.loadClass("net.neoforged.bus.api.EventPriority");
            var Attack = Java.loadClass(
              "net.neoforged.neoforge.event.entity.player.AttackEntityEvent",
            );
            var p = LDTest.player(server, "LDP15bAttack");
            p.setPos(x, y, z);
            p.setItemInHand(Hand.MAIN_HAND, Item.of("minecraft:iron_sword"));
            var make = function () {
              var m = world.createEntity("minecraft:zombie");
              m.setPos(x + 1, y, z);
              m.setNoAi(true);
              m.setNoGravity(true);
              world.addFreshEntity(m);
              mobs.push(m);
              return m;
            };
            var a = make(),
              hp0 = Number(a.getHealth());
            p.attack(a);
            checks["对照真实攻击造成伤害"] = Number(a.getHealth()) < hp0;
            var b = make(),
              hp1 = Number(b.getHealth()),
              events = 0;
            listener = new Consumer({
              accept: function (ev) {
                if (ev.getEntity() === p) {
                  events++;
                  ev.setCanceled(true);
                }
              },
            });
            bus.addListener(Priority.HIGHEST, Attack, listener);
            p.resetAttackStrengthTicker();
            p.attack(b);
            checks["取消攻击事件阻止该次近战"] =
              events === 1 && Number(b.getHealth()) === hp1;
            notes["血量与事件"] = {
              对照前: hp0,
              对照后: Number(a.getHealth()),
              取消前: hp1,
              取消后: Number(b.getHealth()),
              次数: events,
            };
            notes["范围"] =
              "仅铁剑近战；远程、附魔/护甲被动、假玩家及法术均未测。";
          } catch (err) {
            error = String(err);
          } finally {
            if (listener) bus.unregister(listener);
            mobs.forEach((m) => m.discard());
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
