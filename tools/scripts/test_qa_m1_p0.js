// 对真实QA源码作内存导出，只验证失败保存、状态协议和诊断分段。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../scenarios/qa_m1.js'), 'utf8');
const marker = "  try{\n    if (phase==='setup')";
assert.equal(source.split(marker).length, 2);
const instrumented = source.replace(marker,
  "  globalThis.testQA={fail,cleanup,measurementWindow,onPre,pulse};\n" +
  "  if (phase==='__export') return 1;\n" + marker);

function fixture(options = {}) {
  let command;
  let clock = 3000000000;
  let tick = 11;
  const writes = new Map();
  const classes = new Map();
  const players = [];
  const playerList = {
    getPlayers: () => ({contains: player => players.includes(player)}),
    remove: player => players.splice(players.indexOf(player), 1)
  };
  const server = {getTickCount: () => tick, getPlayerList: () => playerList,
    getTickTimesNanos: () => Array(100).fill(1000000),
    getAllLevels: () => ({iterator: () => ({hasNext: () => false})}),
    overworld: () => {throw Error('setup injection');}};
  const builder = {then: () => builder, requires: () => builder,
    executes: callback => {command = callback; return builder;}};
  const context = {
    LDScenarioRun: options.diagnostic
      ? {id: 'fixture-run', kind: 'qa_m1_diagnostic', measurement_wait_seconds: 45}
      : {id: 'fixture-run', kind: 'qa_m1_load'},
    Java: {loadClass: name => {
      if (name.endsWith('EventPriority')) return {HIGHEST: {}};
      if (name.endsWith('Ticker')) return {systemTicker: () => ({read: () => {
        clock += options.stepNs || 0;
        return clock;
      }})};
      if (name.endsWith('Objects')) return {equals: (a, b) => a === b};
      if (name.endsWith('StringArgumentType')) return {word: () => ({})};
      if (!classes.has(name)) classes.set(name, class {});
      return classes.get(name);
    }},
    NativeEvents: {onEvent: () => {}},
    ServerEvents: {tick: () => {}, commandRegistry: callback => callback({
      register: () => {}, commands: {literal: () => builder, argument: () => builder}})},
    JsonIO: {write: (name, value) => {
      if (options.writeFailure && name.endsWith('scenario-failure.json')) throw Error('disk injection');
      writes.set(name, JSON.parse(JSON.stringify(value)));
    }},
    LDCollections: {info: () => [{id: 'cobblestone', count: 3}, {id: 'wheat', count: 2}]},
    LDLevel: {stage: () => 1, xp: () => 94},
    LDShop: {balance: () => 5, snapshot: () => ({})},
    LDTest: {cleanup: () => options.cleanupFailure ? ['cleanup injection'] : []}
  };
  vm.createContext(context);
  vm.runInContext(instrumented, context);
  const invoke = phase => command({source: {server}, getArgument: () => phase});
  invoke('__export');
  const s = context.QAM1;
  function actors() {
    for (let i = 0; i < 5; i++) {
      const Player = context.Java.loadClass('net.minecraft.server.level.ServerPlayer');
      const p = Object.assign(new Player(), {
        uuid: 'actor-' + i, tickCount: 11,
        isCreative: () => false, isSpectator: () => false,
        serverLevel: () => ({dimension: 'liandong:hunting'}), getInventory: () => ({}),
        getHealth: () => options.alive || i ? 20 : 0, isAlive: () => Boolean(options.alive || i)
      });
      players.push(p);
      s.actors.push({name: 'QAM1_' + i, p, readyTick: 0, role: i < 3 ? 'gather' : 'hunt',
        conn: {isConnected: () => true, channel: () => ({readOutbound: () => null,
          outboundMessages: () => ({size: () => 0})})},
        keepReceived: 2, keepReplied: 2, teleportAck: 1,
        buffersReleased: 0, drained: 9, maxQueue: 0});
    }
  }
  function measuring() {
    actors();
    Object.assign(s, {active: true, measuring: true, startNs: 1000000000,
      startEpoch: 100000, startTick: 10, lastTick: 10, preTick: 11,
      bins: [{QAM1_0: {mine: 12}}], minuteSnapshots: [{bin: 0}], production: [7],
      furnaces: [{total: 7, refilled: 1}], samples: [[10, 1000000000, 1050000000, 1000000]]});
  }
  function begin() {
    actors();
    s.active = true;
    invoke('measure_begin');
  }
  function sample() {
    context.testQA.onPre({getServer: () => server});
    context.testQA.pulse();
    tick++;
  }
  return {context, s, writes, invoke, measuring, begin, sample, server, advance: () => {clock += 1000000000;}};
}

let tested = 0;
function test(name, callback) {
  callback();
  tested++;
  process.stdout.write('通过 ' + name + '\n');
}

