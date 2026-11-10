"""结束检查回归：历史提前停手、合法交接、用户控制、续转止损。"""
import unittest
from task_continue import CONTINUE_REASON, classify, evaluate


class ContinueTests(unittest.TestCase):
    def test_提前停手(self):
        for text in (
            '整卡未通过。当前上下文不足以可靠继续联合查源，交断点。',
            '尚未完成全部验收，剩余工作下一会话继续。',
            '缺上界229行，已保存断点，请说“继续”。',
            '本轮先到这里，剩余验收还有刷怪、加工。',
        ):
            with self.subTest(text=text):
                self.assertTrue(classify(text))

    def test_合法结束(self):
        for text in (
            '整卡自检通过，证据见报告。请新开会话接下一张。',
            '任务未完成；用户要求停止，已保存断点。',
            '任务未完成，权限被拒绝，外部条件阻塞；已交断点。',
            '任务未完成，同一项连改3轮不过，交断点。',
            '任务未完成，已到写源与场景会话分界，交断点。',
            '任务未完成，这步要到Claude窗口说继续。',
            '规则里的“上下文不足”不能当成提前停手理由。',
        ):
            with self.subTest(text=text):
                self.assertFalse(classify(text))

    def test_停止和只查状态(self):
        for prompt in ('停止', '状态'):
            state = {}
            evaluate({'hook_event_name': 'UserPromptSubmit', 'prompt': prompt}, state)
            self.assertEqual(evaluate({'hook_event_name': 'Stop', 'last_assistant_message':
                                      '未完成，上下文不足，交断点。'}, state), {})

    def test_自动接续不重置上限(self):
        state = {}
        evaluate({'hook_event_name': 'UserPromptSubmit', 'prompt': '继续'}, state)
        for i in range(3):
            result = evaluate({'hook_event_name': 'Stop', 'turn_id': str(i),
                               'stop_hook_active': i > 0,
                               'last_assistant_message': '未完成，上下文不足，交断点。'}, state)
            self.assertEqual(result['decision'], 'block')
            evaluate({'hook_event_name': 'UserPromptSubmit', 'prompt': CONTINUE_REASON}, state)
        result = evaluate({'hook_event_name': 'Stop', 'last_assistant_message':
                           '未完成，上下文不足，交断点。'}, state)
        self.assertIn('仍未完成', result['systemMessage'])
        evaluate({'hook_event_name': 'UserPromptSubmit', 'prompt': '继续'}, state)
        self.assertEqual(state['attempts'], 0)


if __name__ == '__main__':
    unittest.main()
