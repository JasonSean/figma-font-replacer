# Font Replacer — Figma 字体批量替换工具

[English](README.md) · 简体中文 · [在 Figma 社区打开](https://www.figma.com/community/plugin/1700877148740439700) · [下载插件 ZIP](https://github.com/JasonSean/figma-font-replacer/releases/latest/download/Font-Replacer-v1.2.7.zip)

**批量替换页面与图层中的指定字体，保留字号，智能匹配字重。**

Font Replacer 是一款专为 Figma 设计师打造的字体批量替换插件。它可以快速查找并替换页面、画板和文字图层中的指定字体，无需逐个修改文字。

无论是设计系统升级、品牌字体调整，还是大型项目中的字体统一管理，都可以通过 Font Replacer 快速完成。

## 从扫描到查看报告

| 选择字体 | 核对字重 | 确认替换 | 查看报告 |
|:---:|:---:|:---:|:---:|
| [![原字体和目标字体](docs/screenshots/zh-setup.png)](docs/screenshots/zh-setup.png) | [![字重映射](docs/screenshots/zh-preview.png)](docs/screenshots/zh-preview.png) | [![确认弹窗](docs/screenshots/zh-confirm.png)](docs/screenshots/zh-confirm.png) | [![替换结果](docs/screenshots/zh-report.png)](docs/screenshots/zh-report.png) |

点击任意截图查看 2520 × 3840 原图。截图来自离线交互预览，使用示例数据。

1. 从 [Figma 社区](https://www.figma.com/community/plugin/1700877148740439700)打开插件。右上角可以切换中英文，插件会记住你的选择。
2. 默认扫描当前页面，也可以选择整个文件或选中图层。默认包含隐藏图层，可在高级选项中关闭。
3. 选择原字体和目标字体，点击**扫描字体**。如果不确定文件里用了哪些字体，可以先扫描再从清单选择。缺失的原字体可手动输入完整家族名，目标字体须在 Figma 中可用。
4. 在预览中检查 Regular、Medium、Semibold、Bold 等字重的对应关系。遇到无法匹配的字重，手动指定目标样式。近似匹配会在执行前提示确认。
5. 点击**确认替换**，核对影响范围和数量，再点击**开始替换**。完成后可以定位需检查的图层，或导出 CSV、JSON 报告。

## 哪些内容会改变

同一文字图层中混用多种字体时，插件只替换匹配的文字区间。例如，正文和品牌名分别使用两种字体时，可以只换正文，保留品牌名的字体。

插件保留字号、行高、字间距、颜色、对齐方式、文字内容和图层结构。可变字体只传递字重轴。不同字体的字宽可能不同，替换后请检查换行和固定尺寸文本框是否溢出。

默认关闭本地文字样式同步。开启同步或修改主组件时，其他页面引用该样式或组件的文字也可能变化。中途取消会保留已完成的修改，可用 Figma 原生撤销恢复。

插件在本地处理数据，manifest 已禁用网络访问。

## 从安装包导入

在 [Releases](https://github.com/JasonSean/figma-font-replacer/releases) 下载并解压插件 ZIP。在 Figma 桌面端打开设计文件，选择 **Plugins → Development → Import plugin from manifest…**，导入解压后的 `manifest.json`，保留同级的 `dist/` 文件夹。也可用浏览器打开 `Font-Replacer-preview.html` 离线体验操作流程。

## 本地开发

使用 Node.js 22+ 和 npm。界面测试及截图脚本使用 Google Chrome，打包需要 `zip` 命令。

```sh
npm ci
npm test
npm run build
npm run test:ui
node scripts/screenshots.mjs
npm run package
```

运行 `npm run dev` 启动浏览器演示。翻译文件位于 `src/i18n/locales/`。构建时会校验翻译键和占位符，生成 `dist/code.js` 和 `dist/ui.html`，之后即可导入根目录的 manifest。

[MIT 许可证](LICENSE) · [第三方许可声明](THIRD_PARTY_NOTICES.md)
