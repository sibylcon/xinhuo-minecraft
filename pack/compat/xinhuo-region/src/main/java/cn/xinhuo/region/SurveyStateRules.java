package cn.xinhuo.region;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** 无游戏对象依赖的本场来源和代次判断。 */
public final class SurveyStateRules {
    private SurveyStateRules() {}
    public static String signature(byte[] key, UUID entity, UUID session, int slot) {
        if (key==null || key.length!=32 || entity==null || session==null || (slot!=0 && slot!=1)) throw new IllegalArgumentException("invalid survey identity");
        try {
            Mac mac=Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(key,"HmacSHA256"));
            return java.util.HexFormat.of().formatHex(mac.doFinal(("FS1/v2/"+entity+"/"+session+"/"+slot).getBytes(StandardCharsets.US_ASCII)));
        } catch (java.security.GeneralSecurityException ex) { throw new IllegalStateException(ex); }
    }
    public static boolean trusted(byte[] key, UUID entity, String session, int slot, String signature) {
        try {
            UUID sid=UUID.fromString(session);
            if (!sid.toString().equals(session) || signature==null || !signature.matches("[0-9a-f]{64}")) return false;
            return MessageDigest.isEqual(signature(key,entity,sid,slot).getBytes(StandardCharsets.US_ASCII),signature.getBytes(StandardCharsets.US_ASCII));
        } catch (RuntimeException ex) { return false; }
    }
    public static boolean sameContext(Object expectedServer,Object actualServer,Object expectedPlayer,Object actualPlayer) {
        return expectedServer!=null && expectedServer==actualServer && expectedPlayer!=null && expectedPlayer==actualPlayer;
    }
    public static boolean needsCleanup(boolean trusted,boolean live) { return trusted && !live; }
    public static boolean acceptsEpoch(long current,long incoming) { return incoming>=current; }
    public static boolean changesEpoch(long current,long incoming) { return incoming>current; }
    public static boolean killedTarget(UUID expected, UUID observed, boolean killedRemoval, boolean dead) {
        return expected!=null && expected.equals(observed) && killedRemoval && dead;
    }
}
