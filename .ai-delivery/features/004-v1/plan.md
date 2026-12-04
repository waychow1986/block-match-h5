# 每日挑战：两个页面跨零点时连续天数被算少——编码计划

交付 DLV-20261204-B83FAF4925B8 V1（缺陷修复）。依据：意图第 2 版（已接受）、`spec.md`（已接受）、`.ai-delivery/system-current.md`（现状，本计划不重写）。本计划只写本次改什么。

## 1. 结论摘要

- **根因**：`src/storage/dailyRecord.ts` 的 `complete(date)` 只看 `streak.last` 是否为 `date` 的前一天（system-current.md 5.6）。报告的顺序中，页面乙先完成 D 日，`streak` 变为 `{ last: D, current: 1 }`，“截至 D-2 日连续 N 天”这个信息被覆盖；页面甲再补完 D-1 日时 `last`（D）不是 D-2，于是 `current = 1`、`last` 退回 D-1，之后 D+1 日也从 1 算。
- **修法（最简单且满足 FR-001–FR-006）**：在每个已完成日期的记录上增加一个字段 `run`，表示“截至这一天连着完成的天数”。完成某一天时，`run = 前一天的 run + 1`（前一天未完成为 1），并把紧接其后、已完成的日期的 `run` 依次向后更新（只增不减）；连续完成天数取“最近完成日”的 `run`。这样计算只取决于各日期是否完成，与页面和先后顺序无关。
- **只改一个生产文件**：`src/storage/dailyRecord.ts`。`DailyStore` 的对外方法与签名不变，界面代码（`src/ui/*`）不改：完成的页面在 `complete` 后已立即用 `streak()` 刷新状态卡与结束提示（FR-007，`src/ui/modes.ts` `recordSwap`、`showOutcome`），其他页面在刷新或下一次 `offerScore`（写前重读合并）后得到正确值（FR-008）。
- **已有记录**：更新前没有 `run` 的记录在读取时按规则补上 `run`（第 4.3 节），显示的当前与最长连续完成天数与更新前相同（FR-010、FR-011）；只读不写，不改动本机值，直到下一次写入。
- **防止复发（FR-012）**：先写会失败的复现测试（单元、集成、端到端各一条，均按报告顺序），在旧代码上确认失败，再改代码。
- **一处既有单元测试的期望与已接受规格冲突**，须随本计划批准一起修改（第 9 节 R-1）。
- 不新增依赖、不改部署、不改界面；不拆分。

### 1.1 不确定项与实验结论（实验脚本在仓库外 `/tmp`，会话结束前已删除）

| 问题 | 影响的决定 | 实验与结论 |
| --- | --- | --- |
| 第 3 节的算法能否在任何完成顺序、一个或两个页面下都得到相同结果，且补完较早一天后不变小？ | 是否采用 `run` 字段方案 | 用 Node 写了与第 3 节相同的算法（含写前重读合并、7 天清理、旧记录补 `run`）。以“已连续完成到 D-2、连续 10 天、最长 11 天”的旧格式记录为起点，对 D-1、D、D+1 三天的全部 6 种完成顺序 × 每一步由两个页面中哪一个完成的 8 种组合（共 48 种）逐一运行：最终都为连续 13、最长 13；每次补完较早一天后连续天数都不小于补完前；报告的顺序依次为 1（页面乙完成 D）→ 12（页面甲补完 D-1）→ 页面乙重新打开为 12 → D+1 为 13。旧格式“已因本问题变少”的记录（D-2、D-1、D 都完成，`last = D-1`、`current = 1`）显示仍为 1，次日完成为 2（规格 A-1）。更早且不相连的一天补完后连续天数保持 3 不变（FR-003）。结论：采用。 |

### 1.2 待验证假设

