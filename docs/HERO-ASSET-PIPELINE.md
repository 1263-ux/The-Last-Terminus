# Hero GLB 资产替换与美术精修指南（v2）

本指南说明如何在不修改任何玩法或碰撞代码的前提下，将新的 Tripo / Blender 精修 GLB 模型接入《天空列车的最后一站》v2。

## 1. 已接入的精选 GLB（只读基线）

位于 `public/assets/desk-world/` 的 7 个《桌面以下》精选模型均受自动化测试保护（`tests/assets.test.ts` 校验 glTF 2.0 头部与 SHA-256）：

| 文件 | 角色 | 状态 |
|---|---|---|
| `ruler-bridge-full-v01.glb` | 书桌站核心木尺桥（含 PNG 刻度贴图与真实 BVH 桥面碰撞） | 已实机集成 |
| `shopfront-v02.glb` | 铅笔盒小镇近景小店（含动态 `MAT_window_glow` 点亮反馈） | 已实机集成 |
| `town-row-v02.glb` | 铅笔盒小镇街区天际线（含动态 `MAT_window_glow` 点亮反馈） | 已实机集成 |
| `desk-lamp-v01.glb` | 书桌暖金台灯主光源地标 | 已实机集成 |
| `cup-harbor-v03.glb` | 远景陶瓷杯岸港口地标 | 已实机集成 |
| `ground-paper-v01.glb` | 书谷谷底暖纸面底板 | 已实机集成 |
| `case3-assembly-reference-v02.glb` | 构图组合参考 | 已归档校验 |

## 2. 预留的 Hero GLB 替换槽位

在 `src/core/AssetCatalog.ts` 中的 `HERO_GLB_SLOTS` 已为以下核心地标与角色预留标准槽位：

- `playerAvatar`：独立小旅人主角（建议朝向 `+Z`，身高约 `1.2m`，底面居中在 `Y=0`）
- `trainExterior`：停靠在云海尽头的天空列车外部车体
- `gardenGreenhouse`：失重花园中央倒悬玻璃温室
- `gardenGiantFlower`：花冠观景台巨型花朵
- `terminusClocktower`：云海尽头中央钟楼

## 3. 新模型导出规范（Blender / Tripo）

1. **格式**：标准 glTF Binary (`.glb`, glTF 2.0)，Y-up，单位米（`1 unit = 1m`）。
2. **命名**：如需触发动态灯光回应（例如小镇暖窗），将发光窗户材质命名包含 `window`（如 `MAT_window_glow`），引擎会自动接管其自发光渐变。
3. **体积建议**：单个 Hero GLB 建议控制在 `<= 5 MB`，三角面数 `<= 40,000`，贴图分辨率 `<= 2048px`。
4. **验证**：导出后运行 `python3 scripts/audit_glb.py <your-model.glb>` 检查包围盒、面数与材质，再执行 `npm run build` 即可验证。
