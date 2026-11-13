package cn.xinhuo.compat;

import com.mojang.logging.LogUtils;
import java.util.function.Predicate;
import net.minecraft.world.level.block.entity.BlockEntity;
import org.slf4j.Logger;

/** Synchronous policy bridge. No ownership or stage logic lives here. */
public final class PressAccess {
    private static final Logger LOGGER = LogUtils.getLogger();
    private static volatile Predicate<BlockEntity> policy;

    private PressAccess() {}

    public static void install(Predicate<BlockEntity> checker) {
        policy = checker;
    }

    public static boolean allowed(BlockEntity press) {
        if (press == null || press.getLevel() == null) return false;
        if (press.getLevel().isClientSide) return true;
        Predicate<BlockEntity> checker = policy;
        if (checker == null) return false;
        try {
            return checker.test(press);
        } catch (RuntimeException failure) {
            LOGGER.error("[薪火] 压机权限读取失败，拒绝本次加工", failure);
            return false;
        }
    }
}