test('pulse死亡保存五人末态、分钟数据、完整样本和未配对Pre', () => {
  const f = fixture();
  f.measuring();
  f.context.testQA.pulse();
  const evidence = f.writes.get('kubejs/exported/scenario-failure.json');
  const status = f.writes.get('kubejs/exported/scenario-status.json');
  assert.match(evidence.failure.message, /掉线或死亡/);
  assert.equal(evidence.actors.length, 5);
  assert.equal(evidence.actors[0].state.health, 0);
  assert.equal(evidence.actors[0].state.online, true);
  assert.equal(evidence.minuteActions[0].QAM1_0.mine, 12);
  assert.equal(evidence.minuteProduction[0], 7);
  assert.equal(evidence.minuteSnapshots.length, 1);
  assert.equal(evidence.rawTickSamples.length, 1);
  assert.equal(evidence.pendingPreTick, 11);
  assert.equal(evidence.measurement_window.lastCompleteTick, 10);
  assert.equal(evidence.cleanup.attempted, true);
  assert.equal(status.state, 'failed');
  assert.equal(status.failure.cleanup.attempted, true);
  const end = status.measurement_window.endEpochMs;
  f.advance();
  f.context.testQA.fail('later', Error('later cause'));
  assert.equal(f.writes.get('kubejs/exported/scenario-status.json').measurement_window.endEpochMs, end);
  assert.match(f.s.failureEvidence.failure.message, /掉线或死亡/);
});

test('证据写失败和清理失败同步到最终失败信号', () => {
  const f = fixture({writeFailure: true, cleanupFailure: true});
  f.measuring();
  f.context.testQA.pulse();
  const status = f.writes.get('kubejs/exported/scenario-status.json');
  assert.ok(status.failure.evidenceWriteErrors.length >= 2);
  assert.match(status.failure.cleanup.errors[0], /cleanup injection/);
  assert.equal(f.writes.has('kubejs/exported/scenario-failure.json'), false);
});

test('setup初始异常和零样本明确保存空窗口', () => {
  const f = fixture();
  f.invoke('setup');
  const evidence = f.writes.get('kubejs/exported/scenario-failure.json');
  assert.match(evidence.failure.message, /setup injection/);
  assert.equal(evidence.measurement_window.startEpochMs, null);
  assert.equal(evidence.measurement_window.lastCompleteTick, null);
  assert.equal(evidence.rawTickSamples.length, 0);
  assert.equal(evidence.cleanup.attempted, true);
});

test('onPre不连续失败保留已有完整tick', () => {
  const f = fixture();
  f.measuring();
  f.context.testQA.onPre({getServer: () => ({})});
  assert.equal(f.s.failureEvidence, undefined);
  f.context.testQA.onPre({getServer: () => f.server});
  const evidence = f.writes.get('kubejs/exported/scenario-failure.json');
  assert.match(evidence.failure.message, /上一 tick 缺少尾回调/);
  assert.equal(evidence.rawTickSamples[0][0], 10);
  assert.equal(evidence.pendingPreTick, 11);
});

test('诊断窗口逐tick对齐原生环、场景尾和分段时钟', () => {
  const f = fixture({diagnostic: true, alive: true, stepNs: 1000});
  f.begin();
  f.sample();
  f.sample();
  assert.equal(f.writes.get('kubejs/exported/scenario-status.json').measurement_window.requestedSeconds, 45);
  f.invoke('diagnostic_end');
  const {checks, notes, error} = f.writes.get('kubejs/exported/scenario.json');
  assert.equal(error, '');
  assert.equal(checks['诊断分段与原始逐tick样本对齐'], true);
  const window = notes['短窗口'];
  assert.deepEqual(window.sampleColumns, ['tick', 'preNs', 'tailNs', 'nativeNs']);
  assert.deepEqual(window.rawTickSamples.map(row => row[0]), [11, 12]);
  const timing = window.diagnosticTiming;
  assert.deepEqual(timing.segmentColumns,
    ['tick', 'scenarioTailStartNs', 'preHeartbeatNs', 'drainNs', 'gatherNs', 'huntNs', 'furnaceNs', 'snapshotNs']);
  const [first, second] = timing.rawSegmentSamples;
  assert.deepEqual([first[0], second[0]], [11, 12]);
  assert.ok(first[2] > 0 && first[3] > 0 && first[4] > 0 && first[5] > 0 && first[7] > 0);
  assert.equal(first[6], 0);
  assert.equal(second[2], 0);
  assert.equal(second[7], 0);
  assert.equal(window.endNs, window.rawTickSamples[1][2]);
});

test('诊断失败保存完整分段且常规路径没有分段', () => {
  for (const diagnostic of [false, true]) {
    const f = fixture({diagnostic, alive: true, stepNs: 1000});
    f.begin();
    f.sample();
    f.s.actors[0].p.isAlive = () => false;
    f.sample();
    const evidence = f.writes.get('kubejs/exported/scenario-failure.json');
    assert.equal(evidence.measurement_window.requestedSeconds, diagnostic ? 45 : 900);
    assert.equal(evidence.rawTickSamples.length, 1);
    assert.equal(evidence.pendingPreTick, 12);
    if (diagnostic) assert.equal(evidence.diagnosticTiming.rawSegmentSamples.length, 1);
    else assert.equal(evidence.diagnosticTiming, undefined);
  }
});
process.stdout.write('共通过 ' + tested + ' 组确定性反证，未启动游戏。\n');
