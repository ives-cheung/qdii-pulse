package com.qdiipulse.app;

import android.app.Activity;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

import javax.net.ssl.HttpsURLConnection;

public final class MainActivity extends Activity {
    private static final String HOST = "qdiipulse.invalid";
    private static final String PAGE = "https://" + HOST + "/";
    private volatile float statusBarInset;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int background = Color.rgb(230, 238, 244);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setStatusBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 28 && getResources().getConfiguration().orientation
                == android.content.res.Configuration.ORIENTATION_PORTRAIT) {
            WindowManager.LayoutParams layout = getWindow().getAttributes();
            layout.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(layout);
        }
        getWindow().setNavigationBarColor(Color.rgb(246, 249, 251));
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        WebView view = new WebView(this);
        view.setOnApplyWindowInsetsListener((v, insets) -> {
            v.post(() -> updateStatusBarInset(view));
            return v.onApplyWindowInsets(insets);
        });
        view.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> updateStatusBarInset(view));
        view.setBackgroundColor(background);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.addJavascriptInterface(new PhoneStore(), "QDIIPulseNative");
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!isLocal(url) || !"GET".equals(request.getMethod())) {
                    return response(403, "Forbidden");
                }
                String path = url.getPath();
                if (path == null || path.contains("..")) return response(404, "Not found");
                if (path.startsWith("/feed/")) return fetch(url);
                if (path.equals("/")) path = "/index.html";
                try {
                    return new WebResourceResponse(mime(path), "UTF-8", getAssets().open("web" + path));
                } catch (IOException error) {
                    return response(404, "Not found");
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocal(request.getUrl()) || !"/".equals(request.getUrl().getPath());
            }
        });
        setContentView(view);
        view.loadUrl(PAGE);
    }

    private void updateStatusBarInset(WebView view) {
        WindowInsets insets = view.getRootWindowInsets();
        if (insets == null) return;
        int top = insets.getSystemWindowInsetTop();
        if (Build.VERSION.SDK_INT >= 30) {
            top = insets.getInsets(WindowInsets.Type.statusBars() | WindowInsets.Type.displayCutout()).top;
        } else if (Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null) {
            top = Math.max(top, insets.getDisplayCutout().getSafeInsetTop());
        }
        int[] location = new int[2];
        view.getLocationInWindow(location);
        float cssPixels = Math.max(0, top - location[1]) / getResources().getDisplayMetrics().density;
        if (cssPixels == statusBarInset) return;
        statusBarInset = cssPixels;
        view.evaluateJavascript("window.dispatchEvent(new Event('pulse-status-inset'))", null);
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private static String mime(String path) {
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".gif")) return "image/gif";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        return "text/html";
    }

    private static WebResourceResponse fetch(Uri uri) {
        String path = uri.getEncodedPath();
        String target;
        String referer = null;
        if (path.startsWith("/feed/quote/")) {
            String symbol = uri.getLastPathSegment();
            if (symbol == null || !symbol.matches("[A-Za-z0-9.^=\\-]{1,18}")) return response(400, "Invalid symbol");
            String interval = "5m".equals(uri.getQueryParameter("interval")) ? "5m" : "1d";
            String query = "/v8/finance/chart/" + Uri.encode(symbol)
                + ("5m".equals(interval) ? "?range=1d&interval=5m" : "?range=1mo&interval=1d");
            WebResourceResponse result = request("https://query1.finance.yahoo.com" + query, null);
            return result.getStatusCode() == 200 ? result : request("https://query2.finance.yahoo.com" + query, null);
        }
        String symbol = uri.getLastPathSegment();
        if (path.startsWith("/feed/qq/") || path.startsWith("/feed/sina/")) {
            if (symbol == null || !symbol.matches("[A-Za-z0-9._]{1,24}")) return response(400, "Invalid symbol");
            if (path.startsWith("/feed/qq/")) {
                return request("https://qt.gtimg.cn/q=" + Uri.encode(symbol), null, "GB18030");
            }
            return request("https://hq.sinajs.cn/list=" + Uri.encode(symbol), "https://finance.sina.com.cn/", "GB18030");
        }
        if (path.startsWith("/feed/sina-history/") || path.startsWith("/feed/sina-minute/")) {
            if (symbol == null || !symbol.matches("[A-Za-z0-9.]{1,18}")) return response(400, "Invalid symbol");
            boolean minute = path.startsWith("/feed/sina-minute/");
            return request("https://stock.finance.sina.com.cn/usstock/api/jsonp.php/var%20data=/US_MinKService."
                + (minute ? "getMinK?type=5&symbol=" : "getDailyK?symbol=") + Uri.encode(symbol), null);
        }
        if (path.equals("/feed/cboe/VIX")) {
            return request("https://cdn.cboe.com/api/global/us_indices/daily_prices/" + symbol + "_History.csv", null);
        }
        if (path.equals("/feed/rates")) {
            return request("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10", null);
        }
        if (path.equals("/feed/fx-history")) {
            return request("https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=whUSDCNY,day,,,30,qfq", null);
        }
        if (path.equals("/feed/catalog")) {
            target = "https://fund.eastmoney.com/js/fundcode_search.js";
        } else {
            String code = uri.getLastPathSegment();
            if (code == null || !code.matches("[0-9]{6}")) return response(400, "Invalid fund code");
            if (path.startsWith("/feed/nav/")) {
                target = "https://api.fund.eastmoney.com/f10/lsjz?fundCode=" + code + "&pageIndex=1&pageSize=1";
                referer = "https://fundf10.eastmoney.com/jjjz_" + code + ".html";
            } else if (path.startsWith("/feed/holdings/")) {
                target = "https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code=" + code
                    + "&topline=10&year=&month=&rt=" + Math.random();
                referer = "https://fundf10.eastmoney.com/ccmx_" + code + ".html";
            } else {
                return response(404, "Not found");
            }
        }
        return request(target, referer);
    }

    private static WebResourceResponse request(String target, String referer) {
        return request(target, referer, "UTF-8");
    }

    private static WebResourceResponse request(String target, String referer, String encoding) {
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(target).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(4500);
            connection.setReadTimeout(6500);
            connection.setRequestProperty("User-Agent", "Mozilla/5.0 AppleWebKit/537.36 Chrome/138.0 Safari/537.36");
            if (referer != null) {
                connection.setRequestProperty("Referer", referer);
                connection.setRequestProperty("X-Requested-With", "XMLHttpRequest");
            }
            if (connection.getResponseCode() != 200) {
                connection.disconnect();
                return response(502, "Upstream unavailable");
            }
            if (!"UTF-8".equals(encoding)) {
                try (InputStream stream = connection.getInputStream()) {
                    java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
                    byte[] buffer = new byte[4096];
                    int count;
                    while ((count = stream.read(buffer)) != -1) bytes.write(buffer, 0, count);
                    byte[] utf8 = new String(bytes.toByteArray(), encoding).getBytes(StandardCharsets.UTF_8);
                    return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(utf8));
                } finally {
                    connection.disconnect();
                }
            }
            final HttpsURLConnection opened = connection;
            InputStream body = new java.io.FilterInputStream(opened.getInputStream()) {
                @Override
                public void close() throws IOException {
                    try { super.close(); } finally { opened.disconnect(); }
                }
            };
            return new WebResourceResponse("text/plain", "UTF-8", body);
        } catch (IOException error) {
            if (connection != null) connection.disconnect();
            return response(502, "Upstream unavailable");
        }
    }

    private static WebResourceResponse response(int code, String text) {
        return new WebResourceResponse("text/plain", "UTF-8", code, text, Collections.emptyMap(),
            new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
    }

    public final class PhoneStore {
        private final SQLiteDatabase db = openOrCreateDatabase("pulse.sqlite", MODE_PRIVATE, null);

        PhoneStore() {
            db.execSQL("CREATE TABLE IF NOT EXISTS values_by_key (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
        }

        @JavascriptInterface
        public float getStatusBarInset() {
            return statusBarInset;
        }

        @JavascriptInterface
        public void setDorkiNavigation(boolean enabled) {
            runOnUiThread(() -> {
                getWindow().setNavigationBarColor(enabled ? Color.rgb(29, 23, 37) : Color.rgb(246, 249, 251));
                View decor = getWindow().getDecorView();
                int flags = decor.getSystemUiVisibility();
                decor.setSystemUiVisibility(enabled ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                    : flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            });
        }

        @JavascriptInterface
        public void setDarkStatusIcons(boolean dark) {
            runOnUiThread(() -> {
                View decor = getWindow().getDecorView();
                int flags = decor.getSystemUiVisibility();
                decor.setSystemUiVisibility(dark ? flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                    : flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            });
        }

        @JavascriptInterface
        public String get(String key) {
            try (Cursor rows = db.query("values_by_key", new String[]{"value"}, "key = ?",
                    new String[]{key}, null, null, null)) {
                return rows.moveToFirst() ? rows.getString(0) : null;
            }
        }

        @JavascriptInterface
        public void report(int quotes, int nav, int holdings, int estimates, int curves) {
            android.util.Log.i("QDIIPulse", "Direct refresh: quotes=" + quotes + " nav=" + nav
                + " holdings=" + holdings + " estimates=" + estimates + " curves=" + curves);
        }

        @JavascriptInterface
        public void put(String key, String value) {
            ContentValues row = new ContentValues();
            row.put("key", key);
            row.put("value", value);
            db.insertWithOnConflict("values_by_key", null, row, SQLiteDatabase.CONFLICT_REPLACE);
        }
    }
}
