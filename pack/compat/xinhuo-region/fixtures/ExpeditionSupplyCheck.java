import cn.xinhuo.region.ExpeditionSupplyBlockEntity.Sequence;

public class ExpeditionSupplyCheck {
    static void require(boolean ok) { if (!ok) throw new AssertionError(); }
    public static void main(String[] args) {
        for (int mode = 0; mode < 4; mode++) {
            Sequence s = new Sequence();
            require(!s.start(-1) && !s.start(4) && s.start(mode) && !s.start(mode));
            int[] rises = new int[4]; int prior = -1;
            for (int tick = 0; tick < 60; tick++) {
                int side = s.next();
                if (side >= 0 && side != prior) rises[side]++;
                if (tick % 6 < 2) require(side >= 0); else require(side == -1);
                prior = side;
            }
            require(!s.busy() && s.next() == -1);
            require(rises[(mode & 1) == 0 ? 0 : 1] == 2);
            require(rises[(mode & 2) == 0 ? 2 : 3] == 8);
            int total = 0; for (int n : rises) total += n; require(total == 10);
            require(s.start(mode)); s.next(); s.stop(); require(!s.busy() && s.next() == -1);
            require(new Sequence().next() == -1);
        }
        System.out.println("四模式各2+8上升沿、时序、忙时、取消、空闲与新实例通过");
    }
}