- **H-1**：Playwright 1.65.1 的 `page.clock` 在同一浏览器上下文的各页面间共用一个时钟（未在本环境验证：仓库未安装依赖）。端到端用例的写法对两种情况都成立：每一步之前对要操作的页面显式 `setFixedTime`；页面甲在零点前已走过一步，按现状（system-current.md 5.5 `checkDay`）不会被换成新一天的一局，所以页面甲的时钟是否跟着跳到 D 日都不影响这一局按 D-1 日记录。无需后备。
- **H-2**：同一个 happy-dom 文档里挂两个 `mountGame` 实例（共用 `localStorage`）可以各自独立操作（两个外壳都在 `document` 上监听指针与按键事件、元素 `id` 重复）。集成测试一律在各自 `root` 内查找元素，不按 `id` 查找。**后备**：若两个实例互相干扰，改为一个实例先“关页”（`destroy`）再挂另一个、以共享 `localStorage` 模拟两个页面的先后写入；两个页面同时打开的证明由单元测试（两个 `createDailyStore` 共用存储）与端到端用例（真实两个页面）承担。

## 2. 改动文件与顺序

按测试先行（复现测试先在旧代码上失败，再改代码）的顺序实现，每步可独立提交：

| 序 | 文件 | 新增/修改 | 内容 | 对应 |
| --- | --- | --- | --- | --- |
| 1 | `tests/unit/dailyRecord.test.ts` | 修改（只新增用例，另改 1 条既有期望，见 R-1） | 新增 `describe('streak by actual completed days (DLV-20261204)')`：报告顺序复现（两个 store 共用一份存储）、全部完成顺序与页面组合结果相同、补完较早一天不变小、最长、旧记录、旧版本页面写回、`run` 的解析（第 6.4 节）。在旧代码上运行，确认复现用例失败并记录输出 | FR-001–FR-006、FR-010–FR-012；AC-1–AC-7 |
| 2 | `tests/integration/dailyStreak.test.ts` | 新增 | 两个 `mountGame` 实例共用 `localStorage`、假时钟，按报告顺序操作页面（第 6.4 节）；在旧代码上确认失败 | FR-007、FR-008、FR-012；AC-1、AC-2、AC-5 |
| 3 | `e2e/daily-streak.spec.ts` | 新增 | 真实浏览器中同一上下文开两个页面，按报告顺序操作；另含替代顺序与旧记录用例（第 6.4 节）。本地对旧代码运行确认 AC-1 用例失败 | FR-012；AC-1–AC-5、AC-7、LF-001 |
| 4 | `src/storage/dailyRecord.ts` | 修改 | 第 3、4 节：`DayRecord` 增加可选 `run`；`parse` 校验 `run`；新增 `withRuns`（为缺少 `run` 的已完成日期补值）；`merge` 合并 `run`；`complete` 改为按 `run` 计算并向后更新；`streak()` 不变 | FR-001–FR-006、FR-010、FR-011 |
| 5 | 运行全部单元、集成测试与本地端到端（`npx playwright test`），确认第 1–3 步的新用例通过、其余既有用例原样通过 | — | — | — |
| 6 | `README.md` | 修改（一句） | “端到端用例”清单加入 `daily-streak.spec.ts`（两个页面跨零点的连续天数）；存储说明补一句“已完成日期另记截至该日的连续天数” | 文档与代码一致 |
| 7 | `.ai-delivery/features/004-v1/runtime/deployment.json` | 本计划已写出 | 开发者命令（第 7 节） | — |
| 8 | `.ai-delivery/features/004-v1/reports/implementation.md` | 新增（实现阶段） | 进度；第 1–3 步复现测试在旧代码上的失败输出摘要（FR-012 证据）；实现中自定的事项；冒烟用例更新建议（第 8 节） | FR-012 |

不改：`src/ui/*`、`src/game/*`、`src/app.ts`、样式、`index.html`、`docs/dependencies.json`、`docs/deployment.json`、`Dockerfile`、`deploy/nginx.conf`、`playwright.config.ts`、`vite.config.ts`、`package.json`、`package-lock.json`、既有端到端与集成用例。

## 3. 连续完成天数的计算（`src/storage/dailyRecord.ts`）

术语与规格一致：某一天的“`run`”= 截至这一天、往前连着完成的天数（这一天已完成时才有）。

### 3.1 取某一天的 `run`

`runOf(d, date)`：`d.days[date]` 已完成时返回其 `run`；否则若 `date === d.streak.last` 返回 `d.streak.current`（该日记录已被 7 天清理删掉但连续天数仍记着，兼容现状，例如既有用例中只有 `streak` 而没有对应日期记录的存档）；否则返回 0。

