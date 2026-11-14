package cn.xinhuo.compat;

import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.damagesource.DamageTypes;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.projectile.AbstractArrow;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.neoforged.neoforge.common.util.FakePlayer;

/** 只在真人服务器物品使用/松弓数据包作用域内为原版箭建立本人来源。 */
public final class DragonArrowAccess {
    private static final String KEY = "xh_stage9_personal_arrow_v1";
    private static final ThreadLocal<Frame> CURRENT = new ThreadLocal<>();
    public record Frame(Frame previous, ServerPlayer player, InteractionHand hand, ItemStack weapon, boolean bow) {}
    private DragonArrowAccess() {}
    public static Frame enter(ServerPlayer player, InteractionHand hand, boolean bow) {
        Frame prior = CURRENT.get();
        if (player == null || player instanceof FakePlayer || !player.getServer().isSameThread() || hand == null) {
            CURRENT.remove(); return prior;
        }
        ItemStack weapon = player.getItemInHand(hand);
        if (!weapon.is(bow ? Items.BOW : Items.CROSSBOW) || (bow && (!player.isUsingItem() || player.getUseItem() != weapon))) {
            CURRENT.remove(); return prior;
        }
        CURRENT.set(new Frame(prior, player, hand, weapon, bow));
        return prior;
    }
    public static void exit(Frame prior) { if (prior == null) CURRENT.remove(); else CURRENT.set(prior); }
    public static void mark(ServerLevel level, LivingEntity shooter, InteractionHand hand, ItemStack weapon, Entity entity, Object weaponItem) {
        Frame f = CURRENT.get();
        if (f == null || shooter != f.player() || hand != f.hand() || weapon != f.weapon() || weapon.getItem() != weaponItem
                || f.player().getItemInHand(hand) != weapon || level != f.player().level() || !Level.END.equals(level.dimension())
                || f.player().gameMode.getGameModeForPlayer() != GameType.SURVIVAL || CombatRules.stage(f.player()) < 7
                || !(entity instanceof AbstractArrow arrow) || arrow.getOwner() != f.player()
                || (arrow.getType() != EntityType.ARROW && arrow.getType() != EntityType.SPECTRAL_ARROW)) return;
        CompoundTag data = arrow.getPersistentData();
        if (data.contains(KEY)) return;
        CompoundTag tag = new CompoundTag(); tag.putInt("version", 1); tag.putUUID("shooter", f.player().getUUID());
        tag.putUUID("arrow", arrow.getUUID()); tag.putString("weapon", f.bow() ? "bow" : "crossbow"); data.put(KEY, tag);
    }
    public static void clear(Entity entity) { entity.getPersistentData().remove(KEY); }
    public static boolean personalArrow(DamageSource source, ServerPlayer player) {
        if (!source.is(DamageTypes.ARROW) || !(source.getDirectEntity() instanceof AbstractArrow arrow)
                || (arrow.getType() != EntityType.ARROW && arrow.getType() != EntityType.SPECTRAL_ARROW)
                || arrow.getOwner() != player || !arrow.getPersistentData().contains(KEY, 10)) return false;
        CompoundTag tag = arrow.getPersistentData().getCompound(KEY);
        return tag.getInt("version") == 1 && tag.hasUUID("shooter") && tag.hasUUID("arrow")
                && player.getUUID().equals(tag.getUUID("shooter")) && arrow.getUUID().equals(tag.getUUID("arrow"))
                && ("bow".equals(tag.getString("weapon")) || "crossbow".equals(tag.getString("weapon")));
    }
}
