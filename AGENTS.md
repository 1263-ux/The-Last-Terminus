# Agent 工作约定（v2 Web 3D 重构版）

你正在负责《天空列车的最后一站》（The Last Terminus）v2 独立 Web 3D 重构。开始任何设计、场景搭建或代码实现前，请遵守以下约定。

## 1. 核心设计基线（必读）

1. `README.md`
2. `docs/00-PROJECT-CORE.md`
3. `docs/01-WORLD-BIBLE.md`
4. `docs/02-TRAIN-DESIGN.md`
5. `docs/worlds/01-DESK-WORLD.md`、`02-FLOATING-GARDEN.md`、`03-LAST-TERMINUS.md`
6. `docs/04-JOURNEY-STRUCTURE.md`
7. `docs/05-ART-AND-AUDIO.md`
8. `docs/07-DECISIONS-AND-OPEN-QUESTIONS.md`
9. `docs/STUDIO-WORKFLOW.md`（正式五阶段门禁与人机协同规范）
10. `docs/CURRENT-MILESTONE.md`（当前一页纸迭代任务卡）

`archive/zaoshijie-sprint-v1/` 仅作第一轮历史留档，不作为 v2 技术约束依据。

## 2. 不可偏离的核心设定

- 作品由天空列车连接三个世界：书桌站《桌面以下》（可玩）、失重花园（可玩）、云海尽头（纯展示终点）。
- 整体情绪基线为**温馨、治愈、唯美**，逐步加入神秘感与感动。
- 《梦境邮局》与天文小镇均不在本项目范围内，不得重新加入。
- 《崩坏：星穹铁道》仅作为“列车串联多世界”的结构参考，严禁复制其角色、名词、剧情、资产、UI 或音乐。
- 三个世界必须拥有迥异的体验职责与视觉色调，不得做成“收集三件物品开门”的换皮模板。
- 列车起源、云隙本体和终点站真相保持开放悬念，不擅自写死。

## 3. v2 技术与工程原则

1. **技术栈统一**：TypeScript + Three.js + Vite + 轻量 React HUD + `three-mesh-bvh` + Web Audio API。
2. **复用精选资产**：`public/assets/desk-world/` 中的 7 个精选 GLB 保持原始文件只读不覆盖；所有核心地标与主角均通过统一资产注册表加载，预留 Hero GLB 无痛替换槽位。
3. **体验与验证优先**：
   - 每个阶段交付必须通过 `npm run build`、自动化测试与真实浏览器渲染检查；
   - 任何交互必须满足“看见 → 理解 → 主动操作 → 清晰反馈 → 可继续/可安全返回”；
   - 严禁软锁、穿透掉落无法恢复或缺少引导导致的卡关。
4. **设定状态清晰**：保留 `[CONFIRMED]` / `[PROPOSED]` / `[OUT-OF-SCOPE]` 标记；重大世界观或范围变更先记录至 `docs/07-DECISIONS-AND-OPEN-QUESTIONS.md`。
