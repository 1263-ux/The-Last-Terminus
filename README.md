# The Last Terminus｜天空列车的最后一站（v2 Web 3D 重构版）

> 一列穿越不同尺度与空间法则的天空列车；一段由三个世界组成、从初次探索走向云海尽头的短篇奇幻旅程。

本项目已脱离第一轮活动时期的抖音「造世界 AI 编辑器」（历史完整归档于 `archive/zaoshijie-sprint-v1/` 与 Git Tag `archive/zaoshijie-v1-final`），现基于 **Web 3D（Three.js + TypeScript + Vite + React HUD + `three-mesh-bvh` + Web Audio）** 独立重构，完整保留核心世界观与精选 GLB 资产，打造打开即可顺滑游玩的治愈系短篇 3D 旅程作品。

---

## 核心旅程结构

| 章节 | 站点 | 类型 | 核心体验职责 |
|---|---|---|---|
| Hub | 天空列车车厢 | 共享载体 | 复古暖光观景、云海过场、实体旅程地图与纪念物陈列架 |
| 01 | 书桌站《桌面以下》 | 可玩 | 微观尺度反差、观察尺子与支点、斜俯视整理摆放搭桥、过桥点亮铅笔盒小镇 |
| 02 | 失重花园 | 可玩 | 空间方向错位、沿发光根系与倒悬温室屋顶发现路线、花冠观景台回望全景 |
| 03 | 云海尽头（最后一站） | 纯展示 | 暖金暮色、中央钟楼、铁路尽头观景台与最终音画收束演出 |

---

## 快速启动

```bash
npm install
npm run dev       # 本地开发预览
npm run build     # TypeScript 检查 + 生产构建
npm run test      # 运行核心状态机与资产测试
```

---

## 仓库目录

```text
The-Last-Terminus/
├── archive/zaoshijie-sprint-v1/   # 第一轮造世界活动冲刺历史归档（只读）
├── docs/                          # 核心世界观、三世界设计与参考档案
├── public/assets/desk-world/      # 7 个精选复用 GLB 资产（含嵌入 PNG 刻度/纹样）
├── scripts/                       # 通用资产校验脚本（如 audit_glb.py）
├── src/
│   ├── core/                      # 渲染引擎、场景调度、GLB 加载、音频引擎、旅程状态
│   ├── gameplay/                  # 第三人称角色控制器(BVH)、相机控制、交互与摆放模式
│   ├── shaders/                   # 云海、天穹、漂浮微尘着色器
│   ├── ui/                        # React 极简沉浸 HUD、旅程地图与整理模式面板
│   └── worlds/                    # train / desk / garden / terminus 四个空间模块
└── tests/                         # Vitest 自动化测试
```

---

## 设计文档入口

1. [项目核心概念](docs/00-PROJECT-CORE.md)
2. [世界观圣经](docs/01-WORLD-BIBLE.md)
3. [天空列车设定](docs/02-TRAIN-DESIGN.md)
4. [世界 01：书桌站《桌面以下》](docs/worlds/01-DESK-WORLD.md)
5. [世界 02：失重花园](docs/worlds/02-FLOATING-GARDEN.md)
6. [世界 03：云海尽头](docs/worlds/03-LAST-TERMINUS.md)
7. [旅程叙事与体验节奏](docs/04-JOURNEY-STRUCTURE.md)
8. [统一美术与声音方向](docs/05-ART-AND-AUDIO.md)
9. [决策记录与开放问题](docs/07-DECISIONS-AND-OPEN-QUESTIONS.md)
10. [独立游戏落地工作流与组织体系（Studio Playbook）](docs/STUDIO-WORKFLOW.md)
11. [当前里程碑一页纸任务卡](docs/CURRENT-MILESTONE.md)
12. [Hero GLB 资产替换指南](docs/HERO-ASSET-PIPELINE.md)
13. [《桌面以下》源资产与设计参考](docs/reference/below-the-desk/README.md)
