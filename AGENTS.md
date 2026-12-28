# AGENTS

本仓库是思源笔记插件 Doc Properties（文档属性面板）的源码与发布仓库。

## 结构

- `index.js`、`index.css`：插件全部实现，手写 IIFE，无构建步骤、无 npm 依赖；改动直接编辑这两个文件。
- `plugin.json`：插件清单，`version` 必须与发布版本一致。
- `icon.png`、`preview.png`：集市图标与预览图（集市只认 PNG/JPEG/WebP/AVIF，图标 ≤64 KB，预览图 ≤512 KB）。
- `i18n/`：界面文案。
- 安装副本位于思源工作区 `data/plugins/siyuan-doc-properties`，验证时同步过去后重载插件。

## 打包

```bash
zip -X -r /tmp/package.zip plugin.json index.js index.css README.md README_zh_CN.md CHANGELOG.md LICENSE icon.png preview.png i18n -x '*.DS_Store'
```

包根必须平铺上述文件，`package.zip` 是集市唯一读取的资产名。

## 发布新版本

1. 递增 `plugin.json` 的 `version`。
2. 在 `CHANGELOG.md` 顶部的 `[未发布]` 下整理本次变更，发布时把该段改为 `[x.y.z] - YYYY-MM-DD` 并补上 `[未发布]` 空段与比较链接。
3. 提交并打注解标签 `git tag -a vx.y.z -m "vx.y.z: 摘要"`，推送 `main` 与标签。
4. `gh release create vx.y.z`，把文件先复制成 `/tmp/package.zip` 再上传（`gh` 会按文件名命名资产，用 `#label` 会得到 `package-1.0.1.zip` 这类错误名字）。
5. 核对包内 `plugin.json` 的 `version` 与资产 sha256；集市 `stage/plugins.json` 只在每小时全量轮（:14 UTC）重建既有仓库条目，`heal` 不会重检。
