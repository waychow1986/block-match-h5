# 每日挑战 编码计划

交付：DLV-20261202-6A87A2D18387 V1。依据：已确认意图第 2 版（AC-1–AC-14）、规格 `spec.md`（FR-001–FR-032、A-1–A-8、LF-001–LF-010）、已批准原型 `prototype/`（第 2 轮，R1–R9 已定）、系统现状 `.ai-delivery/system-current.md`（下称“现状”）、宪章。

本计划只写本次改什么；现状中的技术栈、命令、目录约定、棋盘与计分规则、本机存储键、部署方式全部沿用，不在此重写。

## 1. 结论摘要

- 纯前端改动，无后端、无外部依赖、无机密；`docs/dependencies.json`、`docs/deployment.json`、`Dockerfile`、`deploy/nginx.conf` 不改（理由见第 8 节）。
- 每日棋盘 = `generateGrid(8, 8, 5, mulberry32(FNV-1a("swap-match.daily.v1:" + 本地日期 YYYY-MM-DD)))`；22 步、目标 2500 为固定常量；补充方块沿用页面随机数（FR-015 允许不一致）。
- 页面由一个外壳（标题 + 页签 + 两个模式面板 + 两份说明）组成；闯关与每日挑战各有一个独立的 `GameController` 实例（各自的信息栏、棋盘、提示层与状态），切换模式只是显示/隐藏面板，因此进行中的一局（包括切换时正在播放的动画）天然保留（FR-003、A-3）。每日挑战面板在第一次进入时才创建。
- 每日成绩存于新的本机存储键 `swap-match.daily`（JSON，字段见第 5.2 节）；闯关的 `swap-match.highScore`、`swap-match.level` 不被每日挑战读写（FR-029）。
- 跨 0 点：外壳按本地时间安排“下一个 0 点”定时器，并在页面重新可见、进入每日挑战、开始新一局时重新判定日期（FR-009、FR-010、FR-021、A-5）。
- 测试：单元（种子与棋盘、成绩与连续天数规则）、集成（happy-dom，模式切换、保留、跨天、隔离）、端到端（Playwright，用 `page.clock` 控制本地日期与跨 0 点，真实打完每日挑战，无测试专用端点）。

### 1.1 不确定项与实验结论（实验脚本在仓库外 `/tmp`，会话结束前已删除）

| 问题 | 会改变的决定 | 结论 |
|---|---|---|
| 端到端里机器人能否在 22 步内真实打到 2500？ | 是否需要测试环境专用的造数入口来“直接完成” | 用现有 e2e 的 `strong` 选步规则（`e2e/helpers.ts` `pickSwap`）对 400 个不同棋盘 + 随机补充模拟：单次完成率 96%，中位得分 2640。结论：端到端真实打完，最多重试 4 次（全部失败概率约 3×10⁻⁶），**不加**造数入口。 |
| Playwright 能否在页面打开期间模拟“过本地 0 点”，且动画定时器照常运行？ | 是否需要给应用加“调时钟”入口 | Playwright 1.65.1 + Chromium 实测：`page.clock.install({time})` 后时间照常流动、普通 `setTimeout` 按实时触发；`page.clock.fastForward('01:30')` 会触发应用安排在 0 点的定时器；`page.clock.setFixedTime` 只固定日期、定时器照常。结论：日期与跨天全部由测试驱动浏览器时钟完成，应用**不加**调时钟入口。 |
| 按日期种子生成的 5 色棋盘是否总是恰好 5 种颜色、可玩、相邻两天不同？ | 是否需要在生成后加“颜色不足重掷”的保护 | 对 2026-01-01 至 2035-12-31 共 3652 天全部生成：0 天少于 5 色、0 天不可玩、0 对相邻日期相同。结论：不加保护，用单元测试对同一区间做全量扫描作为证据。 |

### 1.2 待验证假设

- **H-1**：Vitest 5.1.2 的 `vi.useFakeTimers()` 默认同时伪造 `Date`，`vi.setSystemTime()` 在 happy-dom 集成测试中对应用代码中的 `new Date()` 生效。验证：实现第 5 步第一个跨天集成测试。失败时后备：`mountGame` 的 `MountOptions` 增加可选 `now?: () => Date`（默认 `() => new Date()`），外壳与每日模式只经它取时间，集成测试注入；端到端不受影响。

## 2. 改动文件与顺序

按下列顺序实现，每步先写会失败的测试再实现（`tdd.md`），每步通过后按验收标准本地提交。现有测试文件一律不改；它们在每一步之后都必须原样通过（AC-10 的回归证据）。

