package com.shiyue.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String APP_BASE_PREFIX =
            "https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/";
    private static final String START_URL = APP_BASE_PREFIX + "mobile.html";
    private static final int FILE_CHOOSER_REQ = 1001;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout splashOverlay;
    private LinearLayout offlineOverlay;
    private TextView offlineDetail;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;
    private boolean pageLoadedOnce = false;
    private boolean hasMainFrameError = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBars();
        buildUi();
        configureWebView();
        registerBackHandler();
        webView.loadUrl(START_URL);
    }

    private void configureSystemBars() {
        Window window = getWindow();
        if (window != null) {
            window.setStatusBarColor(Color.parseColor("#F4F3EE"));
            window.setNavigationBarColor(Color.parseColor("#F4F3EE"));
            View decor = window.getDecorView();
            if (decor != null && Build.VERSION.SDK_INT >= 23) {
                int flags = decor.getSystemUiVisibility() | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
                decor.setSystemUiVisibility(flags);
            }
        }
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private void buildUi() {
        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#F4F3EE"));

        // 严格适配 Android 15 (API 35) 强制 Edge-to-Edge，避免状态栏与手势条遮挡界面
        rootLayout.setOnApplyWindowInsetsListener((v, insets) -> {
            int top;
            int bottom;
            int left;
            int right;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = bars.bottom;
                left = bars.left;
                right = bars.right;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
                left = insets.getSystemWindowInsetLeft();
                right = insets.getSystemWindowInsetRight();
            }
            v.setPadding(left, top, right, bottom);
            return insets;
        });

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F4F3EE"));
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        splashOverlay = buildSplashOverlay();
        rootLayout.addView(splashOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        offlineOverlay = buildOfflineOverlay();
        offlineOverlay.setVisibility(View.GONE);
        rootLayout.addView(offlineOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(rootLayout);
    }

    private LinearLayout buildSplashOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#F4F3EE"));
        box.setPadding(dp(32), dp(32), dp(32), dp(32));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(84), dp(84));
        iconLp.bottomMargin = dp(18);
        box.addView(logo, iconLp);

        TextView title = new TextView(this);
        title.setText("视乐 · ShiYue");
        title.setTextColor(Color.parseColor("#181715"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("正在连接云端交响厅与 16,795 首曲库…");
        sub.setTextColor(Color.parseColor("#7C5C1E"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(8);
        subLp.bottomMargin = dp(20);
        box.addView(sub, subLp);

        ProgressBar pb = new ProgressBar(this);
        LinearLayout.LayoutParams pbLp = new LinearLayout.LayoutParams(dp(30), dp(30));
        box.addView(pb, pbLp);
        return box;
    }

    private LinearLayout buildOfflineOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#F4F3EE"));
        box.setPadding(dp(28), dp(28), dp(28), dp(28));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(72), dp(72));
        iconLp.bottomMargin = dp(14);
        box.addView(logo, iconLp);

        TextView title = new TextView(this);
        title.setText("暂时无法连接视乐云端");
        title.setTextColor(Color.parseColor("#181715"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(title);

        offlineDetail = new TextView(this);
        offlineDetail.setText("请检查手机网络后点击下方按钮重新进入。");
        offlineDetail.setTextColor(Color.parseColor("#635D52"));
        offlineDetail.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        offlineDetail.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        dLp.topMargin = dp(8);
        dLp.bottomMargin = dp(20);
        box.addView(offlineDetail, dLp);

        Button retryBtn = new Button(this);
        retryBtn.setText("↻ 重新连接视乐");
        retryBtn.setTextColor(Color.parseColor("#F8E6BE"));
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        retryBtn.setAllCaps(false);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#181715"));
        bg.setCornerRadius(dp(12));
        retryBtn.setBackground(bg);
        retryBtn.setPadding(dp(26), dp(12), dp(26), dp(12));
        retryBtn.setOnClickListener(v -> {
            hasMainFrameError = false;
            offlineOverlay.setVisibility(View.GONE);
            splashOverlay.setAlpha(1f);
            splashOverlay.setVisibility(View.VISIBLE);
            webView.loadUrl(START_URL);
        });
        box.addView(retryBtn);
        return box;
    }

    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        String ua = s.getUserAgentString();
        if (ua != null && !ua.contains("ShiYueAndroid")) {
            s.setUserAgentString(ua + " ShiYueAndroid/1.0.0");
        }

        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new NativeExportBridge(), "ShiYueAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return false;
                String url = uri.toString();
                if (url.startsWith(APP_BASE_PREFIX)) {
                    return false;
                }
                if (url.startsWith("http://") || url.startsWith("https://")
                        || url.startsWith("mqqapi://") || url.startsWith("mailto:") || url.startsWith("tel:")) {
                    openExternalUri(uri);
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                hasMainFrameError = false;
                super.onPageStarted(view, url, favicon);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!hasMainFrameError) {
                    pageLoadedOnce = true;
                    offlineOverlay.setVisibility(View.GONE);
                    hideSplashSmoothly();
                    injectAndroidExportHook(view);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    hasMainFrameError = true;
                    String desc = (Build.VERSION.SDK_INT >= 23 && error != null && error.getDescription() != null)
                            ? error.getDescription().toString()
                            : "网络连接失败";
                    offlineDetail.setText("请检查手机网络后重试（" + desc + "）");
                    splashOverlay.setVisibility(View.GONE);
                    offlineOverlay.setVisibility(View.VISIBLE);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                }
                filePathCallback = cb;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                            "audio/midi", "audio/x-midi", "audio/mid", "application/octet-stream", "*/*"
                    });
                    startActivityForResult(Intent.createChooser(intent, "选择 MIDI 乐谱文件 (.mid)"), FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception ex) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "无法打开系统文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                if (url != null && url.startsWith("http")) {
                    openExternalUri(Uri.parse(url));
                }
            }
        });
    }

    private void hideSplashSmoothly() {
        if (splashOverlay.getVisibility() != View.VISIBLE) return;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(220)
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    /**
     * 桥接安卓 WebView 对 blob: 下载（黑胶 WAV / 建议表 CSV）与系统文件分享的支持，
     * 无需改动网页源码，直接落盘至系统公开「Download/视乐/」目录并支持一键系统分享。
     */
    private void injectAndroidExportHook(WebView view) {
        String js = "(function(){"
                + "if(window.__SY_ANDROID_BRIDGE__)return;"
                + "window.__SY_ANDROID_BRIDGE__=true;"
                + "function blobToB64(blob){return new Promise(function(res,rej){"
                + "var r=new FileReader();r.onloadend=function(){var s=String(r.result||'');"
                + "var idx=s.indexOf(',');res(idx>=0?s.slice(idx+1):s);};r.onerror=rej;r.readAsDataURL(blob);});}"
                + "document.addEventListener('click',function(ev){"
                + "var a=ev.target&&ev.target.closest?ev.target.closest('a[download]'):null;"
                + "if(!a)return;var href=a.getAttribute('href')||'';"
                + "if(href.indexOf('blob:')!==0)return;"
                + "ev.preventDefault();"
                + "var fname=a.getAttribute('download')||('shiyue_'+Date.now()+'.wav');"
                + "fetch(href).then(function(r){return r.blob();}).then(function(b){"
                + "return blobToB64(b).then(function(b64){window.ShiYueAndroid.saveFile(fname,b.type||'application/octet-stream',b64,false);});"
                + "}).catch(function(){});"
                + "},true);"
                + "var origShare=navigator.share?navigator.share.bind(navigator):null;"
                + "navigator.canShare=function(d){return !!(d&&d.files&&d.files.length);};"
                + "navigator.share=function(d){"
                + "if(d&&d.files&&d.files.length){var f=d.files[0];"
                + "return blobToB64(f).then(function(b64){window.ShiYueAndroid.saveFile(f.name||('shiyue_'+Date.now()+'.wav'),f.type||'audio/wav',b64,true);});}"
                + "if(origShare)return origShare(d);return Promise.resolve();};"
                + "})();";
        view.evaluateJavascript(js, null);
    }

    private void openExternalUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ex) {
            Toast.makeText(this, "未找到可打开该链接的应用", Toast.LENGTH_SHORT).show();
        }
    }

    private void registerBackHandler() {
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::handleBackAction);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackAction();
    }

    private void handleBackAction() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000L) {
            finish();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "再按一次退出视乐", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ) {
            Uri[] result = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                Uri u = data.getData();
                if (u != null) result = new Uri[]{u};
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(result);
                filePathCallback = null;
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class NativeExportBridge {
        @JavascriptInterface
        public void saveFile(final String rawName, final String mimeType, final String base64Data, final boolean shareAfter) {
            new Thread(() -> {
                try {
                    String safeName = (rawName == null || rawName.trim().isEmpty())
                            ? ("视乐导出_" + System.currentTimeMillis() + ".wav")
                            : rawName.replaceAll("[\\\\/:*?\"<>|]", "_");
                    String mime = (mimeType == null || mimeType.trim().isEmpty())
                            ? "application/octet-stream"
                            : mimeType;
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);

                    Uri savedUri = null;
                    if (Build.VERSION.SDK_INT >= 29) {
                        ContentResolver resolver = getContentResolver();
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/视乐");
                        values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                        Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                        savedUri = resolver.insert(collection, values);
                        if (savedUri == null) throw new RuntimeException("MediaStore 写入失败");
                        try (OutputStream os = resolver.openOutputStream(savedUri)) {
                            if (os == null) throw new RuntimeException("无法打开输出流");
                            os.write(bytes);
                            os.flush();
                        }
                        values.clear();
                        values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        resolver.update(savedUri, values, null, null);
                    } else {
                        File dir = new File(
                                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "视乐");
                        if (!dir.exists()) dir.mkdirs();
                        File outFile = new File(dir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                            fos.flush();
                        }
                        savedUri = Uri.fromFile(outFile);
                    }

                    final Uri finalUri = savedUri;
                    final String displayName = safeName;
                    runOnUiThread(() -> {
                        Toast.makeText(MainActivity.this,
                                "已保存到「下载/视乐/" + displayName + "」",
                                Toast.LENGTH_LONG).show();
                        if (shareAfter && finalUri != null) {
                            try {
                                Intent share = new Intent(Intent.ACTION_SEND);
                                share.setType(mime);
                                share.putExtra(Intent.EXTRA_STREAM, finalUri);
                                share.putExtra(Intent.EXTRA_SUBJECT, displayName);
                                share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                startActivity(Intent.createChooser(share, "分享或保存视乐文件"));
                            } catch (Exception ignored) { }
                        }
                    });
                } catch (Exception ex) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this,
                            "保存文件失败：" + ex.getMessage(),
                            Toast.LENGTH_LONG).show());
                }
            }).start();
        }
    }
}
