# 容器空间管理（Container Space Manager）

AiCode 插件：浏览 AiCode 容器文件系统（不含工作区与手机存储），查看空间占用、预览文件与压缩包，并把空目录和缓存安全移入回收站。

## 功能

- 扫描容器文件系统，按分类、最近文件、大小、隐藏文件与空目录浏览
- 图片、视频、音频、PDF、文档与常见压缩包在线预览
- 空目录与缓存清理先移入回收站，可恢复或确认永久删除
- AI 分析与只读/执行模式对话；执行前授权确认，支持消息检查点撤销
- 默认深色冰川主题与浮光玻璃界面，支持浅色模式

## 安装

在 AiCode 插件商店搜索「容器空间管理」安装，或从 [Releases](https://github.com/mo-557520/aicode-container-space-manager/releases) 下载安装包导入。

## 开发

```sh
npm install
node build.mjs
npm test
```

构建产物输出到 `dist/`；发布包包含 `plugin.json` 与 `dist/`，资产名为 `mo-557.container-space-manager_<版本>.zip`。

## 许可

MIT
