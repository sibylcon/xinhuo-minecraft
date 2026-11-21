package cn.xinhuo.compat;

import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Set;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.BarrelBlockEntity;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.ServerChatEvent;

/** Explicit one-item stock transfer, no automation, state or remote inventory handlers. */
public final class PhysicalProvisioning {
    private static final String PREFIX="!整备";
    private static final Set<Item> ITEMS=Set.of(Items.ARROW,Items.BREAD,Items.COOKED_BEEF,Items.COOKED_COD,Items.BAKED_POTATO,Items.CARROT);
    private static boolean busy;
    private PhysicalProvisioning() {}
    public static void register() { NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,PhysicalProvisioning::chat); }
    private static void say(ServerPlayer p,String s) { p.displayClientMessage(Component.literal(PlayerText.prefix(s)),false); }
    private static boolean personal(ServerLevel l,ServerPlayer p,BlockPos pos) {
        if(!FTBChunksAPI.api().isManagerLoaded()) return false;
        var claim=FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(l.dimension(),Math.floorDiv(pos.getX(),16),Math.floorDiv(pos.getZ(),16)));
        if(claim==null) return false;
        var team=claim.getTeamData().getTeam();
        return team!=null && team.isPlayerTeam() && p.getUUID().equals(team.getId());
    }
    private static boolean matching(ItemStack stack,Item item) {
        return !stack.isEmpty() && stack.is(item) && stack.isComponentsPatchEmpty();
    }
    private static void chat(ServerChatEvent event) {
        String raw=event.getRawText();
        if (!(raw.equals(PREFIX) || raw.startsWith(PREFIX+" "))) return;
        event.setCanceled(true);
        ServerPlayer p=event.getPlayer();
        boolean locked=false,committing=false;
        try {
            String[] words=raw.trim().split("\\s+");
            if(words.length!=3 || !words[1].matches("[0-9]{1,4}") || !words[2].matches("[0-9]{1,4}")) {
                say(p,"§7[低语] 手持补给看准自家木桶，输入 !整备 随身份数 桶内留存，如 !整备 64 16"); return;
            }
            int target=Integer.parseInt(words[1]), reserve=Integer.parseInt(words[2]);
            if(target<1 || target>2304 || reserve<0 || reserve>1728) { say(p,"§7[低语] 随身份数请定在 1–2304，桶内留存请定在 0–1728。" ); return; }
            if(p instanceof FakePlayer || !p.isAlive() || p.isSpectator() || p.isCreative() || !p.getServer().isSameThread() ||
               p.getServer().getPlayerList().getPlayer(p.getUUID())!=p || p.containerMenu!=p.inventoryMenu) { say(p,"§7[低语] 收起菜单，再开一袋行装。" ); return; }
            if(busy) { say(p,"§7[低语] 正在整备行装，稍候片刻再试。" ); return; } busy=true; locked=true;
            ServerLevel l=p.serverLevel(); HitResult hit=p.pick(5.0,1.0f,false);
            if(!(hit instanceof BlockHitResult b) || hit.getType()!=HitResult.Type.BLOCK) { say(p,"§7[低语] 五步内看准自家的木桶。" ); return; }
            BlockPos pos=b.getBlockPos();
            if(!l.hasChunkAt(pos) || !l.getBlockState(pos).is(Blocks.BARREL) || !personal(l,p,pos) ||
               FTBChunksAPI.api().getManager().shouldPreventInteraction(p,InteractionHand.MAIN_HAND,pos,Protection.INTERACT_BLOCK,null) ||
               !(l.getBlockEntity(pos) instanceof BarrelBlockEntity barrel) || barrel.getClass()!=BarrelBlockEntity.class || barrel.isRemoved() ||
               barrel.getLootTable()!=null || !barrel.canOpen(p) || barrel.getContainerSize()!=27) {
                say(p,"§7[低语] 木桶要放在自家院里，且能打开。" ); return;
            }
            Inventory inv=p.getInventory(); ItemStack sample=p.getMainHandItem(); Item item=sample.getItem();
            if(inv.items.size()!=36 || !ITEMS.contains(item) || !matching(sample,item) || sample.getMaxStackSize()!=64) {
                say(p,"§7[低语] 请主手持普通箭、面包、熟牛肉、熟鳕鱼、烤马铃薯或胡萝卜。" ); return;
            }
            ItemStack[] source=new ItemStack[27], before=new ItemStack[36], after=new ItemStack[36];
            int[] sourceCounts=new int[27], originalCounts=new int[27], destCounts=new int[36];
            boolean[] sourceEligible=new boolean[27], destEligible=new boolean[36], destEmpty=new boolean[36];
            Set<ItemStack> seen=Collections.newSetFromMap(new IdentityHashMap<>());
            int stored=0,carried=0,capacity=0;
            for(int i=0;i<27;i++) {
                ItemStack s=barrel.getItem(i); source[i]=s; sourceCounts[i]=s.getCount(); originalCounts[i]=s.getCount();
                if(!s.isEmpty() && !seen.add(s)) { say(p,"§7[低语] 木桶里的货物刚被翻动过，稍后再拿。" ); return; }
                sourceEligible[i]=matching(s,item);
                if(sourceEligible[i]) { if(s.getCount()>64) { say(p,"§7[低语] 木桶堆叠已满，暂不取货。"); return; } stored+=s.getCount(); }
            }
            for(int i=0;i<36;i++) {
                ItemStack s=inv.items.get(i); before[i]=s;destCounts[i]=s.getCount();
                if(!s.isEmpty() && !seen.add(s)) { say(p,"§7[低语] 行囊里的货物刚被挪动过，稍后再拿。" ); return; }
                destEligible[i]=matching(s,item);destEmpty[i]=s.isEmpty();
                if(destEligible[i]) { if(s.getCount()>64) { say(p,"§7[低语] 行囊堆叠已满，暂不取货。"); return; } carried+=s.getCount();capacity+=Math.max(0,64-s.getCount()); }
                else if(destEmpty[i]) capacity+=64;
            }
            int amount=Math.min(Math.max(0,target-carried),Math.min(Math.max(0,stored-reserve),capacity));
            if(amount<=0) { String reason=carried>=target?"随身已经备足":stored<=reserve?"木桶里余粮不多":"行囊暂无空位"; say(p,"§7[低语] "+reason+"（随身 "+carried+"/"+target+"，桶内 "+stored+"，留存 "+reserve+"）。" ); return; }
            int remain=amount;
            for(int i=0;i<27 && remain>0;i++) if(matching(source[i],item)) { int n=Math.min(remain,sourceCounts[i]);sourceCounts[i]-=n;remain-=n; }
            if(remain!=0) { say(p,"§7[低语] 桶里货物刚被拿走些，请再点一次。" ); return; }
            remain=amount;
            // Fill existing default stacks before constructing new default stacks in empty slots.
            for(int pass=0;pass<2;pass++) for(int i=0;i<36 && remain>0;i++) {
                ItemStack s=before[i];
                if((pass==0 && matching(s,item)) || (pass==1 && s.isEmpty())) {
                    int n=Math.min(remain,64-destCounts[i]); if(n<=0) continue;
                    after[i]=sample.copyWithCount(destCounts[i]+n);remain-=n;
                }
            }
            if(remain!=0 || l.getBlockEntity(pos)!=barrel || !l.hasChunkAt(pos) || p.containerMenu!=p.inventoryMenu) { say(p,"§7[低语] 手边或木桶起了变动，货物原样保留。" ); return; }
            for(int i=0;i<27;i++) if(barrel.getItem(i)!=source[i] || source[i].getCount()!=originalCounts[i] || matching(source[i],item)!=sourceEligible[i]) { say(p,"§7[低语] 木桶里的东西刚动过，货物原样保留。" ); return; }
            for(int i=0;i<36;i++) if(inv.items.get(i)!=before[i] || before[i].getCount()!=destCounts[i] || matching(before[i],item)!=destEligible[i] || before[i].isEmpty()!=destEmpty[i]) { say(p,"§7[低语] 行囊刚腾挪过，货物原样保留。" ); return; }
            // Prevalidated direct count writes and NonNullList.set have no item-handler callbacks.
            committing=true;
            for(int i=0;i<27;i++) if(matching(source[i],item) && sourceCounts[i]!=source[i].getCount()) source[i].setCount(sourceCounts[i]);
            for(int i=0;i<36;i++) if(after[i]!=null) inv.items.set(i,after[i]);
            barrel.setChanged();inv.setChanged();p.inventoryMenu.broadcastChanges();
            String reason=carried+amount>=target?"行囊已备齐":stored-amount<=reserve?"木桶按约留存":"行囊已装满";
            say(p,"§e[工坊] 已取 "+amount+" 份入囊（随身 "+(carried+amount)+"/"+target+"，桶余 "+(stored-amount)+"，"+reason+"）。" );
        } catch(RuntimeException | LinkageError ex) {
            say(p,committing?"§7[低语] 行囊晃了一下，稍后再挪。":"§7[低语] 木桶暂歇，货物原样。" );
        } finally { if(locked) busy=false; }
    }
}
