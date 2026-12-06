# 实现报告：每日挑战两个页面跨零点时连续天数被算少（DLV-20261204-B83FAF4925B8 V1）

## 进度

- 已完成（全部验收标准）：
  - 单元测试 U-1–U-11（`tests/unit/dailyRecord.test.ts` 新增 `describe('streak by actual completed days (DLV-20261204)')`）与 R-1 的既有期望修改；在旧代码上 16 条失败。
  - 集成测试 IT-1（`tests/integration/dailyStreak.test.ts`）；在旧代码上失败。
  - 端到端 E-1–E-3（`e2e/daily-streak.spec.ts`）；E-1 在旧代码上失败。
  - 修复 `src/storage/dailyRecord.ts`（计划第 3、4 节）。
  - README 两处说明；LF-001 截图。
- 正在做：无。
- 剩余：无。平台准备测试环境时执行全量端到端（`functionalTests`）与冒烟集。
- 关键决定：
  - H-2 成立：同一文档挂两个 `mountGame` 实例互不干扰，未用后备。
  - H-1：`browser.newContext()` 新建的上下文沿用项目的设备、时区与 `baseURL`（手机项目触摸正常）；两个页面同在一个上下文，时钟按页面显式设定，用例对共用与否都成立。
  - 集成测试页面甲随机种子取 7（strong 策略在零点后完成 12-03 那一局，用例断言“今日挑战完成”）。
- 下一步：无（等待测试环境）。

## 复现证据（FR-012：修复前失败、修复后通过）

| 测试 | 旧代码（`git show HEAD~1:src/storage/dailyRecord.ts`） | 修复后 |
| --- | --- | --- |
| 单元 `tests/unit/dailyRecord.test.ts` | `Tests 16 failed / 25 passed (41)`；U-1：`expected { current: 1, longest: 11 } to deeply equal { current: 12, longest: 12 }`（报告的“变回 1”） | 41 条全部通过 |
| 集成 IT-1 | `expected '连续完成 1 天 · 最长 11 天' to be '连续完成 12 天 · 最长 12 天'`（页面甲补完 12-03 后的提示） | 通过 |
| 端到端 E-1（desktop） | `Expected substring: "连续完成 12 天 · 最长 12 天"`，`Received: "…12月3日 每日挑战…连续完成 1 天 · 最长 11 天…"` | desktop、mobile 均通过 |

## 根因与修改

- 根因：`complete(date)` 只看 `streak.last` 是否为 `date` 的前一天。页面乙先完成 D 日后 `streak` 变为 `{ last: D, current: 1 }`，“截至 D-2 连续 N 天”被覆盖；页面甲补完 D-1 时 `last`（D）不是 D-2，于是记为 1 并把 `last` 退回 D-1，D+1 也从 1 算。
- 修改（只改 `src/storage/dailyRecord.ts`）：每个已完成日期记 `run`（截至该日连续完成的天数）；完成某天时 `run = 前一天的 run + 1`，再把紧接其后已完成的日期依次向后接上（只增不减）；`streak.last` 取最近完成日，`current` 为其 `run`，`longest` 取较大者。旧记录在读取与合并时只在内存中补 `run`（不写回），显示值与更新前相同。`day()` 仍只返回 `best`、`done`；存储格式仍为 `v: 1`。

## 运行的检查（本会话）

| 命令 | 结果 | 用时 |
| --- | --- | --- |
| `npm run typecheck` | 通过 | 约 3 秒 |
| `npm run build` | 通过 | <1 秒 |
| `npm run test:unit` | 9 个文件 129 条通过 | 约 2 秒 |
| `npm run test:integration` | 7 个文件 63 条通过（含新增 IT-1） | 约 4 秒 |
| `npx playwright test e2e/daily-streak.spec.ts`（本地预览） | desktop、mobile 共 6 条通过 | 1.6 分钟 |

未运行：既有端到端用例（含 `e2e/daily-record.spec.ts` 的 AC-7/AC-14 回归）与冒烟集，按约定由平台准备测试环境时执行。未在测试环境验证。

## 观感检查

- LF-001：`reports/screenshots/LF-001.png`（桌面 1366×900，按报告顺序操作后页面甲的结束提示与状态卡）。另按手机宽 390 查看过同一画面（未存图，每个检查点一张）：状态卡与结束提示的位置、文字形式与修复前相同，只是数值为“连续完成 12 天 · 最长 12 天”。界面代码未改动，无需修改轮次。

## 偏离计划

- IT-1 的时间由 23:30→00:10 改为 23:58→00:02（只为少推进假定时器），已在同一提交中更新 `plan.md` 第 6.2 节。非实质偏离。
- 本地运行端到端时发现 Vite 8 在预览进程被结束后会留下 `node_modules/.vite/lock/*.json`，下一次本地运行会报 “Found another Vite preview process”；删除该文件即可。只影响本地重复运行，对着测试环境（`E2E_BASE_URL`）不启动预览，不受影响；未改配置。

## 实现中自定的事项

1. 已有单元用例 `records a completion on an earlier device date as is (A-7)` 的期望由 `current: 1` 改为 `current: 3`（计划 R-1，随计划批准）：按已接受规格 FR-003/AC-4，补完早于最近完成日且不相连的一天时连续天数保持不变；该日期仍记为完成。
2. 每个已完成日期在本机记录上新增可选字段 `run`；存储格式版本不变（`v: 1`），旧版本页面会忽略该字段。`run` 不是正整数时整份记录按无效处理（与现有校验规则一致）；`done` 为 `false` 时出现的 `run` 忽略。
3. `streak.last` 的含义改为“最近完成日”（已完成日期中最晚的一天），字段名与格式不变。
4. 最长连续完成天数只随“截至最近完成日”的连续天数更新（FR-006）：补完较早日期形成的、与最近完成日不相连的较长一段不计入最长，直到它与最近完成日连成一段。
5. 更新前已有、早于最近完成日的已完成日期，`run` 按本机保留的近 7 天记录推算（计划 R-4）；补完的日期早于最近写入日 7 天以上时从 1 起算（计划 R-5）。两者都不会使已显示的连续天数变小。
6. 不监听 `storage` 事件实时同步其他页面（意图 Q2 选 A）。

## 冒烟用例更新

无既有冒烟用例因本次改动而不成立（SMK-003 不涉及连续天数计算）。建议（计划第 8 节）新增本交付冒烟用例：`npm ci --no-audit --no-fund && PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-/ms-playwright}" E2E_BASE_URL="$AIDH_SERVICE_WEB_URL" npx playwright test e2e/daily-streak.spec.ts -g "AC-1"`，用于防止本问题复发。
