package cn.xinhuo.compat;

import java.util.*;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.ItemStack;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.ServerChatEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerContainerEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;
import net.neoforged.neoforge.event.tick.PlayerTickEvent;

/** Two explicitly confirmed whole hotbar stacks; no escrow or persistent sessions. */
public final class OnlineMaterialBarter {
    private static final String PREFIX="!易物";
    private static final long TTL=90_000_000_000L, REQUEST_INTERVAL=5_000_000_000L;
    private static final int MAX_PARTICIPANTS=256, MAX_RATES=512;
    private static final Set<ResourceLocation> ALLOWED=Set.of(
        ResourceLocation.parse("minecraft:wheat"),ResourceLocation.parse("minecraft:carrot"),
        ResourceLocation.parse("minecraft:leather"),ResourceLocation.parse("minecraft:iron_ingot"),
        ResourceLocation.parse("minecraft:copper_ingot"),ResourceLocation.parse("create:brass_ingot"),
        ResourceLocation.parse("ars_nouveau:source_gem"));
    private record Offer(int slot,ItemStack stack,int count,ResourceLocation id) {}
    private static final class Session {
        final ServerPlayer a,b; final long created; final Offer offered;
        Offer counter; boolean accepted,confirmedA,confirmedB,closed;
        Session(ServerPlayer a,ServerPlayer b,Offer offered,long created) {this.a=a;this.b=b;this.offered=offered;this.created=created;}
    }
    private static final Map<UUID,Session> ACTIVE=new HashMap<>();
    private static final Map<UUID,Long> REQUESTS=new HashMap<>();
    private static boolean busy;
    private OnlineMaterialBarter() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,OnlineMaterialBarter::chat);
        NeoForge.EVENT_BUS.addListener(OnlineMaterialBarter::tick);
        NeoForge.EVENT_BUS.addListener(OnlineMaterialBarter::logout);
        NeoForge.EVENT_BUS.addListener(OnlineMaterialBarter::menuOpened);
        NeoForge.EVENT_BUS.addListener(OnlineMaterialBarter::stopped);
    }
    private static void say(ServerPlayer p,String text) { p.displayClientMessage(Component.literal(text),false); }
    private static boolean present(ServerPlayer p) {
        return !(p instanceof FakePlayer) && p.isAlive() && !p.isSpectator() && !p.isCreative() &&
          p.getServer()!=null && p.getServer().isSameThread() && p.getServer().getPlayerList().getPlayer(p.getUUID())==p &&
          p.containerMenu==p.inventoryMenu && p.getInventory().items.size()==36;
    }
    private static boolean online(ServerPlayer p) {
        return !(p instanceof FakePlayer) && p.getServer()!=null && p.getServer().isSameThread() &&
          p.getServer().getPlayerList().getPlayer(p.getUUID())==p;
    }
    private static boolean together(ServerPlayer a,ServerPlayer b) {
        return a!=b && present(a) && present(b) && a.serverLevel()==b.serverLevel() && a.distanceToSqr(b)<=36.0;
    }
    private static Offer offer(ServerPlayer p) {
        Inventory inv=p.getInventory(); int slot=inv.selected;
        if(slot<0 || slot>=9 || inv.items.size()!=36) return null;
        ItemStack s=inv.items.get(slot); if(s.isEmpty() || !s.isComponentsPatchEmpty() || s.getCount()<1 || s.getCount()>64 || s.getMaxStackSize()!=64) return null;
        ResourceLocation id=BuiltInRegistries.ITEM.getKey(s.getItem());
        return ALLOWED.contains(id)?new Offer(slot,s,s.getCount(),id):null;
    }
    private static boolean intact(ServerPlayer p,Offer o) {
        if(o==null || p.getInventory().selected!=o.slot() || p.getInventory().items.size()!=36 || p.getInventory().items.get(o.slot())!=o.stack()) return false;
        ItemStack s=o.stack(); return !s.isEmpty() && s.isComponentsPatchEmpty() && s.getCount()==o.count() && s.getMaxStackSize()==64 &&
          o.id().equals(BuiltInRegistries.ITEM.getKey(s.getItem())) && ALLOWED.contains(o.id());
    }
    private static boolean uniqueStacks(Session s) {
        Set<ItemStack> seen=Collections.newSetFromMap(new IdentityHashMap<>());
        for(ItemStack x:s.a.getInventory().items) if(!x.isEmpty() && !seen.add(x)) return false;
        for(ItemStack x:s.b.getInventory().items) if(!x.isEmpty() && !seen.add(x)) return false;
        // Inspect references only: never change armor or offhand; reject an offered object aliased there.
        for(ItemStack x:s.a.getInventory().armor) if(x==s.offered.stack() || x==s.counter.stack()) return false;
        for(ItemStack x:s.b.getInventory().armor) if(x==s.offered.stack() || x==s.counter.stack()) return false;
        for(ItemStack x:s.a.getInventory().offhand) if(x==s.offered.stack() || x==s.counter.stack()) return false;
        for(ItemStack x:s.b.getInventory().offhand) if(x==s.offered.stack() || x==s.counter.stack()) return false;
        return true;
    }
    private static String who(ServerPlayer p) { return p.getGameProfile().getName()+" ("+p.getUUID()+")"; }
    private static String describe(Offer o) {
        String name=switch(o.id().toString()) {
            case "minecraft:wheat" -> "小麦";
            case "minecraft:carrot" -> "胡萝卜";
            case "minecraft:leather" -> "皮革";
            case "minecraft:iron_ingot" -> "铁锭";
            case "minecraft:copper_ingot" -> "铜锭";
            case "create:brass_ingot" -> "黄铜锭";
            case "ars_nouveau:source_gem" -> "魔源宝石";
            default -> "未知物品";
        };
        return name+"（"+o.id()+"） × "+o.count();
    }
    private static void remove(Session s) {
        s.closed=true; ACTIVE.remove(s.a.getUUID(),s); ACTIVE.remove(s.b.getUUID(),s);
    }
    private static void cancel(Session s,String reason) {
        if(s==null || s.closed) return; remove(s);
        if(online(s.a)) say(s.a,"易物已取消："+reason);
        if(online(s.b)) say(s.b,"易物已取消："+reason);
    }
    private static boolean valid(Session s) {
        return s!=null && !s.closed && ACTIVE.get(s.a.getUUID())==s && ACTIVE.get(s.b.getUUID())==s &&
          System.nanoTime()-s.created<TTL && together(s.a,s.b) && intact(s.a,s.offered) && (!s.accepted || intact(s.b,s.counter));
    }
    private static void tick(PlayerTickEvent.Post e) {
        if(!(e.getEntity() instanceof ServerPlayer p) || !p.getServer().isSameThread()) return;
        Session s=ACTIVE.get(p.getUUID()); if(s!=null && !valid(s)) cancel(s,"距离、在线状态、菜单、报价或时限变化");
    }
    private static void logout(PlayerEvent.PlayerLoggedOutEvent e) {
        if(e.getEntity() instanceof ServerPlayer p) { Session s=ACTIVE.get(p.getUUID()); if(s!=null) cancel(s,"一方离线"); REQUESTS.remove(p.getUUID()); }
    }
    private static void menuOpened(PlayerContainerEvent.Open e) {
        if(e.getEntity() instanceof ServerPlayer p && p.getServer().isSameThread()) {
            Session s=ACTIVE.get(p.getUUID()); if(s!=null) cancel(s,"一方打开容器菜单");
        }
    }
    private static void stopped(ServerStoppedEvent e) { ACTIVE.clear(); REQUESTS.clear(); busy=false; }
    private static void chat(ServerChatEvent e) {
        String raw=e.getRawText(); if(!(raw.equals(PREFIX)||raw.startsWith(PREFIX+" "))) return;
        e.setCanceled(true); ServerPlayer p=e.getPlayer();
        if(!present(p)) { say(p,"请本人在线、关闭菜单后操作。" ); return; }
        String[] args=raw.trim().split("\\s+");
        try {
            if(args.length==2 && args[1].equals("身份")) { say(p,"你的易物UUID："+p.getUUID()); return; }
            if(args.length==3 && args[1].equals("请求")) { request(p,args[2]); return; }
            Session s=ACTIVE.get(p.getUUID());
            if(args.length==2 && args[1].equals("取消")) { if(s==null) say(p,"没有进行中的易物。" ); else cancel(s,"一方主动取消"); return; }
            if(s==null) { say(p,"没有进行中的易物；使用 !易物 身份 或 !易物 请求 对方UUID。" ); return; }
            if(!valid(s)) { cancel(s,"距离、在线状态、菜单、报价或时限变化"); return; }
            if(args.length==2 && args[1].equals("接受")) { accept(p,s); return; }
            if(args.length==2 && args[1].equals("确认")) { confirm(p,s); return; }
            say(p,"用法：!易物 身份 / 请求 UUID / 接受 / 确认 / 取消。" );
        } catch(RuntimeException | LinkageError ex) { Session s=ACTIVE.get(p.getUUID()); if(s!=null) cancel(s,"状态不可验证"); else say(p,"易物不可用，未交换。" ); }
    }
    private static void request(ServerPlayer p,String text) {
        UUID id; try { id=UUID.fromString(text); } catch(IllegalArgumentException ex) { say(p,"请输入对方完整UUID。" ); return; }
        if(!id.toString().equalsIgnoreCase(text)) { say(p,"请输入带连字符的完整UUID。" ); return; }
        ServerPlayer q=p.getServer().getPlayerList().getPlayer(id); Offer first=offer(p);
        if(q==null || !together(p,q) || first==null) { say(p,"需同维度6格内在线玩家及主手整堆默认材料。" ); return; }
        if(ACTIVE.containsKey(p.getUUID()) || ACTIVE.containsKey(id)) { say(p,"一方已有易物，请先取消或完成。" ); return; }
        long now=System.nanoTime(); REQUESTS.entrySet().removeIf(x->now-x.getValue()>=REQUEST_INTERVAL);
        Long last=REQUESTS.get(p.getUUID());
        if(last!=null || REQUESTS.size()>=MAX_RATES || ACTIVE.size()+2>MAX_PARTICIPANTS) { say(p,"易物请求过于频繁或繁忙。" ); return; }
        REQUESTS.put(p.getUUID(),now);
        Session s=new Session(p,q,first,now); ACTIVE.put(p.getUUID(),s);ACTIVE.put(id,s);
        say(p,"已向 "+who(q)+" 请求；你提供 "+describe(first)+"。等待对方选择整堆并接受，有效90秒。" );
        say(q,who(p)+" 提议提供 "+describe(first)+"。手持你提供的整堆，输入 !易物 接受；接受不等于最终确认。" );
    }
    private static void accept(ServerPlayer p,Session s) {
        if(p!=s.b || s.accepted) { say(p,"只有被邀请者可以接受一次。" ); return; }
        Offer second=offer(p);
        if(second==null || second.id().equals(s.offered.id())) { say(p,"请持另一种白名单默认材料整堆。" ); return; }
        s.counter=second;s.accepted=true;
        String terms=who(s.a)+" 提供 "+describe(s.offered)+"；"+who(s.b)+" 提供 "+describe(second)+"。";
        say(s.a,terms+" 两方各自输入 !易物 确认 才交换；!易物 取消 放弃。" );
        say(s.b,terms+" 两方各自输入 !易物 确认 才交换；!易物 取消 放弃。" );
    }
    private static void confirm(ServerPlayer p,Session s) {
        if(!s.accepted) { say(p,"请等待对方接受并展示双方报价。" ); return; }
        if(p==s.a) { if(s.confirmedA) { say(p,"你已确认，等待对方。" );return; } s.confirmedA=true; }
        else if(p==s.b) { if(s.confirmedB) { say(p,"你已确认，等待对方。" );return; } s.confirmedB=true; }
        else return;
        if(!s.confirmedA || !s.confirmedB) { say(p,"已确认，等待另一方；任一方可取消。" ); return; }
        if(busy || !valid(s) || !uniqueStacks(s)) { cancel(s,"状态变化、物品引用异常或交易繁忙"); return; }
        busy=true; boolean committing=false;
        try {
            // Both stacks fill their original slots exactly; no allocation, insertion or handler callbacks.
            remove(s); committing=true;
            s.a.getInventory().items.set(s.offered.slot(),s.counter.stack());
            s.b.getInventory().items.set(s.counter.slot(),s.offered.stack());
            s.a.getInventory().setChanged();s.b.getInventory().setChanged();
            s.a.inventoryMenu.broadcastChanges();s.b.inventoryMenu.broadcastChanges();
            say(s.a,"易物完成：得到 "+describe(s.counter)+"，交出 "+describe(s.offered)+"。" );
            say(s.b,"易物完成：得到 "+describe(s.offered)+"，交出 "+describe(s.counter)+"。" );
        } catch(RuntimeException | LinkageError ex) {
            if(!s.closed) remove(s);
            String m=committing?"易物状态不确定，请双方先检查背包，不要重试。":"易物失败，未交换。";
            say(s.a,m);say(s.b,m);
        } finally { busy=false; }
    }
}