| 步 | 文件 | 新增/修改 | 内容 | 指回 |
|---|---|---|---|---|
| 1 | `src/game/daily.ts` | 新增 | 每日常量、本地日期键、日期加减、种子、`createDailyGame`（第 5.1 节） | FR-006–FR-009；AC-2、AC-3、AC-12 |
| 1 | `tests/unit/daily.test.ts` | 新增 | 黄金棋盘、10 年扫描、日期键与月末/年末/夏令时、参数 | 同上 |
| 2 | `src/storage/dailyRecord.ts` | 新增 | `swap-match.daily` 的读取校验、写入合并、最好成绩、完成、连续/最长（第 5.2 节） | FR-016–FR-019、FR-027、FR-031；AC-5–AC-9、AC-14 |
| 2 | `tests/unit/dailyRecord.test.ts` | 新增 | 规则、坏值、存储不可用、跨标签页重读合并 | 同上 |
| 3 | `src/ui/hud.ts` | 修改 | 构造函数增加可选字段表参数，缺省为现有 5 项（闯关行为与输出不变）；导出 `LEVEL_FIELDS`、`DAILY_FIELDS` | FR-023；AC-10 |
| 3 | `src/ui/overlay.ts` | 修改 | 保留现有 `show(kind, level, score, onAction)` 不变；新增 `showDaily(...)`（第 5.3 节） | FR-024、FR-025 |
| 3 | `src/ui/intro.ts` | 修改 | 保留 `createIntro` 与 `RULES` 不变；新增 `createDailyIntro`（原型 `proto.js` `DAILY_RULES` 4 条原文） | FR-026 |
| 3 | `src/ui/modeTabs.ts` | 新增 | 页签“闯关”“每日挑战”与今日状态标记 | FR-001、FR-005 |
| 3 | `src/ui/dailyCard.ts` | 新增 | 状态卡 | FR-020、FR-022 |
| 4 | `src/ui/controller.ts` | 修改 | 改为“一个模式的一局”：只构建本模式面板（信息栏 + 棋盘区，每日另含状态卡）；玩法、动画、输入、提示逻辑原样保留；按模式不同的部分经 `PlayMode` 接口注入（第 3.2 节）；增加 `setActive(active)` | FR-003、FR-011、FR-030 |
| 4 | `src/ui/modes.ts` | 新增 | `levelMode(...)`（与现状逐条相同的闯关规则）、`dailyMode(...)` | FR-012–FR-017、FR-029 |
| 4 | `src/ui/shell.ts` | 新增 | `GameShell`：`main.game`、标题、页签、两个面板、两份说明、共用 `Sound`、音频解锁监听、模式切换、跨天定时器 | FR-001–FR-005、FR-009、FR-010、FR-021 |
| 4 | `src/app.ts` | 修改 | `mountGame` 创建 `GameShell`；签名与返回值不变（`state` 仍为闯关一局的状态） | — |
| 4 | `src/styles/main.css` | 修改 | 追加页签、状态卡、模式面板、提示层扩展样式（取自原型 `proto.css` 的产品部分，去掉 `.tbd`、`.proto-panel`） | LF-001–LF-010、FR-032 |
| 4 | `tests/integration/daily.test.ts` | 新增 | 模式切换与保留、每日一局全流程、提示层、闯关隔离、存储不可用 | AC-1、AC-4–AC-7、AC-10、AC-13、AC-14 |
| 4 | `tests/integration/dailyHelpers.ts` | 新增 | 两个每日集成测试共用的读取棋盘、选步、打完一局等辅助（实现时拆出） | — |
| 5 | `src/ui/shell.ts`、`src/ui/modes.ts` | 修改 | 跨天判定（第 4.1 节） | FR-010、FR-021、A-5 |
| 5 | `tests/integration/dailyDay.test.ts` | 新增 | 0 点前后、未走步/已走步、闯关模式下跨天、页面重新可见 | AC-3、AC-8 |
| 6 | `e2e/daily-helpers.ts` 与 `e2e/daily-*.spec.ts` | 新增 | 端到端用例（第 6.4 节） | AC-1–AC-14 |
| 7 | `README.md` | 修改 | “玩法与界面”“端到端用例”两段补每日挑战 | — |
| 7 | `.ai-delivery/features/003-v1/reports/implementation.md` | 新增 | 实现报告（进度、实现中自定的事项、冒烟用例更新：本次没有有意改动老功能，预计“无”） | — |

本计划同时写出 `.ai-delivery/features/003-v1/runtime/deployment.json`（开发者命令，第 7 节）。

## 3. 架构

### 3.1 页面结构（DOM）

```
main.game[data-mode="level|daily"]
  div.first-screen
    h1.game-title                              “方块换换”（现状，不变）
    div.mode-tabs[role=tablist][aria-label="游戏模式"]
      button#tab-level[role=tab]  “闯关”
      button#tab-daily[role=tab]  “每日挑战” + span.tab-mark（aria-hidden）
    div.mode-pane#pane-level[role=tabpanel][aria-labelledby=tab-level]
      header.hud（现状 5 项 + 静音）
      div.board-area > div.board-wrap > div.board（现状）
    div.mode-pane#pane-daily[role=tabpanel][aria-labelledby=tab-daily][hidden]   ← 第一次进入每日挑战时才创建
      section.daily-card
      header.hud（3 项 + 静音）
      div.board-area > div.board-wrap > div.board
  section.intro（闯关“怎么玩”，现状，不变）
  section.intro.intro-daily[hidden]（“每日挑战怎么玩”，标题 id 为 daily-intro-title）
```

- `.mode-pane` 为纵向 flex 容器（`flex: 1 1 auto; min-height: 0; width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px`），使其中的 `.board-area` 与现状一样占满剩余高度；`[hidden]` 面板 `display: none`。这样闯关面板内部的布局规则（现状 6.5）不变。
- 闯关面板在 DOM 中排在每日面板之前，且每日面板延迟创建：现有集成测试（只挂载、从不切换）看到的 DOM 与现状相同，只多了标题下的页签。
- 两个面板都有名为“棋盘”的 `role=group` 与同名的“剩余步数”等输出；隐藏面板不在无障碍树中，按角色查询只得到当前模式的那一个（第 6.1 节对测试的约定）。

### 3.2 组件与职责

