# 纸间

**一份草稿，多种画幅。** 在 Orca 项目里画分镜、排图文、放映讲稿。可以从一张空白画布开始，再把内容分成几页，装订成能翻阅的笔记本。

![纸间编辑器实拍，页面工具中并排展示 4:3 与 9:16 手绘分镜](images/cover.jpg)

**试着改改这份分镜。** 下载[海边短片.zhijian](https://github.com/zizic04/orca-zhijian/releases/download/v1.2.2/seaside.zhijian)，保存到项目后用纸间打开。按 **F** 展开页面面板，双击「去海边拍日出」换成你的标题。窗口较小时可以点「看全部」。图里是运行中的纸间编辑器，两页的线条、箭头和文字都可以选中修改。

## 为什么做纸间

我很喜欢 [Excalidraw](https://github.com/excalidraw/excalidraw) 拿起笔就能画、按快捷键就能换工具的感觉。做内容时，我常常需要给同一个想法画三版草稿。讲解用 16:9，图文用 4:5，竖屏短视频用 9:16。我想在同一个项目里切换这些尺寸，画完还能按页讲一遍，于是自己开发了纸间。

感谢 **Excalidraw 团队**和社区作者。纸间的工具切换、选中后调样式等交互参考了 Excalidraw，部分贴纸来自 [Excalidraw Libraries](https://github.com/excalidraw/excalidraw-libraries)。[作者和授权清单](THIRD_PARTY_NOTICES.txt)随插件提供。纸间由 zizic04 独立维护，与 Excalidraw 官方无隶属关系，使用自己的 `.zhijian` 文件格式。

## 画第一张草稿

使用 Orca 桌面版 1.4.248 或以上版本。在插件市场搜索「纸间」，核对发布者 **zizic04**。也可以用命令安装指定版本，按 Orca 提示确认权限。

```sh
orca plugin install zizic04/orca-zhijian@v1.2.2
```

1. 打开项目，点「＋」→「新建纸间画布」。选择项目里的文件夹，保留 `.zhijian` 后缀。
2. 按 **F** 打开页面工具，选画幅。点「加一页」沿用当前尺寸。需要换尺寸时，选中对应页再改。横屏、竖屏、正方形和 A4 可以放在同一份草稿里。
3. 按 **P** 连续手写，抬笔后继续写。**E** 可切换整件和局部擦除。按 **K** 在编辑画布上拖出渐隐激光线。按 **V** 选中图形或文字再改颜色、圆角或字体。双击文字进入编辑，回车换行。
4. 按 **F5** 从第 1 页开始放映，左右键翻页，**Esc** 返回。也可以在「导出」→「导出笔记本」里预览五种装订效果。

![精装书模式下的《山野手记》预览](images/screen.png)

## 保存和分享

- 按 **⌘S** 或 **Ctrl+S** 保存到当前项目文件。自动写盘跟随 Orca 的自动保存设置。保留整个 `.zhijian` 文件可带走其中的多张草稿。
- 字体和贴纸随插件提供。编辑器在沙盒中运行，只处理用它打开的文件，无额外权限。网页卡片保存 HTTPS 链接，点击后由 Orca 打开。
- 导出的笔记本 HTML 和可重新编辑的 PNG 含草稿源数据。分享前请检查整张草稿的内容，包括画面外的素材。

## 源码与二次开发

[编辑器源码](source/)与版本对应。在开发副本的 `source/orca` 下运行 `npm ci`、`npm test`、`npm run build`。生成的 `dist/studio.js` 可与根目录文件对照。安装入口和清单在仓库根目录。

为控制安装包大小，构建脚本复用根目录 `studio.js` 中的离线图库与字体索引，并沿用随包样式和字库。要替换图库，可执行 `node build.mjs assets.json`，文件为以资源路径为键、文本内容为值的 JSON 对象。另见[纸间网页版项目](https://github.com/zizic04/doodle-pad)。浏览器交互测试需要 Playwright 和本机 Chrome。

纸间代码采用 [MIT 许可](LICENSE)。再发布时请保留版权与许可声明。第三方素材和代码各自适用原许可，详见[贴纸和样式](THIRD_PARTY_NOTICES.txt)、[代码依赖](DEPENDENCIES.txt)、[字体署名](fonts/CREDITS.txt)和[字体许可](fonts/OFL.txt)。
