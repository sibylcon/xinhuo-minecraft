package cn.xinhuo.region;

import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.core.component.DataComponents;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.neoforged.neoforge.common.CommonHooks;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.BlockSnapshot;
import net.neoforged.neoforge.event.level.BlockEvent;

/** 空仓实例搬迁；不会向背包或地面生成设备或材料。 */
public final class WorkshopAssistantMove {
    private record Arm(UUID instance, ServerLevel level, BlockPos pos, int expires, boolean registration) {}
    private static final WeakHashMap<ServerPlayer, Arm> ARMS=new WeakHashMap<>();
    private record MissingArm(UUID instance, ServerLevel level, BlockPos pos, int expires) {}
    private static final WeakHashMap<ServerPlayer, MissingArm> MISSING_ARMS=new WeakHashMap<>();
    private WorkshopAssistantMove() {}
    /** 空仓时把助手收起；打包方块保留种类与等级。 */
    public static InteractionResult reclaim(ServerPlayer p, BlockPos pos, WorkshopAssistantBlockEntity be) {
        try {
            ServerLevel level=p.serverLevel();
            var registry=WorkshopAssistantRegistry.get(p.getServer());
            if(!ready(p) || level.getBlockEntity(pos)!=be || !be.emptyForRemoval() ||
               registry==null || !registry.ready() ||
               !WorkshopAssistantAccess.canEdit(p,level,pos,false) || !WorkshopAssistantDisk.present(level,pos,be)) {
                tell(p,"§7[低语] 炉膛还稳着，先收空物料再带它走。");
                return InteractionResult.CONSUME;
            }
            if(!canStore(p,level,pos)) {
                tell(p,"§7[低语] 背包已满，先清出一格再收炉。");
                return InteractionResult.CONSUME;
            }
            UUID oldInstance=be.instance(); WorkshopAssistantRules.Kind kind=be.kind(); int assistantLevel=be.assistantLevel();
            if(!be.detachEmptySlots() || !WorkshopAssistantDisk.present(level,pos,be) ||
               !WorkshopAssistantAccess.allowed(p,pos,be.owner()) || !WorkshopAssistantAccess.canEdit(p,level,pos,false) ||
               !be.emptyForRemoval() || !be.zeroProgress()) {
                tell(p,"§7[低语] 炉身还稳着，稍后再试。");
                return InteractionResult.CONSUME;
            }
            CompoundTag state=new CompoundTag();
            // 收炉产生新的实例；旧登记留墓碑，避免同一实例跨两个位置复活。
            state.putUUID("owner",p.getUUID()); state.putUUID("instance",UUID.randomUUID());
            state.putString("kind",kind.name()); state.putInt("level",assistantLevel);
            ItemStack packed=new ItemStack(RegionMod.WORKSHOP_ASSISTANT_ITEM.get(),1);
            packed.set(DataComponents.CUSTOM_DATA,CustomData.of(state));
            BlockState stateBefore=level.getBlockState(pos);
            if(CommonHooks.fireBlockBreak(level,p.gameMode.getGameModeForPlayer(),p,pos,stateBefore).isCanceled() ||
               !level.removeBlock(pos,false)) {
                tell(p,"§7[低语] 炉座还没松开，现场原样保留。");
                return InteractionResult.CONSUME;
            }
            if(!p.getInventory().add(packed)) {
                // 预检后仍出现满栈时落在玩家脚下，绝不因区块写回延迟吞掉打包炉。
                ItemEntity entity=new ItemEntity(level,p.getX(),p.getY()+0.5,p.getZ(),packed);
                entity.setDeltaMovement(0,0.08,0); level.addFreshEntity(entity);
            }
            boolean retired=registry.retireReclaimed(level,pos,p.getUUID(),oldInstance);
            if(!WorkshopAssistantDisk.absent(level,pos)) System.err.println("[工坊] 收炉后区块回读未确认空位 " + pos);
            tell(p,retired?"§e[工坊] 助手已收进行囊，炉火与等级同去。":"§7[低语] 炉火已收，炉册稍后复核。");
            return InteractionResult.CONSUME;
        } catch(RuntimeException | LinkageError failure) {
            tell(p,"§7[低语] 炉膛晃了一下，助手仍在原处。");
            return InteractionResult.CONSUME;
        }
    }
    private static boolean canStore(ServerPlayer p, ServerLevel level, BlockPos pos) {
        if(p.getInventory().getFreeSlot()>=0) return true;
        BlockPos ground=pos.above();
        return level.getBlockState(ground).isAir() && level.getBlockEntity(ground)==null;
    }
    private static void tell(ServerPlayer p,String text) { p.displayClientMessage(Component.literal(text),false); }
    private static boolean ready(ServerPlayer p) {
        return p!=null && p.isAlive() && !p.isCreative() && !p.isSpectator() &&
            !(p instanceof net.neoforged.neoforge.common.util.FakePlayer) && p.getServer()!=null && p.getServer().isSameThread() &&
            p.getServer().getPlayerList().getPlayer(p.getUUID())==p && p.containerMenu==p.inventoryMenu && p.inventoryMenu.getCarried().isEmpty();
    }
    private static boolean sameDimension(ServerLevel level, String id) { return id!=null && level.dimension().location().toString().equals(id); }
    private static boolean near(ServerPlayer p, BlockPos pos, double distance) {
        return p.distanceToSqr(pos.getX()+0.5,pos.getY()+0.5,pos.getZ()+0.5)<=distance*distance;
    }
    /** 原地点击两次以确认空仓搬迁；记录确认前不删除原方块。 */
    public static InteractionResult request(ServerPlayer p, BlockPos pos) {
        if(!ready(p) || pos==null) return InteractionResult.FAIL;
        ServerLevel level=p.serverLevel();
        try {
            WorkshopAssistantRegistry registry=WorkshopAssistantRegistry.get(p.getServer());
            if(registry==null || !registry.ready()) { tell(p,"§7[低语] 炉册还没翻到这一页。"); return InteractionResult.CONSUME; }
            var pending=registry.pending(p.getUUID());
            if(pending!=null) { tell(p,"§e[工坊] 还有一场搬迁未收束。"); return InteractionResult.CONSUME; }
            if(!(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be) || be.owner()==null ||
                !p.getUUID().equals(be.owner()) || be.instance()==null || !near(p,pos,8)) {
                tell(p,"§7[低语] 站在自己那台助手跟前再动手。"); return InteractionResult.CONSUME;
            }
            UUID instance=be.instance();int tick=p.getServer().getTickCount();Arm prior=ARMS.get(p);
            if(!WorkshopAssistantAccess.allowed(p,pos,be.owner())) {
                if(registry.knownInstance(instance) || !WorkshopAssistantAccess.mayPlace(p,pos) ||
                    !WorkshopAssistantAccess.canEdit(p,level,pos,true) ||
                    !be.emptySnapshot(be.owner(),instance,be.kind(),be.assistantLevel())) {
                    tell(p,"§7[低语] 炉册与领地还没对上，助手仍留在原处。"); return InteractionResult.CONSUME;
                }
                if(prior==null || !prior.registration() || prior.level()!=level || !prior.pos().equals(pos) ||
                    !prior.instance().equals(instance) || tick-prior.expires()>0) {
                    ARMS.put(p,new Arm(instance,level,pos.immutable(),tick+200,true));
                    tell(p,"§e[工坊] 这台空炉还没入册，再点一次可归回原主。");
                    return InteractionResult.CONSUME;
                }
                ARMS.remove(p);
                if(WorkshopAssistantDisk.present(level,pos,be) && WorkshopAssistantAccess.mayPlace(p,pos) &&
                    WorkshopAssistantAccess.canEdit(p,level,pos,true) &&
                    be.emptySnapshot(be.owner(),instance,be.kind(),be.assistantLevel()) && WorkshopAssistantAccess.register(p,pos,instance))
                    tell(p,"§e[工坊] 空炉已归册，等级也在。");
                else tell(p,"§7[低语] 炉册没接稳，助手留在原处。");
                return InteractionResult.CONSUME;
            }
            if(!WorkshopAssistantAccess.canEdit(p,level,pos,false) || !be.emptyForRemoval()) {
                tell(p,"§7[低语] 先收空炉料，再带它去新家。"); return InteractionResult.CONSUME;
            }
            if(prior==null || prior.registration() || prior.level()!=level || !prior.pos().equals(pos) || !prior.instance().equals(instance) || tick-prior.expires()>0) {
                ARMS.put(p,new Arm(instance,level,pos.immutable(),tick+200,false));
                tell(p,"§e[工坊] 十秒内再点一次，火与等级随炉去。");
                return InteractionResult.CONSUME;
            }
            ARMS.remove(p);
            if(!be.detachEmptySlots() || !WorkshopAssistantDisk.present(level,pos,be) ||
                !WorkshopAssistantAccess.allowed(p,pos,be.owner()) || !WorkshopAssistantAccess.canEdit(p,level,pos,false) ||
                !be.emptyForRemoval() || !be.zeroProgress() || !be.detachEmptySlots()) {
                tell(p,"§7[低语] 炉座没稳，稍后再提。"); return InteractionResult.CONSUME;
            }
            if(!registry.beginMove(level,pos,p.getUUID(),instance,be.kind().name(),be.assistantLevel())) {
                tell(p,"§7[低语] 炉册没接稳，助手留在原处。"); return InteractionResult.CONSUME;
            }
            tell(p,"§e[工坊] 空炉已入册，去32格内选新炉位。");
        } catch(RuntimeException | LinkageError failure) { tell(p,"§7[低语] 搬迁途上风大，助手仍留在原处。"); }
        return InteractionResult.CONSUME;
    }
    private static WorkshopAssistantRules.Kind kind(WorkshopAssistantRegistry.Move move) { return WorkshopAssistantRules.Kind.valueOf(move.kind()); }
    private static boolean exact(WorkshopAssistantBlockEntity be, WorkshopAssistantRegistry.Move move) {
        return be!=null && be.emptySnapshot(move.owner(),move.instance(),kind(move),move.level());
    }
    private static boolean sourcePresent(ServerLevel level, WorkshopAssistantRegistry.Move move) {
        return level.hasChunkAt(move.source()) && level.getBlockEntity(move.source()) instanceof WorkshopAssistantBlockEntity be &&
            exact(be,move) && WorkshopAssistantDisk.present(level,move.source(),be);
    }
    /** 选择目标或按已持久记录继续；未知区块、外来方块和权限失效均停住。 */
    public static int resume(ServerPlayer p) {
        if(!ready(p)) { if(p!=null)tell(p,"§7[低语] 收好双手，回原处再提炉。"); return 0; }
        try {
            ServerLevel level=p.serverLevel(); WorkshopAssistantRegistry reg=WorkshopAssistantRegistry.get(p.getServer());
            if(reg==null || !reg.ready()) { tell(p,"§7[低语] 炉册还没翻到这一页。"); return 0; }
            var m=reg.pending(p.getUUID());
            if(m==null) { tell(p,"§7[低语] 还没有待安置的炉火。"); return 0; }
            if(!sameDimension(level,m.sourceDimension()) || !level.hasChunkAt(m.source()) ||
                !WorkshopAssistantAccess.canEdit(p,level,m.source(),false)) {
                tell(p,"§b[行旅] 回到旧炉旁，脚下的土地醒着再提。"); return 0;
            }
            boolean oldPresent=sourcePresent(level,m);
            boolean oldAbsent=!oldPresent && WorkshopAssistantDisk.absent(level,m.source());
            if(!oldPresent && !oldAbsent) { tell(p,"§7[低语] 旧炉位的影子还在，稍后再寻。"); return 0; }
            if(m.destination()==null) {
                if(!oldPresent) { tell(p,"§7[低语] 旧炉不在原地，先沿来路找找。"); return 0; }
                HitResult result=p.pick(5.0,1.0f,false);
                if(!(result instanceof BlockHitResult hit) || result.getType()!=HitResult.Type.BLOCK) { tell(p,"§7[低语] 看准新炉位的依托，再落一步。"); return 0; }
                BlockPos target=hit.getBlockPos().relative(hit.getDirection());
                if(!near(p,target,6) || target.distSqr(m.source())>32*32 || !level.hasChunkAt(target) ||
                    !WorkshopAssistantAccess.canEdit(p,level,target,true) || !level.getBlockState(target).isAir() || level.getBlockEntity(target)!=null ||
                    !level.isUnobstructed(RegionMod.WORKSHOP_ASSISTANT.get().defaultBlockState(),target,CollisionContext.of(p)) ||
                    !WorkshopAssistantDisk.absent(level,target)) {
                    tell(p,"§e[工坊] 新炉位要空、要稳、要在32格内。"); return 0;
                }
                if(!reg.reserveDestination(p.getServer(),p.getUUID(),level.dimension().location().toString(),target)) {
                    tell(p,"§7[低语] 新炉册没接稳，稍后再落。"); return 0;
                }
                m=reg.pending(p.getUUID());if(m==null) { tell(p,"§7[低语] 炉册没接稳，稍后再落。"); return 0; }
            }
            BlockPos target=m.destination();
            if(!sameDimension(level,m.destinationDimension()) || !level.hasChunkAt(target) || !near(p,target,6) ||
                !WorkshopAssistantAccess.canEdit(p,level,target,true)) {
                tell(p,"§b[行旅] 走近新炉位，六步之内落定。"); return 0;
            }
            WorkshopAssistantBlockEntity targetBe;
            BlockSnapshot prior=null;
            if(level.getBlockState(target).isAir() && level.getBlockEntity(target)==null) {
                if(oldAbsent) { tell(p,"§7[低语] 两处都无炉影，先找旧位。"); return 0; }
                if(!level.isUnobstructed(RegionMod.WORKSHOP_ASSISTANT.get().defaultBlockState(),target,CollisionContext.of(p))) { tell(p,"§7[低语] 新位还有身影挡着，让开再落。");return 0; }
                prior=BlockSnapshot.create(level.dimension(),level,target,3);
                if(!level.setBlock(target,RegionMod.WORKSHOP_ASSISTANT.get().defaultBlockState(),3) ||
                    !(level.getBlockEntity(target) instanceof WorkshopAssistantBlockEntity created) ||
                    !created.initializeMoved(m.owner(),m.instance(),kind(m),m.level())) {
                    tell(p,"§7[低语] 新炉没落稳，原样重来。"); return 0;
                }
                targetBe=created;
            } else if(level.getBlockEntity(target) instanceof WorkshopAssistantBlockEntity existing && exact(existing,m) && existing.zeroProgress()) targetBe=existing;
            else { tell(p,"§7[低语] 所选之地已归他物，另择空位。"); return 0; }
            BlockSnapshot eventSnapshot=prior!=null?prior:BlockSnapshot.create(level.dimension(),level,target,3);
            var event=new BlockEvent.EntityPlaceEvent(eventSnapshot,level.getBlockState(target.below()),p);
            NeoForge.EVENT_BUS.post(event);
            if(event.isCanceled()) {
                if(prior!=null && level.getBlockEntity(target)==targetBe && exact(targetBe,m)) prior.restore(3);
                tell(p,"§7[低语] 此地篱笆未开，炉火先留旧处。"); return 0;
            }
            if(level.getBlockEntity(target)!=targetBe || !exact(targetBe,m) || !targetBe.zeroProgress() ||
                !WorkshopAssistantAccess.canEdit(p,level,target,true) || !WorkshopAssistantDisk.present(level,target,targetBe)) {
                tell(p,"§7[低语] 新炉位未稳，稍后再落。"); return 0;
            }
            if(oldPresent) {
                if(!(level.getBlockEntity(m.source()) instanceof WorkshopAssistantBlockEntity oldBe) || !exact(oldBe,m) ||
                    !WorkshopAssistantAccess.canEdit(p,level,m.source(),false)) { tell(p,"§7[低语] 旧炉晃了一下，稍后再提。");return 0; }
                BlockState oldState=level.getBlockState(m.source());
                if(CommonHooks.fireBlockBreak(level,p.gameMode.getGameModeForPlayer(),p,m.source(),oldState).isCanceled() ||
                    level.getBlockEntity(m.source())!=oldBe || !exact(oldBe,m) || !WorkshopAssistantAccess.canEdit(p,level,m.source(),false) ||
                    !level.removeBlock(m.source(),false)) { tell(p,"§7[低语] 旧炉还坐着没动，稍后再提。");return 0; }
            }
            if(!WorkshopAssistantDisk.absent(level,m.source()) || level.getBlockEntity(target)!=targetBe || !exact(targetBe,m) ||
                !WorkshopAssistantDisk.present(level,target,targetBe)) { tell(p,"§7[低语] 两处炉位未齐，稍后再落。");return 0; }
            if(!reg.finishMove(p.getServer(),p.getUUID())) { tell(p,"§7[低语] 炉册没写完，稍后再落。");return 0; }
            tell(p,"§e[工坊] 炉已落新位，火与等级同在。");return 1;
        } catch(RuntimeException | LinkageError failure) { tell(p,"§7[低语] 搬迁途上风大，现场照旧。");return 0; }
    }
    /** 只读列出本人登记的位置；不会加载区块。 */
    public static int sites(ServerPlayer p) {
        if(!ready(p))return 0;
        try {
            var registry=WorkshopAssistantRegistry.get(p.getServer());
            if(registry==null || !registry.ready()) {tell(p,"§7[低语] 炉册还没翻到这一页。");return 0;}
            var rows=registry.ownerSites(p.getUUID());
            if(rows.isEmpty()) {tell(p,"§7[低语] 你的炉册还空着。");return 1;}
            tell(p,"§e[工坊] 你的炉位如下：");
            int n=0;for(String row:rows) {if(n++>=32){tell(p,"§7[低语] 炉册太厚，先看前32行。");break;}tell(p,row);}
            return 1;
        } catch(RuntimeException | LinkageError failure) {tell(p,"§7[低语] 炉册还没翻到这一页。");return 0;}
    }
    /** 仅源位现场和磁盘均为空时，本人可明确放弃遗失设备并释放名额。 */
    public static int reconcile(ServerPlayer p,int x,int y,int z) {
        if(!ready(p))return 0;
        try {
            ServerLevel level=p.serverLevel();BlockPos pos=new BlockPos(x,y,z);
            var registry=WorkshopAssistantRegistry.get(p.getServer());
            if(registry==null || !registry.ready() || registry.pending(p.getUUID())!=null || !near(p,pos,8) ||
                !WorkshopAssistantAccess.canEdit(p,level,pos,false)) {tell(p,"§7[低语] 站到旧炉位八步内再落笔。");return 0;}
            UUID instance=registry.activeAt(level,pos,p.getUUID());
            if(instance==null || !WorkshopAssistantDisk.absent(level,pos)) {tell(p,"§7[低语] 这里不是那座遗失的炉位。");return 0;}
            int tick=p.getServer().getTickCount();MissingArm prior=MISSING_ARMS.get(p);
            if(prior==null || prior.level()!=level || !prior.pos().equals(pos) || !prior.instance().equals(instance) || tick-prior.expires()>0) {
                MISSING_ARMS.put(p,new MissingArm(instance,level,pos.immutable(),tick+200));
                tell(p,"§7[低语] 再落一次笔，就把遗失炉位从册上除名。");return 0;
            }
            MISSING_ARMS.remove(p);
            if(!WorkshopAssistantAccess.canEdit(p,level,pos,false) || !WorkshopAssistantDisk.absent(level,pos) ||
                !instance.equals(registry.activeAt(level,pos,p.getUUID())) || !registry.retireMissing(level,pos,p.getUUID(),instance)) {
                tell(p,"§7[低语] 炉册没接稳，旧状照旧。");return 0;
            }
            tell(p,"§e[工坊] 遗失炉位已封册，名额归还给你。");return 1;
        } catch(RuntimeException | LinkageError failure) {tell(p,"§7[低语] 炉册晃了一下，稍后再写。");return 0;}
    }
    /** 原设备仍在且目标已移除并核盘时，可恢复原位置；不产生物品。 */
    public static int cancel(ServerPlayer p) {
        if(!ready(p))return 0;
        try {
            var reg=WorkshopAssistantRegistry.get(p.getServer());if(reg==null || !reg.ready()) {tell(p,"§7[低语] 炉册还没翻到这一页。");return 0;}
            var m=reg.pending(p.getUUID());if(m==null) {tell(p,"§7[低语] 没有正在迁徙的炉火。");return 0;}
            var level=p.serverLevel();
            if(!sameDimension(level,m.sourceDimension()) || !level.hasChunkAt(m.source()) || !near(p,m.source(),32) ||
                !WorkshopAssistantAccess.canEdit(p,level,m.source(),false) || !sourcePresent(level,m)) {
                tell(p,"§7[低语] 旧炉还没找稳，稍后再写。");return 0;
            }
            if(m.destination()!=null) {
                BlockPos target=m.destination();
                if(!sameDimension(level,m.destinationDimension()) || !level.hasChunkAt(target) || !near(p,target,8) ||
                    !WorkshopAssistantAccess.canEdit(p,level,target,true)) {tell(p,"§b[行旅] 回到新炉位八步内。");return 0;}
                if(level.getBlockEntity(target) instanceof WorkshopAssistantBlockEntity targetBe) {
                    if(!exact(targetBe,m) || !targetBe.zeroProgress()) {tell(p,"§7[低语] 那里不是这场搬迁的终点。");return 0;}
                    BlockState state=level.getBlockState(target);
                    if(CommonHooks.fireBlockBreak(level,p.gameMode.getGameModeForPlayer(),p,target,state).isCanceled() ||
                        level.getBlockEntity(target)!=targetBe || !exact(targetBe,m) || !WorkshopAssistantAccess.canEdit(p,level,target,true) ||
                        !level.removeBlock(target,false)) {tell(p,"§7[低语] 新位的残炉还坐着，稍后再清。");return 0;}
                }
                if(!WorkshopAssistantDisk.absent(level,target)) {tell(p,"§7[低语] 新位还有旧物，清空再落。");return 0;}
            }
            if(!WorkshopAssistantAccess.canEdit(p,level,m.source(),false) || !sourcePresent(level,m) || !reg.cancelMove(p.getServer(),p.getUUID(),true)) {
                tell(p,"§7[低语] 炉册没接稳，旧状照旧。");return 0;
            }
            tell(p,"§e[工坊] 炉火归位，照旧燃着。");return 1;
        } catch(RuntimeException | LinkageError failure) {tell(p,"§7[低语] 风把册页吹乱，稍后再写。");return 0;}
    }
}
