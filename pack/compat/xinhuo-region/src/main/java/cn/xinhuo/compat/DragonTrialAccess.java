package cn.xinhuo.compat;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import dev.latvian.mods.kubejs.core.MinecraftServerKJS;
import java.util.IdentityHashMap;
import java.util.Map;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.damagesource.DamageTypes;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.entity.boss.EnderDragonPart;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.dimension.end.EndDragonFight;
import net.neoforged.neoforge.common.util.FakePlayer;

/** 八阶龙挑战：只记录原生战斗新龙及可证明本人攻击的实际生命净减少。 */
public final class DragonTrialAccess {
    private static final String ORIGIN = "xh_stage9_dragon_origin", DAMAGE = "xh_stage9_dragon_damage_v1";
    private static final String LEDGER = "xh_stage9_dragon_trial_v1", RULE = "xh_stage9:trial_dragon_melee_v1";
    private static final ThreadLocal<Map<EnderDragon, Boolean>> ACTIVE = ThreadLocal.withInitial(IdentityHashMap::new);
    private DragonTrialAccess() {}

    private static boolean source(EnderDragon dragon) {
        if (!(dragon.level() instanceof ServerLevel level) || !Level.END.equals(level.dimension())) return false;
        CompoundTag data = dragon.getPersistentData();
        if (!data.contains(ORIGIN, 10)) return false;
        CompoundTag origin = data.getCompound(ORIGIN);
        return origin.getInt("version") == 1 && "end_fight_created".equals(origin.getString("kind"))
            && origin.hasUUID("entity") && dragon.getUUID().equals(origin.getUUID("entity"));
    }
    public static boolean hasOrigin(EnderDragon dragon) {
        return source(dragon);
    }
    private static void invalidate(EnderDragon dragon) {
        CompoundTag data = dragon.getPersistentData(), record = data.getCompound(DAMAGE);
        record.putBoolean("ambiguous", true); data.put(DAMAGE, record);
    }
    public static boolean hit(EnderDragon dragon, EnderDragonPart part, DamageSource source, float amount, Operation<Boolean> original) {
        if (!source(dragon)) return original.call(dragon, source, amount);
        Map<EnderDragon, Boolean> active = ACTIVE.get();
        if (active.containsKey(dragon)) { invalidate(dragon); return original.call(dragon, source, amount); }
        active.put(dragon, Boolean.TRUE);
        float before = dragon.getHealth(), max = dragon.getMaxHealth();
        boolean ok = false;
        try {
            boolean result = original.call(dragon, source, amount);
            float after = dragon.getHealth();
            if (!Float.isFinite(before) || !Float.isFinite(after) || !Float.isFinite(max) || !Float.isFinite(amount)
                    || before <= 0 || max <= 0 || amount <= 0) { invalidate(dragon); ok = true; return result; }
            // 已取消、吸收和同时回血不按输入值记账；最多计入伤前生命。
            double actual = Math.max(0, Math.min(before, before - after));
            if (result && actual > 0) {
                CompoundTag data = dragon.getPersistentData(), record = data.getCompound(DAMAGE);
                record.putDouble("total", record.getDouble("total") + actual);
                record.putDouble("max_health", Math.max(record.getDouble("max_health"), max));
                if (source.getEntity() instanceof ServerPlayer p && !(p instanceof FakePlayer)
                        && ((source.getDirectEntity() == p && source.is(DamageTypes.PLAYER_ATTACK)) || DragonArrowAccess.personalArrow(source, p) || DragonArsAccess.personal(dragon, part, source, p)) && p.gameMode.getGameModeForPlayer() == GameType.SURVIVAL
                        && p.level() == dragon.level() && CombatRules.stage(p) >= 7) {
                    CompoundTag players = record.getCompound("players"); String id = p.getUUID().toString();
                    players.putDouble(id, players.getDouble(id) + actual); record.put("players", players);
                }
                data.put(DAMAGE, record);
            }
            ok = true; return result;
        } finally {
            if (!ok) invalidate(dragon);
            active.remove(dragon); if (active.isEmpty()) ACTIVE.remove();
        }
    }
    /** 只由龙 tickDeath 正常终点调用；命令 kill() 不经过该调用点。 */
    public static void finish(EnderDragon dragon) {
        if (!source(dragon) || dragon.isRemoved() || !(dragon.level() instanceof ServerLevel level)) return;
        EndDragonFight fight = level.getDragonFight();
        if (fight == null) return;
        EndDragonFight.Data state = fight.saveData();
        if (!state.dragonKilled() || state.dragonUUID().isEmpty() || !dragon.getUUID().equals(state.dragonUUID().get())) return;
        CompoundTag record = dragon.getPersistentData().getCompound(DAMAGE);
        double max = record.getDouble("max_health"), total = record.getDouble("total");
        if (record.getBoolean("ambiguous") || !Double.isFinite(max) || !Double.isFinite(total) || max <= 0 || total <= 0) return;
        CompoundTag players = record.getCompound("players");
        CompoundTag persistent = ((MinecraftServerKJS) level.getServer()).kjs$getPersistentData();
        CompoundTag ledger = persistent.getCompound(LEDGER);
        for (String id : players.getAllKeys()) {
            double contribution = players.getDouble(id);
            if (!Double.isFinite(contribution) || contribution < max * 0.20 || contribution > total + 0.001) continue;
            try { java.util.UUID.fromString(id); } catch (IllegalArgumentException invalid) { continue; }
            CompoundTag receipt = ledger.getCompound(id);
            if (receipt.getInt("version") == 1 && RULE.equals(receipt.getString("rule"))) continue;
            receipt.putInt("version", 1); receipt.putString("rule", RULE); receipt.putString("player", id);
            receipt.putUUID("dragon", dragon.getUUID()); receipt.putDouble("damage", contribution); receipt.putDouble("max_health", max);
            ledger.put(id, receipt);
        }
        persistent.put(LEDGER, ledger);
    }
}