- **`GameShell`（`src/ui/shell.ts`）**：拥有 `main.game`、标题、页签、两份说明；创建唯一的 `Sound`（`createSound`），把现状中控制器里的音频解锁监听（`UNLOCK_EVENTS`）与 `visibilitychange` 恢复移到这里（行为不变，只是只注册一份）；创建闯关 `GameController`；第一次进入每日挑战时创建每日 `GameController`；`switchTo(mode)`；跨天定时器与日期复核；`destroy()` 清除全部监听、定时器并静音（现状 `destroy` 的行为）。
- **`GameController`（`src/ui/controller.ts`）**：一个模式的一局。保留现状全部玩法代码（`onTap`、`onDragSwap`、`trySwap`、`playRound`、`showGain`、`restartHint`、`setBusy`、`later`）。构造参数改为 `(doc, rng, sound, mode: PlayMode)`；静音按钮仍在本面板信息栏末尾，绑定共用 `Sound`，`setActive(true)` 时按共用状态重绘（A-4）。
  - 新增 `active` 标志：非活动面板不启动空闲提示计时、不播放任何音效、不给提示层按钮设焦点；进行中的动画定时器照常走完，切回时这一步已结算完毕（A-3）。活动面板的行为与现状逐条相同。
- **`PlayMode`（`src/ui/modes.ts`）**：模式差异集中在这一个接口：

```ts
interface PlayMode {
  readonly hudFields: readonly HudField[];      // 闯关 LEVEL_FIELDS；每日 DAILY_FIELDS
  readonly card?: HTMLElement;                  // 信息栏上方的元素（每日：状态卡）
  firstGame(): GameState;                       // 面板创建时的第一局
  /** 每次有效交换、状态已更新后立即调用（动画开始前） */
  recordSwap(state: GameState): void;
  /** 信息栏额外取值（闯关：历史最高分），交换后与每次渲染时读取 */
  hudExtras(): Partial<HudValues>;
  /** 一局结束、停顿后显示提示层；restart(next) 换成新的一局并解除忙碌；active 为面板是否可见（隐藏时不移焦点） */
  showOutcome(overlay: Overlay, state: GameState, ui: { restart(next: GameState): void; playSound(kind: 'cleared' | 'failed'): void; readonly active: boolean }): void;
  /** 面板重新渲染时的额外刷新（每日：状态卡、页签标记） */
  rendered?(state: GameState): void;
  /** 棋盘不再忙碌时调用（每日：忙碌结束后复核日期，第 4.1 节） */
  idle?(): void;
}
```

  - `levelMode(rng, highScore, reachedLevel)`：`firstGame` = `createGame(rng, max(1, reachedLevel.value))`；`recordSwap` = `highScore.offer(score)`，`levelCleared` 时 `reachedLevel.offer(level + 1)`；`hudExtras` 返回 `{ highScore }`；`showOutcome` = 现状 `overlay.show(...)`，“下一关”→`nextLevel`、“重玩本关”→`retryLevel`，音效同现状。即把现状 `GameController` 中这几行原样搬入，不改任何取值或时机。
  - `dailyMode(...)`：见第 4 节。
- **`ModeTabs`（`src/ui/modeTabs.ts`）**：两个页签按钮、`select(mode)`、`setDailyDone(done)`；点击回调交给外壳。
- **`DailyCard`（`src/ui/dailyCard.ts`）**：`update({ date, best, done, streak })`。

### 3.3 模式切换（FR-001–FR-004、FR-025、AC-13）

- 打开/刷新页面：只创建闯关面板，`data-mode="level"`（FR-002）。不记住上次模式、不持久化进行中的一局（FR-004）。
- 点页签 `switchTo(m)`：当前面板 `setActive(false)` 并 `hidden`，另一面板显示并 `setActive(true)`；两份说明同步显示/隐藏；页签 `aria-selected` 更新；焦点留在被点的页签上。切到每日挑战时先做日期复核（第 4.1 节）。
- 被切走的面板若正显示结束提示层，切回时仍是同一个提示层（A-3）。
- 每日提示层的“回到闯关”：关闭提示层，按当时的本地日期为每日面板准备新的一局（原型 `proto.js` `onOverlay` 的 `tolevel`），再 `switchTo('level')`；闯关面板继续保留的那一局（FR-025）。

## 4. 每日模式的行为

`dailyMode(store, onChange)`（`store` 为每日成绩存储，`onChange` 通知外壳刷新页签标记）持有本局的 `date`（日期键）与 `bestAtStart`（本局开始时该日期的最好成绩）。

- `firstGame()` / 每次新的一局：`date = localDateKey(new Date())`，`bestAtStart = store.day(date).best`，`createDailyGame(date, nextId)`（得分 0、22 步、目标 2500、今天的初始棋盘；FR-007、FR-014）。
- `recordSwap(state)`：`store.offerScore(date, state.score)`（FR-016：每次有效交换后立即，按本局得分）；`state.phase === 'levelCleared'` 时 `store.complete(date)`（FR-012、FR-017–FR-019）；随后刷新状态卡与页签标记；`hudExtras` 返回 `{}`（每日信息栏没有额外项）。不触碰闯关的 `highScore`、`reachedLevel`（FR-029）。
- `showOutcome`：`levelCleared` → `overlay.showDaily({ kind: 'dailyCleared', ... })` + 过关音效；`levelFailed` → `dailyFailed` + 本关失败音效（FR-012）。`newRecord = state.score > bestAtStart`（FR-024）。按钮：“再玩一次/再试一次”→`restart(新的一局)`（新的一局按当时日期，跨天后即新一天，FR-025）；“回到闯关”→见第 3.3 节。
- 本局得分达到 2500 即结束（含最后一步），由现有 `swapTiles` 判定，不改（R1、A-1）。一局进行中没有“重新开始”（FR-013）。

### 4.1 跨天（FR-009、FR-010、FR-021、A-2、A-5）

“每日挑战当前对应的日期” `shownDate` = 每日面板存在时为本局的 `date`，否则为 `localDateKey(new Date())`。页签标记与状态卡都按 `shownDate` 读取 `store.day(shownDate)`。

