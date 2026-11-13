// PHASES: setup,wait:3,run
// P15 只读能力探测。只改隔离场景世界，不改生产配置。
var LDP15 = { spawns: [], seen: [], probing: false };
NativeEvents.onEvent(
  Java.loadClass(
    "net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent",
  ),
  (event) => {
    var mob = event.getEntity();
    if (!LDP15.probing) return;
    LDP15.seen.push({
      x: Number(event.getX()),
      z: Number(event.getZ()),
      mobx: Number(mob.getX()),
      mobz: Number(mob.getZ()),
    });
    if (
      !LDP15.pos ||
      Math.abs(Number(event.getX()) - LDP15.pos.x - 0.5) > 1 ||
      Math.abs(Number(event.getZ()) - LDP15.pos.z - 0.5) > 1
    )
      return;
    var player = event
      .getLevel()
      .getNearestPlayer(event.getX(), event.getY(), event.getZ(), -1, false);
    if (!player) return;
    var GenContext = Java.loadClass(
      "dev.shadowsoffire.apotheosis.tiers.GenContext",
    );
    LDP15.spawns.push({
      player: String(player.getGameProfile().getName()),
      tier: String(
        GenContext.forPlayerAtPos(
          event.getLevel().getRandom(),
          player,
          mob.blockPosition(),
        ).tier(),
      ),
    });
  },
);
ServerEvents.commandRegistry((event) =>
  event.register(
    event.commands.literal("ld-scenario").then(
      event.commands
        .argument(
          "phase",
          Java.loadClass(
            "com.mojang.brigadier.arguments.StringArgumentType",
          ).word(),
        )
        .requires((source) => source.hasPermission(2))
        .executes((context) => {
          var server = context.source.server,
            world = server.overworld();
          var checks = {},
            notes = {},
            errors = [],
            players = [],
            mobs = [];
          var phase = String(
            Java.loadClass(
              "com.mojang.brigadier.arguments.StringArgumentType",
            ).getString(context, "phase"),
          );
          var spawn = world.getSharedSpawnPos(),
            x = (spawn.x >> 4) * 16 + 4,
            z = (spawn.z >> 4) * 16 + 4,
            y = 220;
          if (phase === "setup") {
            world.setChunkForced(x >> 4, z >> 4, true);
            world.getBlock(x, y - 1, z).set("minecraft:stone");
            LDP15.pos = { x: x, z: z };
            JsonIO.write("kubejs/exported/scenario.json", {
              checks: { 区块准备: true },
              notes: {},
              error: "",
            });
            return 1;
          }
          function probe(name, action) {
            try {
              action();
            } catch (error) {
              checks[name] = false;
              errors.push(name + " " + String(error));
            }
          }
          try {
            probe("双玩家神化选档", () => {
              var Tier = Java.loadClass(
                "dev.shadowsoffire.apotheosis.tiers.WorldTier",
              );
              var Attachments = Java.loadClass(
                "dev.shadowsoffire.apotheosis.Apoth$Attachments",
              );
              var GenContext = Java.loadClass(
                "dev.shadowsoffire.apotheosis.tiers.GenContext",
              );
              var Pos = Java.loadClass("net.minecraft.core.BlockPos");
              var Type = Java.loadClass(
                "net.minecraft.world.entity.EntityType",
              );
              var Spawn = Java.loadClass(
                "net.minecraft.world.entity.MobSpawnType",
              );
              var low = LDTest.player(server, "LDP15Low"),
                high = LDTest.player(server, "LDP15High");
              players.push(low, high);
              low.setPos(x + 1, y, z);
              high.setPos(x + 8, y, z);
              low.setData(Attachments.WORLD_TIER, Tier.HAVEN);
              high.setData(Attachments.WORLD_TIER, Tier.PINNACLE);
              world.addNewPlayer(low);
              world.addNewPlayer(high);
              checks["两个原生玩家同时在同世界"] =
                world.players.contains(low) && world.players.contains(high);
              checks["低高玩家档位各自保存"] =
                String(Tier.getTier(low)) === "HAVEN" &&
                String(Tier.getTier(high)) === "PINNACLE";
              var pos = new Pos(x, y, z);
              LDP15.probing = true;
              var first = Type.ZOMBIE.spawn(world, pos, Spawn.NATURAL);
              if (first) mobs.push(first);
              low.setPos(x + 8, y, z);
              high.setPos(x + 1, y, z);
              var second = Type.ZOMBIE.spawn(world, pos, Spawn.NATURAL);
              if (second) mobs.push(second);
              LDP15.probing = false;
              notes["原生生成返回"] = { first: !!first, second: !!second };
              notes["监听事件坐标"] = LDP15.seen;
              notes["原生生成事件"] = LDP15.spawns;
              checks["原生生成事件随最近玩家选档"] =
                LDP15.spawns.length === 2 &&
                LDP15.spawns[0].tier === "HAVEN" &&
                LDP15.spawns[1].tier === "PINNACLE";
              // 探测服务器写档 API。准备状态不作为玩家操作证据。
              Tier.setTier(low, Tier.ASCENT);
              checks["服务器写档API生效"] =
                String(Tier.getTier(low)) === "ASCENT" &&
                String(GenContext.forPlayer(low).tier()) === "ASCENT";
            });
            probe("运行时机器接口", () => {
              var Config = Java.loadClass(
                "dev.shadowsoffire.apotheosis.AdventureConfig",
              );
              notes["当前神化允许手动换档"] =
                Config.enableManualWorldTierChanges;
              notes["说明"] =
                "双玩家是LDTest原生ServerPlayer，生成走EntityType.spawn；未测真人联网、掉落分布、机器停产、护甲封印与新维度性能。";
              checks["运行时读取神化开关"] =
                typeof Config.enableManualWorldTierChanges === "boolean";
            });
          } finally {
            mobs.forEach((mob) => mob.discard());
            players.forEach((player) =>
              world.removePlayerImmediately(
                player,
                Java.loadClass(
                  "net.minecraft.world.entity.Entity$RemovalReason",
                ).DISCARDED,
              ),
            );
            LDTest.cleanup(server);
          }
          JsonIO.write("kubejs/exported/scenario.json", {
            checks: checks,
            notes: notes,
            error: errors.join("\n"),
          });
          return 1;
        }),
    ),
  ),
);
