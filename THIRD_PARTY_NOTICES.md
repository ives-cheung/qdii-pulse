# 第三方依赖与许可

| 组件 | 用途 | 许可与出处 |
| --- | --- | --- |
| Vue 3 | 界面及状态 | [MIT](https://github.com/vuejs/core/blob/main/LICENSE) |
| Vant 4、@vant/use | 移动端控件 | [MIT](https://github.com/youzan/vant/blob/main/LICENSE) |
| Vite、@vitejs/plugin-vue | 构建 | [Vite MIT](https://github.com/vitejs/vite/blob/main/LICENSE.md)、[插件 MIT](https://github.com/vitejs/vite-plugin-vue/blob/main/LICENSE) |
| FastAPI | 网页端接口 | [MIT](https://github.com/fastapi/fastapi/blob/master/LICENSE) |
| Uvicorn | ASGI 服务 | [BSD-3-Clause](https://github.com/Kludex/uvicorn/blob/main/LICENSE.md) |
| AkShare | 基金目录和持仓 | [MIT](https://github.com/akfamily/akshare/blob/main/LICENSE) |
| yfinance | Yahoo Finance 行情适配 | [Apache-2.0](https://github.com/ranaroussi/yfinance/blob/main/LICENSE.txt) |
| Requests | Python HTTPS 请求 | [Apache-2.0](https://github.com/psf/requests/blob/main/LICENSE) |
| SQLite | 网页端与移动端本地存储 | [公有领域](https://sqlite.org/copyright.html) |
| Android 系统 WebView | 移动端界面渲染 | 由设备操作系统提供 |

构建后的网页和 APK 内附 [前端运行时许可证全文](public/third-party-notices.txt)。[npm 依赖清单](third-party/npm-licenses.tsv) 和 [Python 依赖清单](third-party/python-licenses.tsv) 包含直接及传递依赖。Python 依赖按锁文件安装，各自许可证和版权声明随上游发行包提供。

## 改编代码

`market.py` 的天天基金历史净值适配参考并改编自 [QDII Tracker](https://github.com/zhouminghan/qdii-tracker)，保留 [MIT 许可及版权声明](third-party/qdii-tracker-LICENSE)。

## 行情与素材

第三方代码许可适用于代码。行情、基金披露和指数数据的使用与再分发受各自数据提供方条款约束。请在公开部署、商业使用或再分发数据前核查对应条款。见 [Yahoo API 条款](https://policies.yahoo.com/us/en/yahoo/terms/product-atos/apiforydn/index.htm)、[FRED 条款](https://fred.stlouisfed.org/legal/)、[Cboe 使用条款](https://www.cboe.com/about/legal/terms-conditions/)。

项目使用通用应用图标和示例自选。第三方许可声明随对应组件保留。本项目尚未另行授予自有代码和素材的开源许可。