外壳的日期复核 `checkDay()`：
1. `today = localDateKey(new Date())`。
2. 若每日面板存在、本局 `date !== today`，且本局“还没走过步”（`phase === 'playing' && movesLeft === DAILY_MOVES`，即没有过有效交换）且棋盘不忙：直接换成 `today` 的新一局（FR-010 后半）。若此时棋盘正忙（无效交换弹回动画中），在忙碌结束后再复核一次。
3. 已走过步或已结束的一局不打断，状态卡、提示层、成绩都继续按本局 `date`（FR-010 前半、A-2）；它结束后的“再玩一次/再试一次”自然取新日期。
4. 刷新页签标记与（可见时）状态卡。

触发 `checkDay()` 的时机：
- 定时器：`setTimeout` 到下一个本地 0 点（`new Date(y, m, d + 1) - now`，夏令时由 `Date` 本地构造处理），触发后复核并重新安排；
- `visibilitychange` 变为可见（设备睡眠、后台标签页的定时器可能延迟）；
- 切到每日挑战时、每日一局结束后开始新的一局时（新局本身按当时日期创建）。

### 4.2 成绩规则（`src/storage/dailyRecord.ts`，FR-016–FR-019）

- `offerScore(date, score)`：`days[date].best = max(原值, score)`，只增不减；不存在时以 `{ best: 0, done: false }` 起算（AC-5）。
- `complete(date)`：`days[date].done` 已为 `true` 时什么都不做（同一天只计 1 天，AC-7）。否则 `done = true`，并更新连续天数：`streak.last === previousDateKey(date)` 时 `current += 1`，否则 `current = 1`；`last = date`；`longest = max(longest, current)`（AC-7、AC-14、A-7 按设备日期如实记录不纠正）。
- 显示用：`day(date)` 返回 `{ best, done }`；`streak()` 返回 `{ current, longest }`。状态卡与提示层只在 `day(shownDate).done` 时显示“连续完成 N 天 · 最长 M 天”（FR-020）。
- 每次写入都先重新读取存储再合并（`best` 取较大、`done` 取或、连续天数按上面的规则在读到的最新值上计算），与现状 `createMaxStore.offer` 的“先重读”做法一致，避免两个标签页互相覆盖较好的成绩。
- 写入时删除早于“写入日期减 7 天”的日期记录，使存储大小有界（只保留跨天一局所需的近几天，不保留历史；无需求要求查看往日成绩，见规格范围外最后一条）。
- 存储不可用或读写抛错：只保留内存中的值，游戏照常，不提示（FR-031，现状 5.4 同样做法）。

## 5. 接口契约与数据模型

本项目没有服务端接口、没有服务之间的调用；对外契约是：每日棋盘的生成规则（决定“同一天所有玩家相同”）、本机存储格式、页面的可访问角色与名称及公开观察点。

### 5.1 `src/game/daily.ts`

| 导出 | 契约 |
|---|---|
| `DAILY_COLORS = 5`、`DAILY_MOVES = 22`、`DAILY_TARGET = 2500` | 固定常量，不由 `levels.ts` 推导（意图“难度每天固定”；闯关参数今后调整不影响每日挑战） |
| `DAILY_SEED_SALT = 'swap-match.daily.v1'` | 种子前缀；改它等于换掉所有日期的关卡（A-8），只有有意换关时才改 |
| `localDateKey(d: Date): string` | 设备本地日期 `YYYY-MM-DD`（月、日补零），用 `getFullYear/getMonth/getDate` |
| `addDaysKey(key: string, n: number): string`、`previousDateKey(key)` | 用本地 `new Date(y, m - 1, d + n)` 计算，跨月、跨年、夏令时正确 |
| `dailySeed(key: string): number` | 对 `` `${DAILY_SEED_SALT}:${key}` `` 的 UTF-16 码元做 32 位 FNV-1a（初值 `0x811c9dc5`，乘 `0x01000193`，`Math.imul`，结果 `>>> 0`） |
| `createDailyGame(key: string, firstId = 0): GameState` | `grid = generateGrid(ROWS, COLS, DAILY_COLORS, mulberry32(dailySeed(key)), firstId)`；`{ level: 0, score: 0, target: DAILY_TARGET, movesLeft: DAILY_MOVES, colors: DAILY_COLORS, phase: 'playing', nextId: firstId + 64 }`。`level: 0` 表示“不是闯关关卡”，不显示，任何闯关存储都不会因它被写入 |

- 之后的补充方块与洗牌仍用页面的 `rng`（FR-015）。`phase` 沿用 `'levelCleared'`/`'levelFailed'` 分别表示“完成”/“未完成”，`swapTiles` 不改。
- 黄金值（由本计划按上述规则实测，单元测试固定它们，`gridText` 表示）：
  - `dailySeed('2026-12-02') = 467882253`，棋盘 `["04341432","14400413","23422334","34001401","31120342","20320211","12044131","03223013"]`
  - `dailySeed('2026-12-03') = 451104634`，棋盘 `["33243304","33214221","24404310","43320401","33141230","22400303","10220030","32322134"]`

### 5.2 本机存储 `swap-match.daily`（新键）

值为 JSON 字符串：

```json
{
  "v": 1,
  "days": { "2026-12-02": { "best": 1830, "done": false } },
  "streak": { "last": "2026-12-01", "current": 3, "longest": 5 }
}
```

| 字段 | 类型与取值 | 含义 |
|---|---|---|
| `v` | 恒为 `1` | 格式版本 |
| `days` | 对象，键为 `YYYY-MM-DD` | 每个本地日期一条成绩 |
| `days[d].best` | 非负安全整数 | 该日最好成绩（FR-016） |
| `days[d].done` | 布尔 | 该日是否完成（FR-017） |
| `streak.last` | `YYYY-MM-DD` 或 `null` | 最近一次计入连续天数的完成日期 |
| `streak.current` | 非负安全整数 | 截至 `last` 的连续完成天数（FR-018） |
| `streak.longest` | 非负安全整数，`≥ current` | 最长连续完成天数（FR-019） |

