package cn.xinhuo.compat;

import com.hollingsworth.arsnouveau.api.spell.SpellContext;
import com.hollingsworth.arsnouveau.api.spell.SpellResolver;
import com.hollingsworth.arsnouveau.common.entity.EntityProjectileSpell;
import com.hollingsworth.arsnouveau.common.items.SpellBook;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectHarm;
import com.hollingsworth.arsnouveau.common.spell.method.MethodProjectile;
import java.util.Map;
import java.util.WeakHashMap;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.boss.EnderDragonPart;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import net.neoforged.neoforge.common.util.FakePlayer;

/** Ephemeral proof for exactly SpellBook -> Projectile + Harm, never persisted. */
public final class DragonArsAccess {
    private DragonArsAccess() {}
    public record Cast(ServerPlayer player, InteractionHand hand, ItemStack stack, boolean valid) {}
    public record Launch(Cast cast, SpellResolver resolver, boolean valid) {}
    public record Proof(ServerPlayer player, SpellResolver resolver, SpellContext context, java.util.UUID projectile) {}
    public record Hit(Proof proof, EntityProjectileSpell projectile, EnderDragonPart part, boolean valid) {}
    public record Harm(Hit hit, DamageSource source, boolean valid) {}
    private static final ThreadLocal<Cast> CAST = new ThreadLocal<>();
    private static final ThreadLocal<Launch> LAUNCH = new ThreadLocal<>();
    private static final ThreadLocal<Hit> HIT = new ThreadLocal<>();
    private static final ThreadLocal<Harm> HARM = new ThreadLocal<>();
    private static final ThreadLocal<Harm> HURT = new ThreadLocal<>();
    private static final Map<EntityProjectileSpell, Proof> PROOFS = java.util.Collections.synchronizedMap(new WeakHashMap<>());

    private static boolean player(ServerPlayer p, Level level) {
        return p != null && !(p instanceof FakePlayer) && level instanceof ServerLevel sl
            && p.getServer().isSameThread() && p.level() == level && Level.END.equals(level.dimension())
            && sl.getServer().getPlayerList().getPlayer(p.getUUID()) == p
            && p.gameMode.getGameModeForPlayer() == GameType.SURVIVAL && CombatRules.stage(p) >= 7;
    }
    private static boolean simple(SpellResolver r) {
        return r != null && r.castType == MethodProjectile.INSTANCE && r.spell != null
            && r.spell.size() == 2 && r.spell.get(0) == MethodProjectile.INSTANCE && r.spell.get(1) == EffectHarm.INSTANCE;
    }
    public static Cast enterCast(ServerPlayer p, InteractionHand hand, ItemStack stack, LivingEntity caster, Level level) {
        Cast old = CAST.get();
        boolean valid = old == null && player(p, level) && caster == p && hand != null && stack != null
            && p.getItemInHand(hand) == stack && stack.getItem().getClass() == SpellBook.class;
        CAST.set(new Cast(p, hand, stack, valid)); return old;
    }
    public static void exitCast(Cast old) { if (old == null) CAST.remove(); else CAST.set(old); }
    public static Launch enterLaunch(SpellResolver r, ItemStack stack, LivingEntity caster, Level level, SpellContext context) {
        Launch old = LAUNCH.get(); Cast c = CAST.get();
        boolean valid = old == null && c != null && c.valid() && caster == c.player() && stack == c.stack()
            && c.player().getItemInHand(c.hand()) == stack && player(c.player(), level) && simple(r)
            && context != null && r.spellContext == context && context.getCasterTool() != null
            && ItemStack.isSameItemSameComponents(context.getCasterTool(), stack)
            && ArsCombatAccess.attribution(level, caster, context).equals("player");
        LAUNCH.set(new Launch(c, r, valid)); return old;
    }
    public static void exitLaunch(Launch old) { if (old == null) LAUNCH.remove(); else LAUNCH.set(old); }
    public static void mark(Level level, LivingEntity shooter, SpellResolver r, Entity entity) {
        Launch l = LAUNCH.get();
        if (l == null || !l.valid() || l.resolver() != r || l.cast().player() != shooter || !player(l.cast().player(), level)
            || !(entity instanceof EntityProjectileSpell p) || p.getClass() != EntityProjectileSpell.class
            || p.level() != level || p.getOwner() != shooter || p.resolver() != r || !simple(r)) return;
        PROOFS.put(p, new Proof(l.cast().player(), r, r.spellContext, p.getUUID()));
    }
    public static void clear(Entity entity) { if (entity instanceof EntityProjectileSpell p) PROOFS.remove(p); }
    public static Hit enterHit(EntityProjectileSpell projectile, SpellResolver resolver, Level level, HitResult result) {
        Hit old = HIT.get(); Proof p = PROOFS.get(projectile);
        EnderDragonPart part = result instanceof EntityHitResult h && h.getEntity() instanceof EnderDragonPart d ? d : null;
        boolean valid = old == null && p != null && part != null && projectile.getClass() == EntityProjectileSpell.class
            && p.projectile().equals(projectile.getUUID()) && projectile.level() == level && part.level() == level
            && projectile.getOwner() == p.player() && projectile.resolver() == resolver && p.resolver() == resolver
            && resolver.spellContext == p.context() && simple(resolver) && player(p.player(), level)
            && ArsCombatAccess.attribution(level, p.player(), p.context()).equals("player");
        HIT.set(new Hit(p, projectile, part, valid)); return old;
    }
    public static void exitHit(Hit old) { if (old == null) HIT.remove(); else HIT.set(old); }
    public static Harm enterHarm(Level level, LivingEntity caster, SpellContext context, SpellResolver resolver, Entity target, DamageSource source) {
        Harm old = HARM.get(); Hit hit = HIT.get();
        boolean valid = old == null && hit != null && hit.valid() && target == hit.part() && caster == hit.proof().player()
            && context == hit.proof().context() && resolver == hit.proof().resolver() && source != null
            && source.getEntity() == caster && player(hit.proof().player(), level)
            && PROOFS.get(hit.projectile()) == hit.proof() && hit.projectile().getOwner() == caster;
        HARM.set(new Harm(hit, source, valid)); return old;
    }
    public static void exitHarm(Harm old) { if (old == null) HARM.remove(); else HARM.set(old); }
    public static Harm enterHurt(Object effect, Entity target, DamageSource source) {
        Harm old = HURT.get(), h = HARM.get();
        boolean valid = old == null && effect == EffectHarm.INSTANCE && h != null && h.valid()
            && source == h.source() && target == h.hit().part() && source.getEntity() == h.hit().proof().player()
            && PROOFS.get(h.hit().projectile()) == h.hit().proof()
            && h.hit().projectile().getOwner() == h.hit().proof().player();
        HURT.set(valid ? h : new Harm(null, null, false)); return old;
    }
    public static void exitHurt(Harm old) { if (old == null) HURT.remove(); else HURT.set(old); }
    public static boolean personal(EnderDragon dragon, EnderDragonPart part, DamageSource source, ServerPlayer p) {
        Harm h = HURT.get();
        return h != null && h.valid() && h.source() == source && h.hit().part() == part && part.parentMob == dragon
            && h.hit().proof().player() == p && player(p, dragon.level())
            && PROOFS.get(h.hit().projectile()) == h.hit().proof() && h.hit().projectile().getOwner() == p;
    }
}
