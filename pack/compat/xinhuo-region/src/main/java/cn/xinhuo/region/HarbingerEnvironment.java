package cn.xinhuo.region;

import com.github.L_Ender.cataclysm.entity.AnimationMonster.BossMonsters.The_Harbinger_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Death_Laser_Beam_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Laser_Beam_Entity;
import dev.shadowsoffire.gateways.event.GateEvent;
import dev.shadowsoffire.gateways.gate.GatewayRegistry;
import net.minecraft.world.entity.Entity;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.EntityJoinLevelEvent;

/** 来源标记属于实体本身，随实体卸载及保存保留，不依赖门仍加载。 */
public final class HarbingerEnvironment {
    private static final String KEY = "xinhuo_harbinger_gateway_environment_v1";
    private HarbingerEnvironment() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(HarbingerEnvironment::waveSpawn);
        NeoForge.EVENT_BUS.addListener(HarbingerEnvironment::entityJoin);
    }
    private static void waveSpawn(GateEvent.WaveEntitySpawned event) {
        Entity mob = event.getWaveEntity();
        if (mob.level().isClientSide || !(mob instanceof The_Harbinger_Entity) || !event.getEntity().isValid()) return;
        var id = GatewayRegistry.INSTANCE.holder(event.getEntity().getGateway()).getId();
        if (id != null && "liandong:boss_harbinger".equals(id.toString())) mob.getPersistentData().putBoolean(KEY, true);
    }
    private static void entityJoin(EntityJoinLevelEvent event) {
        Entity entity = event.getEntity();
        if (event.getLevel().isClientSide()) return;
        Entity owner = null;
        if (entity instanceof Laser_Beam_Entity laser) owner = laser.getOwner();
        else if (entity instanceof Death_Laser_Beam_Entity laser) owner = laser.caster;
        if (protectedEntity(owner)) entity.getPersistentData().putBoolean(KEY, true);
    }
    public static boolean protectedEntity(Entity entity) {
        return entity != null && entity.getPersistentData().getBoolean(KEY);
    }
}