- 缺失时等于 `{ v: 1, days: {}, streak: { last: null, current: 0, longest: 0 } }`。
- 读取时任何一处不符合上表（不是 JSON、`v` 不为 1、键或字段类型不对、`longest < current`、`current > 0` 而 `last` 为 `null`）：整份按缺失处理，不提示（规格“错误与恢复”、A-6）；下一次写入时以合法值覆盖。
- 现有键 `swap-match.highScore`、`swap-match.level` 的格式与读写时机不变；每日模式不读写它们（FR-029、FR-030）。

### 5.3 页面可访问角色、名称与公开观察点

现状 6.1 的全部角色与名称在闯关面板中不变。新增：

| 元素 | 角色与可见/可访问名称 | 观察点 |
|---|---|---|
| 页签容器 | `role="tablist"`，名称“游戏模式” | — |
| 闯关页签 | `button[role="tab"]`，名称“闯关” | `aria-selected="true|false"` |
| 每日挑战页签 | `button[role="tab"]`，名称“每日挑战”（标记 `aria-hidden`，不进名称） | `aria-selected`；`data-daily-status="todo|done"`；`aria-description` 为“今天未完成”/“今天已完成”；未完成显示 `span.tab-dot`（红色小圆点），完成显示 `span.tab-check`“✓”（FR-005、LF-008） |
| 根元素 | `main.game` | `data-mode="level|daily"`（当前模式） |
| 面板 | `role="tabpanel"`，由对应页签命名 | 非当前模式的面板 `hidden` |
| 状态卡 | `section.daily-card`，`aria-label="今天的每日挑战"` | `data-date="YYYY-MM-DD"`（本局对应日期）、`data-done="true|false"` |
| 状态卡日期 | 文本“{月}月{日}日 每日挑战”（月、日不补零） | — |
| 今天最好成绩 | `output[role="status"]`，名称“今天最好成绩”，文本为整数 | FR-016、AC-5 |
| 是否完成 | `output[role="status"]`，名称“今天是否完成”，文本“今天未完成”或“✓ 今天已完成”，两种外观不同（`.badge-todo`/`.badge-done`） | FR-017、AC-6、LF-003 |
| 连续天数 | 容器 `.daily-streak`，今天未完成时 `hidden`；内含 `output[role="status"]` 名称“连续完成天数”与“最长连续完成天数”，可见文本“连续完成 N 天 · 最长 M 天” | FR-020、AC-7、AC-14 |
| 每日信息栏 | `output[role="status"]` 名称“本局得分”“目标分数”“剩余步数”；静音按钮“静音”（同现状） | FR-023 |
| 每日棋盘 | 同现状：`role="group"` 名称“棋盘”，`aria-busy`，方块名称规则同现状 | — |
| 结束提示层 | `role="dialog"`、`aria-modal="true"`，名称为标题；`data-kind="dailyCleared|dailyFailed"`；出现时第一个按钮获得焦点（规格“可访问性”） | FR-024 |
| 提示层内容 | 完成：标题“今日挑战完成”；`.overlay-sub`“{月}月{日}日 每日挑战”；`.overlay-score`“本次得分 {得分}”；`.overlay-sub`“今天最好成绩 {值}”；`.overlay-streak`“连续完成 N 天 · 最长 M 天”；按钮“再玩一次”（主）“回到闯关”（`.secondary`）。未完成：标题“未完成”；日期；“本次得分 {得分} / 目标 2500”；“今天最好成绩 {值}”，今天已完成时其后为“　·　今天已完成”（原型原文）；今天已完成时 `.overlay-streak`；按钮“再试一次”“回到闯关”。本次得分高于本局开始前的最好成绩时，`.overlay-score` 内追加 `span.new-best`“新纪录” | FR-024、LF-006、LF-007 |
| 每日说明 | `section.intro.intro-daily`，`aria-labelledby="daily-intro-title"`，标题“每日挑战怎么玩”，4 条为原型 `DAILY_RULES` 原文 | FR-026、LF-010 |

- 页签、提示层按钮都是原生 `button`，鼠标点击、手指轻触、键盘 Enter/空格均可（AC-1）。
- 名称中不含“模式”“玩法”二字的按钮：现有用例 `e2e/layout.spec.ts`“…no switch to another game mode”与 `tests/integration/intro.test.ts`“offers no switch to another game mode”断言所有 `button`/`a` 的名称不匹配 `/玩法|模式/`；新按钮“闯关”“每日挑战”“再玩一次”“再试一次”“回到闯关”都不匹配，这两个用例原样通过（见风险 R-2）。

## 6. 可测性约定

现状第 9 节的约定（`mountGame(root, { rng, storage })` 注入、按方块名称定位、假时钟推进动画、e2e 只经角色与名称读取）全部沿用。本次补充：

### 6.1 定位与读取

- 一律按角色与名称定位：页签 `getByRole('tab', { name: '每日挑战' })`；状态 `getByRole('status', { name: '今天最好成绩' })` 等；提示层 `getByRole('dialog')`（只匹配可见的那一个）。
- 页面中有两个面板时，`[role="dialog"][aria-modal="true"]` 这类 CSS 选择器会匹配隐藏面板里的提示层；新用例不用它，改用按角色或 `:visible` 过滤。现有 `e2e/helpers.ts` 的 `dialog()` 只在不切换模式的旧用例中使用，不改。
- 集成测试在 happy-dom 中没有无障碍树，查询限定在当前面板内：`root.querySelector('.mode-pane:not([hidden])')`。

### 6.2 造数与清理

