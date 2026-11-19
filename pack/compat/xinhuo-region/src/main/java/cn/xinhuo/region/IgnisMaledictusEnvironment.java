package cn.xinhuo.region;

import com.github.L_Ender.cataclysm.entity.AnimationMonster.BossMonsters.Ignis_Entity;
import com.github.L_Ender.cataclysm.entity.InternalAnimationMonster.IABossMonsters.Maledictus.Maledictus_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Ignis_Fireball_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Ignis_Abyss_Fireball_Entity;
import dev.shadowsoffire.gateways.event.GateEvent;
import dev.shadowsoffire.gateways.gate.GatewayRegistry;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.projectile.Projectile;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.EntityJoinLevelEvent;

public final class IgnisMaledictusEnvironment {
    private static final String KEY = "xinhuo_ignis_maledictus_gateway_environment_v1";
    private IgnisMaledictusEnvironment() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(IgnisMaledictusEnvironment::waveSpawn);
        NeoForge.EVENT_BUS.addListener(IgnisMaledictusEnvironment::join);
    }
    private static void waveSpawn(GateEvent.WaveEntitySpawned event) {
        Entity mob = event.getWaveEntity();
        if (mob.level().isClientSide || !event.getEntity().isValid()) return;
        var id = GatewayRegistry.INSTANCE.holder(event.getEntity().getGateway()).getId();
        if (id == null) return;
        String gate = id.toString();
        if (("liandong:boss_ignis".equals(gate) && mob instanceof Ignis_Entity)
                || ("liandong:boss_maledictus".equals(gate) && mob instanceof Maledictus_Entity))
            mob.getPersistentData().putBoolean(KEY, true);
    }
    private static void join(EntityJoinLevelEvent event) {
        Entity e = event.getEntity();
        if (!event.getLevel().isClientSide() && (e instanceof Ignis_Fireball_Entity || e instanceof Ignis_Abyss_Fireball_Entity)
                && protectedEntity(((Projectile)e).getOwner())) e.getPersistentData().putBoolean(KEY, true);
    }
    public static boolean protectedEntity(Entity e) { return e != null && e.getPersistentData().getBoolean(KEY); }
}
