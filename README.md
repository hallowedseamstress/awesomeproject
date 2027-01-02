# Tom &amp; Jerry · 奶酪大逃亡

一个用 Vue 3 + Vite 写的单页小游戏：玩家控制杰瑞在厨房里躲开汤姆的追捕，捡奶酪、扔擀面杖、捡药瓶回血、钻老鼠洞。全场只有一只猫。

在线游玩：<https://hallowedseamstress.github.io/awesomeproject/>

## 玩法

| 操作 | 说明 |
| --- | --- |
| `W` `A` `S` `D` / 方向键 | 移动杰瑞 |
| `空格` | 扔擀面杖，命中汤姆会让它眩晕并加分 |
| `E` | 靠近墙上的老鼠洞时钻洞，瞬间换到对面的洞口（有冷却） |
| `P` / `Esc` | 暂停 / 继续 |
| `M` | 静音开关 |
| 触屏 | 左下摇杆移动，右下按钮扔擀面杖 / 钻洞 |

规则：

- 捡奶酪得分，连续快速拾取有倍率；金色奶酪分数更高。
- 被汤姆碰到掉一条命，三条命用完结算；掉血后场地里会刷出**药瓶**，捡到恢复一条命（满血时捡到折 +20 分）。
- 全场始终只有一只猫；等级随时间提升，汤姆只会越来越快（速度有上限），不会再出现第二只。

## 环境要求

- Node.js `>=20.19` 或 `>=22.12`（本项目在 `v22.23.2` 验证）
- npm（本项目在 `10.9.8` 验证）

## 安装

```bash
npm install
```

按 `package-lock.json` 还原依赖版本。

## 启动开发服务器

```bash
npm run dev
```

默认访问 <http://localhost:5173/awesomeproject/>（`base` 已按 GitHub Pages 项目站点配置为 `/awesomeproject/`）。

## 构建

```bash
npm run build
```

产物输出到 `dist/`。本地预览：

```bash
npm run preview
```

## 目录结构

```text
.
├─ index.html                    # 页面入口，挂载 #app
├─ vite.config.js                # base = /awesomeproject/
├─ src/
│  ├─ main.js                    # 创建并挂载 Vue 应用
│  └─ App.vue                    # 游戏全部实现：模板 + 逻辑 + 样式
├─ public/assets/                # 静态素材（构建时原样拷贝）
├─ docs/项目说明.md               # 项目约定、部署与验收记录
└─ .github/workflows/pages.yml   # GitHub Actions 构建并部署 Pages
```

## 部署

推送到 `main` 或在 Actions 页面手动触发 `Deploy to GitHub Pages`，工作流会用 Node 22 执行 `npm ci` + `npm run build`，再用官方 `actions/upload-pages-artifact` 与 `actions/deploy-pages` 发布 `dist/`。

仓库 Pages 的发布来源设置为 **GitHub Actions**（不是分支目录）。

## 说明

- 游戏无外部图片/音频依赖：角色、场景、音效全部由 Canvas 绘制和 WebAudio 实时合成，构建产物只有 HTML/CSS/JS 三个文件。
- 历史最高分保存在浏览器 `localStorage`（`tj_best_v1`）。