- 默认通过公开操作造数：真实地玩每日挑战（第 1.1 节：单次完成率 96%，最多重试 4 次）。
- 连续天数需要“过去若干天”的记录时（例如 AC-14 的“曾连续 5 天”），端到端用例在页面打开后用 `page.evaluate` 向 `localStorage` 写入**合法**的 `swap-match.daily` 值（格式见第 5.2 节），再 `page.reload()`。AC-10 的用例同样可以按现状 5.4 的格式写入 `swap-match.highScore`、`swap-match.level`（十进制整数字符串）。这三个键是本可测性约定明确允许直接写的全部存储键；只写测试自己的浏览器上下文，不写非法值（非法值的处理只在单元测试中验证）。
- 清理：每个端到端用例使用 Playwright 默认的全新浏览器上下文，存储天然隔离；“清除本站数据”用 `localStorage.clear()` 后 `reload()` 模拟。
- 不为测试增加任何端点、查询参数或全局钩子。

### 6.3 日期与时钟

- 端到端：`page.clock.setFixedTime(本地时间)` 固定某一天（定时器照常）；需要页面打开期间跨过 0 点时用 `page.clock.install({ time: 23:59:xx })` 后 `page.clock.fastForward(...)`；浏览器上下文用 `timezoneId` 固定时区（默认 `Asia/Shanghai`），使“本地日期”可预期。
- 集成：`vi.useFakeTimers()` + `vi.setSystemTime(new Date(y, m, d, h, mi))`（本地构造，与运行机器时区无关）；`vi.advanceTimersByTime` 跨过 0 点（H-1 及其后备）。
- 单元：日期函数只接收 `Date`/日期键参数，不读系统时间。

### 6.4 用例与验收标准

| 层 | 文件 | 覆盖 |
|---|---|---|
| 单元 | `tests/unit/daily.test.ts` | 黄金棋盘与种子（AC-2）；2026-01-01…2035-12-31 每天恰好 5 色 0–4、可玩（`isPlayable`）、只含普通方块、与前一天不同（AC-3、AC-12、FR-008）；常量 22/2500/5（AC-12）；`localDateKey` 补零、`previousDateKey` 跨月/跨年/3 月 1 日/闰年 |
| 单元 | `tests/unit/dailyRecord.test.ts` | 初始 0/未完成；最好成绩只增（AC-5）；完成后保持（AC-6）；昨天完成 +1、中断为 1、同日多次只计 1（AC-7）；最长保留与增长（AC-14）；新实例重读得到相同值（刷新保持）；坏值整份忽略；`storage = null`、`getItem`/`setItem` 抛错时只在内存（FR-031）；两个实例交替写入不互相降低；7 天前记录被删除；不读写 `swap-match.highScore`/`swap-match.level` |
| 集成 | `tests/integration/daily.test.ts` | 页签切换、`aria-selected`、打开页面在闯关（FR-002）；每日信息栏 3 项 22/2500/0（AC-12、FR-023）；状态卡初值；交换后最好成绩立即更新（FR-016）；打完一局完成与未完成两种提示层的文本、按钮、焦点、新纪录（FR-024）；“再试一次/再玩一次”回到同一初始棋盘（AC-4）；完成后状态卡、页签标记、连续天数（AC-6、AC-7、AC-14）；闯关走几步→每日走几步→互相切回各自不变，含切换时正在动画（AC-13、A-3）；“回到闯关”（FR-025）；每日完成且得分高于闯关历史最高分后 `swap-match.highScore`、`swap-match.level` 与闯关信息栏不变（AC-10）；静音跨模式共用（A-4）；非活动面板不发声、不提示；存储不可用照常玩（FR-031）。用确定的 `rng` 与固定日期，“打完一局”用与 e2e 相同的选步规则循环，直到出现提示层 |
| 集成 | `tests/integration/dailyDay.test.ts` | 23:59:50 进入每日、不走步，推进过 0 点→棋盘换成新一天、状态卡日期与成绩换新（FR-010 后半、AC-8）；走一步后过 0 点→棋盘与状态卡不变，结束后“再试一次”为新一天棋盘、最好 0、未完成（FR-010 前半、AC-3、AC-8、A-2）；在闯关模式下过 0 点→页签标记按新一天（A-5）；`visibilitychange` 后复核 |
| 端到端 | `e2e/daily-play.spec.ts` | AC-1（desktop 只用鼠标、mobile 只用触摸：点页签→玩到提示层→“回到闯关”→闯关信息栏可见）；AC-12；AC-4（未完成后重来、完成后再来、刷新后重新进入，共 ≥3 次，初始棋盘、步数、目标与第一次相同）；AC-13（双向切换保留） |
| 端到端 | `e2e/daily-days.spec.ts` | AC-2（两个独立浏览器上下文、同一本地日期——一个 `Asia/Shanghai`、一个 `America/New_York`，时间各自设为当地 2026-12-02——棋盘逐格、步数、目标相同）；AC-3（固定 12-02 与 12-03 两天，初始棋盘不同；以及页面打开中 `fastForward` 过 0 点）；AC-8（过 0 点后最好 0、未完成、标记红点） |
| 端到端 | `e2e/daily-record.spec.ts` | AC-5（0→最高值→较低一局不降→刷新/关闭重开不变）；AC-6；AC-7（真实连玩：12-02 完成=1，`fastForward` 到 12-03 完成=2，再完成一次仍 2；造数“前天完成”后今天完成=1）；AC-14（造数“曾连续 5 天、中断”，今天完成→1 · 最长 5；造数“昨天连续 5 天、最长 5”，今天完成→6 · 最长 6；刷新保持）；AC-9（新上下文与 `localStorage.clear()` 后为 0/未完成；全程记录请求：页面加载后没有任何请求，加载期间只有同源 `GET` 的文档、脚本、样式与图标，没有 `fetch`/`xhr`/`websocket`/`eventsource`/`ping`）；AC-10（造数闯关历史最高分 100、已到达关卡 3，完成每日挑战且得分 >100，回到闯关与刷新后历史最高分仍 100、当前关卡 3、本关目标分数 2000、剩余步数 26） |
| 端到端 | `e2e/daily-layout.spec.ts` | AC-11、LF-009：desktop 1280×800、1024×768、800×600，mobile 390×844、360×640；每日模式（含结束提示层显示时）无横向滚动、页签/状态卡/信息栏/整个棋盘在首屏内、状态卡文字不重叠（各子项包围盒两两不相交）；闯关模式加页签后同样满足 |
| 端到端（回归） | 现有 `e2e/*.spec.ts` 原样 | AC-10 中“闯关的关卡、步数、目标、玩法与信息栏与本次交付前一致” |

