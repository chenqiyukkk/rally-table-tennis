# RALLY 资源与许可

## 滨江夜场

首页的 `rally-night.webp` 是本次用 ImageGen 生成的原创球馆插画。场内夜景由游戏在本地绘制。`night-match.js` 仅封装本机生成的双打示范录像，内容为游戏内自动控制器的 15 分对打。原始录像以 gzip 压缩后转为 Base64，用于直接打开文件时的按需载入。没有录入玩家账号、聊天或麦克风内容。

## 球员

[Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) 的 m301 模型，Copyright (c) 2020 Microsoft，使用 [MIT 许可](Rocketbox-LICENSE.txt)。本项目采用 [Male Athlete 02 的 GLB 版本](https://models.codelove.in/models/sports-male-02/)，保留原始文件 athlete.glb。游戏仅使用内部骨架和关节比例，火柴人头部、躯干与四肢为程序生成的三维网格。菜单头像 ma.webp、fan.webp 和主画面 ma-shot.webp、fan-shot.webp 由同一套模型渲染，可用本机 Chrome 执行 `node tools/portraits.mjs` 更新。

## 训练片段

### 大左的喊声

《哟西！》沿用本机 Microsoft Ichiro 合成的日语喊声。三声间隔 0.63 秒，逐次提高音调和力度，加入均衡、压缩和球馆短混响，合并为一条 yoshi.mp3。

### PVP 动作语音

十句普通话台词使用本机 Microsoft Kangkang 合成。每句单独调整语速、重音和停顿，剪去静音后加入均衡、压缩及球馆短混响。文件按动作编号命名为 `voice-<id>.mp3`。

### 击拍与落台音效

由项目内 src/contacts.js 实时合成。球壳、球拍和台面分别使用短促的噪声激励、衰减振动和球馆早期反射。轻击、普通击球、重击与落台各两种变化，未使用视频录音。

### 勾手发球

用户提供的本地参考视频勾手发球片段（BV1etVFz3EbT），主片段第 835–900 帧（约 27.8–30.0 秒），抛球开始及顶点分别估计为第 857、866 帧，触球估计为第 878 帧。MediaPipe Pose Landmarker Full 逐帧提取 66 帧全部人体关节，保留肩、髋、肘、手腕、膝、踝和头部三维估计位置。以球台方向校准，镜像左手运动员到右手游戏角色，再按抛球物理重定时。本项目使用关节位置和相对运动，不包含原始视频画面。球拍朝向仍由鼠标和旋转模型决定，触球位置由模拟球约束；头部遮挡通过全身骨骼求解实现。单机位深度、遮挡关节及触球帧为估算。

提取命令为 `python tools/capture_serves.py "本地勾手发球视频.mp4" --practice "本地训练视频.mp4"`，要求 .pose-deps/pose.task、MediaPipe、NumPy 和 OpenCV。结果为 assets/serves.json。另参考用户提供的端线视角 BV1n1XHYTETT 约 27.56 至 28.85 秒的画面，镜像后分阶段调整侧身站位、抛球提肘、绕拍、前倾和随挥。该角度只用于人工校准。按住空格时的低撤、提拍和手指松紧按画面手工调整。触球阶段结合原片手指方向、球位及玩家输入确定拍面。

侧身发球使用原训练视频蓝衣球员第 8158–8187 帧（约 4:32 至 4:33，触球估计为 8168 帧），黑衣球员第 9013–9037 帧（约 5:00 至 5:01，触球估计为 9020 帧）；不跨越视频剪辑点进行插值。训练开球动作作为身体动作基准，抛球高度和击球时刻仍由游戏决定。反手与砍式保持此前的训练参考版本。

### 正反手与训练开球

项目提供的本地视频《龙胖这夸张的摆速训练，不愧是地表最强(完整版)》BV1QfPWesE8v，1920 × 1080，约 30 帧/秒。按画面中球衣区分轨迹。表格时间是选段中用来同步动画的估计击球时刻。

| 轨迹 | 正手 | 反手 | 训练开球 |
| --- | --- | --- | --- |
| 蓝衣 | 04:05.23 | 00:02.03，另有 08:35.60 快拨 | 06:17.47 |
| 黑衣 | 09:30.00 | 00:01.70 | 05:00.77 |

用 MediaPipe Pose Landmarker Full 按区域分离球员，提取关节，平滑后取肩髋转角、肩线侧倾、头部相对肩中心的偏移、俯身、重心、左右腕肘和膝部相对运动。单机位的深度和遮挡关节为估算，低置信度的手腕会降低影响。开球镜头只提供引拍、重心和还原参考，比赛站位和抛球仍受游戏控制。数据保存在 training.json。游戏不需要原视频或提取工具。

复现时将源视频放在项目根目录，安装 Python、NumPy、OpenCV 和 MediaPipe 1.5.0，将 [Pose Landmarker Full 模型](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) 保存为 .pose-deps/pose.task，执行 `python tools/train_poses.py`。临时关节点写入 .pose-deps，使用 `--export` 可以从已有的临时数据重新生成选段。

### 重复击球的对齐

原片蓝衣对应小蓝，黑衣对应小橙。两套火柴人用蓝色和橙色区分，保留原片动作对应关系。单机位只能估计被遮挡的关节、深度和手指方向。

在项目根目录运行 `python tools/capture_cycles.py`，可从上一步生成的 .pose-deps 关节缓存重新生成 cycles.json。蓝衣正手取 6 次，黑衣正手取 4 次，两人反手各 6 次。每次从估计触球前 9 帧到触球后 12 帧，同一球员的同类动作按帧取中位数，再作三帧平滑。脚本中的 TAKES 列出了原片帧号与坐标轴。运行时按置信度融合肩髋转动、手腕、空手、颈部和膝部方向，按游戏实际落点修正拍面位置。构建和运行只使用处理后的数据。

## 动作数据

Prasetia Utama Putra 与 Fumihiro Kano，University of Konstanz，[Successful coordination emerges from aligned self-predictions in a dynamic motor interaction](https://doi.org/10.5281/zenodo.17226446)，Zenodo。原始数据及本项目的衍生轨迹 strokes.json 采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。原作者未参与制作或认可本游戏。

从 Data Raw.zip 的 `2022-11-08_A/2022-11-08_A_T01_complete_final.pkl` 中选取了四个片段。以试次内从零开始的帧编号 3279、20565、2775、11384 为中心，用球拍与球位置的局部最小距离估计触球时刻。前两段归为正手侧，后两段归为反手侧。该分类为本项目根据拍心相对手腕的位置推断。

每段从中心前 32 帧到后 40 帧，隔帧采样。将坐标变换为右、上、后，保存双脚中点相对骨盆运动的反向量变化、髋和肩的水平转角、躯干前倾、拍心相对骨盆的位置、右上臂方向、左腕相对骨盆的位置、持拍轴与拍面法向。向量按毫米或单位向量的千倍记录，角度按毫弧度记录。另在游戏中进行时间缩放、插值、位置修正和逆运动学处理。

重建轨迹时需安装 Python 和 NumPy。将数据集中上述试次的文件路径传给 [提取脚本](../tools/extract_motion.py)。运行游戏和构建项目均无需原始试次。

## 动作展示参考

反手拧拉和上步拧拉参考用户提供的《TOP10 —— 张继科十大反手拧拉》（BV1uz4y197bW）约 00:58 的正面慢镜头和 02:18.5 至 02:19.2 的斜后方回放。架肘、收腕和拍头转向由程序分段控制，按游戏中的触球点和角色骨架调整。原片仅供观察，未嵌入游戏。

本地《屏幕录制 2026-12-22 170617》开头约 0 至 2.5 秒用于参考侧身发球的视线、抛球与触球后回看。用户提供的《【视角重建】乒乓球3D动作分析实机演示》（BV1TnpR6oEDQ）约 64 至 79 秒用于参考动作分段与关节运动的呈现。游戏中的视线、髋部投影和教学示范由程序实现，未嵌入两段视频或其中的模型。

## 渲染

- [Three.js](https://github.com/mrdoob/three.js)，见 [Three.js 许可](../THREE-LICENSE.txt)。
- [meshoptimizer](https://github.com/zeux/meshoptimizer) 的 MeshoptDecoder，Copyright (c) 2016-2024 Arseny Kapoulkine，见 [MIT 许可](Meshoptimizer-LICENSE.txt)。
