# 当前里程碑一页纸任务卡（One-Page Milestone Card）

> 所属阶段：**M1 美术管线重塑与底座升级（待 Tripo Studio 模型入库）**  
> 更新日期：2026-12-04

---

## 1. 当前状态
- **M0（水平切片）**：✅ 已合并至 `main` 并部署于 `https://1263-ux.github.io/The-Last-Terminus/`。
- **M1 美术底座（本次已完成，待确认发布）**：
  - ✅ 全套 **16 件 Hero 资产纯白底设定图**（P0 核心 12 件 + P1 加分 4 件，打包于 `docs/concept-art/3d-inputs/Tripo-Studio-16-Assets-Input-Pack.zip`）；
  - ✅ **4 张定制 360° 全景云海/书房穹顶**（`public/assets/skyboxes/`）+ **复古羊皮纸《三世界旅程地图》壁画**（`public/assets/textures/train-journey-map.jpg`）已全部装入四个世界；
  - ✅ **16 个 Hero GLB 替换槽位**、`MeshoptDecoder` 原生解压、按站点后台懒加载、`PlayerAvatar` Auto-Rig 骨骼动画接入、开场活体运镜与 **`P` 键绘本留影模式（支持 2.35:1 电影画幅）** 已全部就绪；
  - ✅ 自动化精修与极致压缩流水线（`assets-src/blender/process_hero_glb.py` + `scripts/ingest_hero_glb.sh` + `gltf-transform 4.5.1`）已实测通过；`npm test`（6/6）与 `npm run build` 全绿。

## 2. 下一轮（M1-Sprint 2：Tripo Hero GLB 入库冲刺）聚焦任务
1. **Tripo Studio 批量出模**：按 `P0-core`（12 件）优先生成含 PBR 贴图的 `.glb`（`#01` 主角勾选 Auto-Rig 动作包，`#03` 机车头用 3 视图）。
2. **Blender 自动化精修 + Meshopt/WebP 压缩入库**：用 `scripts/ingest_hero_glb.sh` 将原始高模压至 1.2–2.5 MB 并统一落地比例与 4 视角 Cycles 验收。
3. **四空间实装与差异化交互精修**：将 12 件 P0 + 7 件已有 Desk GLB 实装进列车、书桌站、失重花园与云海尽头，完成全流程浏览器视觉验收。

## 3. 本轮明确不做（防范围膨胀）
- 不再用 `bpy` 脚本从零手拼复杂 Hero 雕塑资产；
- 暂不引入背包系统、复杂 NPC 对话树或第四个世界；
- 未经总设计师视觉验收的模型不直接推送主线。

## 4. 验收记录
- **底座测试与生产构建**：`PASS`（Vitest 6/6，`tsc --noEmit && vite build` 通过）
- **Tripo Hero 模型入库验收**：`WAITING`（待 Tripo Studio 账号就绪后启动）