### 3.2 `complete(date)`

在现有 `write`（写前重读并合并，之后 7 天清理、写回，失败只留内存）中执行：

1. 该日期已完成：不变，返回（同一天只计 1 次，FR-005，与现状相同）。
2. 标记完成并记 `run = runOf(d, previousDateKey(date)) + 1`（前一天未完成为 1，FR-001、FR-005）。
3. 向后更新：从 `date` 的后一天起，只要该日期已完成，就令其 `run = max(原值, 前一天的 run + 1)`；新值不大于原值时停止。补完的较早一天由此把后面已完成的一段接上（FR-002）；只增不减，保证补完较早一天后不变小（FR-003）。
4. 最近完成日 `anchor` = 记录中已完成日期的最大值与 `streak.last` 两者中较晚的一个（`streak.last` 较晚只会是该日记录已被清理的情况）。
5. `current = anchor 那天的 run`；该日记录不存在时（已清理）保持原 `streak.current`。
6. `streak = { last: anchor, current, longest: max(原 longest, current) }`（FR-006）。

性质（对应规格）：
- 完成晚于最近完成日的新一天：`anchor = date`，`current = 前一天 run + 1`；前一天未完成时为 1（FR-004、FR-005）。单页面每天完成时每天加 1，与现状完全相同（AC-6）。
- 补完较早一天：`anchor` 不变，`anchor` 的 `run` 只可能增加（第 3 步）；与 `anchor` 所在一段相连时增加，不相连时不变（FR-003、A-2）。
- 结果只由各日期是否完成决定（FR-001、AC-3），已由第 1.1 节实验对 48 种顺序组合验证。

### 3.3 `offerScore`、`day`、`streak`

行为不变。`streak()` 仍返回已保存的 `{ current, longest }`（不从各天记录重新推算），因此更新后第一次打开显示的值与更新前完全相同（FR-010、FR-011）。`offerScore` 写入前的重读合并会把其他页面写下的新连续天数带进本页内存，`src/ui/modes.ts` `recordSwap` 随后 `refresh()` 状态卡——即“该页面下一次记录成绩后显示正确值”（FR-008），无需改界面。

### 3.4 合并（`merge`，写前重读时用）

- 各日期：最好成绩取较大、完成取或（现状不变）；`run` 取两边中较大者（一边没有时取另一边）。
- 连续天数：现状规则不变（`last` 较晚者；相同时 `current` 较大者；`longest` 取最大）。补完较早一天时 `last` 不变而 `current` 变大，按“相同时取较大”自然保留补完后的值。
- 合并后执行 `withRuns`（第 4.3 节）。

## 4. 接口契约与数据模型

本交付没有服务之间的接口、没有网络请求、没有错误码（纯前端，system-current.md 第 7 节）。契约只有模块接口与本机存储格式。

### 4.1 模块接口 `src/storage/dailyRecord.ts`（不变）

`createDailyStore(storage: StorageLike | null): DailyStore`，`DailyStore` 的 `day(date)`、`streak()`、`offerScore(date, score)`、`complete(date)` 名称、参数与返回类型不变；`DAILY_KEY` 不变。`DayRecord` 导出类型增加可选字段（见下），`day(date)` 的返回值仍只含 `best`、`done`（不向界面暴露 `run`）。

### 4.2 本机存储 `swap-match.daily`（`DAILY_KEY`，格式版本仍为 `v: 1`）

```jsonc
{
  "v": 1,
  "days": {
    "YYYY-MM-DD": {
      "best": 2640,   // 非负安全整数，不变
      "done": true,   // 布尔，不变
      "run": 12       // 新增，可选：done 为 true 时由新版本写出；正安全整数 = 截至这一天连着完成的天数
    }
  },
  "streak": {
    "last": "YYYY-MM-DD" | null, // 含义改为“最近完成日”（已完成日期中最晚的一天）；格式不变
    "current": 12,               // 截至 last 的连续完成天数；显示值，不变
    "longest": 12                // 最长连续完成天数；不变
  }
}
```

