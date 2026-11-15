package cn.xinhuo.compat;

import com.mojang.logging.LogUtils;
import java.util.UUID;
import java.util.function.BiFunction;
import mekanism.common.tile.machine.TileEntityEnrichmentChamber;
import mekanism.common.tile.machine.TileEntityMetallurgicInfuser;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.level.block.entity.BlockEntity;
import org.slf4j.Logger;

/** 两设备原生消费前的资格桥；没有物品、能量、配方缓存或生产许可缓存。 */
public final class WorkshopProductionAccess {
    private static final Logger LOGGER = LogUtils.getLogger();
    private static volatile BiFunction<BlockEntity, Boolean, CompoundTag> policy;
    private static long nextFailureLog;

    private WorkshopProductionAccess() {}

    public static boolean supported(BlockEntity tile) {
        return tile instanceof TileEntityMetallurgicInfuser || tile instanceof TileEntityEnrichmentChamber;
    }

    /** 第二参数仅允许推进瞬态候选搜索，不允许缓存许可或改动资产。 */
    public static void install(BiFunction<BlockEntity, Boolean, CompoundTag> checker) {
        policy = checker;
    }

    private static CompoundTag result(boolean supported, boolean managed, boolean allowed, String code, String reason) {
        CompoundTag out = new CompoundTag();
        out.putBoolean("supported", supported);
        out.putBoolean("managed", managed);
        out.putBoolean("allowed", allowed);
        out.putString("code", code);
        out.putString("reason", reason);
        out.putString("authority", "");
        return out;
    }

    /** 状态仅为此刻只读诊断，不能作为之后一次加工的授权票据。 */
    public static CompoundTag inspect(BlockEntity tile) {
        return evaluate(tile, false);
    }

    public static boolean allowed(BlockEntity tile) {
        // 未登记与其它设备热路径不分配诊断Tag，也不进入脚本/离线文件读取。
        if (!supported(tile) || !WorkshopMenuAccess.managed(tile)) return true;
        return evaluate(tile, true).getBoolean("allowed");
    }

    private static CompoundTag evaluate(BlockEntity tile, boolean advanceSearch) {
        boolean supported = supported(tile);
        if (!supported || !WorkshopMenuAccess.managed(tile)) {
            return result(supported, false, true, "UNMANAGED", "不纳入薪火生产资格管理；沿原有原生规则。");
        }
        if (tile.getLevel() == null || tile.getLevel().isClientSide || tile.isRemoved()
            || tile.getLevel().getServer() == null || !tile.getLevel().getServer().isSameThread()
            || !tile.getLevel().hasChunkAt(tile.getBlockPos())
            || tile.getLevel().getBlockEntity(tile.getBlockPos()) != tile) {
            return result(true, true, false, "INVALID_CONTEXT", "设备当前实体或服务器上下文不可核实；暂缓加工，机内资产保留。");
        }
        BiFunction<BlockEntity, Boolean, CompoundTag> checker = policy;
        if (checker != null) {
            try {
                CompoundTag facts = OfflineStageData.withProductionProofs(tile.getLevel().getServer(), advanceSearch,
                    () -> checker.apply(tile, advanceSearch));
                if (facts != null) {
                    String code = facts.getString("code");
                    String authority = facts.getString("authority");
                    // 拒绝未知/畸形桥接返回值；不以truthy对象或空返回值放行。
                    if ("READY".equals(code) && facts.contains("allowed", 1) && facts.getBoolean("allowed")
                        && UUID.fromString(authority).toString().equals(authority)) {
                        CompoundTag out = result(true, true, true, code, facts.getString("reason"));
                        out.putString("authority", authority);
                        return out;
                    }
                    if (facts.contains("allowed", 1) && !facts.getBoolean("allowed")
                        && ("NO_QUALIFIED_AUTHORITY".equals(code) || "OFFLINE_CHECK_PENDING".equals(code)
                            || (!advanceSearch && "PROOF_NOT_RECHECKED".equals(code)))) {
                        return result(true, true, false, code, facts.getString("reason"));
                    }
                }
            } catch (RuntimeException failure) {
                // 持续失权不刷每tick日志；许可不缓存，下一次仍重新核实。
                long now = System.nanoTime();
                if (nextFailureLog == 0 || now - nextFailureLog >= 0) {
                    nextFailureLog = now + 10_000_000_000L;
                    LOGGER.error("[薪火] 工坊生产资格读取失败，暂缓原生加工，资产保留", failure);
                }
            }
        }
        return result(true, true, false, "POLICY_UNAVAILABLE", "生产资格暂不可核实；暂缓加工，机内资产保留。");
    }
}
