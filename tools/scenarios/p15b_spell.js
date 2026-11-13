// PHASES: run
// 铁魔法卷轴通过玩家服务端右键；仅证明该卷轴路径，不推及其他施法入口。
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
            listeners = [];
          var bus = Java.loadClass(
            "net.neoforged.neoforge.common.NeoForge",
          ).EVENT_BUS;
          try {
            var Hand = Java.loadClass("net.minecraft.world.InteractionHand"),
              Registry = Java.loadClass(
                "io.redspace.ironsspellbooks.api.registry.SpellRegistry",
              );
            var Container = Java.loadClass(
                "io.redspace.ironsspellbooks.api.spells.ISpellContainer",
              ),
              Magic = Java.loadClass(
                "io.redspace.ironsspellbooks.api.magic.MagicData",
              );
            var Pre = Java.loadClass(
                "io.redspace.ironsspellbooks.api.events.SpellPreCastEvent",
              ),
              Cast = Java.loadClass(
                "io.redspace.ironsspellbooks.api.events.SpellOnCastEvent",
              );
            var Priority = Java.loadClass(
                "net.neoforged.bus.api.EventPriority",
              ),
              Consumer = Java.loadClass("java.util.function.Consumer");
            var p = LDTest.player(server, "LDP15bSpell"),
              spell = Registry.getSpell("irons_spellbooks:heal"),
              data = Magic.getPlayerMagicData(p);
            data.setMana(100);
            p.setHealth(1);
            var scroll = Item.of("irons_spellbooks:scroll");
            Container.createScrollContainer(spell, 1, scroll);
            p.setItemInHand(Hand.MAIN_HAND, scroll);
            var beforeMana = Number(data.getMana()),
              beforeCount = Number(scroll.getCount()),
              pre = 0,
              cast = 0;
            var cancel = new Consumer({
              accept: function (ev) {
                if (ev.getEntity() === p) {
                  pre++;
                  ev.setCanceled(true);
                }
              },
            });
            var observe = new Consumer({
              accept: function (ev) {
                if (ev.getEntity() === p) cast++;
              },
            });
            bus.addListener(Priority.HIGHEST, Pre, cancel);
            listeners.push(cancel);
            bus.addListener(Priority.LOWEST, Cast, observe);
            listeners.push(observe);
            var result = String(
              p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND),
            );
            checks["卷轴真实右键到达前置事件"] = pre === 1;
            checks["取消后不进入施法事件"] =
              pre === 1 && cast === 0 && !data.isCasting();
            checks["取消后生命法力卷轴未变化"] =
              Number(p.getHealth()) === 1 &&
              Number(data.getMana()) === beforeMana &&
              Number(scroll.getCount()) === beforeCount;
            notes["观测"] = {
              result: result,
              pre: pre,
              cast: cast,
              mana: [beforeMana, Number(data.getMana())],
              health: Number(p.getHealth()),
              count: [beforeCount, Number(scroll.getCount())],
            };
            bus.unregister(cancel);
            listeners = listeners.filter((c) => c !== cancel);
            try {
              var baseline = String(
                p.gameMode.useItem(
                  p,
                  world,
                  p.getMainHandItem(),
                  Hand.MAIN_HAND,
                ),
              );
              checks["不取消时卷轴进入施法"] = cast > 0 || data.isCasting();
              notes["不取消对照"] = {
                result: baseline,
                cast: cast,
                casting: data.isCasting(),
              };
            } catch (err) {
              checks["不取消时卷轴进入施法"] = false;
              notes["不取消对照异常"] = String(err);
            }
            notes["限制"] =
              "卷轴 heal 服务器右键；其他法术、法杖、法书、低层直接调用、新生魔艺未在此验证。";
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
