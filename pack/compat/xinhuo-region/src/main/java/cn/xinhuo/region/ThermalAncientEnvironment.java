package cn.xinhuo.region;

import com.github.L_Ender.cataclysm.entity.InternalAnimationMonster.IABossMonsters.Ancient_Remnant.Ancient_Remnant_Entity;
import com.github.L_Ender.cataclysm.entity.InternalAnimationMonster.IABossMonsters.NewNetherite_Monstrosity.Netherite_Monstrosity_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Lava_Bomb_Entity;
import dev.shadowsoffire.gateways.event.GateEvent;
import dev.shadowsoffire.gateways.gate.GatewayRegistry;
import net.minecraft.world.entity.Entity;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.EntityJoinLevelEvent;

public final class ThermalAncientEnvironment {
    private static final String KEY = "xinhuo_thermal_ancient_gateway_environment_v1";
    private ThermalAncientEnvironment() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(ThermalAncientEnvironment::waveSpawn);
        NeoForge.EVENT_BUS.addListener(ThermalAncientEnvironment::join);
    }
    private static void waveSpawn(GateEvent.WaveEntitySpawned event) {
        Entity mob = event.getWaveEntity();
        if (mob.level().isClientSide || !event.getEntity().isValid()) return;
        var id = GatewayRegistry.INSTANCE.holder(event.getEntity().getGateway()).getId();
        if (id == null) return;
        String gate = id.toString();
        if (("liandong:boss_monstrosity".equals(gate) && mob instanceof Netherite_Monstrosity_Entity)
                || ("liandong:boss_remnant".equals(gate) && mob instanceof Ancient_Remnant_Entity)) {
            mob.getPersistentData().putBoolean(KEY, true);
        }
    }
    private static void join(EntityJoinLevelEvent event) {
        if (!event.getLevel().isClientSide() && event.getEntity() instanceof Lava_Bomb_Entity bomb
                && protectedEntity(bomb.getOwner())) bomb.getPersistentData().putBoolean(KEY, true);
    }
    public static boolean protectedEntity(Entity entity) {
        return entity != null && entity.getPersistentData().getBoolean(KEY);
    }
}
