# Sunset Watch

状态栏里的晚霞预报：在日落前给你一个 0–99 的分数，值得一看时变色、提前提醒，点开是一块用像素画出来的八位机屏幕。

```
🌇 17:40     ← 状态栏：像素太阳 + 日落时刻，分数 ≥65 变珊瑚色，≥80 金色并呼吸
```

## 它是怎么打分的

不是"晴天就好"，晚霞取决于**日落那一刻**的天空结构：

| 因子 | 理想区间 | 说明 |
| --- | --- | --- |
| 高云 | 20–65% | 卷云是画布，太多就变成灰盖子，所以上限衰减更快 |
| 中云 | 10–55% | 增加层次 |
| 低云 | <10% | 头顶低云压光 |
| 西侧低云 | <10% | 最关键：取日落点以西约 70 km 的低云，光路是否通畅 |
| 能见度 / 湿度 / 降水 | — | 加分项，降水按概率扣分 |

分数落在 `0–99`，`≥80 史诗`、`≥65 值得一看`、`≥45 一般`、其余 `别抱期望`。

云量取**日落整点与前一小时**的加权（0.35 / 0.65），因为光是从一小时前开始变色的。

数据来自 [Open-Meteo](https://open-meteo.com/)（免费、无需 API Key），一次请求同时取本地与西侧两个点。

## 位置

沿用 Omarchy 天气面板的设置文件 `~/.local/state/omarchy/settings/weather.json`：

```bash
omarchy-weather-location                          # 看当前用的是哪
omarchy-weather-location --set 广州 23.1167,113.25  # 精确到坐标（推荐）
```

只写了城市名也能用：插件会调 Open-Meteo 的地理编码解析一次，并把坐标缓存在
`~/.local/state/omarchy/sunset/location.json`，之后不再联网查名字。

## 安装

```bash
omarchy plugin add https://github.com/shaokun/omarchy-sunset-watch.git --enable
omarchy bar put shaokun.sunset --section right
```

想要更准的位置，把天气位置精确到坐标（可选，只写城市名也能用）：

```bash
omarchy-weather-location --set 广州 23.1167,113.25
```

## 卸载

```bash
omarchy bar remove shaokun.sunset 2>/dev/null || omarchy plugin disable shaokun.sunset
omarchy plugin remove shaokun.sunset
```

缓存与状态不会自动删除，介意的话手动清掉：

```bash
rm -rf ~/.local/state/omarchy/sunset
```

## 依赖

- 运行时：`python3`（仅标准库，无 pip 依赖）、Quickshell（Omarchy 自带）
- 网络：`api.open-meteo.com`（天气）、`geocoding-api.open-meteo.com`（城市名解析）、`geo.omarchy.org`（未设置位置时的 IP 定位，可选）
- 字体：Ark Pixel 12px（OFL 许可，随插件内置于 `fonts/`，无需系统安装）
- 无 shell 注入面：桌面通知通过 argv 向量调用，外部数据经 `Model.js` 夹取与截断

## 交互

- **左键**：打开面板（十分钟内取过数就不再重取）
- **中键**：立即重取
- **R**：面板里重取
- 点击别处或 `Esc`：关闭
- 悬停：tooltip 显示分数与最佳时段

面板内容：像素场景、分数、日落倒计时、四个云量条、能见度/湿度/降水、明天的分数。

## 画面是跟着分数走的

同一片云、不同分数，画面并不一样——每档分数有自己的天空色板、太阳颜色和大小：

| 今晚 | 画面 |
| --- | --- |
| 史诗 (≥80) | 紫昏→血红→橙金的火烧云，奶白太阳，反射成两段金色 |
| 值得 (≥65) | 暖但降一档，没有奶白高光 |
| 一般 (≥45) | 发灰的暖调，下半天空蒙一层抖动的雾霾 |
| 别抱期望 (<45) | 冷蓝灰、近乎单色，太阳又小又暗 |
| 天空太干净 | 单独一套：深蓝渐变只在贴地一线转暖，无云无雾 |
| 有雨 | 在冷色板上叠竖条雨丝 |
| 没有数据 | 屏幕黑掉，只剩天际线与「NO SIGNAL」 |

边框、分数、状态栏小太阳、分隔线用的是同一个颜色函数：≥80 金、≥65 珊瑚、≥45 淡紫、其余暗紫。分数不到 65 时状态栏文字不抢眼，但弹窗边框仍然如实告诉你今晚什么水平。

## 设置

在 `omarchy bar set` / 设置的 bar.json 条目里：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `refreshMinutes` | 20 | 临近日落（±6 小时）时的刷新间隔；其余时间自动拉长到 1 小时 |
| `notifyEnabled` | true | 值得看时发桌面通知 |
| `notifyMinutes` | 45 | 提前多少分钟提醒 |
| `notifyScore` | 65 | 达到多少分才提醒 |

提醒每天最多一次；shell 重启后如果仍落在窗口内会再提醒一次（状态只在内存里）。

## 文件

| 文件 | 作用 |
| --- | --- |
| `Panel.qml` | 状态栏药丸 + 弹窗（同一文件两个面） |
| `Model.js` | 解析采集器的 JSON（不可信输入：截断、夹取值、不抛异常）、选日期、格式化 |
| `Scene.js` | 像素渲染：五套按分数取的天空色板与太阳、Bayer 抖动、按云量生成的云、雨丝、天际线与水面 |
| `scripts/sunset-forecast` | 采数据、打分、写缓存；失败时回落到上一次的结果 |
| `fonts/` | Ark Pixel 12px（OFL，见 `fonts/OFL.txt`），只在整数倍字号下用 |

字体是 12 px 点阵，所以 UI 里的字号都是 `12 × n`；找不到字体时退回状态栏字体，布局不变。

## 测试

```bash
python3 -I tests/test_sunset.py    # 评分、窗口、西侧取点、日落时刻
node tests/model-test.js           # 不可信输入解析、日期选择、格式化、过期判断
node tests/scene-test.js           # 像素渲染不炸、画面随数据变化
```

预览某个状态（会写进缓存，下次采集自动覆盖）：

```bash
python3 -I tests/demo-states.py --list
python3 -I tests/demo-states.py legendary    # 史诗 / worth / meh / skip / rain / passed ...
```

## 已知限制

- 只用云量与能见度，没有气溶胶/沙尘；沙尘天会高估。
- 西侧取点是固定 0.7° 经度偏移，高纬度地区距离会变短，对中低纬最准。
- 分数是启发式的，阈值按经验给的；连着记录几晚"实际好不好看"再调 `score_entry` 会更贴合你所在的城市。
