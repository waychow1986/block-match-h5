# block-match-h5
AIDelivery Hub project: 浏览器里玩的消除方块小游戏，有计分和关卡

## 开发

```bash
npm ci
npm run dev              # 本地开发服务器
npm run typecheck        # TypeScript 类型检查
npm run build            # 产出静态文件到 dist/
npm run test:unit        # 单元测试（tests/unit，含开发者检查 TS-11/16/19）
npm run test:integration # 集成测试（tests/integration，happy-dom）
npx playwright test e2e/play.spec.ts   # 端到端用例（桌面与手机两个项目）
npx playwright test e2e/mute.spec.ts -g "AC-14" --project=desktop   # 单独运行某个用例
```

端到端测试默认先构建并在 `E2E_PORT`（默认 4173）上启动预览服务；设置 `E2E_BASE_URL` 时直接针对该地址运行。

端到端用例：`play.spec.ts`（基本玩法与关卡）、`highscore.spec.ts`（最高分）、`effects.spec.ts`（高亮与动画）、`mute.spec.ts`（音效与静音）、`mobile-audio.spec.ts`（手机触控下首次消除即有声，仅手机项目）、`layout.spec.ts`（各尺寸布局、无横向滚动、无单击消除与模式切换）、`intro.spec.ts`（标题、“怎么玩”说明与特殊方块外观）；每日挑战：`daily-play.spec.ts`（进入、玩完、回到闯关、反复挑战、模式切换保留）、`daily-days.spec.ts`（同一本地日期相同棋盘、跨 0 点换关）、`daily-record.spec.ts`（今天最好成绩、是否完成、连续与最长天数、只存本机不联网、不影响闯关）、`daily-layout.spec.ts`（各尺寸布局）、`daily-streak.spec.ts`（两个页面跨零点的连续天数），共用 `e2e/daily-helpers.ts`（用 `page.clock` 固定本地日期，时区 `Asia/Shanghai`）。`e2e/audio-policy.ts` 在页面中模拟严格的自动播放策略（只有在用户激活事件中恢复的音频才会发声）。

## 玩法与界面

- 游戏名“方块换换”：8×8 棋盘、6 种颜色。交换相邻两个方块（拖动、滑动，或先后点选），使 3 个及以上同色方块连成一线即可消除；无效交换会弹回且不扣步数。单击一个方块不会消除。
- 连成 4 个生成条纹消除方块（横纹清整行、竖纹清整列），连成 5 个生成带白色星形的彩色消除方块。
- 每关有步数和目标分数，步数内达到目标即过关；消除后方块下落、补充，并可能连锁消除。
- 首屏显示标题、模式页签、信息栏和完整棋盘；棋盘下方是“怎么玩”（每日挑战模式下为“每日挑战怎么玩”）说明。
- 消除、过关和游戏结束有音效（Web Audio 合成，连锁中每一轮音高递增）。音频在 `touchend`、`pointerup`、`click`、`keydown`、`mousedown` 等用户激活事件中解锁并恢复，切回页面时也会恢复，所以手机上第一次滑动或轻触后的消除就有声音；手机处于静音模式时听不到。顶部信息栏中的“静音”按钮可随时关闭或恢复，刷新页面后恢复为有声。
- 标题下方有“闯关”“每日挑战”两个页签；打开或刷新页面总是进入闯关。两种模式各自保留进行中的一局，切换不会打断；静音在两种模式之间共用。
- 每日挑战：每天一关，固定 22 步、目标 2500 分、5 种颜色；初始棋盘由设备本地日期决定（`src/game/daily.ts`，种子为 `swap-match.daily.v1:YYYY-MM-DD` 的 FNV-1a），同一天所有玩家相同，本地 0 点换成新的一关（还没走步的一局到 0 点直接换，已走过步的一局玩完再换）。当天可以反复挑战。状态卡显示日期、今天最好成绩、是否完成，完成后显示“连续完成 N 天 · 最长 M 天”；页签上未完成为红点、完成为“✓”。
- 成绩只存在浏览器本机：闯关为 `swap-match.highScore`、`swap-match.level`；每日挑战为 `swap-match.daily`（JSON，各日期最好成绩与是否完成、连续与最长连续天数，只保留近 7 天的日期记录；已完成日期另记截至该日的连续天数，连续天数按实际每天是否完成计算，与在哪个页面、按什么顺序完成无关）。每日挑战不读写闯关的两个键。
- 页面适配桌面浏览器和手机竖屏，棋盘按可用空间缩放，不出现横向滚动条。

## 构建容器与部署

```bash
docker build -t block-match-h5 .
docker run --rm -p 8080:8080 block-match-h5
# 浏览器打开 http://localhost:8080 ；健康检查：curl http://localhost:8080/healthz  → ok
```

- `Dockerfile`：先在 `node:22-alpine` 中执行 `npm ci && npm run build`，再把 `dist/` 复制到 `nginxinc/nginx-unprivileged:1.28-alpine`，以非 root 用户（UID 101）运行，监听 8080。
- `deploy/nginx.conf`：`/healthz` 返回 `200 ok`；`index.html` 不缓存，`/assets/*` 长期缓存；附加 CSP、`X-Content-Type-Options`、`Referrer-Policy` 安全响应头。
- 测试环境按 `docs/deployment.json` 部署（服务 `web`，端口 8080，健康检查 `/healthz`）。
