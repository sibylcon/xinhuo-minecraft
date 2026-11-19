package cn.xinhuo.region;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;

/** 每世界一份密钥和初始化证据；只在首次启动本练习时创建。 */
public final class SurveyKeyStore {
    private static final String KEY = "xinhuo_field_survey.key";
    private static final String PROOF = "xinhuo_field_survey.init";
    private SurveyKeyStore() {}
    private static byte[] proof(byte[] key) throws IOException {
        try {
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            digest.update("xinhuo-field-survey-key-v1\0".getBytes(StandardCharsets.US_ASCII));
            return digest.digest(key);
        } catch (NoSuchAlgorithmException e) { throw new IOException("SHA-256 unavailable",e); }
    }
    private static void createSynced(Path path,byte[] data) throws IOException {
        try (FileChannel f=FileChannel.open(path,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE,StandardOpenOption.SYNC)) {
            ByteBuffer b=ByteBuffer.wrap(data); while (b.hasRemaining()) f.write(b); f.force(true);
        }
    }
    private static int presence(Path p) throws IOException {
        if (Files.exists(p,LinkOption.NOFOLLOW_LINKS)) return 1;
        if (Files.notExists(p,LinkOption.NOFOLLOW_LINKS)) return 0;
        throw new IOException("key state inaccessible");
    }
    private static byte[] exact(Path p) throws IOException {
        if (!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS) || Files.size(p)!=32) throw new IOException("invalid survey key evidence");
        byte[] data=Files.readAllBytes(p); if (data.length!=32) throw new IOException("invalid survey key evidence");
        return data;
    }
    /** initialize仅允许两文件均不存在且无本进程缓存时；任何单缺或不一致均拒绝。 */
    public static byte[] load(Path dir,byte[] cached,boolean initialize) throws IOException {
        Path k=dir.resolve(KEY), p=dir.resolve(PROOF); int hasKey=presence(k), hasProof=presence(p);
        if (hasKey==0 && hasProof==0) {
            if (cached!=null) throw new IOException("initialized key evidence missing");
            if (!initialize) return null;
            Files.createDirectories(dir); byte[] fresh=new byte[32]; new SecureRandom().nextBytes(fresh);
            // 先写初始化证据。中途崩溃后单文件状态会拒绝再次初始化。
            createSynced(p,proof(fresh)); createSynced(k,fresh);
        } else if (hasKey!=1 || hasProof!=1) throw new IOException("incomplete survey key evidence");
        byte[] value=exact(k), expected=exact(p);
        if (!MessageDigest.isEqual(proof(value),expected)) throw new IOException("survey key mismatch");
        if (cached!=null && !MessageDigest.isEqual(cached,value)) throw new IOException("survey key changed in process");
        return value;
    }
}
