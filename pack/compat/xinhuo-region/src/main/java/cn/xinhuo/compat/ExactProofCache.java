package cn.xinhuo.compat;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;

/** 内容解码产物复用，不是权限缓存；每次完整新读，逐字节比较，不用mtime/TTL。 */
final class ExactProofCache<K, V> {
    static final class TooLarge extends IOException {}
    private record Entry<V>(byte[] bytes, V artifact) {}
    private final int maxEntries;
    private final long maxBytes;
    private final byte[] compareBuffer = new byte[8192];
    private final LinkedHashMap<K, Entry<V>> entries = new LinkedHashMap<>(16, 0.75F, true);
    private long retainedBytes, hits, loads, evictions, bytesRead;

    ExactProofCache(int maxEntries, long maxBytes) {
        if (maxEntries < 1 || maxBytes < 1) throw new IllegalArgumentException("Invalid cache bounds");
        this.maxEntries = maxEntries;
        this.maxBytes = maxBytes;
    }

    /** 主线程、非重入专用；解码回调仅处理字节，无世界/权限操作。artifact出桥前须复制。 */
    V resolve(K key, InputStream fresh, int readLimit, Function<byte[], V> decode) throws IOException {
        if (readLimit < 0 || readLimit == Integer.MAX_VALUE) throw new IllegalArgumentException("Invalid read bound");
        Entry<V> old = entries.get(key);
        ByteArrayOutputStream changed = old == null ? new ByteArrayOutputStream(8192) : null;
        int total = 0;
        while (true) {
            int count = fresh.read(compareBuffer, 0, Math.min(compareBuffer.length, readLimit - total + 1));
            if (count < 0) break;
            if (count == 0) {
                int one = fresh.read();
                if (one < 0) break;
                compareBuffer[0] = (byte) one;
                count = 1;
            }
            int before = total;
            total += count;
            bytesRead += count;
            if (total > readLimit) throw new TooLarge();
            if (changed == null && (total > old.bytes().length
                || !Arrays.equals(old.bytes(), before, total, compareBuffer, 0, count))) {
                changed = new ByteArrayOutputStream(Math.max(8192, total));
                // 此前区间已从本次新鲜流逐字节相等证实，不能用未读旧后缀补齐。
                changed.write(old.bytes(), 0, before);
            }
            if (changed != null) changed.write(compareBuffer, 0, count);
        }
        if (old != null && changed == null && total == old.bytes().length) {
            hits++;
            return old.artifact();
        }
        byte[] bytes = changed == null ? Arrays.copyOf(old.bytes(), total) : changed.toByteArray();
        if (old != null) {
            entries.remove(key);
            retainedBytes -= old.bytes().length;
        }
        loads++;
        V artifact = decode.apply(bytes);
        // 超缓存容量照常计算返回；淘汰只多算，不停机，不撤权。
        if (bytes.length > maxBytes) return artifact;
        while (entries.size() >= maxEntries || retainedBytes + bytes.length > maxBytes) {
            Map.Entry<K, Entry<V>> eldest = entries.entrySet().iterator().next();
            retainedBytes -= eldest.getValue().bytes().length;
            entries.remove(eldest.getKey());
            evictions++;
        }
        entries.put(key, new Entry<>(bytes.clone(), artifact));
        retainedBytes += bytes.length;
        return artifact;
    }

    long hits() { return hits; }
    long loads() { return loads; }
    long evictions() { return evictions; }
    long bytesRead() { return bytesRead; }
    int size() { return entries.size(); }
    long retainedBytes() { return retainedBytes; }
}
