package cn.xinhuo.compat;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 助手名额的纯状态核心：不访问文件、世界或玩家，也不负责提交槽位。
 * 两槽必须完整且逐字节一致；单槽、读错、代数差异均冻结，不猜测提交结果。
 * 注意：索引与区块不是同一持久域；本类不能证明方块存在、已删除或物品保存。
 */
public final class WorkshopAssistantIndex {
    private static final int MAGIC = 0x58484149;
    private static final int VERSION = 1;
    private static final int DIGEST_SIZE = 32;
    private static final int MAX_BYTES = 1_048_576;
    private static final int MAX_ROWS = 4096;
    private static final int MAX_OWNER_LIMIT = 128;
    private static final Pattern DIMENSION = Pattern.compile("[a-z0-9_.-]+:[a-z0-9_./-]+");
    private static final Comparator<Entry> ORDER = Comparator.comparing((Entry e) -> e.owner().toString())
            .thenComparing(e -> e.site().dimension()).thenComparingInt(e -> e.site().x())
            .thenComparingInt(e -> e.site().y()).thenComparingInt(e -> e.site().z())
            .thenComparing(e -> e.instance().toString());

    private WorkshopAssistantIndex() {}

    public enum ReadStatus { ABSENT, PRESENT, ERROR }
    public enum Status { RESERVED, ACTIVE, QUARANTINED, RETIRED }
    public enum OpenStatus { READY, BOTH_ABSENT, FROZEN }

    /** 调用方必须区分可靠的不存在与读取/权限错误；数据只读副本。 */
    public record Slot(ReadStatus status, byte[] bytes) {
        public Slot {
            Objects.requireNonNull(status, "status");
            if ((status == ReadStatus.PRESENT) != (bytes != null)) throw new IllegalArgumentException("槽位状态与内容不一致");
            if (bytes != null && bytes.length > MAX_BYTES) throw new IllegalArgumentException("槽位过大");
            bytes = bytes == null ? null : bytes.clone();
        }
        @Override public byte[] bytes() { return bytes == null ? null : bytes.clone(); }
    }

    public record Site(String dimension, int x, int y, int z) {
        public Site {
            Objects.requireNonNull(dimension, "dimension");
            if (dimension.length() > 160 || !DIMENSION.matcher(dimension).matches()
                    || Math.abs((long) x) > 30_000_000L || Math.abs((long) z) > 30_000_000L
                    || y < -2048 || y > 2047) throw new IllegalArgumentException("坐标或维度无效");
        }
    }

    public record Entry(UUID owner, Site site, UUID instance, Status status) {
        public Entry { Objects.requireNonNull(owner); Objects.requireNonNull(site); Objects.requireNonNull(instance); Objects.requireNonNull(status); }
    }

    /** 包含完整状态的不可变快照；构造仅由校验/变更产生。 */
    public static final class State {
        private final long generation;
        private final List<Entry> entries;
        private State(long generation, List<Entry> entries) {
            if (generation < 0 || entries.size() > MAX_ROWS) throw new IllegalArgumentException("索引范围无效");
            ArrayList<Entry> sorted = new ArrayList<>(entries);
            sorted.sort(ORDER);
            Set<Site> sites = new HashSet<>();
            Set<UUID> instances = new HashSet<>();
            for (Entry entry : sorted) {
                Objects.requireNonNull(entry);
                if ((entry.status() != Status.RETIRED && !sites.add(entry.site())) || !instances.add(entry.instance()))
                    throw new IllegalArgumentException("位置或实例重复");
            }
            this.generation = generation;
            this.entries = List.copyOf(sorted);
        }
        public long generation() { return generation; }
        public List<Entry> entries() { return entries; }
        public long occupied(UUID owner) { Objects.requireNonNull(owner); return entries.stream().filter(e -> e.owner().equals(owner) && e.status() != Status.RETIRED).count(); }
    }

    public record Result(OpenStatus status, State state, String reason) {
        public Result { Objects.requireNonNull(status); Objects.requireNonNull(reason); if ((status == OpenStatus.READY) != (state != null)) throw new IllegalArgumentException("结果不一致"); }
    }