- 版本号保持 `v: 1`、只加可选字段：更新发布前已打开的旧版本页面（规格 A-3）读到新格式不会把它当成无效记录清空（旧版本 `parse` 只检查 `best`、`done`，会忽略 `run`）。旧版本页面写回时会丢掉已有日期上的 `run`，新版本读取时按第 4.3 节补上。
- 解析（`parse`）在现有校验上增加：`run` 出现时必须是正安全整数，否则与现有规则一致，整个记录按空记录处理（system-current.md 5.6）；`done` 为 `false` 时出现的 `run` 忽略。
- 7 天清理（`KEEP_DAYS`）不变。

### 4.3 为缺少 `run` 的已完成日期补值（`withRuns`，解析后与合并后执行，只改内存）

按日期从早到晚，对每个 `done: true` 而没有 `run` 的日期 `k`：

| 情况 | 补的值 | 理由 |
| --- | --- | --- |
| `streak.last` 不为 `null` 且 `k >= streak.last` | `streak.current` | `k === last`：就是更新前显示的连续天数（FR-010）。`k > last`：只会出现在更新前已因本问题变少的记录（`last` 被退回到较早一天、较晚一天仍为完成），这一天卡片上显示的正是 `streak.current`，按规格 A-1 以它为基数继续累加、不补回丢失的天数（FR-011） |
| 其他（`k` 早于 `last`） | `runOf(前一天) + 1`（前一天未完成为 1） | 只能按本机保留的近 7 天记录推算；它只在之后补完与之相邻的较早一天时用到（见 R-4） |

补值不写回存储，直到下一次正常写入（第一次打开页面不改动本机值）。

### 4.4 页面可访问角色、名称与公开观察点（不变）

不新增或改变任何元素、文字、角色与名称（LF-001）。本次有意改变的状态只有两个数值，从现有观察点读取：

- 状态卡 `role="region"`、名称“今天的每日挑战”内的 `role="status"` 输出“连续完成天数”“最长连续完成天数”（只在该卡日期已完成时显示）。
- 每日挑战结束提示 `role="dialog"`（名称“今日挑战完成”/“未完成”）中的文字“连续完成 N 天 · 最长 M 天”。
- 本机存储 `swap-match.daily` 的 `streak.current`、`streak.longest`、各日期的 `done` 与 `run`（第 4.2 节；仅测试读取，不是产品界面）。

## 5. 可测性约定

沿用 system-current.md 第 9 节的测试约定，只写本次新增的部分。

- **接口契约的位置**：本计划第 4 节（模块接口不变，存储格式第 4.2 节）。
- **关键控件的角色与名称**：沿用现状，不新增（第 4.4 节）。端到端用例只用 `e2e/daily-helpers.ts` 已有的 `dailyStat`、`statusCard`、`shownDialog`、`tab` 读取。
- **造数与清理**：默认通过公开操作——真实地玩每日挑战（`completeDaily`、`playDailyToEnd`、`playDailySwap`）。“已连续完成 N 天”这类需要很多天的状态用已有的 `seedDaily`（在页面中写入一份合法的 `swap-match.daily` 再刷新；system-current.md 第 9 节，交付 003 已采用）造出，写入的是旧格式（不含 `run`），同时覆盖“更新前已有记录”的情形。每个端到端用例使用 Playwright 自建的全新浏览器上下文，存储随上下文关闭而清除，用例之间互不依赖、可重复执行。不新增测试专用入口或端点。
- **日期与时钟**：沿用 `page.clock.setFixedTime` 与时区 `Asia/Shanghai`（`e2e/daily-helpers.ts`）；集成测试用 `vi.useFakeTimers` + `vi.setSystemTime`。用例固定使用以下日期：D-2 = 2026-12-02，D-1 = 2026-12-03，D = 2026-12-04，D+1 = 2026-12-05。
- **两个页面**：端到端在同一个浏览器上下文中 `context.newPage()` 开两个页面（共用 `localStorage`，与真实浏览器多个标签页相同）；集成测试在同一文档中挂两个 `mountGame`（H-2）；单元测试用两个 `createDailyStore` 共用一份内存存储。
- **公开观察点**：第 4.4 节；有意改变的只有“连续完成天数”“最长连续完成天数”两个数值。
- **测试身份**：不需要（没有账号、令牌或外部服务），部署声明不写 `testIdentities`。
- **端到端如何运行**：本地 `npx playwright test e2e/daily-streak.spec.ts`（自动构建并在 4173 端口预览）；对测试环境由平台执行 `functionalTests`（第 7 节），从 `AIDH_SERVICE_WEB_URL` 取地址。

