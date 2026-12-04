<div align="center">

# Sunset Watch · 晚霞预报

**Omarchy 状态栏里的八位机晚霞预报。**

按真实云层结构给今晚的晚霞打分，画面跟着分数走，值得看时提前提醒。

`omarchy plugin add https://github.com/shaokun/omarchy-sunset-watch.git --enable`

[English](README.md) · 简体中文

<img src="preview.png" alt="94 分的火烧云之夜和 32 分的干净天空之夜，同一个组件、两种完全不同的画面" width="720" />

</div>

---

## 打分原理

好的晚霞不是晴天——它需要**日落时刻**恰到好处的云层结构：

| 因子 | 理想区间 | 说明 |
| --- | --- | --- |
| 高云 | 20–65% | 画布；太多变成灰盖子，上限外衰减更快 |
| 中云 | 10–55% | 增加层次 |
| 低云 | < 15% | 压光 |
| **西侧**低云 | < 15% | 最关键：取你以西约 70 km 的点，那里是光的来路 |
| 能见度 / 湿度 / 降水 | — | 加分项，降水按概率扣分 |

数值取日落整点与前一小时的加权（0.35 / 0.65——光从一小时前就开始工作）。天气数据来自 [Open-Meteo](https://open-meteo.com/)，免费、无需 API Key，一次请求同时取两个点。

### 多模型共识与不确定度

单一模型的云量经常错得离谱——同一天同一小时，GFS/ECMWF/ICON 可以说全阴，另一个模型说晴。所以打分不用单一来源：一次请求同时取 8 个模型（best_match、ECMWF、GFS、ICON、GEM、JMA、UKMO、Météo-France），云量与降水概率取各模型的中位数，模型间的散布则成为压分项（散布越大扣得越多，最多 20 分）。当 ≥3 个模型且散布 ≥30 时，面板会显示"各模型分歧大，评分仅供参考"。

分数 0–99：**≥80 史诗 · ≥65 值得一看 · ≥45 一般 · 其余别抱期望**。

## 画面跟着分数走

同一个组件、同一座城市——分数不同，画出的夜晚完全不同：

| 今晚 | 弹窗 |
| --- | --- |
| **≥80 史诗** — 紫昏烧进橙金，奶白太阳，金色反光 | <img src="screenshots/legendary.png" width="300" /> |
| **≥65 值得** — 暖但降一档，没有奶白高光 | <img src="screenshots/worth.png" width="300" /> |
| **≥45 一般** — 发灰的暖调加抖动雾霾，太阳苍白变小 | <img src="screenshots/meh.png" width="300" /> |
| **< 45 别抱期望** — 冷蓝灰近乎单色，又小又暗 | <img src="screenshots/low-blocked.png" width="300" /> |
| **天空太干净** — 独立配色：深蓝夜空，只在贴地一线转暖 | <img src="screenshots/clear-sky.png" width="300" /> |
| **有雨** — 冷色板叠加像素雨丝 | <img src="screenshots/rain.png" width="300" /> |
| **西侧挡光** — 暗云盖住太阳，红色感叹行 | <img src="screenshots/west-blocked.png" width="300" /> |
| **没有数据** — 屏幕黑掉，只剩天际线 | <img src="screenshots/no-data.png" width="300" /> |

一个颜色函数驱动整个组件——分数、弹窗边框、左上角闪点、分隔线高亮、状态栏小太阳：**≥80 金 · ≥65 珊瑚 · ≥45 淡紫 · 其余暗紫**。

## 城市天际线（默认关闭）

渲染器支持手绘像素天际线，匹配链为**城市 → 国家 → 程序化**：先按位置的城市名（目前有广州、上海、北京、深圳、香港、东京、纽约、伦敦），再按国家码（中、日、美、英、韩、新——该国大都市通用剪影）。这些剪影是「神似不形似」的印象派点阵，所以该功能默认**关闭**：把 `skyline` 设为 `Auto` 即可开启（`Generic` 为默认的程序化天际线）。

## 安装

```bash
omarchy plugin add https://github.com/shaokun/omarchy-sunset-watch.git --enable
omarchy bar put shaokun.sunset --section right
```

想要更准，把天气位置精确到坐标（只写城市名也能用）：

```bash
omarchy-weather-location --set 广州 23.1167,113.25
```

## 卸载

```bash
omarchy plugin remove shaokun.sunset
```

缓存在插件目录之外，介意的话一并清掉：

```bash
rm -rf ~/.local/state/omarchy/sunset
```

## 交互

- **左键**：打开面板（十分钟内取过数就不再重取）
- **中键**：立即重取
- **R**：面板里重取
- **Esc / 点击别处**：关闭
- **悬停**：tooltip 显示分数与最佳时段

状态栏是像素太阳 + 日落时刻；≥65 变珊瑚色，≥80 金色并慢呼吸。

<img src="screenshots/bar-icons.png" alt="各分数档的状态栏图标" width="480" />


> **注意**：shell 的 QML 引擎会缓存 JS 库，`omarchy plugin update` 之后请执行一次 `omarchy restart shell`，代码改动才会生效。

## 位置

沿用 Omarchy 天气面板的位置文件（`~/.local/state/omarchy/settings/weather.json`）。
只写城市名时，会通过 Open-Meteo 地理编码解析一次，坐标缓存在
`~/.local/state/omarchy/sunset/location.json`。

## 设置

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `refreshMinutes` | 20 | 临近日落（±6 小时）的刷新间隔；其余时间自动拉长到 1 小时 |
| `notifyEnabled` | true | 值得看时发桌面通知 |
| `notifyMinutes` | 45 | 提前多少分钟提醒 |
| `notifyScore` | 65 | 达到多少分才提醒 |
| `skyline` | Generic | 手绘城市/国家天际线（设为 `Auto` 开启） |

每天最多提醒一次，用单个一次性定时器调度——空闲时零轮询。

## 依赖

- 运行时：`python3`（仅标准库，无 pip 依赖）、Quickshell（Omarchy 自带）
- 网络：`api.open-meteo.com`、`geocoding-api.open-meteo.com`，以及未设置位置时的 `geo.omarchy.org`
- 字体：Ark Pixel 12px（OFL 许可，随插件内置于 `fonts/`）
- 桌面通知走 argv 向量调用（无 shell 注入面）；所有外部数据先夹取再截断才上屏

## 测试

```bash
python3 -I tests/test_sunset.py    # 评分、窗口、西侧取点、日落时刻
node tests/model-test.js           # 不可信输入解析、日期选择、格式化
node tests/scene-test.js           # 渲染不炸、亮度必须随分数下降
node tests/render-previews.js /tmp/x && bash tests/render-previews.sh /tmp/x   # 重新生成截图
```

## 已知限制

- 只用云量与能见度，没有气溶胶/沙尘数据，沙尘天会高估
- 西侧取点是固定 0.7° 经度偏移，中低纬度最准
- 阈值是启发式的；连着记几晚"实际好不好看"，再调 `score_entry` 会比你所在城市的任何公式都贴

## 许可

[MIT](LICENSE) · 像素字体：[Ark Pixel](https://github.com/TakWolf/ark-pixel-font)（[OFL](fonts/OFL.txt)）
