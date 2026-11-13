package cn.xinhuo.compat;

/** Per-press cycle state, not ownership and not a copy of transported items. */
public interface PressCycleAccess {
    boolean xinhuo$cycleValid();
    boolean xinhuo$pausedAtBelt120();
    boolean xinhuo$submittedAtBelt120();
    void xinhuo$markPausedAtBelt120();
    void xinhuo$markSubmittedAtBelt120();
    void xinhuo$clearBelt120();
    void xinhuo$rejectCurrentTick();
}
