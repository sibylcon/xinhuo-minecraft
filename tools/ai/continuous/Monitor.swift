import AppKit
import Darwin
import Foundation
import SwiftUI

struct TaskRow: Identifiable {
    var id: String
    var title: String
    var status: String
    var summary: String
    var evidence: String
    var report: String
}

struct UsageRow: Identifiable {
    var id: String { model }
    var model: String
    var calls: Int
    var input: Int
    var output: Int
    var cached: Int
    var cost: Double?
    var unknownCalls: Int
}

struct CommandResult: Sendable {
    var succeeded: Bool
    var text: String
}

@MainActor
final class MonitorModel: ObservableObject {
    let root: URL
    @Published var status = "尚未启动"
    @Published var currentTask = ""
    @Published var currentTitle = ""
    @Published var phase = "等待启动"
    @Published var model = "尚未分配"
    @Published var message = ""
    @Published var updatedAt = ""
    @Published var nextTask = ""
    @Published var tasks: [TaskRow] = []
    @Published var usage: [UsageRow] = []
    @Published var events: [String] = []
    @Published var blockers: [String] = []
    @Published var connectionIssue = ""
    @Published var commandOutput = ""
    @Published var busy = false
    @Published var showDetails = false
    @Published var selectedTask: TaskRow?
    @Published var chatText = ""
    @Published var chatMessages: [String] = []
    private var timer: Timer?

