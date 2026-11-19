import cn.xinhuo.region.SurveyStateRules;
import java.util.UUID;
public final class FS1StateCheck {
 public static void main(String[] args) {
  byte[] key=new byte[32]; java.util.Arrays.fill(key,(byte)7);
  UUID target=UUID.randomUUID(), copy=UUID.randomUUID(), sid=UUID.randomUUID();
  String sig=SurveyStateRules.signature(key,target,sid,0);
  check(SurveyStateRules.trusted(key,target,sid.toString(),0,sig)); // 活跃或过期身份相同
  check(SurveyStateRules.needsCleanup(SurveyStateRules.trusted(key,target,sid.toString(),0,sig),false));
  check(!SurveyStateRules.needsCleanup(SurveyStateRules.trusted(key,copy,sid.toString(),0,sig),false));
  check(!SurveyStateRules.needsCleanup(true,true));
  check(!SurveyStateRules.trusted(key,copy,sid.toString(),0,sig));
  check(!SurveyStateRules.trusted(key,target,"broken",0,sig));
  check(!SurveyStateRules.trusted(key,target,sid.toString(),2,sig));
  check(!SurveyStateRules.trusted(key,target,sid.toString(),0,""));
  Object serverA=new Object(), serverB=new Object(), old=new Object(), current=new Object();
  check(SurveyStateRules.sameContext(serverA,serverA,old,old));
  check(!SurveyStateRules.sameContext(serverA,serverB,old,old));
  check(!SurveyStateRules.sameContext(serverA,serverA,old,current));
  check(!SurveyStateRules.sameContext(serverA,serverA,current,old)); // 迟到事件
  check(!SurveyStateRules.acceptsEpoch(2,1));
  check(SurveyStateRules.acceptsEpoch(1,2) && SurveyStateRules.changesEpoch(1,2));
  check(!SurveyStateRules.changesEpoch(2,2));
  check(!SurveyStateRules.killedTarget(target,target,false,true)); // 卸载或取消
  check(!SurveyStateRules.killedTarget(target,target,true,false)); // 复活
  check(!SurveyStateRules.killedTarget(target,copy,true,true)); // 乘客
  check(SurveyStateRules.killedTarget(target,target,true,true));
  System.out.println("19项纯状态反例通过");
 }
 static void check(boolean v) { if(!v) throw new AssertionError(); }
}
