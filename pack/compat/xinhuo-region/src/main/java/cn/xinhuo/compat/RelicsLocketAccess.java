package cn.xinhuo.compat;

import it.hurts.sskirillss.relics.init.EffectRegistry;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.player.Player;

/** Only the exact locket grant call is controlled. Never infers ownership of a live effect. */
public final class RelicsLocketAccess {
    private RelicsLocketAccess() {}

    /** null rejects only this attempted grant. No effect removal, mutation, or persistent tags. */
    public static MobEffectInstance grant(Player target, MobEffectInstance proposed) {
        if (!(target instanceof ServerPlayer p) || !ProtectionReservations.real(p)
            || !proposed.getEffect().equals(EffectRegistry.IMMORTALITY)) return proposed;
        if (!CombatRules.isLimitedStage(CombatRules.stage(p))) return proposed;
        int ticks = ProtectionReservations.reserve(p, ProtectionReservations.Source.HOLY_LOCKET, proposed.getDuration());
        if (ticks == 0) return null;
        ProtectionReservations.hint(p, "圣坠已预留本次短保护：至多" + (ticks / 20.0)
            + "秒；帷幕与多件圣坠共用等待，授予被取消也保留等待。");
        return new MobEffectInstance(proposed.getEffect(), ticks, proposed.getAmplifier(),
            proposed.isAmbient(), proposed.isVisible(), proposed.showIcon());
    }
}