    init() {
        let arguments = CommandLine.arguments
        let option = arguments.firstIndex(of: "--root")
        let argumentRoot = option.flatMap { index in
            index + 1 < arguments.count ? arguments[index + 1] : nil
        }
        let configuredRoot = argumentRoot ?? Bundle.main.object(forInfoDictionaryKey: "XinhuoRoot") as? String
        root = URL(fileURLWithPath: configuredRoot ?? "/Users/tirn/Documents/minecraft").standardizedFileURL
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in self?.refresh() }
        }
    }

    private func string(_ value: Any?, fallback: String = "") -> String {
        guard let value, !(value is NSNull) else { return fallback }
        return value as? String ?? String(describing: value)
    }

    private func number(_ value: Any?) -> Int {
        (value as? NSNumber)?.intValue ?? Int(string(value)) ?? 0
    }

    private func lines(_ value: Any?) -> [String] {
        if let rows = value as? [String] { return rows }
        if let rows = value as? [Any] {
            return rows.map { row in
                guard let object = row as? [String: Any] else { return string(row) }
                return string(object["message"] ?? object["reason"] ?? object["summary"], fallback: string(row))
            }
        }
        let text = string(value)
        return text.isEmpty ? [] : [text]
    }

    func refresh() {
        let messages = root.appendingPathComponent("work/continuous/chat/messages")
        if let files = try? FileManager.default.contentsOfDirectory(at: messages, includingPropertiesForKeys: nil) {
            chatMessages = files.sorted { $0.lastPathComponent < $1.lastPathComponent }.suffix(40).compactMap { file in
                guard let data = try? Data(contentsOf: file),
                      let row = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let text = row["text"] as? String else { return nil }
                return ((row["role"] as? String) == "user" ? "你\n" : "薪火\n") + text
            }
        }
        let file = root.appendingPathComponent("work/continuous/status.json")
        do {
            let data = try Data(contentsOf: file)
            guard let document = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                connectionIssue = "进度文件格式异常，保留上次读取的内容。"
                return
            }
            status = string(document["status"], fallback: "状态待核实")
            currentTask = string(document["current_task"])
            currentTitle = string(document["current_title"])
            phase = string(document["phase"], fallback: "等待任务")
            model = string(document["model"], fallback: "尚未分配")
            message = string(document["message"])
            updatedAt = string(document["updated_at"])
            nextTask = string(document["next_task"])
            tasks = (document["tasks"] as? [[String: Any]] ?? []).enumerated().map { index, row in
                TaskRow(id: string(row["id"], fallback: "任务\(index + 1)"),
                        title: string(row["title"]), status: string(row["status"]),
                        summary: string(row["summary"]), evidence: string(row["evidence_level"], fallback: "未测"),
                        report: string(row["report"]))
            }
            usage = (document["usage"] as? [[String: Any]] ?? []).map { row in
                UsageRow(model: string(row["model"], fallback: "模型待核实"), calls: number(row["calls"]),
                         input: number(row["input_tokens"]), output: number(row["output_tokens"]),
                         cached: number(row["cached_tokens"]), cost: (row["cost_usd"] as? NSNumber)?.doubleValue,
                         unknownCalls: number(row["unknown_usage_calls"]))
            }
            events = Array(lines(document["events"]).suffix(30))
            blockers = lines(document["blockers"])
            connectionIssue = ""
            let pid = number(document["pid"])
            if pid > 0 && kill(pid_t(pid), 0) != 0 && errno != EPERM {
                connectionIssue = "后台进程已结束。这里保留的是上次进度，可点击恢复重新核实。"
            }
        } catch {
            connectionIssue = FileManager.default.fileExists(atPath: file.path)
                ? "暂时读不到进度，保留上次读取的内容。\(error.localizedDescription)"
                : "尚未收到后台进度。点击启动后会自动刷新。"
        }
    }

    func command(_ action: String) {
        guard !busy else { return }
        busy = true
        commandOutput = "正在处理…"
        let directory = root
        Task {
            let result = await Task.detached(priority: .userInitiated) {
                let process = Process()
                process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
                process.arguments = [directory.appendingPathComponent("tools/ai/continuous/runner.py").path, action]
                process.currentDirectoryURL = directory
                let pipe = Pipe()
                process.standardOutput = pipe
                process.standardError = pipe
                do {
                    try process.run()
                    let data = pipe.fileHandleForReading.readDataToEndOfFile()
                    process.waitUntilExit()
                    let text = String(data: data, encoding: .utf8) ?? "输出无法读取"
                    return CommandResult(succeeded: process.terminationStatus == 0,
                                         text: String(text.suffix(6_000)))
                } catch {
                    return CommandResult(succeeded: false, text: error.localizedDescription)
                }
            }.value
            commandOutput = result.succeeded
                ? (result.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "操作已提交" : result.text)
                : "操作失败\n\(result.text)"
            busy = false
            refresh()
        }
    }

    func openProject() { NSWorkspace.shared.open(root) }

    func sendChat() {
        let text = chatText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !busy else { return }
        chatText = ""
        busy = true
        let directory = root
        Task {
            let result = await Task.detached {
                let process = Process()
                process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
                process.arguments = [directory.appendingPathComponent("tools/ai/continuous/chat.py").path]
                process.currentDirectoryURL = directory
                let input = Pipe()
                let output = Pipe()
                process.standardInput = input
                process.standardOutput = output
                process.standardError = output
                do {
                    try process.run()
                    try input.fileHandleForWriting.write(contentsOf: Data(text.utf8))
                    try input.fileHandleForWriting.close()
                    let data = output.fileHandleForReading.readDataToEndOfFile()
                    process.waitUntilExit()
                    return String(data: data, encoding: .utf8) ?? "消息结果暂时无法读取"
                } catch { return error.localizedDescription }
            }.value
            commandOutput = result
            busy = false
            refresh()
        }
    }

    func openReports() {
        let reports = root.appendingPathComponent("tools/reports/continuous")
        NSWorkspace.shared.open(FileManager.default.fileExists(atPath: reports.path) ? reports : root)
    }

    func openReport(_ row: TaskRow) {
        guard !row.report.isEmpty else { openReports(); return }
        let target = row.report.hasPrefix("/")
            ? URL(fileURLWithPath: row.report).standardizedFileURL
            : root.appendingPathComponent(row.report).standardizedFileURL
        guard target.path.hasPrefix(root.path + "/"), FileManager.default.fileExists(atPath: target.path) else {
            commandOutput = "这项记录暂时没有可打开的本地报告。"
            return
        }
        NSWorkspace.shared.open(target)
    }
}

struct MonitorView: View {
    @ObservedObject var monitor: MonitorModel
    private let accent = Color(red: 0.16, green: 0.42, blue: 0.36)

