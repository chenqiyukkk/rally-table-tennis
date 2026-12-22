# RALLY · 乒乓球模拟赛

3D 乒乓球模拟游戏，包含人机、好友联机和排行榜。欢迎通过 Issues 提出建议，通过 Pull Request 参与开发。

[在线体验](https://pingpong-198-44-123-189.sslip.io:8443/)

## 开发

- Node.js 24，运行 npm ci 安装依赖。
- npm test 运行游戏逻辑测试。
- npm run build:pvp 构建联机服务。
- 完整客户端构建还需要自行提供 assets/training.json 和 assets/strokes.json（动作数据；未公开）。数据结构可参考 src/capture.js。提供资源后运行 npm run build 或 npm run dev。
- 角色骨架来自 Microsoft Rocketbox，相关许可证见 assets/Rocketbox-LICENSE.txt。Three.js 与 meshoptimizer 许可证随仓库提供。

欢迎贡献独立实现的动作数据或程序动画，使公开客户端摆脱私有动作资源依赖。请勿提交未经许可的训练视频或动作数据。

## 参与协作

Fork 仓库，创建分支，提交修改并发起 Pull Request。建议说明变更、复现方式和验证结果；大型功能可先开 Issue 讨论。
