# 从高斯记录到核对报告

[项目主页](./README.md) · [交付流程与试点](./PRODUCT.md)

## 数据路径

```text
port + cetacean / PLY / SQD1
               │
          17 个 float32 / 点  ── motion ── camera ── preview / raster
               │                                      │
               ├── 图层或画笔产生逐行选区 ◀────────────┘
               │            ├── plan（内部方案，绑定源）
               │            └── cut（固定框与剔除对照）
               ▼
       writeClip → readClip → verifyClip → paired sweep → report
            │                                          │
            └────────────── verifyPair ◀───────────────┘
```

### 渲染

- [motion.js](./motion.js) 以 12 秒为一周期移动中心。鲸体段的相位沿躯干变化，鳍增加局部俯仰。世界空间协方差保持不变。这是一种可编辑的程序动画，没有从多机位照片训练时空辐射场。
- [raster.js](./raster.js) 用透视投影对世界坐标的一阶雅可比 J，将对称协方差 Σ 投到像平面。给 JΣJᵀ 加对角抗锯齿项，限制超大足迹，使用逆协方差在 3σ 内查表。16,384 个深度桶做近似排序后进行透明合成。大椭球交叠、近裁剪面和亚像素处会有误差。
- [air.js](./air.js) 合成天空和水面。反射额外渲染镜像点集，再叠加波纹与高光。天空、水面、发光后处理不写入 PLY。屏幕总像素数、累计覆盖面积和输入行数都有上限。
- [preview.js](./preview.js) 在交互中使用 WebGL 2 的实例化椭圆与着色器，能力不足时使用 CPU。两条绘制路径可以有视觉差异。巡检始终用标准 CPU 参数，忽略工作台的颜色、点径与辅助视图。
- [cut.js](./cut.js) 画笔按投影中心取样，默认以圆内达到透明度条件的最近点为起点，加相机半径的 4.5% 作深度带。没有合格前景时深度筛选不会排除后层。穿透模式忽略深度带。它无法判断对象归属。

## SQD1 字节布局

所有数字都是小端。文件长度必须恰好为 `16 + 68 × n` 字节。头部为四个 uint32，依次是 ASCII `SQD1`、点数、场景标记（0 夜港环境，1 普通场景）、步长 17。紧随其后的是 n 条 float32 记录。

| 以 float 为单位的行内偏移 | 含义 |
| --- | --- |
| 0–2 | 世界坐标 x y z |
| 3–8 | 协方差 xx yy zz xy xz yz |
| 9–12 | sRGB 0…255 和 alpha 0…1 |
| 13 | 分组号，取值见 [space.js](./space.js) |
| 14–15 | 驱动号及其参数。0 静态，1 鲸体，2 鳍，3 传信灯，4 浮灯，5 星点，6 船 |
| 16 | 发光强度 0…10 |

[tracks.js](./tracks.js) 写出时跳过选中的行，其余行维持顺序。文件不保存原行号、撤销栈、文件名或缩略图。回读会检查长度、数值、协方差容差、驱动与颜色等。核验时按原选区跳过相同行，对所有保留值执行 `Object.is`。两个恰好相同的记录无法凭值区分身份。

[plan.js](./plan.js) 的内部方案用规范化的完整 SQD 字节计算源摘要，再保存选区的零基半开区间、当前机位、参考框机位及镜头簿。导入 PLY 时，摘要对应转换后的内容。方案可能暴露原始行号，不应随成片发出。浏览器需要 Web Crypto 可用的安全上下文才能计算摘要。

### PLY 子集

[ply.js](./ply.js) 支持单一 vertex 元素的 ASCII 1.0 或 binary_little_endian 1.0。每行需要 `x y z` 和 `red green blue`（0…255）或 `f_dc_0…2`。不透明度支持 logit `opacity`，也可读 0…255 的 `alpha`。对数尺度 `scale_0…2` 与 `rot_0…3` 必须成组给出，四元数按 wxyz，输入对数尺度截到 −20…18。无尺度的点按包围盒估算半径。

输出为一个时刻的中心，法线留零，颜色只保留球谐直流项。用 [covariance.js](./covariance.js) 分解协方差再写尺度和旋转。回读校验坐标、协方差和颜色误差。量化、极小透明度、丢弃额外属性和静态采样都会造成损失。请保留原件。

## 24 个样本究竟检查什么

1. 将选区在参考机位、参考时刻投影到 640 × 360，合并投影椭圆的轴对齐边界，外扩 8 像素并裁到屏幕。若不可见则返回空框。归一化矩形之后固定。
2. 用原场景决定六个机位。对每个机位在第 0、3、6、9 秒，以 256 × 144 分别绘制原件与回读后的 SQD。比较两张**未加遮罩**的图，避免把遮罩自身算作差异。
3. 每像素取 RGB 三通道绝对差的最大值，严格大于 12 记作变化。`outside` 是框外变化数，`collateral` 是框内未变数。它们包括视觉后处理的影响。按 `outside` 最大值定位帧，同分取先出现者。
4. [receipt.js](./receipt.js) 检查报告版本、取样顺序、矩形、点数、逐帧计数及汇总关系，再验证 SQD 的 SHA-256 与实际回读数量。**未使用数字签名**。核对者若没有源场景不能重跑差异。能同时替换两份文件的人可以构造新配对。

### 复演与反例

```sh
node cli.js release --cut 3 --out accepted.sqd
node cli.js check --cut 3 --out review.json
node cli.js verify --in accepted.sqd --report review.json
node cli.js release --cut 3,4 --out other.sqd
node cli.js verify --in other.sqd --report review.json
```

最后一条应返回非零退出码。要复演编辑器的选区，使用 `node cli.js check --plan internal-plan.json --out second.json`。素材来自外部时补上相同的 `--in file.ply` 或 `--in file.sqd`。只导出静态画面可用 `node cli.js release --seconds 9 --cut 3 --out instant.ply`。

## 方法脉络与边界

三维高斯投影可参阅 Kerbl 等的 [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)。学习动态形变的研究可参阅 Wu 等的 [4D Gaussian Splatting](https://arxiv.org/abs/2310.08528)。这里自行实现浏览器编辑器、程序化几何、渲染与回读实验，未采用论文代码或权重。没有训练、自动分割、补洞、权属判断或全视角保证。