    /** 两槽全无不能自行推断新世界：包括双文件丢失与回滚的可能。 */
    public static Result open(Slot a, Slot b) {
        Objects.requireNonNull(a); Objects.requireNonNull(b);
        if (a.status() == ReadStatus.ABSENT && b.status() == ReadStatus.ABSENT)
            return new Result(OpenStatus.BOTH_ABSENT, null, "两槽均不存在；必须另有可信首次初始化证据");
        if (a.status() != ReadStatus.PRESENT || b.status() != ReadStatus.PRESENT)
            return new Result(OpenStatus.FROZEN, null, "槽缺失或不可读，保留原数据");
        byte[] left = a.bytes(), right = b.bytes();
        if (!Arrays.equals(left, right)) return new Result(OpenStatus.FROZEN, null, "双槽不同，不能猜测新旧或回滚");
        try {
            State decoded = decode(left);
            if (!Arrays.equals(left, encode(decoded))) throw new IllegalArgumentException("非规范编码");
            return new Result(OpenStatus.READY, decoded, "双槽一致且摘要有效");
        } catch (RuntimeException e) {
            return new Result(OpenStatus.FROZEN, null, "内容损坏、未知版本或摘要无效");
        }
    }

    /**
     * 仅供独立可信的首次初始化流程：该标记必须来自外部可审证据，
     * 不能由两槽缺失自动推断。这里不提供写盘或安装实现。
     */
    public static byte[] prepareInitial(Slot a, Slot b, boolean independentlyVerifiedFirstInitialization) {
        if (!independentlyVerifiedFirstInitialization || open(a, b).status() != OpenStatus.BOTH_ABSENT)
            throw new IllegalStateException("首次初始化证据不足");
        return encode(new State(0, List.of()));
    }

    /** 每条保留/活跃/待复核记录都占额；上限须由调用方提供已核的本人当前值。 */
    public static byte[] reserve(State state, UUID owner, Site site, UUID instance, int ownerLimit) {
        Objects.requireNonNull(state); Objects.requireNonNull(owner); Objects.requireNonNull(site); Objects.requireNonNull(instance);
        if (ownerLimit < 1 || ownerLimit > MAX_OWNER_LIMIT || state.occupied(owner) >= ownerLimit || state.entries.size() >= MAX_ROWS)
            throw new IllegalStateException("名额不足或上限不可核");
        ArrayList<Entry> rows = new ArrayList<>(state.entries);
        rows.add(new Entry(owner, site, instance, Status.RESERVED));
        return encode(new State(nextGeneration(state), rows));
    }

    /** 仅登记不确定状态；无论时间经过多久都不释放名额。 */
    public static byte[] quarantine(State state, UUID owner, Site site, UUID instance) {
        if (find(state, owner, site, instance).status() == Status.RETIRED)
            throw new IllegalStateException("退役实例不可重新激活");
        return change(state, owner, site, instance, Status.QUARANTINED);
    }

    /**
     * 方块已与索引对应的判断须由调用方独立证明；区块与索引跨崩溃时须复核。
     * 对复核记录不提供自动恢复路径。
     */
    public static byte[] activateVerifiedReservation(State state, UUID owner, Site site, UUID instance,
                                                      boolean independentlyVerifiedBinding) {
        if (!independentlyVerifiedBinding) throw new IllegalStateException("绑定证据不足");
        Entry entry = find(state, owner, site, instance);
        if (entry.status() != Status.RESERVED) throw new IllegalStateException("非待确认名额");
        return change(state, owner, site, instance, Status.ACTIVE);
    }

    /**
     * 永久保留退役实例墓碑。调用方须先停机、关闭菜单并核对实体空仓及无燃料；
     * 拆除、玩家和区块存档仍非原子，复现的旧实体必须拒绝所有资产操作。
     */
    public static byte[] retireVerified(State state, UUID owner, Site site, UUID instance,
                                        boolean independentlyVerifiedQuiescentAndEmpty) {
        if (!independentlyVerifiedQuiescentAndEmpty || find(state, owner, site, instance).status() != Status.ACTIVE)
            throw new IllegalStateException("退役前态不可核");
        return change(state, owner, site, instance, Status.RETIRED);
    }
    /** 每次实物访问须由调用方核当前索引；缺失/退役/冻结不得作为许可。 */
    public static boolean isActive(State state, UUID owner, Site site, UUID instance) {
        try { return find(state, owner, site, instance).status() == Status.ACTIVE; }
        catch (RuntimeException denied) { return false; }
    }