    private var completedCount: Int { monitor.tasks.filter { $0.status == "已完成" }.count }
    private var pendingCount: Int { monitor.tasks.filter { $0.status == "待办" }.count }
    private var phaseLabel: String {
        switch monitor.phase {
        case "开发": return "正在修改和自测"
        case "测试": return "正在运行检查"
        case "独立复核": return "正在独立检查结果"
        case "保存已验收成果": return "正在保存成果"
        case "检查队列": return "正在选择下一项"
        default: return monitor.phase
        }
    }
    private func modelLabel(_ raw: String) -> String {
        if raw.contains("deepseek") { return "DeepSeek" }
        if raw.contains("gpt") { return "Codex" }
        return raw == "待返回" ? "用量尚未返回" : raw
    }
    private func taskColor(_ task: TaskRow) -> Color {
        task.status == "已完成" ? accent : task.status == "阻塞" ? .orange : .secondary
    }

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Text("薪火").font(.title2.weight(.semibold))
                    Spacer()
                    Circle().fill(monitor.status == "运行中" ? accent : Color.orange).frame(width: 7, height: 7)
                    Text(monitor.status).font(.caption).foregroundStyle(.secondary)
                }
                HStack(spacing: 18) {
                    Text("已完成 \(completedCount)").foregroundStyle(accent)
                    Text("待办 \(pendingCount)").foregroundStyle(.secondary)
                }.font(.callout)
                Divider()
                Text("研发任务").font(.caption.weight(.medium)).foregroundStyle(.secondary)
                ScrollView {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(monitor.tasks) { task in
                            Button {
                                monitor.selectedTask = task
                            } label: {
                                HStack(alignment: .top, spacing: 10) {
                                    Image(systemName: task.status == "已完成" ? "checkmark.circle.fill" : task.status == "阻塞" ? "exclamationmark.circle" : "circle")
                                        .foregroundStyle(taskColor(task)).padding(.top, 2)
                                    VStack(alignment: .leading, spacing: 5) {
                                        Text(task.title).font(.callout.weight(task.id == monitor.currentTask ? .semibold : .regular))
                                            .foregroundStyle(.primary).multilineTextAlignment(.leading)
                                        Text(task.status).font(.caption).foregroundStyle(taskColor(task))
                                    }
                                    Spacer(minLength: 0)
                                }.padding(12).frame(maxWidth: .infinity, alignment: .leading)
                                    .background(task.id == monitor.currentTask ? accent.opacity(0.09) : Color.clear)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                            }.buttonStyle(.plain)
                        }
                    }
                }
                Spacer(minLength: 0)
                if !monitor.blockers.isEmpty {
                    Label("\(monitor.blockers.count) 项待解决", systemImage: "exclamationmark.circle")
                        .font(.callout).foregroundStyle(.orange)
                }
                Button("用量与运行记录") { monitor.showDetails = true }.buttonStyle(.plain).foregroundStyle(.secondary)
                Button("打开项目文件") { monitor.openProject() }.buttonStyle(.plain).foregroundStyle(.secondary)
            }.padding(22).frame(width: 278).background(Color(nsColor: .controlBackgroundColor))
            Divider()
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(monitor.currentTitle.isEmpty ? "薪火研发" : monitor.currentTitle).font(.title3.weight(.semibold))
                        Text([phaseLabel, modelLabel(monitor.model)].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.callout).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if monitor.status.contains("暂停") || monitor.status.contains("停止") || !monitor.connectionIssue.isEmpty {
                        Button("恢复研发") { monitor.command("resume") }.buttonStyle(.borderedProminent).tint(accent).disabled(monitor.busy)
                    } else {
                        Button("暂停") { monitor.command("pause") }.buttonStyle(.bordered).disabled(monitor.busy)
                    }
                }.padding(.horizontal, 28).padding(.vertical, 22)
                Divider()
                if !monitor.connectionIssue.isEmpty {
                    Text(monitor.connectionIssue).font(.callout).foregroundStyle(.orange).padding(.horizontal, 28).padding(.top, 12)
                }
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 22) {
                            if monitor.chatMessages.isEmpty {
                                VStack(alignment: .leading, spacing: 10) {
                                    Text("在这里告诉我你的需求").font(.title2.weight(.medium))
                                    Text("研发进度会自动更新。你可以随时发消息、查看进度或暂停。")
                                        .foregroundStyle(.secondary)
                                }.padding(.top, 36)
                            }
                            ForEach(Array(monitor.chatMessages.enumerated()), id: \.offset) { index, message in
                                let isUser = message.hasPrefix("你\n")
                                let content = message.components(separatedBy: "\n").dropFirst().joined(separator: "\n")
                                HStack {
                                    if isUser { Spacer(minLength: 40) }
                                    Text(content).textSelection(.enabled).font(.body).lineSpacing(5)
                                        .padding(isUser ? 14 : 0)
                                        .background(isUser ? accent.opacity(0.09) : Color.clear)
                                        .clipShape(RoundedRectangle(cornerRadius: 12))
                                    if !isUser { Spacer(minLength: 24) }
                                }.id(index)
                            }
                            Color.clear.frame(height: 1).id("latest")
                        }.padding(28).frame(maxWidth: .infinity, alignment: .leading)
                    }.onChange(of: monitor.chatMessages.count) { _, _ in proxy.scrollTo("latest", anchor: .bottom) }
                }
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .bottom, spacing: 12) {
                        TextField("给薪火发消息…", text: $monitor.chatText, axis: .vertical)
                            .textFieldStyle(.plain).lineLimit(1...5).onSubmit { monitor.sendChat() }
                        Button { monitor.sendChat() } label: {
                            Image(systemName: "arrow.up").fontWeight(.semibold).frame(width: 26, height: 26)
                        }.buttonStyle(.borderedProminent).tint(accent)
                            .disabled(monitor.busy || monitor.chatText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }.padding(14).background(Color(nsColor: .controlBackgroundColor))
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                    Text("可以直接发送“状态”“暂停”“恢复”").font(.caption).foregroundStyle(.secondary)
                }.padding(.horizontal, 28).padding(.bottom, 22)
            }.frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(nsColor: .windowBackgroundColor))
        }.frame(minWidth: 940, minHeight: 640)
            .sheet(isPresented: $monitor.showDetails) { details }
            .sheet(item: $monitor.selectedTask) { task in
                VStack(alignment: .leading, spacing: 18) {
                    HStack { Text(task.title).font(.title2.weight(.semibold)); Spacer(); Button("关闭") { monitor.selectedTask = nil } }
                    Text(task.status).foregroundStyle(taskColor(task))
                    Text(task.summary.isEmpty ? "尚未形成验收结论。" : task.summary).textSelection(.enabled)
                    Text(task.evidence == "静" ? "当前证据为工具与静态检查，游戏操作和长期体验尚未验证。" : "验证等级 \(task.evidence)")
                        .font(.callout).foregroundStyle(.secondary)
                    Button("打开验收证据") { monitor.openReport(task) }
                }.padding(28).frame(width: 620)
            }
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack { Text("用量与运行记录").font(.title2.weight(.semibold)); Spacer(); Button("关闭") { monitor.showDetails = false } }
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    ForEach(monitor.usage) { usage in
                        VStack(alignment: .leading, spacing: 6) {
                            Text("\(modelLabel(usage.model)) · \(usage.calls) 次调用").fontWeight(.medium)
                            Text("输入 \(usage.input.formatted())，输出 \(usage.output.formatted())，缓存 \(usage.cached.formatted())")
                            Text(usage.cost.map { String(format: "费用 $%.4f", $0) } ?? "服务商未提供金额")
                            if usage.unknownCalls > 0 { Text("\(usage.unknownCalls) 次用量尚未取得，已保守预留预算。") }
                        }.font(.callout)
                    }
                    Divider()
                    ForEach(Array(monitor.events.suffix(12).reversed().enumerated()), id: \.offset) { _, event in
                        Text(String(event.prefix(350))).font(.caption).foregroundStyle(.secondary).textSelection(.enabled)
                    }
                    if !monitor.commandOutput.isEmpty { Text(String(monitor.commandOutput.suffix(1000))).font(.caption) }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }.padding(28).frame(width: 680, height: 520)
    }
}

@main
struct XinhuoMonitorApp: App {
    @StateObject private var monitor = MonitorModel()

    var body: some Scene {
        WindowGroup {
            MonitorView(monitor: monitor)
                .onAppear {
                    NSApplication.shared.setActivationPolicy(.regular)
                    NSApplication.shared.activate(ignoringOtherApps: true)
                }
        }.defaultSize(width: 1_060, height: 720)
    }
}
