import cn.xinhuo.region.SurveyKeyStore;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.Arrays;

public final class FS1KeyStoreCheck {
    static int checks;
    static void yes(boolean b) { if (!b) throw new AssertionError(); checks++; }
    static void rejects(Path p,byte[] cache) throws Exception {
        try { SurveyKeyStore.load(p,cache,true); throw new AssertionError("unexpected acceptance"); }
        catch (IOException expected) { checks++; }
    }
    static byte[] proof(byte[] k) throws Exception {
        var d=MessageDigest.getInstance("SHA-256"); d.update("xinhuo-field-survey-key-v1\0".getBytes(StandardCharsets.US_ASCII)); return d.digest(k);
    }
    public static void main(String[] args) throws Exception {
        Path root=Files.createTempDirectory(Path.of("/tmp"),"fs1-key-fixture-");
        Path k=root.resolve("xinhuo_field_survey.key"), p=root.resolve("xinhuo_field_survey.init");
        try {
            yes(SurveyKeyStore.load(root,null,false)==null);
            yes(!Files.exists(k) && !Files.exists(p));
            byte[] original=SurveyKeyStore.load(root,null,true);
            yes(original.length==32 && Files.size(k)==32 && Files.size(p)==32);
            yes(Arrays.equals(original,SurveyKeyStore.load(root,null,true)));
            yes(Arrays.equals(original,SurveyKeyStore.load(root,original,true)));
            Files.delete(k); rejects(root,null); yes(!Files.exists(k));
            Files.write(k,original); Files.delete(p); rejects(root,null); yes(!Files.exists(p));
            Files.write(p,proof(original)); byte[] corrupt=original.clone(); corrupt[0]^=1; Files.write(k,corrupt);
            rejects(root,null); rejects(root,original);
            Files.write(k,original); Files.write(p,new byte[4]); rejects(root,null);
            Files.write(p,proof(original)); Files.write(k,new byte[4]); rejects(root,null);
            Files.write(k,original); Files.write(p,proof(original));
            byte[] replacement=original.clone(); replacement[1]^=1; Files.write(k,replacement); Files.write(p,proof(replacement));
            rejects(root,original); // 两文件一致替换也不能骗过本进程缓存
            yes(Arrays.equals(replacement,SurveyKeyStore.load(root,null,true))); // 重启后成对替换不可区分
            Files.delete(k); Files.delete(p); rejects(root,original); // 当前进程已知初始化
            yes(SurveyKeyStore.load(root,null,true).length==32); // 两证据全失且缓存全失不可区分首次
            Files.delete(k); Files.write(p,new byte[7]); rejects(root,null); // 初始化中途残留
            System.out.println(checks+"项合成文件生命周期检查通过");
        } finally { Files.deleteIfExists(k); Files.deleteIfExists(p); Files.delete(root); }
    }
}
