package cn.xinhuo.region;

import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionResult;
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
            if(registry==null || !registry.ready()) { tell(p,"助手登记暂不可核，未开始搬迁。"); return InteractionResult.CONSUME; }
            var pending=registry.pending(p.getUUID());
            if(pending!=null) { tell(p,"已有搬迁待完成。请站在目标附近，面向目标支撑方块后输入 /assistant_move；尚未选择目标时可 /assistant_move_cancel。"); return InteractionResult.CONSUME; }
            if(!(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be) || be.owner()==null ||
                !p.getUUID().equals(be.owner()) || be.instance()==null || !near(p,pos,8)) {
                tell(p,"请在本人助手附近操作；未登记或损坏的数据不会自动覆盖。"); return InteractionResult.CONSUME;
            }
            UUID instance=be.instance();int tick=p.getServer().getTickCount();Arm prior=ARMS.get(p);
            if(!WorkshopAssistantAccess.allowed(p,pos,be.owner())) {
                if(registry.knownInstance(instance) || !WorkshopAssistantAccess.mayPlace(p,pos) ||
                    !WorkshopAssistantAccess.canEdit(p,level,pos,true) ||
                    !be.emptySnapshot(be.owner(),instance,be.kind(),be.assistantLevel())) {
                    tell(p,"登记、权限或库存不可核；原设备保留，不能自动恢复。"); return InteractionResult.CONSUME;
                }
                if(prior==null || !prior.registration() || prior.level()!=level || !prior.pos().equals(pos) ||
                    !prior.instance().equals(instance) || tick-prior.expires()>0) {
                    ARMS.put(p,new Arm(instance,level,pos.immutable(),tick+200,true));
                    tell(p,"发现本人空仓未登记助手；再次持铁镐右键可尝试保留原等级重新登记，不返还或复制物品。");
                    return InteractionResult.CONSUME;
                }
                ARMS.remove(p);
                if(WorkshopAssistantDisk.present(level,pos,be) && WorkshopAssistantAccess.mayPlace(p,pos) &&
                    WorkshopAssistantAccess.canEdit(p,level,pos,true) &&
                    be.emptySnapshot(be.owner(),instance,be.kind(),be.assistantLevel()) && WorkshopAssistantAccess.register(p,pos,instance))
                    tell(p,"助手登记已恢复；原设备与等级保留。");
                else tell(p,"登记或区块保存未确认，设备保留待核。");
                return InteractionResult.CONSUME;
            }
            if(!WorkshopAssistantAccess.canEdit(p,level,pos,false) || !be.emptyForRemoval()) {
                tell(p,"请在本人有权限的助手前取空全部槽位并关闭容器后再搬迁。"); return InteractionResult.CONSUME;
            }
            if(prior==null || prior.registration() || prior.level()!=level || !prior.pos().equals(pos) || !prior.instance().equals(instance) || tick-prior.expires()>0) {
                ARMS.put(p,new Arm(instance,level,pos.immutable(),tick+200,false));
                tell(p,"搬迁会保留种类和等级，但清零未完成的生产进度；请在10秒内再次持铁镐右键确认，所有槽位须保持为空。");
                return InteractionResult.CONSUME;
            }
            ARMS.remove(p);
            if(!be.detachEmptySlots() || !WorkshopAssistantDisk.present(level,pos,be) ||
                !WorkshopAssistantAccess.allowed(p,pos,be.owner()) || !WorkshopAssistantAccess.canEdit(p,level,pos,false) ||
                !be.emptyForRemoval() || !be.zeroProgress() || !be.detachEmptySlots()) {
                tell(p,"原设备或存档尚未确认，未开始搬迁；请检查后重试。"); return InteractionResult.CONSUME;
            }
            if(!registry.beginMove(level,pos,p.getUUID(),instance,be.kind().name(),be.assistantLevel())) {
                tell(p,"搬迁登记未确认，设备保持待核；请勿重复放置或补发。"); return InteractionResult.CONSUME;
            }
            tell(p,"空仓搬迁已登记，原设备暂停且继续占名额。站在32格内的本人领地，面向目标支撑方块输入 /assistant_move。");
        } catch(RuntimeException | LinkageError failure) { tell(p,"搬迁状态无法确认，原数据保留待核。"); }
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
        if(!ready(p)) { if(p!=null)tell(p,"请本人关闭容器并在生存模式操作。"); return 0; }
        try {
            ServerLevel level=p.serverLevel(); WorkshopAssistantRegistry reg=WorkshopAssistantRegistry.get(p.getServer());
            if(reg==null || !reg.ready()) { tell(p,"登记暂不可核，请稍后重试。"); return 0; }
            var m=reg.pending(p.getUUID());
            if(m==null) { tell(p,"当前没有待完成搬迁；请先取空助手并持铁镐右键两次。"); return 0; }
            if(!sameDimension(level,m.sourceDimension()) || !level.hasChunkAt(m.source()) ||
                !WorkshopAssistantAccess.canEdit(p,level,m.source(),false)) {
                tell(p,"请回原世界并保持原区块加载；原地还需本人有交互与编辑权限。"); return 0;
            }
            boolean oldPresent=sourcePresent(level,m);
            boolean oldAbsent=!oldPresent && WorkshopAssistantDisk.absent(level,m.source());
            if(!oldPresent && !oldAbsent) { tell(p,"原位置或原区块存档不可核，搬迁保持暂停。"); return 0; }
            if(m.destination()==null) {
                if(!oldPresent) { tell(p,"原设备不在可核位置，搬迁保留待核。"); return 0; }
                HitResult result=p.pick(5.0,1.0f,false);
                if(!(result instanceof BlockHitResult hit) || result.getType()!=HitResult.Type.BLOCK) { tell(p,"请面向目标的支撑方块，再输入命令。"); return 0; }
                BlockPos target=hit.getBlockPos().relative(hit.getDirection());
                if(!near(p,target,6) || target.distSqr(m.source())>32*32 || !level.hasChunkAt(target) ||
                    !WorkshopAssistantAccess.canEdit(p,level,target,true) || !level.getBlockState(target).isAir() || level.getBlockEntity(target)!=null ||
                    !level.isUnobstructed(RegionMod.WORKSHOP_ASSISTANT.get().defaultBlockState(),target,CollisionContext.of(p)) ||
                    !WorkshopAssistantDisk.absent(level,target)) {
                    tell(p,"目标须为32格内、已加载且无实体阻挡的本人领地空位。"); return 0;
                }
                if(!reg.reserveDestination(p.getServer(),p.getUUID(),level.dimension().location().toString(),target)) {
                    tell(p,"目标登记未确认，搬迁保留待核。"); return 0;
                }
                m=reg.pending(p.getUUID());if(m==null) { tell(p,"搬迁登记不可核。"); return 0; }
            }
            BlockPos target=m.destination();
            if(!sameDimension(level,m.destinationDimension()) || !level.hasChunkAt(target) || !near(p,target,6) ||
                !WorkshopAssistantAccess.canEdit(p,level,target,true)) {
                tell(p,"请到已选目标6格内，并确认目标仍是本人可编辑领地。"); return 0;
            }
            WorkshopAssistantBlockEntity targetBe;
            BlockSnapshot prior=null;
            if(level.getBlockState(target).isAir() && level.getBlockEntity(target)==null) {
                if(oldAbsent) { tell(p,"原地和目标均无设备，现场保留待核，不自动重建。"); return 0; }
                if(!level.isUnobstructed(RegionMod.WORKSHOP_ASSISTANT.get().defaultBlockState(),target,CollisionContext.of(p))) { tell(p,"目标被实体占据，请移开后重试。");return 0; }
                prior=BlockSnapshot.create(level.dimension(),level,target,3);
                if(!level.setBlock(target,RegionMod.WORKSHOP_ASSISTANT.get().defaultBlockState(),3) ||
                    !(level.getBlockEntity(target) instanceof WorkshopAssistantBlockEntity created) ||
                    !created.initializeMoved(m.owner(),m.instance(),kind(m),m.level())) {
                    tell(p,"目标创建未确认，保留现场待核。"); return 0;
                }
                targetBe=created;
            } else if(level.getBlockEntity(target) instanceof WorkshopAssistantBlockEntity existing && exact(existing,m) && existing.zeroProgress()) targetBe=existing;
            else { tell(p,"已选目标被占用或设备不匹配，搬迁保持暂停。"); return 0; }
            BlockSnapshot eventSnapshot=prior!=null?prior:BlockSnapshot.create(level.dimension(),level,target,3);
            var event=new BlockEvent.EntityPlaceEvent(eventSnapshot,level.getBlockState(target.below()),p);
            NeoForge.EVENT_BUS.post(event);
            if(event.isCanceled()) {
                if(prior!=null && level.getBlockEntity(target)==targetBe && exact(targetBe,m)) prior.restore(3);
                tell(p,"目标放置被保护规则拒绝；搬迁仍保留，可恢复权限后重试。"); return 0;
            }
            if(level.getBlockEntity(target)!=targetBe || !exact(targetBe,m) || !targetBe.zeroProgress() ||
                !WorkshopAssistantAccess.canEdit(p,level,target,true) || !WorkshopAssistantDisk.present(level,target,targetBe)) {
                tell(p,"目标设备或区块保存未确认，搬迁保持暂停。"); return 0;
            }
            if(oldPresent) {
                if(!(level.getBlockEntity(m.source()) instanceof WorkshopAssistantBlockEntity oldBe) || !exact(oldBe,m) ||
                    !WorkshopAssistantAccess.canEdit(p,level,m.source(),false)) { tell(p,"原设备状态发生变化，搬迁保持暂停。");return 0; }
                BlockState oldState=level.getBlockState(m.source());
                if(CommonHooks.fireBlockBreak(level,p.gameMode.getGameModeForPlayer(),p,m.source(),oldState).isCanceled() ||
                    level.getBlockEntity(m.source())!=oldBe || !exact(oldBe,m) || !WorkshopAssistantAccess.canEdit(p,level,m.source(),false) ||
                    !level.removeBlock(m.source(),false)) { tell(p,"原地移除未确认，搬迁保持暂停。");return 0; }
            }
            if(!WorkshopAssistantDisk.absent(level,m.source()) || level.getBlockEntity(target)!=targetBe || !exact(targetBe,m) ||
                !WorkshopAssistantDisk.present(level,target,targetBe)) { tell(p,"两处区块保存未确认，搬迁保持暂停。");return 0; }
            if(!reg.finishMove(p.getServer(),p.getUUID())) { tell(p,"最终登记未确认，搬迁保留待核。");return 0; }
            tell(p,"助手搬迁完成；种类与等级保留，燃料和产物已由你自行带走。");return 1;
        } catch(RuntimeException | LinkageError failure) { tell(p,"搬迁发生异常，现场和登记保留待核。");return 0; }
    }
    /** 只读列出本人登记的位置；不会加载区块。 */
    public static int sites(ServerPlayer p) {
        if(!ready(p))return 0;
        try {
            var registry=WorkshopAssistantRegistry.get(p.getServer());
            if(registry==null || !registry.ready()) {tell(p,"助手登记暂不可核。");return 0;}
            var rows=registry.ownerSites(p.getUUID());
            if(rows.isEmpty()) {tell(p,"当前没有本人登记的助手。");return 1;}
            tell(p,"本人助手登记（MOVING 为搬迁中，ACTIVE 为原位置）：");
            int n=0;for(String row:rows) {if(n++>=32){tell(p,"记录较多，仅显示前32条；请联系管理员查看剩余记录。");break;}tell(p,row);}
            return 1;
        } catch(RuntimeException | LinkageError failure) {tell(p,"登记位置暂不可核。");return 0;}
    }
    /** 仅源位现场和磁盘均为空时，本人可明确放弃遗失设备并释放名额。 */
    public static int reconcile(ServerPlayer p,int x,int y,int z) {
        if(!ready(p))return 0;
        try {
            ServerLevel level=p.serverLevel();BlockPos pos=new BlockPos(x,y,z);
            var registry=WorkshopAssistantRegistry.get(p.getServer());
            if(registry==null || !registry.ready() || registry.pending(p.getUUID())!=null || !near(p,pos,8) ||
                !WorkshopAssistantAccess.canEdit(p,level,pos,false)) {tell(p,"请在登记位置8格内操作；本人权限或登记不可核时不会释放名额。");return 0;}
            UUID instance=registry.activeAt(level,pos,p.getUUID());
            if(instance==null || !WorkshopAssistantDisk.absent(level,pos)) {tell(p,"原位置并非已确认空位，或没有本人的活动登记；未释放名额。");return 0;}
            int tick=p.getServer().getTickCount();MissingArm prior=MISSING_ARMS.get(p);
            if(prior==null || prior.level()!=level || !prior.pos().equals(pos) || !prior.instance().equals(instance) || tick-prior.expires()>0) {
                MISSING_ARMS.put(p,new MissingArm(instance,level,pos.immutable(),tick+200));
                tell(p,"现场和区块未找到该设备；再次输入相同命令会放弃该遗失设备及等级、释放名额，不返还物品。");return 0;
            }
            MISSING_ARMS.remove(p);
            if(!WorkshopAssistantAccess.canEdit(p,level,pos,false) || !WorkshopAssistantDisk.absent(level,pos) ||
                !instance.equals(registry.activeAt(level,pos,p.getUUID())) || !registry.retireMissing(level,pos,p.getUUID(),instance)) {
                tell(p,"原位置或登记落盘未确认；状态保留待核，不发放物品。");return 0;
            }
            tell(p,"已记录该遗失设备退役并释放名额；未发放设备或材料。");return 1;
        } catch(RuntimeException | LinkageError failure) {tell(p,"登记或区块状态不可核，未自动发物。");return 0;}
    }
    /** 原设备仍在且目标已移除并核盘时，可恢复原位置；不产生物品。 */
    public static int cancel(ServerPlayer p) {
        if(!ready(p))return 0;
        try {
            var reg=WorkshopAssistantRegistry.get(p.getServer());if(reg==null || !reg.ready()) {tell(p,"登记暂不可核。");return 0;}
            var m=reg.pending(p.getUUID());if(m==null) {tell(p,"没有待取消的搬迁。");return 0;}
            var level=p.serverLevel();
            if(!sameDimension(level,m.sourceDimension()) || !level.hasChunkAt(m.source()) || !near(p,m.source(),32) ||
                !WorkshopAssistantAccess.canEdit(p,level,m.source(),false) || !sourcePresent(level,m)) {
                tell(p,"原设备或区块未确认，搬迁保留待核。");return 0;
            }
            if(m.destination()!=null) {
                BlockPos target=m.destination();
                if(!sameDimension(level,m.destinationDimension()) || !level.hasChunkAt(target) || !near(p,target,8) ||
                    !WorkshopAssistantAccess.canEdit(p,level,target,true)) {tell(p,"请靠近本人领地内已选目标，并保持两处区块加载。");return 0;}
                if(level.getBlockEntity(target) instanceof WorkshopAssistantBlockEntity targetBe) {
                    if(!exact(targetBe,m) || !targetBe.zeroProgress()) {tell(p,"目标设备不匹配，保留待核。");return 0;}
                    BlockState state=level.getBlockState(target);
                    if(CommonHooks.fireBlockBreak(level,p.gameMode.getGameModeForPlayer(),p,target,state).isCanceled() ||
                        level.getBlockEntity(target)!=targetBe || !exact(targetBe,m) || !WorkshopAssistantAccess.canEdit(p,level,target,true) ||
                        !level.removeBlock(target,false)) {tell(p,"目标清理未确认，搬迁保留待核。");return 0;}
                }
                if(!WorkshopAssistantDisk.absent(level,target)) {tell(p,"目标并非已确认空位，搬迁保留待核。");return 0;}
            }
            if(!WorkshopAssistantAccess.canEdit(p,level,m.source(),false) || !sourcePresent(level,m) || !reg.cancelMove(p.getServer(),p.getUUID(),true)) {
                tell(p,"原设备或登记未确认，搬迁保留待核。");return 0;
            }
            tell(p,"已取消搬迁，原位置恢复使用；未完成的生产进度不返还。");return 1;
        } catch(RuntimeException | LinkageError failure) {tell(p,"取消状态不可核，搬迁保留待核。");return 0;}
    }
}
