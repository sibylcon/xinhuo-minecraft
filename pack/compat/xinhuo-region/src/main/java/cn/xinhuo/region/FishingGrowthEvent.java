package cn.xinhuo.region;

import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.projectile.Projectile;
import net.neoforged.bus.api.Event;

/** 水中鱼获分支事件；不表示鱼获已拾取入背包。 */
public final class FishingGrowthEvent extends Event {
    private final Player player;
    private final Projectile hook;
    public FishingGrowthEvent(Player player, Projectile hook) { this.player = player; this.hook = hook; }
    public Player getPlayer() { return player; }
    public Projectile getHook() { return hook; }
}
