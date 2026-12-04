# QDII Pulse

面向 Android 和手机浏览器的 QDII 基金行情终端。首页按同一估算日期汇总自选基金的涨跌家数和领涨领跌基金，下方可查看美股指数分时、A 股主要指数和全球市场行情。

| 行情 | 板块 | 自选 | 宏观 |
| --- | --- | --- | --- |
| ![指数报价和分时](docs/screenshots/market.png) | ![板块行情网格](docs/screenshots/sectors.png) | ![基金净值与预测](docs/screenshots/funds.png) | ![利率、外汇和期货](docs/screenshots/macro.png) |

## 朵琪主题

连续点五次「宏观」图标可切换主题。四个页面各有两幅插图，手动刷新成功后切换当前页的插图。

![朵琪主题实机展示](docs/dorki/01-自定义修改主题.webp)

## Android 构建与安装

需要 Node.js 20+、JDK、Android SDK Platform 35、Build Tools 35.0.0 和 Android 调试密钥。设定 `ANDROID_HOME` 指向 SDK，默认使用 `~/.android/debug.keystore`。如需指定其他调试密钥，可设置 `QDII_ANDROID_KEYSTORE`。

```sh
npm ci
npm run build
sh android/build.sh
adb install -r android/build/qdii-pulse-debug.apk
```

Android 8.0 及以上可运行。APK 内置界面和估值逻辑，通过 HTTPS 直连行情源，自选和缓存保存在手机 SQLite 中。ADB 用于安装。用自行签名的 APK 升级时，需要使用与已装版本相同的签名密钥。

## 网页和 PWA

```sh
npm ci
npm run build
python3 -m venv .venv
.venv/bin/pip install -r requirements.lock
.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

在本机打开 http://127.0.0.1:8765。手机安装 PWA 时通过可信 HTTPS 访问。可通过 `QDII_DB` 指定 SQLite 路径，首次启动时可用 `QDII_DEFAULT_FUNDS` 覆盖默认自选。网页端自选由同一服务器实例共享，远程开放时请配置访问控制。

## 行情、净值与预测

- A 股大盘包含上证指数、深证成指、创业板指和沪深300，优先读取腾讯行情。网页端其他市场报价通过 yfinance 获取，基金净值与持仓来自天天基金。Android 同时使用腾讯行情、新浪财经、Yahoo Finance、Cboe 和 FRED。报价日期取自上游，价格可能延迟。无法取数时显示空值或标明缓存。
- 基金预测使用最新官方净值、披露的美元重仓股、同一美国交易日的股价和汇率。纳入估值的持仓权重以覆盖比例显示。未披露、不可定价或无法对齐日期的资产无法纳入计算，预测结果会与正式净值有差异。
- 017894 的 ETF 穿透比例来自[基金季报](https://pdf.dfcfw.com/pdf/H2_AN202610271830982336_1.pdf)。报告更新后，在 `catalog.json` 中更新目标基金、报告期与比例。

## 依赖和许可

前端采用 Vue、Vant 和 Vite，网页后端采用 FastAPI、Uvicorn、AkShare、yfinance、Requests 和 SQLite。Android 通过系统 WebView 渲染界面。详细依赖、代码出处和许可见 [第三方声明](THIRD_PARTY_NOTICES.md)。
