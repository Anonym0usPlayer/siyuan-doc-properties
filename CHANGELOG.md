# 更新日志

本文件记录 Doc Properties（文档属性面板）的所有对外变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

## [1.1.0] - 2026-12-28

### 新增

- 属性显示设置：面板标题右侧新增齿轮按钮，可在一个弹窗里为每个属性指定显示名、控件类型（自动、文本、数字、复选框、链接、日期、列表），或直接隐藏不需要的属性。设置对所有文档生效，保存在插件数据目录 `data/storage/petal/siyuan-doc-properties/property-rules.json`。
- 日期值改用原生日期选择器编辑；带时间的值使用日期时间控件。

### 文档

- 两份 README 新增「数据安全」一节，逐条列出插件实际调用的内核接口、插件事件与数据存放位置。
- 新增 `.github/workflows/release.yml`：推送 `v*` 标签时自动校验 `plugin.json` 版本与标签一致、打包 `package.zip`、检查图标与预览图体积，并发布 Release。

## [1.0.2] - 2026-12-28

### 新增

- 集市预览图：`preview.png`（1600×829），并在 `plugin.json` 中声明 `preview` 字段，插件集市卡片可直接看到属性面板截图。
- 仓库补充 `CHANGELOG.md` 与 `AGENTS.md`，`package.zip` 一并携带更新日志。

## [1.0.1] - 2026-12-28

### 修复

- 面板与思源属性事务双向同步。此前思源自身写入属性（标题栏改标签、内置属性对话框、引用块等）后面板仍显示旧值：现在改为跟随内核 `ws` 属性事务通知刷新，面板编辑与外部编辑不再互相覆盖，也不再需要重新打开文档。

## [1.0.0] - 2026-12-26

### 新增

- 首个集市版本：在文档标题下方以 Obsidian / Affine 风格展示文档属性面板，支持内联编辑、重命名、新增与删除。
- 支持 `custom-*` 自定义属性与思源内置属性 `bookmark`、`name`、`alias`、`memo`、`tags`；内置属性写入对应的思源原生属性，标签与别名按 Enter 逐项添加、点 × 删除。
- 属性名建议下拉框：列出常用内置属性，并隐藏文档中已存在的属性名。
- 属性排序：拖拽行首类型图标调整顺序，可用 Alt+↑/↓ 微调，顺序随文档保存。
- 输入交互：新增属性与别名输入支持失焦或 Esc 自动确认，属性名为空时取消添加，行内值失焦即保存。
- 按值推断显示类型（文本、数字、复选框、链接、日期、列表），跟随思源明暗主题，发布模式与只读模式下保持只读。

[未发布]: https://github.com/Anonym0usPlayer/siyuan-doc-properties/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/Anonym0usPlayer/siyuan-doc-properties/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/Anonym0usPlayer/siyuan-doc-properties/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/Anonym0usPlayer/siyuan-doc-properties/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Anonym0usPlayer/siyuan-doc-properties/releases/tag/v1.0.0