    private static byte[] change(State state, UUID owner, Site site, UUID instance, Status next) {
        Entry old = find(state, owner, site, instance);
        if (old.status() == next) throw new IllegalStateException("状态未变化");
        ArrayList<Entry> rows = new ArrayList<>(state.entries);
        rows.set(rows.indexOf(old), new Entry(owner, site, instance, next));
        return encode(new State(nextGeneration(state), rows));
    }

    private static Entry find(State state, UUID owner, Site site, UUID instance) {
        Objects.requireNonNull(state); Objects.requireNonNull(owner); Objects.requireNonNull(site); Objects.requireNonNull(instance);
        return state.entries.stream().filter(e -> e.owner().equals(owner) && e.site().equals(site) && e.instance().equals(instance))
                .findFirst().orElseThrow(() -> new IllegalStateException("索引身份不匹配"));
    }
    private static long nextGeneration(State state) {
        if (state.generation == Long.MAX_VALUE) throw new IllegalStateException("索引代数已耗尽");
        return state.generation + 1;
    }

    private static byte[] encode(State state) {
        try {
            ByteArrayOutputStream payloadBytes = new ByteArrayOutputStream();
            DataOutputStream out = new DataOutputStream(payloadBytes);
            out.writeInt(MAGIC); out.writeInt(VERSION); out.writeLong(state.generation); out.writeInt(state.entries.size());
            for (Entry e : state.entries) {
                out.writeLong(e.owner().getMostSignificantBits()); out.writeLong(e.owner().getLeastSignificantBits());
                byte[] dimension = e.site().dimension().getBytes(StandardCharsets.UTF_8);
                out.writeShort(dimension.length); out.write(dimension);
                out.writeInt(e.site().x()); out.writeInt(e.site().y()); out.writeInt(e.site().z());
                out.writeLong(e.instance().getMostSignificantBits()); out.writeLong(e.instance().getLeastSignificantBits());
                out.writeByte(e.status().ordinal());
            }
            out.flush(); byte[] payload = payloadBytes.toByteArray();
            if (payload.length + DIGEST_SIZE > MAX_BYTES) throw new IllegalArgumentException("索引过大");
            ByteArrayOutputStream combined = new ByteArrayOutputStream();
            combined.write(payload); combined.write(sha256(payload)); return combined.toByteArray();
        } catch (IOException e) { throw new IllegalStateException(e); }
    }

    private static State decode(byte[] bytes) {
        if (bytes.length < 20 + DIGEST_SIZE || bytes.length > MAX_BYTES) throw new IllegalArgumentException("长度无效");
        byte[] payload = Arrays.copyOf(bytes, bytes.length - DIGEST_SIZE);
        if (!MessageDigest.isEqual(sha256(payload), Arrays.copyOfRange(bytes, payload.length, bytes.length)))
            throw new IllegalArgumentException("摘要无效");
        try {
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(payload));
            if (in.readInt() != MAGIC || in.readInt() != VERSION) throw new IllegalArgumentException("未知版本");
            long generation = in.readLong(); int count = in.readInt();
            if (generation < 0 || count < 0 || count > MAX_ROWS) throw new IllegalArgumentException("范围无效");
            ArrayList<Entry> rows = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                UUID owner = new UUID(in.readLong(), in.readLong());
                int length = in.readUnsignedShort();
                if (length < 3 || length > 160) throw new IllegalArgumentException("维度长度无效");
                byte[] dimension = in.readNBytes(length);
                if (dimension.length != length) throw new IllegalArgumentException("截断");
                Site site = new Site(new String(dimension, StandardCharsets.UTF_8), in.readInt(), in.readInt(), in.readInt());
                UUID instance = new UUID(in.readLong(), in.readLong());
                int status = in.readUnsignedByte();
                if (status >= Status.values().length) throw new IllegalArgumentException("未知状态");
                rows.add(new Entry(owner, site, instance, Status.values()[status]));
            }
            if (in.available() != 0) throw new IllegalArgumentException("未知尾部");
            return new State(generation, rows);
        } catch (IOException e) { throw new IllegalArgumentException("索引截断", e); }
    }
    private static byte[] sha256(byte[] input) {
        try { return MessageDigest.getInstance("SHA-256").digest(input); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException("SHA-256不可用", e); }
    }
}
