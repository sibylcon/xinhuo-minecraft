#!/usr/bin/env python3
"""L2 校验器回归：两种换行、占位符与非法键（不修改 pack）。"""
import json
from pathlib import Path
import tempfile
import unittest

import verify_lang
import l8_namespaces


class LanguageValidationTests(unittest.TestCase):
    def check_translation(self, source, translation):
        # 经 JSON 写入/读取，再走正式文件校验，覆盖转义解码过程。
        database = {"fixture.jar": {"P2": {"tooltip.fixture": source}}}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "zh_cn.json"
            path.write_text(json.dumps({"tooltip.fixture": translation}, ensure_ascii=False), encoding="utf-8")
            _, errors, warnings = verify_lang.check_file(
                path, "fixture.jar", ["P2"], "fixture", keys_db=database,
                glossary={}, quiet=True, check_path=False,
            )
        return errors

    def test_preserved_tokens(self):
        for marker in ("\n", r"\n", "\n" + r"\n"):
            for count in (1, 2):
                with self.subTest(marker=repr(marker), count=count):
                    self.assertEqual([], self.check_translation(
                        "First" + marker * count + "Last %1$s §a {0} %%",
                        "开始" + marker * count + "结束 %1$s §a {0} %%"))
        self.assertEqual([], self.check_translation("Plain text", "普通文本"))

    def test_changed_newline_count(self):
        for marker in ("\n", r"\n"):
            for source_count, translated_count in ((1, 0), (2, 1), (0, 1), (1, 2)):
                with self.subTest(marker=repr(marker), source_count=source_count, translated_count=translated_count):
                    errors = self.check_translation(
                        "First" + marker * source_count + "Last",
                        "开始" + marker * translated_count + "结束")
                    self.assertTrue(any("占位符不一致" in error for error in errors), errors)

    def test_newline_kinds_cannot_replace_each_other(self):
        for source_marker, translated_marker in (("\n", r"\n"), (r"\n", "\n")):
            with self.subTest(source_marker=repr(source_marker)):
                self.assertTrue(self.check_translation("First" + source_marker, "开始" + translated_marker))

    def test_missing_existing_tokens(self):
        for token in ("%s", "%d", "%1$s", "%%", "{0}", "{name}", "§a"):
            with self.subTest(token=token):
                self.assertTrue(self.check_translation("First " + token, "开始"))

    def test_unknown_key(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "zh_cn.json"
            path.write_text('{"tooltip.unknown": "中文"}', encoding="utf-8")
            _, errors, _ = verify_lang.check_file(
                path, "fixture.jar", ["P2"], "fixture",
                keys_db={"fixture.jar": {"P2": {"tooltip.fixture": "Text"}}},
                glossary={}, quiet=True, check_path=False,
            )
        self.assertTrue(any("不是 fixture.jar 的键" in error for error in errors), errors)

    def test_existing_chinese_not_overwritten(self):
        # 跨命名空间键已有中文：写入即报错，且不计入应有键数。
        database = {"fixture.jar": {"P1": {"item.other.thing": "Thing", "item.fixture.new": "New"}}}
        existing = {"item.other.thing": "other.jar!assets/other/lang/zh_cn.json"}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "zh_cn.json"
            for content, overwrite in (({"item.other.thing": "东西", "item.fixture.new": "新"}, True),
                                       ({"item.fixture.new": "新"}, False)):
                with self.subTest(overwrite=overwrite):
                    path.write_text(json.dumps(content, ensure_ascii=False), encoding="utf-8")
                    _, errors, _ = verify_lang.check_file(
                        path, "fixture.jar", ["P1"], "fixture", keys_db=database,
                        glossary={}, quiet=True, check_path=False, existing_zh=existing)
                    self.assertEqual(overwrite, any("会覆盖已有中文" in e for e in errors), errors)
                    self.assertEqual(overwrite, any("键数" in e for e in errors), errors)


class L8LatinRuleTests(unittest.TestCase):
    """L8：最终显示值除白名单（机器输入、键帽、坐标轴、罗马级数）外不得含拉丁字母。"""

    def errors(self, source, value, key="tooltip.fixture"):
        errors = []
        verify_lang.l8_check_value({"key": key, "en_us": source}, value, errors, {})
        return errors

    def test_whitelist_passes(self):
        for value in ("使用 /locate structure minecraft:village 查找", "按住Shift查看", "X轴偏移 %s",
                      "锋利 IV", "详见 https://example.com/wiki", "$(item)铁锭$() 很有用",
                      "配置项 mobArmorSpawnRate 与 max_blocks", "§a绿色{0}", "TNT 爆炸"):
            with self.subTest(value=value):
                self.assertEqual([], verify_lang.latin_left(value))

    def test_latin_rejected(self):
        for value in ("ME网络", "打开JEI", "100 FE", "10 mB/t", "Boss血条", "Renren - 闪光", "按 r 重置"):
            with self.subTest(value=value):
                self.assertTrue(verify_lang.latin_left(value), value)
                self.assertTrue(any("拉丁" in e for e in self.errors("Some text %s" if "%s" in value else "Some text", value)))

    def test_allow_list_exempts_key(self):
        errors = []
        verify_lang.l8_check_value({"key": "k", "en_us": "Open JEI"}, "打开JEI", errors, {"k": "理由足够长"})
        self.assertEqual([], errors)

    def test_placeholder_and_glyph(self):
        self.assertTrue(any("占位符" in e for e in self.errors("Has %s items", "有物品")))
        self.assertTrue(any("原样" in e for e in self.errors("\ue000", "金币")))
        self.assertEqual([], self.errors("\ue000", "\ue000"))


class L8MultiNamespaceTests(unittest.TestCase):
    """返修 R1：社区包同键出现在多个命名空间时，每个命名空间都要写入译文，缺一即报错。"""

    def setUp(self):
        self.index = {"item.fixture.thing": {"namespace": "fixture"}}
        self.comm = {
            "fixture": {"item.fixture.thing": "旧值"},
            "other-ns": {"item.fixture.thing": "另一个旧值"},
        }

    def test_all_duplicate_namespaces_covered(self):
        override = {"fixture": {"item.fixture.thing": "东西"},
                    "other-ns": {"item.fixture.thing": "东西"}}
        errors, _ = l8_namespaces.placement_errors(override, self.index, self.comm)
        self.assertEqual([], errors)

    def test_missing_duplicate_namespace_rejected(self):
        override = {"fixture": {"item.fixture.thing": "东西"}}
        errors, _ = l8_namespaces.placement_errors(override, self.index, self.comm)
        self.assertTrue(any("缺少命名空间" in e and "other-ns" in e for e in errors), errors)

    def test_extra_namespace_rejected(self):
        override = {"fixture": {"item.fixture.thing": "东西"},
                    "other-ns": {"item.fixture.thing": "东西"},
                    "third-ns": {"item.fixture.thing": "东西"}}
        errors, _ = l8_namespaces.placement_errors(override, self.index, self.comm)
        self.assertTrue(any("多出命名空间" in e and "third-ns" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main()
