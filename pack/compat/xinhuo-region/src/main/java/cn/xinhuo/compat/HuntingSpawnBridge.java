package cn.xinhuo.compat;

import cn.xinhuo.region.RegionRules;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.function.Consumer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.MobSpawnType;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent;
import net.neoforged.neoforge.event.entity.living.MobSpawnEvent;
import net.neoforged.neoforge.event.level.LevelEvent;

/**
 * 猎场与资源世界刷怪事件的纯 Java 前置分流桥：
 * 仅在命中猎场维度与目标条件时才跨入 Rhino 脚本，避免全服区块生成热路径频繁跨 JS 解释器或引发 Worker 线程锁死。
 */
public final class HuntingSpawnBridge {
    private static volatile ResourceLocation huntingDim = ResourceLocation.parse("liandong:hunting");
    private static final ResourceLocation RESOURCE_DIM = ResourceLocation.parse("liandong:resource");
    private static final int RESOURCE_SAFE_RADIUS = 16;
    private static volatile Set<String> sectorRegions = Set.of();
    private static volatile Set<EntityType<?>> placementTypes = Set.of();
    private static volatile Consumer<LevelEvent.PotentialSpawns> potentialHandler;
    private static volatile Consumer<MobSpawnEvent.SpawnPlacementCheck> placementHandler;
    private static volatile Consumer<FinalizeSpawnEvent> finalizeHandler;
    private static boolean registered;

    private HuntingSpawnBridge() {}

    public static void register() {
        if (registered) return;
        registered = true;
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST, HuntingSpawnBridge::onPotentialSpawns);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST, HuntingSpawnBridge::onPlacementCheck);
        NeoForge.EVENT_BUS.addListener(EventPriority.HIGHEST, HuntingSpawnBridge::onFinalizeSpawn);
        NeoForge.EVENT_BUS.addListener(EventPriority.HIGHEST, HuntingSpawnBridge::onPositionCheck);
    }

    public static void install(
        String dimension,
        Collection<String> regionsWithSectors,
        Collection<String> placementEntityIds,
        Consumer<LevelEvent.PotentialSpawns> onPotential,
        Consumer<MobSpawnEvent.SpawnPlacementCheck> onPlacement
    ) {
        huntingDim = ResourceLocation.parse(dimension);
        Set<String> regSet = new HashSet<>();
        if (regionsWithSectors != null) {
            for (String id : regionsWithSectors) if (id != null && !id.isEmpty()) regSet.add(id);
        }
        sectorRegions = Set.copyOf(regSet);

        Set<EntityType<?>> typeSet = new HashSet<>();
        if (placementEntityIds != null) {
            for (String id : placementEntityIds) {
                if (id == null || id.isEmpty()) continue;
                ResourceLocation rl = ResourceLocation.parse(id);
                if (BuiltInRegistries.ENTITY_TYPE.containsKey(rl)) {
                    typeSet.add(BuiltInRegistries.ENTITY_TYPE.get(rl));
                }
            }
        }
        placementTypes = Set.copyOf(typeSet);
        potentialHandler = onPotential;
        placementHandler = onPlacement;
    }

    public static void installFinalize(Consumer<FinalizeSpawnEvent> onFinalize) {
        finalizeHandler = onFinalize;
    }

    private static boolean inResourceCenter(BlockPos pos) {
        return pos != null && Math.abs(pos.getX()) <= RESOURCE_SAFE_RADIUS && Math.abs(pos.getZ()) <= RESOURCE_SAFE_RADIUS;
    }

    private static void onPositionCheck(MobSpawnEvent.PositionCheck event) {
        ServerLevel sl = event.getLevel().getLevel();
        if (sl == null || !RESOURCE_DIM.equals(sl.dimension().location())) return;
        if (inResourceCenter(event.getEntity().blockPosition())) {
            event.setResult(MobSpawnEvent.PositionCheck.Result.FAIL);
        }
    }

    private static void onFinalizeSpawn(FinalizeSpawnEvent event) {
        ServerLevel sl = event.getLevel().getLevel();
        if (sl == null) return;
        ResourceLocation dim = sl.dimension().location();
        if (RESOURCE_DIM.equals(dim)) {
            if (inResourceCenter(event.getEntity().blockPosition())) event.setSpawnCancelled(true);
            return;
        }
        if (!huntingDim.equals(dim)) return;
        // 区块生成在 Worker 线程；那里跨入 Rhino 会与主线程的命令/脚本锁互相等待。
        if (!sl.getServer().isSameThread()) return;
        Consumer<FinalizeSpawnEvent> cb = finalizeHandler;
        if (cb != null) cb.accept(event);
    }

    private static void onPotentialSpawns(LevelEvent.PotentialSpawns event) {
        if (event.getMobCategory() != MobCategory.MONSTER) return;
        Consumer<LevelEvent.PotentialSpawns> cb = potentialHandler;
        if (cb == null || sectorRegions.isEmpty()) return;
        if (!(event.getLevel() instanceof ServerLevel sl)) return;
        if (!huntingDim.equals(sl.dimension().location())) return;
        String regionId = RegionRules.regionIdAt(sl, event.getPos());
        if (regionId == null || !sectorRegions.contains(regionId)) return;
        if (!sl.getServer().isSameThread()) return;
        cb.accept(event);
    }

    private static void onPlacementCheck(MobSpawnEvent.SpawnPlacementCheck event) {
        if (event.getResult() != MobSpawnEvent.SpawnPlacementCheck.Result.DEFAULT) return;
        if (event.getSpawnType() != MobSpawnType.NATURAL) return;
        Consumer<MobSpawnEvent.SpawnPlacementCheck> cb = placementHandler;
        if (cb == null || !placementTypes.contains(event.getEntityType())) return;
        ServerLevel sl = event.getLevel().getLevel();
        if (sl == null || !huntingDim.equals(sl.dimension().location())) return;
        if (!"hunting_6".equals(RegionRules.regionIdAt(sl, event.getPos()))) return;
        if (!sl.getServer().isSameThread()) return;
        cb.accept(event);
    }
}