## 6. 测试设计

### 6.1 单元测试 `tests/unit/dailyRecord.test.ts`（新增 `describe('streak by actual completed days')`）

起始记录（旧格式，未含 `run`）：`days` 中 D-3、D-2 已完成，`streak: { last: D-2, current: 10, longest: L }`。

| 编号 | 用例 | 期望 | 对应 |
| --- | --- | --- | --- |
| U-1 | 报告的顺序：store 甲、乙共用存储；乙 `complete(D)`；甲 `complete(D-1)`；新 store `complete(D+1)` | 乙完成后 `{1, L}`；甲完成后甲的 `streak()` 为 `{12, max(L,12)}`；新建 store 读到 12；D+1 后 13。**在旧代码上失败**（得到 1） | FR-001、FR-002、FR-004、FR-012；AC-1、AC-2 |
| U-2 | D-1、D、D+1 的 6 种完成顺序 × 每步由甲或乙完成的 8 种组合 | 最终都为 `{13, 13}`（L=11）；每次补完早于最近完成日的一天后 `current` 不小于补完前 | FR-001、FR-003；AC-3、AC-4 |
| U-3 | 最长：U-1 中 L=11 与 L=15 | 分别为 12 与 15 | FR-006；AC-5 |
| U-4 | 补完更早且不相连的一天（最近完成日 D、D-1 未完成，补完 D-4）；以及先补 D-2 再补 D-1 连接两段 | 前者 `current` 不变；后者依次不变、再变为整段天数 | FR-003、A-2 |
| U-5 | 原有规则：中断一天后完成为 1；同一天两个 store 各完成一次只计 1 天；单个 store 每天完成加 1 | 与现状相同 | FR-005；AC-6 |
| U-6 | 旧记录：只读打开（不写），`streak()` 与存档相同；存储没有被写入；次日完成在原值上加 1 | 例：10/15 → 打开 10/15 → 次日 11/15 | FR-010；AC-7 |
| U-7 | 已因本问题变少的旧记录：D-2、D-1、D 已完成，`streak: { last: D-1, current: 1, longest: 10 }` | 打开显示 `{1, 10}`；D+1 完成后 `{2, 10}`，不补回 | FR-011、A-1；AC-7 |
| U-8 | 旧版本页面写回（在两步之间把存储中各日期的 `run` 去掉，模拟旧版本页面写入） | 之后的完成不使 `current` 小于此前显示值 | A-3、FR-003 |
| U-9 | `run` 的解析：0、负数、小数、字符串 → 按空记录；`done: false` 带 `run` → 忽略；合法 `run` 重新打开后保留 | 与现有 A-6 规则一致 | 第 4.2 节 |
| U-10 | 最近完成日的记录已被 7 天清理（只有 `streak`），补完更早一天 | `current` 保持 | FR-003 |
| U-11 | 存储不可用（`null`）时单个 store 补完较早一天 | 内存中按同样规则计算 | 规格“错误与恢复行为” |

**既有用例的修改（仅 1 处，见 R-1）**：`records a completion on an earlier device date as is (A-7)` 的期望 `{ current: 1, longest: 3 }` 改为 `{ current: 3, longest: 3 }`（日期 2026-12-02 仍记为完成）。

### 6.2 集成测试 `tests/integration/dailyStreak.test.ts`（新增）