- 端到端辅助 `e2e/daily-helpers.ts`：`openDaily(page, touch)`、`dailyStat(page, name)`、`playDailyToEnd(page, touch)`（复用 `e2e/helpers.ts` 的 `readGrid`、`pickSwap('strong')`、`dragSwap`/`tapSwap`，按可见提示层判结束）、`completeDaily(page, touch, attempts = 4)`、`seedDaily(page, value)`、`atLocal(page, '2026-12-02T10:00')`。
- 端到端运行：本地 `npx playwright test e2e/daily-*.spec.ts`（自动构建并启动预览）；对着测试环境 `E2E_BASE_URL=<地址> npx playwright test`（第 7 节）。

### 6.5 测试身份

无。没有账号、登录与造数令牌；部署声明不需要 `testIdentities`。

## 7. 开发者命令

写入 `.ai-delivery/features/003-v1/runtime/deployment.json`：

| 类别 | 命令 | 全量运行一次的大致用时 |
|---|---|---|
| `developerSetupCommands` | `npm ci` | 约 30 秒 |
| `staticAnalysis` | `npm run typecheck` | 约 10 秒 |
| `build` | `npm run build` | 约 10 秒 |
| `developerTests`（单元） | `npm run test:unit` | 约 15 秒（含 10 年棋盘扫描，约 3652 次生成） |
| `integrationTests`（集成） | `npm run test:integration` | 约 30 秒 |
| `functionalTests`（端到端，部署后对着测试环境） | `npm ci --no-audit --no-fund && PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-/ms-playwright}" E2E_BASE_URL="$AIDH_SERVICE_WEB_URL" npx playwright test` | 约 12 分钟（现有用例约 5 分钟 + 每日用例约 7 分钟，desktop 与 mobile 两个项目并行；主要耗时是真实打完每日挑战） |

- `functionalTests` 运行全部端到端用例（新的每日用例 + 现有闯关用例），现有用例作为 AC-10“闯关不变”的回归证据。它只依赖已提交文件：自行 `npm ci`，从 `AIDH_SERVICE_WEB_URL` 取地址（服务名 `web`），每个用例自建上下文、自造数据，可重复执行。
- 本地全量端到端：`npx playwright test`（无 `E2E_BASE_URL` 时自动构建并在 4173 端口预览）。

## 8. 依赖与部署声明

- `docs/dependencies.json`：**不改**，仍为 `dependencies: []`、`secrets: []`。本次没有外部服务（成绩只在浏览器本机，意图约束“纯前端、不联网”），因此没有探测脚本。
- `docs/deployment.json`：**不改**。仍是一个服务 `web`（nginx 静态站点，端口 8080，`/healthz`，对外）；新功能只是 `dist/` 中的静态文件变化。不需要 `testIdentities`（第 6.5 节）。
- `operations.errorLogRules`：沿用现有 `nginx-critical`、`nginx-error`、`http-5xx`。应用本身不写服务端日志；前端不新增任何上报，没有新的错误日志写法需要识别。
- `Dockerfile`、`deploy/nginx.conf`、`.dockerignore`、`playwright.config.ts`、`vite.config.ts`、`package.json`、`package-lock.json`：不改。不新增 npm 依赖（`page.clock` 已在 @playwright/test 1.65.1 中）。现有 CSP `default-src 'self'` 本身也阻止页面向其他源发送数据（AC-9 的旁证）。
- 发布与回滚：沿用现状（重新构建镜像部署）。新存储键 `swap-match.daily` 对旧版本无影响；回滚到旧版本时该键被忽略，闯关数据不受影响。

## 9. 风险

