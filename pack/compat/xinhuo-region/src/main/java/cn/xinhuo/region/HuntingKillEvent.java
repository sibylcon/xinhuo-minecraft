package cn.xinhuo.region;

import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.LivingEntity;
import net.neoforged.bus.api.Event;

/** 原生死亡取消检查后、致死来源的 killedEntity 返回后。 */
public final class HuntingKillEvent extends Event {
    private final LivingEntity target;
    private final DamageSource source;
    public HuntingKillEvent(LivingEntity target, DamageSource source) { this.target = target; this.source = source; }
    public LivingEntity getTarget() { return target; }
    public DamageSource getSource() { return source; }
}