IT-1（AC-1、AC-2、AC-5、FR-007、FR-008、FR-012）：以 U-1 的起始记录（L=11）写入 `localStorage`；`vi.setSystemTime(2026-12-03 23:58)` 挂页面甲、进入每日挑战、走一步；用 `vi.advanceTimersByTime` 把时钟推进 4 分钟到 2026-12-04 00:02（经过 0 点定时器，页面甲的一局不被替换；实现时由 23:30→00:10 改为 23:58→00:02，只为少推进假定时器，不影响证明）；挂页面乙、完成 D 日（乙的提示为“连续完成 1 天 · 最长 11 天”）；页面甲用 `playToEnd(…, 'strong')` 打完——页面甲的随机种子由实现选定一个能完成的值并在用例中断言“今日挑战完成”；断言页面甲提示为“连续完成 12 天 · 最长 12 天”、状态卡“连续完成天数”为 12；页面乙点“再玩一次”并走一步后状态卡为 12（FR-008“下一次记录成绩后”）；乙销毁并重新挂载（刷新）后为 12/12；时钟到 2026-12-05，重新挂载并完成后为 13/13。**在旧代码上失败**。

### 6.3 端到端 `e2e/daily-streak.spec.ts`（新增；desktop 只用鼠标、mobile 只用触摸，沿用 `isTouch`）

| 编号 | 用例 | 步骤与断言 | 对应 |
| --- | --- | --- | --- |
| E-1 | `AC-1 AC-2 AC-5 FR-012: two pages across midnight keep the streak` | 新上下文；页面甲 `setFixedTime(2026-12-03T23:30)`、打开、`seedDaily`（D-3、D-2 完成，10/11）、进入每日挑战、走一步；`setFixedTime(2026-12-04T00:10)`；页面乙打开、进入每日挑战（状态卡“12月4日 每日挑战”）、`completeDaily`，提示含“连续完成 1 天 · 最长 11 天”；回到页面甲 `playDailyToEnd('strong')`：提示含“12月3日 每日挑战”与“连续完成 12 天 · 最长 12 天”，状态卡 12/12；页面乙“再玩一次”后走一步，状态卡 12/12；页面乙刷新、进入每日挑战，12/12；`setFixedTime(2026-12-05T10:00)`，页面乙刷新、完成，13/13。**本地对旧代码运行确认失败** | AC-1、AC-2、AC-5、FR-004、FR-007、FR-008、FR-012、LF-001 |
| E-2 | `AC-3 AC-4 AC-5: completing the earlier day first on the other page ends at the same streak` | 同 E-1 的开局，但 L=15；零点后先在页面甲打完 D-1：11/15；再在页面乙完成 D：12/15；页面甲刷新后同为 12/15 | AC-3、AC-4、AC-5（最长更大时不变） |
| E-3 | `AC-7: records saved before the update show the same streak and keep counting` | `2026-12-04T10:00` 打开，`seedDaily`（D-1、D 已完成，`last: D`，10/15）：状态卡 10/15，刷新仍 10/15；`2026-12-05T10:00` 刷新、完成：11/15。再 `seedDaily` 已变少的记录（D-2、D-1、D 完成，`last: D-1`，1/10），`2026-12-04` 状态卡 1/10；`2026-12-05` 完成：2/10 | AC-7、FR-010、FR-011、A-1 |

- E-1、E-2 中页面甲的那一局只有一次机会（它属于 D-1 日，重来就成了 D 日）：单次完成率约 96%（交付 003 计划第 1.1 节的模拟）。页面甲这一局未完成时，关闭该上下文、整个用例从新上下文重来，最多 3 次（全部失败概率约 6×10⁻⁵）；页面乙沿用 `completeDaily` 的 4 次重试。
- AC-6 的端到端回归证据：既有 `e2e/daily-record.spec.ts` 的 AC-7、AC-14 用例（中断后为 1、同一天两次只计 1 天、每天加 1、最长保持）原样运行通过。
- 新用例写在新文件中，复用 `e2e/daily-helpers.ts` 的现有函数；如需“对某个页面”而非默认 `page` 操作，现有辅助函数都已以 `page` 为参数，无需修改辅助文件。

## 7. 开发者命令

