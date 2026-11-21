package cn.xinhuo.compat;

import io.redspace.ironsspellbooks.registries.MobEffectRegistry;
import it.hurts.sskirillss.relics.init.EffectRegistry;
import java.lang.ref.WeakReference;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.effect.MobEffectInstance;
import net.neoforged.neoforge.common.util.FakePlayer;

/** Reservations for two exact future grant sites, NEVER provenance of a live effect. */
public final class ProtectionReservations {
    public enum Source {
        IRON_SHROUD("iron_shroud_onCast", "深渊帷幕"), HOLY_LOCKET("holy_locket_onLivingDeath", "圣坠升天");
        final String id;
        final String title;
        Source(String id, String title) { this.id = id; this.title = title; }
    }

    // Values hold no strong server/player references. UUID rows live for this server lifecycle.
    private static final Map<MinecraftServer, Map<UUID, Window>> WINDOWS = new WeakHashMap<>();

    static final class Window {
        long next;
        long reservedEnd;
        long hint;
        Source source;
        WeakReference<ServerPlayer> session = new WeakReference<>(null);
        Window(long now, int gap) { next = after(now, 0, gap); }
        boolean ready(long now) { return now >= next; }
        void defer(long now, int remaining, int gap) {
            next = Math.max(next, after(now, Math.max(0, remaining), gap));
        }
        void reserve(long now, int duration, int gap, Source origin) {
            reservedEnd = after(now, duration, 0);
            next = Math.max(next, after(now, duration, gap));
            source = origin;
        }
    }

    public record View(boolean initialized, boolean existingEffect, long waitTicks, String lastReservationSource) {}
    private ProtectionReservations() {}

    static long after(long now, int duration, int gap) {
        try { return Math.addExact(now, (long) duration + gap); }
        catch (ArithmeticException overflow) { return Long.MAX_VALUE; }
    }
    static int duration(int proposed, int cap) { return proposed > 0 ? Math.min(proposed, cap) : 0; }
    static long remaining(long end, long now) {
        if (now >= end) return 0;
        try { return Math.subtractExact(end, now); }
        catch (ArithmeticException overflow) { return Long.MAX_VALUE; }
    }
    public static boolean real(ServerPlayer p) { return !(p instanceof FakePlayer); }
    private static long now(ServerPlayer p) { return p.server.overworld().getGameTime(); }
    private static int gap() { return CombatRules.PROTECTION.gapSeconds() * 20; }

    private static Window find(ServerPlayer p) {
        Map<UUID, Window> rows = WINDOWS.get(p.server);
        return rows == null ? null : rows.get(p.getUUID());
    }
    private static Window touch(ServerPlayer p) {
        long now = now(p);
        Window row = WINDOWS.computeIfAbsent(p.server, ignored -> new HashMap<>())
            .computeIfAbsent(p.getUUID(), ignored -> new Window(now, gap()));
        // Effects can pause offline. Never spend a previous entity's offline-expired wait.
        if (row.session.get() != p) {
            row.defer(now, 0, gap());
            row.session = new WeakReference<>(p);
        }
        return row;
    }

    public static boolean hasExistingEffect(ServerPlayer p) {
        return p.hasEffect(MobEffectRegistry.ABYSSAL_SHROUD) || p.hasEffect(EffectRegistry.IMMORTALITY);
    }
    private static boolean observe(ServerPlayer p, Window row, long now) {
        MobEffectInstance iron = p.getEffect(MobEffectRegistry.ABYSSAL_SHROUD);
        MobEffectInstance locket = p.getEffect(EffectRegistry.IMMORTALITY);
        // Infinite/hidden effects are not inferred or edited. Presence always rejects a new grant.
        if (iron != null) row.defer(now, iron.getDuration(), gap());
        if (locket != null) row.defer(now, locket.getDuration(), gap());
        return iron != null || locket != null;
    }

    /** Preflight can initialize/defer waiting, but cannot reserve or create an effect. */
    public static boolean mayGrant(ServerPlayer p, Source origin) {
        if (!real(p) || !p.server.isSameThread()) return false;
        Window row = touch(p);
        long now = now(p);
        boolean existing = observe(p, row, now);
        if (CombatRules.stage(p) < CombatRules.PROTECTION.requiredStage()) {
            hint(p, origin.title + "需文明第" + (CombatRules.PROTECTION.requiredStage() + 1) + "阶；装备、研究与经验保留。");
            return false;
        }
        if (existing) {
            hint(p, "已有帷幕或同类不灭保护保持原状；两处受控来源本次均不新增、不续时。");
            return false;
        }
        if (!row.ready(now)) {
            hint(p, "§7[低语] 帷篷与圣坠同守一炉，还需约" + (remaining(row.next, now) / 20.0) + "秒；换装、重登都等风过。");
            return false;
        }
        return true;
    }

    /** Called BEFORE cooldown sync / addEffect callbacks. Failure/cancellation never refunds it. */
    public static int reserve(ServerPlayer p, Source origin, int proposed) {
        int cap = origin == Source.IRON_SHROUD ? CombatRules.PROTECTION.secondsMax() : CombatRules.HOLY_LOCKET.secondsMax();
        int ticks = duration(proposed, cap * 20);
        if (ticks == 0 || !mayGrant(p, origin)) return 0;
        Window row = find(p);
        row.reserve(now(p), ticks, gap(), origin);
        return ticks;
    }

    /** Read-only: a menu/cooldown computation does not initialize or change waiting. */
    public static View view(ServerPlayer p) {
        Window row = find(p);
        return new View(row != null && row.session.get() == p, hasExistingEffect(p),
            row == null ? 0 : remaining(row.next, now(p)), row == null || row.source == null ? "none" : row.source.id);
    }

    public static void hint(ServerPlayer p, String message) {
        Window row = find(p);
        long now = now(p);
        if (row != null) {
            if (now < row.hint) return;
            row.hint = after(now, 100, 0);
        }
        p.displayClientMessage(Component.literal(PlayerText.prefix(message)), true);
    }
}
