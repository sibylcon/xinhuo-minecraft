import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const request = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const runtime = path.join(request.root, 'work/continuous/pi-runtime');
const sdk = await import(pathToFileURL(path.join(runtime, 'node_modules/@earendil-works/pi-coding-agent/dist/index.js')));
const officialProvider = await import(pathToFileURL(path.join(runtime, 'commandcode-provider.ts')));
const agentDir = path.join(request.run_dir, 'pi-agent');
fs.mkdirSync(agentDir, { recursive: true });
const credentials = JSON.parse(fs.readFileSync(request.credential_file, 'utf8'));
const modelRuntime = await sdk.ModelRuntime.create({
  authPath: path.join(agentDir, 'auth.json'),
  modelsPath: null,
  modelsStorePath: path.join(agentDir, 'models-cache.json'),
  refreshOnCreate: false,
});
const catalog = (await officialProvider.loadModels()).filter(model => model.id === request.model);
if (catalog.length !== 1) throw new Error('已授权DeepSeek模型未出现在官方目录');
modelRuntime.registerNativeProvider(officialProvider.commandCodeProvider(catalog));
await modelRuntime.setRuntimeApiKey('command-code', credentials.apiKey);
credentials.apiKey = '';
const settingsManager = sdk.SettingsManager.create(request.root, agentDir);
const resourceLoader = new sdk.DefaultResourceLoader({
  cwd: request.root,
  agentDir,
  settingsManager,
  noExtensions: true,
  noSkills: true,
  noPromptTemplates: true,
  noThemes: true,
  noContextFiles: true,
  systemPrompt: '你是薪火项目研发执行者。全程中文，遵守用户授权与提供的AGENTS。只完成当前任务，按明确文件范围修改，保留其他成果。真实执行测试，禁止伪造结果。测试、Git、正式环境和模型调用的权限以本次任务为准。',
});
await resourceLoader.reload();
const sessionManager = sdk.SessionManager.create(request.root, path.join(request.run_dir, 'sessions'));
const { session } = await sdk.createAgentSession({
  cwd: request.root, agentDir, modelRuntime, settingsManager, resourceLoader,
  sessionManager, model: catalog[0], thinkingLevel: 'medium',
  tools: ['read', 'bash', 'edit', 'write', 'grep', 'find', 'ls'],
});
const emit = event => process.stdout.write(JSON.stringify(event) + '\n');
emit({ type: 'thread.started', thread_id: sessionManager.getSessionId() });
let usage = { input_tokens: 0, output_tokens: 0, cached_input_tokens: 0 };
let turns = 0;
const commands = new Map();
session.subscribe(event => {
  if (event.type === 'tool_execution_end' && event.toolName === 'bash' && !event.isError) {
    emit({ type: 'item.completed', item: { type: 'command_execution', command: commands.get(event.toolCallId) ?? '', exit_code: 0 } });
  }
  if (event.type === 'tool_execution_start') {
    emit({ type: 'xinhuo.tool', tool: event.toolName, command: event.args?.command ?? '' });
    if (event.toolName === 'bash') commands.set(event.toolCallId, event.args.command);
    if (event.toolName === 'bash') sessionManager.appendCustomEntry('xinhuo.command', { command: event.args.command });
  }
  if (event.type === 'message_end' && event.message.role === 'assistant') {
    const message = event.message;
    const current = message.usage ?? {};
    // Pi的input为非缓存输入，外部统一为含缓存总输入，费用保持未知。
    usage.input_tokens += (current.input ?? 0) + (current.cacheRead ?? 0) + (current.cacheWrite ?? 0);
    usage.output_tokens += current.output ?? 0;
    usage.cached_input_tokens += current.cacheRead ?? 0;
    turns += 1;
    emit({ type: 'turn.completed', usage });
    if (turns >= request.max_turns) void session.abort();
  }
});
const abort = () => { void session.abort(); };
process.on('SIGTERM', abort);
process.on('SIGINT', abort);
try {
  sessionManager.appendCustomEntry('xinhuo.task', { id: request.task_id, model: request.model });
  await session.prompt(request.prompt);
  const last = session.messages.filter(message => message.role === 'assistant').at(-1);
  const text = session.getLastAssistantText() ?? '';
  emit({ type: 'result', finalText: text, usage, sessionId: sessionManager.getSessionId() });
  if (['error', 'aborted', 'length'].includes(last?.stopReason)) {
    process.stderr.write(last.errorMessage ?? `Pi结束状态 ${last.stopReason}`);
    process.exitCode = 1;
  }
} finally {
  session.dispose();
  await modelRuntime.settleCredentialWrites();
}