写入 `.ai-delivery/features/004-v1/runtime/deployment.json`（与交付 003 相同的命令，system-current.md 第 4 节）：

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 约 30 秒 |
| `staticAnalysis` | `npm run typecheck` | 约 10 秒 |
| `build` | `npm run build` | 约 10 秒 |
| `developerTests`（单元） | `npm run test:unit` | 约 15 秒（新增 48 种顺序组合，耗时可忽略） |
| `integrationTests`（集成） | `npm run test:integration` | 约 40 秒（新增 1 个文件，约 +5 秒） |
| `functionalTests`（端到端，部署后对着测试环境） | `npm ci --no-audit --no-fund && PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-/ms-playwright}" E2E_BASE_URL="$AIDH_SERVICE_WEB_URL" npx playwright test` | 约 16 分钟（既有约 12 分钟 + 新增 `daily-streak.spec.ts` 约 4 分钟，desktop 与 mobile 并行；主要耗时是真实打完每日挑战） |

- `functionalTests` 运行全部端到端用例：新用例证明 AC-1–AC-5、AC-7；既有每日挑战与闯关用例作为“其余行为不变”（规格“其余行为”、AC-6）的回归证据。只依赖已提交文件，自行 `npm ci`，从 `AIDH_SERVICE_WEB_URL` 取地址，每个用例自建上下文、自造数据。
- 只跑本次用例：`npx playwright test e2e/daily-streak.spec.ts`（本地）；`npx vitest run --project unit tests/unit/dailyRecord.test.ts`；`npx vitest run --project integration tests/integration/dailyStreak.test.ts`。

## 8. 依赖与部署声明

- `docs/dependencies.json`：**不改**（`dependencies: []`、`secrets: []`）。本次没有外部服务，没有探测脚本。
- `docs/deployment.json`：**不改**。仍是一个服务 `web`（nginx 静态站点，8080，`/healthz`，对外）；本次只是 `dist/` 中的脚本变化。不需要 `testIdentities`（第 5 节）。不新增 `fullEndToEndCommands`（全量端到端已在 `functionalTests` 中，沿用现状）。
- `operations.errorLogRules`：沿用 `nginx-critical`、`nginx-error`、`http-5xx`。应用不写服务端日志，本次不新增任何日志写法。
- 不新增 npm 依赖；`Dockerfile`、`deploy/nginx.conf`、`.dockerignore`、`playwright.config.ts`、`vite.config.ts`、`package.json`、`package-lock.json` 不改。
- 发布与回滚：沿用现状（重新构建镜像部署）。存储格式仍为 `v: 1`、只加可选字段：回滚到旧版本时旧代码忽略 `run`，记录不丢；再次升级时按第 4.3 节补值。
- **冒烟用例更新建议**（第 12 步由平台登记，实现报告“冒烟用例更新”中写出）：把 `e2e/daily-streak.spec.ts -g "AC-1"` 作为本交付的冒烟用例（命令同 `functionalTests`，末尾加 `e2e/daily-streak.spec.ts -g "AC-1"`），持续防止本问题复发。

## 9. 风险

| 编号 | 风险 | 证据 | 应对 |
| --- | --- | --- | --- |
| R-1 | **一条既有单元测试的期望与已接受规格冲突，须修改** | `tests/unit/dailyRecord.test.ts` 的 `records a completion on an earlier device date as is (A-7)`：已记录“最近完成日 2026-12-05、连续 3 天”，再完成更早且不相连的 2026-12-02，期望连续变为 1。规格 FR-003 明确：补完早于最近完成日的一天、不相连时“保持不变”；AC-4 要求不小于完成前已显示的值。交付 003 A-7（设备日期调早时“按该日期正常显示与记录”）仍成立：该日期照样记为完成 | 只把该用例的期望 `current: 1` 改为 `current: 3`（`longest` 3、`done` 为真不变），并在实现报告中写明是按已接受规格 FR-003 有意改变的行为。**请技术负责人在批准本计划时一并确认此修改**；其余既有用例一律不改 |
| R-2 | 同时打开、更新前加载的旧版本页面（规格 A-3）写回时丢掉 `run` | 旧版本 `parse` 只保留 `best`、`done` | 新版本读到缺 `run` 的已完成日期按第 4.3 节补值；`run` 只增不减，补完较早一天不会变小（U-8）。旧版本页面自身仍按旧规则计算，属规格 A-3 的范围外 |
| R-3 | 新格式被视为无效而清空记录 | 若改 `v` 或改动必需字段，旧版本或新版本解析会按空记录处理（system-current.md 5.6） | 保持 `v: 1`，`run` 可选；U-6、U-9 与 E-3 覆盖 |
| R-4 | 更新前已存在、早于更新前最近完成日的已完成日期，其 `run` 只能按本机保留的近 7 天记录推算 | 旧格式只记了最近完成日的连续天数；7 天以前的日期记录已被清理 | 只在“更新前已经因本问题变少、更新后又补完与之相邻的较早一天”时才用到，此时的值不小于补完前显示的值（FR-003 仍满足）；规格 FR-011 本就不要求恢复更新前丢失的天数。写入结果信封 `narrowings` |
| R-5 | 补完的一天比最近写入日期早 7 天以上（页面停留一周后才打完），其前一天记录已被清理 | `KEEP_DAYS = 7`（system-current.md 5.6） | 该日 `run` 按 1 起算，但向后更新只增不减，最近完成日的连续天数不会变小（FR-003 满足，U-10）；不为此改变清理规则（范围外）。写入 `narrowings` |
| R-6 | 端到端中页面甲的 D-1 那一局只有一次机会，偶发未完成 | 单次完成率约 96%（交付 003 计划第 1.1 节） | 整个用例从新上下文重来，最多 3 次；集成测试用确定的随机种子保证必然完成 |
| R-7 | 两个页面的时钟是否共用（H-1）、两个实例同一文档（H-2） | 未在本环境验证 | 写法对两种情况都成立；H-2 有后备（第 1.2 节） |

