package cn.xinhuo.region;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.neoforged.bus.api.Event;
public final class InscriptionStudyEvent extends Event {
    private final ServerPlayer player;
    private final AbstractContainerMenu menu;
    private final String spell;
    private final boolean returned;
    public InscriptionStudyEvent(ServerPlayer p, AbstractContainerMenu m, String s, boolean r) { player=p; menu=m; spell=s; returned=r; }
    public ServerPlayer getPlayer() { return player; }
    public AbstractContainerMenu getMenu() { return menu; }
    public String getSpell() { return spell; }
    public boolean isReturned() { return returned; }
}
