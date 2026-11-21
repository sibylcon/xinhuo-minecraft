package cn.xinhuo.compat;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.Arrays;
import java.util.Objects;
import java.util.UUID;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 双槽索引的保守磁盘适配器。不是区块/玩家文件的跨域事务。
 * 调用方必须证明首次初始化、区块绑定及拆除，异常状态不可自动重建或释放。
 */
public final class WorkshopAssistantIndexStore {
    private static final int MAX_BYTES = 1_048_576;
    private final Path dir, first, second, lock, pending;
    private static final Set<Path> POISONED = ConcurrentHashMap.newKeySet();
    public WorkshopAssistantIndexStore(Path directory) throws IOException {
        dir = Objects.requireNonNull(directory).toRealPath();
        if (!Files.isDirectory(dir)) throw new IOException("助手索引目录不可用");
        first = dir.resolve("assistant-index-a.bin");
        second = dir.resolve("assistant-index-b.bin");
        lock = dir.resolve("assistant-index.lock");
        pending = dir.resolve("assistant-index.pending");
    }
    private WorkshopAssistantIndex.Slot read(Path path) {
        try {
            long size = Files.size(path);
            if (size > MAX_BYTES || size < 0) return new WorkshopAssistantIndex.Slot(WorkshopAssistantIndex.ReadStatus.ERROR, null);
            byte[] bytes = Files.readAllBytes(path);
            if (bytes.length != size || bytes.length > MAX_BYTES) return new WorkshopAssistantIndex.Slot(WorkshopAssistantIndex.ReadStatus.ERROR, null);
            return new WorkshopAssistantIndex.Slot(WorkshopAssistantIndex.ReadStatus.PRESENT, bytes);
        } catch (NoSuchFileException missing) {
            return new WorkshopAssistantIndex.Slot(WorkshopAssistantIndex.ReadStatus.ABSENT, null);
        } catch (IOException | SecurityException error) {
            return new WorkshopAssistantIndex.Slot(WorkshopAssistantIndex.ReadStatus.ERROR, null);
        }
    }
    public WorkshopAssistantIndex.Result inspect() {
        if (POISONED.contains(dir) || !Files.isDirectory(dir)) return frozen();
        try (FileChannel channel = FileChannel.open(lock, StandardOpenOption.CREATE, StandardOpenOption.WRITE);
             FileLock held = channel.tryLock()) {
            if (held == null || POISONED.contains(dir) || read(pending).status() != WorkshopAssistantIndex.ReadStatus.ABSENT) return frozen();
            return WorkshopAssistantIndex.open(read(first), read(second));
        } catch (IOException | SecurityException | java.nio.channels.OverlappingFileLockException error) {
            return frozen();
        }
    }
    private static WorkshopAssistantIndex.Result frozen() {
        return new WorkshopAssistantIndex.Result(WorkshopAssistantIndex.OpenStatus.FROZEN, null, "索引繁忙、不可读或写入不确定");
    }
    /** 外部必须提供独立首装证明；不能根据两个文件不存在推断为首装。 */
    public WorkshopAssistantIndex.Result initialize(boolean firstInstallationVerified) throws IOException {
        return mutate(null, firstInstallationVerified, null);
    }
    public WorkshopAssistantIndex.Result reserve(long expectedGeneration, UUID owner,
            WorkshopAssistantIndex.Site site, UUID instance, int ownerLimit) throws IOException {
        return mutate(expectedGeneration, false,
                state -> WorkshopAssistantIndex.reserve(state, owner, site, instance, ownerLimit));
    }
    public WorkshopAssistantIndex.Result activate(long expectedGeneration, UUID owner,
            WorkshopAssistantIndex.Site site, UUID instance, boolean bindingVerified) throws IOException {
        return mutate(expectedGeneration, false,
                state -> WorkshopAssistantIndex.activateVerifiedReservation(state, owner, site, instance, bindingVerified));
    }
    public WorkshopAssistantIndex.Result quarantine(long expectedGeneration, UUID owner,
            WorkshopAssistantIndex.Site site, UUID instance) throws IOException {
        return mutate(expectedGeneration, false,
                state -> WorkshopAssistantIndex.quarantine(state, owner, site, instance));
    }
    public WorkshopAssistantIndex.Result retire(long expectedGeneration, UUID owner,
            WorkshopAssistantIndex.Site site, UUID instance, boolean quiescentAndEmptyVerified) throws IOException {
        return mutate(expectedGeneration, false,
                state -> WorkshopAssistantIndex.retireVerified(state, owner, site, instance, quiescentAndEmptyVerified));
    }
    @FunctionalInterface private interface Change { byte[] apply(WorkshopAssistantIndex.State state); }
    private WorkshopAssistantIndex.Result mutate(Long expected, boolean firstVerified, Change change) throws IOException {
        // 不创建目录：缺目录必须由明确首装流程负责，避免把损坏当作新世界。
        if (!Files.isDirectory(dir)) throw new IOException("助手索引目录不存在或不可用");
        WorkshopAssistantIndex.Result completed;
        try (FileChannel channel = FileChannel.open(lock, StandardOpenOption.CREATE, StandardOpenOption.WRITE);
             FileLock ignored = channel.tryLock()) {
            if (ignored == null) throw new IOException("助手索引正在使用");
            if (POISONED.contains(dir) || read(pending).status() != WorkshopAssistantIndex.ReadStatus.ABSENT)
                throw new IOException("助手索引存在不确定写入，保持冻结");
            WorkshopAssistantIndex.Slot a = read(first), b = read(second);
            WorkshopAssistantIndex.Result before = WorkshopAssistantIndex.open(a, b);
            byte[] next;
            if (change == null) next = WorkshopAssistantIndex.prepareInitial(a, b, firstVerified);
            else {
                if (before.status() != WorkshopAssistantIndex.OpenStatus.READY || before.state() == null ||
                    expected == null || before.state().generation() != expected)
                    throw new IOException("助手索引异常或代数已变化");
                next = change.apply(before.state());
            }
            if (next.length > MAX_BYTES) throw new IOException("助手索引超出上限");
            // 先持久化待处理标记。异常与重启只冻结，不从双槽一致推断事务已完成。
            POISONED.add(dir);
            try (FileChannel intent = FileChannel.open(pending, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
                intent.write(ByteBuffer.wrap(new byte[] {1}));
                intent.force(true);
            }
            syncDirectory();
            replace(first, next); replace(second, next);
            WorkshopAssistantIndex.Slot afterA = read(first), afterB = read(second);
            WorkshopAssistantIndex.Result after = WorkshopAssistantIndex.open(afterA, afterB);
            if (after.status() != WorkshopAssistantIndex.OpenStatus.READY || !Arrays.equals(afterA.bytes(), next))
                throw new IOException("助手索引写后不一致，保持冻结待复核");
            Files.delete(pending);
            syncDirectory();
            completed = after;
        } catch (java.nio.channels.OverlappingFileLockException busy) {
            throw new IOException("助手索引正在使用", busy);
        } catch (IOException | RuntimeException failure) {
            // 删除标记后的同步/关锁也可能失败；尽力恢复持久标记，本进程始终冻结。
            if (POISONED.contains(dir)) {
                try {
                    if (read(pending).status() == WorkshopAssistantIndex.ReadStatus.ABSENT) {
                        try (FileChannel intent = FileChannel.open(pending, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
                            intent.write(ByteBuffer.wrap(new byte[] {1})); intent.force(true);
                        }
                        syncDirectory();
                    }
                } catch (IOException | RuntimeException ignored) { /* 继续保持进程冻结；重启后无法保证标记已落盘。 */ }
            }
            throw failure;
        }
        // 锁与通道均成功关闭之后才解除整个进程中本路径的熔断。
        POISONED.remove(dir);
        return completed;
    }
    private void syncDirectory() throws IOException {
        try (FileChannel directory = FileChannel.open(dir, StandardOpenOption.READ)) { directory.force(true); }
    }
    private void replace(Path target, byte[] bytes) throws IOException {
        Path temporary = Files.createTempFile(dir, ".assistant-index-", ".tmp");
        try {
            try (FileChannel out = FileChannel.open(temporary, StandardOpenOption.WRITE)) {
                ByteBuffer buffer = ByteBuffer.wrap(bytes);
                while (buffer.hasRemaining()) out.write(buffer);
                out.force(true);
            }
            Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            // 同步目录元数据；不支持的文件系统直接报错，后续读取不猜测。
            syncDirectory();
        } finally {
            Files.deleteIfExists(temporary);
        }
    }
}