规格本身：未发现与意图矛盾、缺少必须规则或做不到的问题。规格 A-1（已变少的旧记录以最近完成日显示的值为基数）在第 4.3 节表格第一行实现。

## 10. 拆分建议

不拆分。生产代码只改 `src/storage/dailyRecord.ts` 一个文件（约 40 行），另加 1 个集成测试文件、1 个端到端文件与单元用例，一次实现可以完成。

## 11. 编码自定的事项（不改变已确认的产品行为）

1. 用每个已完成日期上的 `run` 记录连续段，而不是每次从各天记录重新推算：已有记录只保留近 7 天（`KEEP_DAYS`），推算不出更长的连续天数，也无法保留更新前的显示值（FR-010）。
2. 存储格式不升版本号、只加可选字段：更新时正在打开的旧版本页面不会把新记录当成无效而清空（R-2、R-3）。
3. `streak()` 返回保存的值而不是现算：更新后第一次打开不改变显示（FR-010、FR-011）。
4. 不监听 `storage` 事件实时同步其他页面：人已决定不要求不刷新就同步（意图 Q2 选 A），保持现状最简单。
5. `streak.last` 的含义从“最近一次计入连续的完成日期”改为“最近完成日”，字段名与格式不变。

这些事项在实现报告“实现中自定的事项”中逐条列出；第 12 步更新系统现状 5.6 节。

## 12. 验收标准追溯

| AC | 机制 | 证明 |
| --- | --- | --- |
| AC-1 | 第 3.2 节（`run` 与向后更新）；第 3.3 节（其他页面刷新或下一次记录成绩后得到新值） | U-1、IT-1、E-1 |
| AC-2 | 第 3.2 节第 2 步（D+1 接在 D 的 `run` 上） | U-1、IT-1、E-1 |
| AC-3 | 第 3.2 节（结果只由各日期是否完成决定） | U-2、E-2 |
| AC-4 | 第 3.2 节第 3 步（只增不减）、第 4 步（最近完成日不倒退） | U-2、U-4、U-8、U-10、E-2 |
| AC-5 | 第 3.2 节第 6 步 | U-3、IT-1、E-1（12 > 11）、E-2（15 保持） |
| AC-6 | 第 3.2 节第 1、2 步（与现状相同） | U-5、既有单元/集成用例、既有 `e2e/daily-record.spec.ts` AC-7/AC-14 |
| AC-7 | 第 4.3 节、第 3.3 节 | U-6、U-7、E-3 |
| FR-012 | 复现测试先于修复、在旧代码上确认失败 | U-1、IT-1、E-1；实现报告记录旧代码上的失败输出 |
| LF-001 | 界面不改；断言沿用原文字形式 | E-1 断言“连续完成 12 天 · 最长 12 天” |
