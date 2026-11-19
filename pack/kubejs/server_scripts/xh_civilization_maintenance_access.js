// 资格接口的关闭态契约。没有事件、玩家读取、证书或任何现有消费者接线。
var XHMaintenance = (() => {
  // JVM 静态代数跨脚本作用域；仅表示同进程关闭态，不代表可信时间或持久 epoch。
  var modeBridge = null, disabledToken = null;
  try {
    modeBridge = Java.loadClass('cn.xinhuo.compat.OfflineStageData');
    disabledToken = String(modeBridge.beginDisabledMode());
  } catch (err) { modeBridge = null; disabledToken = null; }
  function token() { return disabledToken; }
  function isDisabled(candidate) {
    try { return !!modeBridge && !!disabledToken && candidate === disabledToken && modeBridge.isDisabledModeCurrent(candidate); }
    catch (err) { return false; }
  }
  function resolve(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
      return {status:'UNKNOWN', reason:'INVALID_INPUT'};
    if (input.enabled === false && isDisabled(disabledToken)) return {status:'DISABLED', stage:input.baseStage};
    // 未定义可信时间、迁移、维护事务和 v2 证书前不赋予启用资格。
    if (input.enabled === true) return {status:'UNKNOWN', reason:'ENABLEMENT_INCOMPLETE'};
    return {status:'UNKNOWN', reason:'INVALID_MODE'};
  }
  // 同一个函数对象；将来两端接线仍须先完成证书和时钟迁移。
  return {resolve:resolve, online:resolve, offline:resolve, token:token, isDisabled:isDisabled};
})();