| 编号 | 风险 | 证据 | 应对 |
|---|---|---|---|
| R-1 | 控制器重构使闯关行为偏离现状（AC-10、FR-030） | `src/ui/controller.ts` 同时承担页面骨架、音频解锁与闯关规则，需要拆开 | 玩法代码原样保留、只把闯关特有的 4 处（建局、`highScore.offer`、`reachedLevel.offer`、提示层）搬进 `levelMode`；现有单元、集成与端到端用例一律不改、每一步都原样通过；`functionalTests` 对测试环境再跑一遍现有端到端用例 |
| R-2 | 两条现有用例的标题写着“没有切换到其他游戏模式”，本次正是增加模式页签 | `e2e/layout.spec.ts:106`、`tests/integration/intro.test.ts`“offers no switch to another game mode”；它们来自交付 002（AC-22，指不再提供旧的点击消除玩法），只断言按钮/链接名称不含“玩法”“模式” | 新按钮名称不含这两个词，用例原样通过；按编码规则不修改测试。用例标题与本次功能字面上冲突，由技术负责人决定是否在以后的交付中更名（不影响本次判定） |
| R-3 | 发布新版本后同一天的棋盘改变（A-8） | 棋盘依赖 `generateGrid`、`mulberry32` 与种子规则 | 单元测试固定第 5.1 节的黄金棋盘；以后任何改动它们的提交都会使该测试失败，迫使有意决定（改测试需负责人同意） |
| R-4 | 设备睡眠或后台标签页使 0 点定时器延迟 | 浏览器会节流后台定时器 | 页面重新可见、进入每日挑战、开始新一局时都复核日期（第 4.1 节） |
| R-5 | 两个面板同名元素使旧式 CSS 选择器误配 | 第 3.1 节 | 第 6.1 节约定；每日面板延迟创建，不切换模式的旧用例看到的 DOM 与现状一致 |
| R-6 | 小屏手机每日模式多出状态卡，棋盘变小或文字挤压 | 原型已在 390×844、1280×800 检查（`prototype/ROUNDS.md` 第 2 轮） | 端到端额外检查 360×640 与 800×600，并断言状态卡子项不重叠（第 6.4 节）；状态卡允许换行（`flex-wrap`，原型样式） |
| R-7 | 端到端真实打完每日挑战偶尔失败、用时长 | 第 1.1 节模拟：单次 96% | 最多重试 4 次；平台对失败命令自动重跑一次 |
| R-8 | 现有端到端用例此前未在平台的 `functionalTests` 中对测试环境运行过 | 交付 002 的 `runtime/deployment.json` 没有 `functionalTests` | 实现阶段先在本地用 `E2E_BASE_URL` 指向 `vite preview` 跑全量，确认不依赖本地服务；若某条旧用例只因测试环境条件失败，在实现报告中写明证据并以 `asks` 交技术负责人，不修改该用例 |
| R-9 | H-1 不成立（Vitest 不伪造 `Date`） | 未在本环境运行 Vitest（仓库未安装依赖） | 第 1.2 节后备：`MountOptions.now` 注入 |

规格本身：未发现与意图矛盾、缺少必须规则或做不到的问题。两处由原型补全、规格未逐字写明的细节按已批准原型实现（第 11 节第 3、4 条），不改变规格。

## 10. 拆分建议

不拆分。改动集中在前端约 6 个新文件与 5 个现有文件的修改，一次实现可以完成；各步（第 2 节）按顺序独立可测、可提交。

## 11. 编码自定的事项（不改变已确认的产品行为）

1. 两个模式各用一个控制器实例、切换时显示/隐藏，而不是在一个控制器里替换状态：最简单地满足 FR-003 与 A-3（切换时动画中的一步自然结算完），且闯关代码路径基本不动（R-1）。
2. 每日参数写成常量而不从 `levels.ts` 推导：意图要求“每天固定”，今后调整闯关难度不应悄悄改变每日挑战。
3. “回到闯关”同时为每日挑战准备新的一局：按原型 `proto.js`（`tolevel` 分支），回来时直接是新的一局而不是旧的提示层。
4. 未完成提示层中“今天已完成”的写法为“今天最好成绩 {值}　·　今天已完成”：原型原文。
5. 页签的今日状态以 `aria-description` 提供给读屏，页签名称保持“每日挑战”：名称稳定，且状态对读屏可见（规格“辅助显示…按惯例”）。
6. 页签不做方向键漫游焦点，两个页签都是可 Tab 聚焦的按钮：满足鼠标、触摸与键盘操作的最简单做法。
7. 存储只保留写入日期前 7 天内的每日记录：没有查看往日成绩的需求，保持存储有界。
8. 多个标签页同时游戏：每次写入前重读合并，不监听 `storage` 事件实时刷新另一个标签页的显示（无需求）。

这些事项在实现报告“实现中自定的事项”中逐条列出。

## 12. 验收标准追溯

| AC | 机制 | 证明 |
|---|---|---|
| AC-1 | 页签、每日面板、提示层“回到闯关”（第 3.3 节） | `daily-play.spec.ts`（desktop 鼠标 / mobile 触摸）、`daily.test.ts` |
| AC-2 | 日期种子 + 确定性生成（第 5.1 节） | `daily.test.ts` 黄金棋盘；`daily-days.spec.ts` 两个上下文 |
| AC-3 | 日期键换种子；0 点定时器与复核（第 4.1 节） | `daily.test.ts` 10 年扫描；`dailyDay.test.ts`；`daily-days.spec.ts` |
| AC-4 | 新一局总用同一日期的同一棋盘；无次数限制 | `daily.test.ts`、`daily-play.spec.ts` |
| AC-5 | `offerScore` 只增、每步写入、持久化（第 4.2、5.2 节） | `dailyRecord.test.ts`、`daily-record.spec.ts` |
| AC-6 | `complete` 置 `done` 且不回退 | 同上 |
| AC-7 | 连续天数规则（第 4.2 节） | 同上 |
| AC-8 | 新日期无记录 → 0/未完成；未走步的一局 0 点换新 | `dailyDay.test.ts`、`daily-days.spec.ts` |
| AC-9 | 只用 `localStorage`；无网络调用 | `dailyRecord.test.ts`、`daily-record.spec.ts`（新上下文、清除、请求记录） |
| AC-10 | 每日模式不读写闯关键；闯关代码路径不变 | `daily.test.ts`、`daily-record.spec.ts`、全部现有测试原样通过 |
| AC-11 | 面板 flex 布局、状态卡换行 | `daily-layout.spec.ts`、现有 `layout.spec.ts` |
| AC-12 | `DAILY_*` 常量；5 色生成 | `daily.test.ts`、`daily-play.spec.ts` |
| AC-13 | 两个控制器实例并存 | `daily.test.ts`、`daily-play.spec.ts` |
| AC-14 | `longest = max(longest, current)`，持久化 | `dailyRecord.test.ts`、`daily-record.spec.ts` |
