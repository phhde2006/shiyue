package com.shiyue.app;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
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

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends Activity {
    private static final String APP_VERSION = "2.1.0";
    private static final String APP_BASE_PREFIX =
            "https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/";
    private static final String START_URL = APP_BASE_PREFIX + "mobile.html";
    private static final String FEEDBACK_URL = APP_BASE_PREFIX + "feedback.html";
    private static final int FILE_CHOOSER_REQ = 1001;

    private static final String ACTION_SHORTCUT_SEARCH = "com.shiyue.app.ACTION_SHORTCUT_SEARCH";
    private static final String ACTION_SHORTCUT_SHUFFLE = "com.shiyue.app.ACTION_SHORTCUT_SHUFFLE";
    private static final String ACTION_SHORTCUT_FEEDBACK = "com.shiyue.app.ACTION_SHORTCUT_FEEDBACK";

    private static final String ACTION_MEDIA_TOGGLE = "com.shiyue.app.MEDIA_TOGGLE";
    private static final String ACTION_MEDIA_NEXT = "com.shiyue.app.MEDIA_NEXT";
    private static final String MEDIA_CHANNEL_ID = "shiyue_media_playback";
    private static final int MEDIA_NOTIFICATION_ID = 202612;
    private static final int MAX_MIDI_IMPORT_BYTES = 16 * 1024 * 1024;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout splashOverlay;
    private LinearLayout offlineOverlay;
    private TextView offlineDetail;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;
    private boolean pageLoadedOnce = false;
    private boolean hasMainFrameError = false;
    private boolean loadedOfflineCache = false;
    private boolean offlineHintShown = false;

    // 音频焦点、蓝牙/线控 MediaSession 与媒体通知栏状态
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private MediaSession mediaSession;
    private NotificationManager notificationManager;
    private Bitmap appIconBitmap;
    private volatile boolean isWebPlaying = false;
    private volatile boolean hasAudioFocus = false;
    private volatile boolean pausedByTransientLoss = false;
    private String currentTrackTitle = "视乐 · ShiYue";
    private String currentTrackSub = "原生表单交响工作台";
    private boolean receiversRegistered = false;

    // 待页面就绪后自动执行的快捷指令或外部导入 .mid 文件
    private String pendingWebCommand = null;
    private Uri pendingMidiUri = null;

    // 分块流式导出会话表（消除大体积黑胶 WAV Base64 OOM）
    private final Map<String, ExportSession> exportSessions = new ConcurrentHashMap<>();

    private static final class ExportSession {
        final String displayName;
        final String mimeType;
        final Uri mediaStoreUri;
        final File legacyFile;
        final OutputStream outputStream;

        ExportSession(String displayName, String mimeType, Uri mediaStoreUri, File legacyFile, OutputStream outputStream) {
            this.displayName = displayName;
            this.mimeType = mimeType;
            this.mediaStoreUri = mediaStoreUri;
            this.legacyFile = legacyFile;
            this.outputStream = outputStream;
        }
    }

    private final AudioManager.OnAudioFocusChangeListener audioFocusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            hasAudioFocus = false;
            pausedByTransientLoss = false;
            sendWebMediaCommand("pause");
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (isWebPlaying) {
                pausedByTransientLoss = true;
                sendWebMediaCommand("pause");
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            hasAudioFocus = true;
            if (pausedByTransientLoss) {
                pausedByTransientLoss = false;
                sendWebMediaCommand("play");
            }
        }
    };

    private final BroadcastReceiver mediaControlReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String act = intent.getAction();
            if (ACTION_MEDIA_TOGGLE.equals(act)) {
                sendWebMediaCommand("toggle");
            } else if (ACTION_MEDIA_NEXT.equals(act)) {
                sendWebMediaCommand("next");
            } else if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(act)) {
                // 拔出耳机 / 蓝牙断开瞬间立即暂停，避免社死外放
                if (isWebPlaying) {
                    pausedByTransientLoss = false;
                    sendWebMediaCommand("pause");
                }
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBars();
        buildUi();
        initMediaSystem();
        configureWebView();
        registerBackHandler();

        String initialUrl = parseLaunchIntent(getIntent(), false);
        loadSmartUrl(initialUrl);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String targetUrl = parseLaunchIntent(intent, true);
        if (targetUrl != null) {
            loadSmartUrl(targetUrl);
        } else if (pageLoadedOnce) {
            flushPendingIntentActions();
        }
    }

    private String parseLaunchIntent(Intent intent, boolean isNewIntent) {
        if (intent == null) return isNewIntent ? null : START_URL;
        String action = intent.getAction();

        if (ACTION_SHORTCUT_SEARCH.equals(action)) {
            pendingWebCommand = "search";
            return isNewIntent ? null : START_URL;
        }
        if (ACTION_SHORTCUT_SHUFFLE.equals(action)) {
            pendingWebCommand = "shuffle";
            return isNewIntent ? null : START_URL;
        }
        if (ACTION_SHORTCUT_FEEDBACK.equals(action)) {
            return FEEDBACK_URL;
        }

        // 接管微信 / QQ / 文件管理器发来的 .mid / .midi 乐谱
        if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null) {
                String scheme = data.getScheme();
                if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                    String s = data.toString();
                    if (s.startsWith(APP_BASE_PREFIX)) {
                        // 统一路由至 mobile.html 同时完整保留 ?track= 等分享参数
                        String query = data.getEncodedQuery();
                        String path = data.getPath() != null ? data.getPath() : "";
                        if (path.endsWith("feedback.html")) {
                            return s;
                        }
                        if (query != null && !query.isEmpty()) {
                            return START_URL + "?" + query;
                        }
                        return START_URL;
                    }
                } else if ("content".equalsIgnoreCase(scheme) || "file".equalsIgnoreCase(scheme)) {
                    pendingMidiUri = data;
                    return isNewIntent ? null : START_URL;
                }
            }
        } else if (Intent.ACTION_SEND.equals(action)) {
            Uri streamUri = getParcelableStreamUri(intent);
            if (streamUri != null) {
                pendingMidiUri = streamUri;
                return isNewIntent ? null : START_URL;
            }
        }
        return isNewIntent ? null : START_URL;
    }

    @SuppressWarnings("deprecation")
    private Uri getParcelableStreamUri(Intent intent) {
        if (Build.VERSION.SDK_INT >= 33) {
            return intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        }
        return intent.getParcelableExtra(Intent.EXTRA_STREAM);
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= 23) {
                Network net = cm.getActiveNetwork();
                if (net == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            } else {
                @SuppressWarnings("deprecation")
                NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception ignored) {
            return true;
        }
    }

    private void loadSmartUrl(String url) {
        if (webView == null || url == null) return;
        boolean online = isNetworkAvailable();
        loadedOfflineCache = !online;
        webView.getSettings().setCacheMode(
                online ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        hasMainFrameError = false;
        webView.loadUrl(url);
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
        sub.setText("154 套真乐器 · 16,795 首云曲库加载中…");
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
        offlineDetail.setText("首次打开需要联网加载页面；连网访问过一次后，断网也能离线畅玩本地曲目与已缓存歌曲。");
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
            offlineOverlay.setVisibility(View.GONE);
            splashOverlay.setAlpha(1f);
            splashOverlay.setVisibility(View.VISIBLE);
            loadSmartUrl(START_URL);
        });
        box.addView(retryBtn);
        return box;
    }

    private void initMediaSystem() {
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        try {
            appIconBitmap = BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher);
        } catch (Exception ignored) { }

        if (Build.VERSION.SDK_INT >= 26 && notificationManager != null) {
            NotificationChannel ch = new NotificationChannel(
                    MEDIA_CHANNEL_ID,
                    "视乐播放控制",
                    NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("在锁屏与下拉通知栏快速暂停或切歌");
            ch.setShowBadge(false);
            ch.setSound(null, null);
            notificationManager.createNotificationChannel(ch);
        }

        try {
            mediaSession = new MediaSession(this, "ShiYueMediaSession");
            mediaSession.setCallback(new MediaSession.Callback() {
                @Override
                public void onPlay() {
                    sendWebMediaCommand("play");
                }

                @Override
                public void onPause() {
                    sendWebMediaCommand("pause");
                }

                @Override
                public void onSkipToNext() {
                    sendWebMediaCommand("next");
                }

                @Override
                public void onStop() {
                    sendWebMediaCommand("pause");
                }
            });
            updateMediaSessionState(false);
        } catch (Exception ignored) { }

        IntentFilter filter = new IntentFilter();
        filter.addAction(ACTION_MEDIA_TOGGLE);
        filter.addAction(ACTION_MEDIA_NEXT);
        filter.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(mediaControlReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(mediaControlReceiver, filter);
        }
        receiversRegistered = true;
    }

    private void requestAudioFocus() {
        if (audioManager == null || hasAudioFocus) return;
        int res;
        if (Build.VERSION.SDK_INT >= 26) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setAcceptsDelayedFocusGain(false)
                    .setOnAudioFocusChangeListener(audioFocusListener)
                    .build();
            res = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            @SuppressWarnings("deprecation")
            int legacyRes = audioManager.requestAudioFocus(
                    audioFocusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            res = legacyRes;
        }
        hasAudioFocus = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
    }

    private void abandonAudioFocus() {
        if (audioManager == null || !hasAudioFocus) return;
        if (Build.VERSION.SDK_INT >= 26 && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
        } else {
            @SuppressWarnings("deprecation")
            int ignored = audioManager.abandonAudioFocus(audioFocusListener);
        }
        hasAudioFocus = false;
    }

    private void updateMediaSessionState(boolean playing) {
        if (mediaSession == null) return;
        try {
            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, currentTrackTitle)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, currentTrackSub);
            if (appIconBitmap != null) {
                meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, appIconBitmap);
            }
            mediaSession.setMetadata(meta.build());

            long actions = PlaybackState.ACTION_PLAY
                    | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_STOP;
            int st = playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
            PlaybackState state = new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(st, PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1.0f : 0.0f)
                    .build();
            mediaSession.setPlaybackState(state);
            mediaSession.setActive(playing);
        } catch (Exception ignored) { }
    }

    private boolean canPostNotification() {
        if (notificationManager == null) return false;
        if (Build.VERSION.SDK_INT >= 33) {
            return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private void updateMediaNotification(boolean playing) {
        if (notificationManager == null) return;
        if (!canPostNotification()) return;
        try {
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT
                    | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentPi = PendingIntent.getActivity(this, 10, openIntent, piFlags);

            Intent toggleIntent = new Intent(ACTION_MEDIA_TOGGLE).setPackage(getPackageName());
            PendingIntent togglePi = PendingIntent.getBroadcast(this, 11, toggleIntent, piFlags);

            Intent nextIntent = new Intent(ACTION_MEDIA_NEXT).setPackage(getPackageName());
            PendingIntent nextPi = PendingIntent.getBroadcast(this, 12, nextIntent, piFlags);

            Notification.Builder b = (Build.VERSION.SDK_INT >= 26)
                    ? new Notification.Builder(this, MEDIA_CHANNEL_ID)
                    : new Notification.Builder(this);

            int toggleIcon = playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
            String toggleLabel = playing ? "暂停" : "播放";
            Notification.Action toggleAct = new Notification.Action.Builder(
                    Icon.createWithResource(this, toggleIcon), toggleLabel, togglePi).build();
            Notification.Action nextAct = new Notification.Action.Builder(
                    Icon.createWithResource(this, android.R.drawable.ic_media_next), "下一首", nextPi).build();

            b.setSmallIcon(R.mipmap.ic_launcher_round)
                    .setContentTitle(currentTrackTitle)
                    .setContentText(currentTrackSub)
                    .setContentIntent(contentPi)
                    .setOngoing(playing)
                    .setOnlyAlertOnce(true)
                    .setShowWhen(false)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .addAction(toggleAct)
                    .addAction(nextAct);

            if (appIconBitmap != null) {
                b.setLargeIcon(appIconBitmap);
            }
            if (mediaSession != null) {
                Notification.MediaStyle style = new Notification.MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1);
                b.setStyle(style);
            }
            notificationManager.notify(MEDIA_NOTIFICATION_ID, b.build());
        } catch (Exception ignored) { }
    }

    private void cancelMediaNotification() {
        if (notificationManager != null) {
            try {
                notificationManager.cancel(MEDIA_NOTIFICATION_ID);
            } catch (Exception ignored) { }
        }
    }

    private void sendWebMediaCommand(String cmd) {
        if (webView == null || cmd == null) return;
        runOnUiThread(() -> {
            if (webView == null) return;
            String safe = cmd.replace("'", "");
            webView.evaluateJavascript(
                    "window.__SY_ANDROID_MEDIA_CMD && window.__SY_ANDROID_MEDIA_CMD('" + safe + "');",
                    null);
        });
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
            s.setUserAgentString(ua + " ShiYueAndroid/" + APP_VERSION);
        }

        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new NativeAppBridge(), "ShiYueAndroid");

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
                    injectAndroidNativeBridge(view);
                    flushPendingIntentActions();
                    if (loadedOfflineCache && !offlineHintShown) {
                        offlineHintShown = true;
                        Toast.makeText(MainActivity.this,
                                "离线模式：可畅玩内置曲目与已缓存歌曲",
                                Toast.LENGTH_SHORT).show();
                    }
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
                    offlineDetail.setText("当前网络不可用且暂无本地缓存，请检查网络后重试（" + desc + "）");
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
     * 注入安卓原生桥接：
     * 1) 客户端内自动隐藏「下载」按钮，并让社区轻提醒关闭状态持久化到 localStorage；
     * 2) 分层返回手势拦截（先关弹窗/抽屉 -> 回交响首页 -> 再提示双击退出）；
     * 3) 分块流式导出（512 KB 切片写 MediaStore，彻底避免 10 分钟黑胶 Base64 OOM）；
     * 4) 实时同步播放态至 MediaSession / AudioFocus / 媒体通知栏，并响应切歌/暂停/快捷指令；
     * 5) 接收微信/QQ/系统「用视乐打开」传来的 .mid 文件并直接导入播放。
     */
    private void injectAndroidNativeBridge(WebView view) {
        String js = "(function(){"
                + "if(window.__SY_ANDROID_BRIDGE_V2__)return;"
                + "window.__SY_ANDROID_BRIDGE_V2__=true;"
                + "window.__SY_IS_ANDROID_APP__=true;"
                + "window.__SY_ANDROID_VERSION__='" + APP_VERSION + "';"
                // 1) 隐藏 App 内多余的下载客户端按钮
                + "try{"
                + "var st=document.createElement('style');"
                + "st.id='sy-android-shell-css';"
                + "st.textContent='[data-open-download],#m-btn-download{display:none!important;}';"
                + "(document.head||document.documentElement).appendChild(st);"
                + "}catch(_){}"
                // 2) 社区轻提醒关闭状态升级持久化到 localStorage，避免每次重启 App 42秒再弹
                + "try{"
                + "if(localStorage.getItem('shiyue_comm_nudge_perm_v1')==='1'){"
                + "sessionStorage.setItem('shiyue_community_nudge_dismissed_v1','1');"
                + "var oldN=document.getElementById('sy-comm-nudge');if(oldN)oldN.classList.remove('show');"
                + "}"
                + "document.addEventListener('click',function(e){"
                + "if(e.target&&e.target.closest&&e.target.closest('#sy-comm-nudge-x,#sy-comm-nudge-go')){"
                + "try{localStorage.setItem('shiyue_comm_nudge_perm_v1','1');}catch(_){}"
                + "}"
                + "},true);"
                + "}catch(_){}"
                // 3) 智能分层返回手势拦截
                + "window.__SY_ANDROID_HANDLE_BACK=function(){"
                + "try{"
                + "if(typeof window.__shiyueHandleBack==='function'&&window.__shiyueHandleBack())return 'HANDLED';"
                + "var modalChecks=["
                + "['#sy-vexp-backdrop.open','#sy-vexp-close'],"
                + "['#sy-dl-backdrop.open','#sy-dl-close'],"
                + "['#sy-comm-backdrop.open','#sy-comm-close'],"
                + "['#m-midi-sheet.open','#m-midi-close'],"
                + "['#m-cloud-sheet.open','#m-cloud-close'],"
                + "['#m-guide-sheet.open','#m-guide-close'],"
                + "['.sheet-backdrop.open','.sheet-close']"
                + "];"
                + "for(var i=0;i<modalChecks.length;i++){"
                + "var m=document.querySelector(modalChecks[i][0]);"
                + "if(m){"
                + "var c=m.querySelector(modalChecks[i][1]);"
                + "if(c)c.click();else m.classList.remove('open');"
                + "return 'HANDLED';"
                + "}"
                + "}"
                + "var orchPanel=document.getElementById('panel-orchestra');"
                + "if(orchPanel&&!orchPanel.classList.contains('active')){"
                + "var orchTab=document.querySelector('#m-tabbar .nav-tab[data-tab=\"orchestra\"]');"
                + "if(orchTab){orchTab.click();return 'HANDLED';}"
                + "}"
                + "}catch(_){}"
                + "return 'EXIT';"
                + "};"
                // 4) 分块流式导出（512 KB/片），防 10 分钟黑胶 OOM
                + "function blobSliceToB64(slice){return new Promise(function(res,rej){"
                + "var r=new FileReader();r.onloadend=function(){var s=String(r.result||'');"
                + "var idx=s.indexOf(',');res(idx>=0?s.slice(idx+1):s);};r.onerror=rej;r.readAsDataURL(slice);});}"
                + "async function saveBlobChunked(blob,fname,mime,shareAfter){"
                + "var sid=window.ShiYueAndroid.beginFileSave(fname,mime||'application/octet-stream');"
                + "if(!sid)throw new Error('init_failed');"
                + "var CHUNK=524288;"
                + "try{"
                + "for(var off=0;off<blob.size;off+=CHUNK){"
                + "var part=blob.slice(off,Math.min(blob.size,off+CHUNK));"
                + "var b64=await blobSliceToB64(part);"
                + "if(!window.ShiYueAndroid.appendFileChunk(sid,b64))throw new Error('chunk_failed');"
                + "}"
                + "window.ShiYueAndroid.finishFileSave(sid,!!shareAfter);"
                + "}catch(err){"
                + "try{window.ShiYueAndroid.abortFileSave(sid);}catch(_){}"
                + "throw err;"
                + "}"
                + "}"
                + "document.addEventListener('click',function(ev){"
                + "var a=ev.target&&ev.target.closest?ev.target.closest('a[download]'):null;"
                + "if(!a)return;var href=a.getAttribute('href')||'';"
                + "if(href.indexOf('blob:')!==0)return;"
                + "ev.preventDefault();"
                + "var fname=a.getAttribute('download')||('shiyue_'+Date.now()+'.wav');"
                + "fetch(href).then(function(r){return r.blob();}).then(function(b){"
                + "return saveBlobChunked(b,fname,b.type||'application/octet-stream',false);"
                + "}).catch(function(){});"
                + "},true);"
                + "var origShare=navigator.share?navigator.share.bind(navigator):null;"
                + "navigator.canShare=function(d){return !!(d&&d.files&&d.files.length);};"
                + "navigator.share=function(d){"
                + "if(d&&d.files&&d.files.length){var f=d.files[0];"
                + "return saveBlobChunked(f,f.name||('shiyue_'+Date.now()+'.wav'),f.type||'audio/wav',true);}"
                + "if(origShare)return origShare(d);return Promise.resolve();};"
                // 5) 媒体播放状态同步 + 响应原生媒体/快捷方式指令
                + "var lastPlayKey='';"
                + "function syncPlayToNative(){"
                + "try{"
                + "var btn=document.getElementById('m-btn-play');"
                + "if(!btn)return;"
                + "var txt=(btn.textContent||'').trim();"
                + "var playing=txt.indexOf('暂停')>=0||btn.classList.contains('playing');"
                + "var tEl=document.getElementById('m-track-title');"
                + "var eEl=document.getElementById('m-ens-chip');"
                + "var title=tEl?(tEl.textContent||'').trim():'视乐 · ShiYue';"
                + "var sub=eEl?(eEl.textContent||'').trim():'原生表单交响';"
                + "var key=(playing?'1':'0')+'|'+title+'|'+sub;"
                + "if(key!==lastPlayKey){"
                + "lastPlayKey=key;"
                + "window.ShiYueAndroid.syncPlaybackState(title,sub,playing);"
                + "}"
                + "}catch(_){}"
                + "}"
                + "setInterval(syncPlayToNative,750);"
                + "setTimeout(syncPlayToNative,200);"
                + "window.__SY_ANDROID_MEDIA_CMD=function(cmd){"
                + "try{"
                + "var btn=document.getElementById('m-btn-play');"
                + "var playing=btn&&((btn.textContent||'').indexOf('暂停')>=0||btn.classList.contains('playing'));"
                + "if(cmd==='pause'){if(btn&&playing)btn.click();}"
                + "else if(cmd==='play'){if(btn&&!playing)btn.click();}"
                + "else if(cmd==='toggle'){if(btn)btn.click();}"
                + "else if(cmd==='next'||cmd==='shuffle'){"
                + "var r=document.getElementById('m-chip-rand')||document.getElementById('m-cloud-rand');"
                + "if(r)r.click();"
                + "}"
                + "else if(cmd==='search'){"
                + "var s=document.getElementById('m-btn-cloud-lib')||document.getElementById('m-chip-cloud');"
                + "if(s)s.click();"
                + "}"
                + "setTimeout(syncPlayToNative,180);"
                + "}catch(_){}"
                + "};"
                // 6) 外部 .mid / .midi 文件直导入口
                + "window.__SY_ANDROID_IMPORT_MIDI=function(fileName,b64){"
                + "try{"
                + "var bin=atob(b64);"
                + "var arr=new Uint8Array(bin.length);"
                + "for(var i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);"
                + "var file=new File([arr],fileName||'external.mid',{type:'audio/midi'});"
                + "var inp=document.getElementById('m-file-input');"
                + "if(!inp)return false;"
                + "var dt=new DataTransfer();dt.items.add(file);"
                + "inp.files=dt.files;"
                + "inp.dispatchEvent(new Event('change',{bubbles:true}));"
                + "return true;"
                + "}catch(e){return false;}"
                + "};"
                + "})();";
        view.evaluateJavascript(js, null);
    }

    private void flushPendingIntentActions() {
        if (pendingWebCommand != null) {
            final String cmd = pendingWebCommand;
            pendingWebCommand = null;
            webView.postDelayed(() -> sendWebMediaCommand(cmd), 450);
        }
        if (pendingMidiUri != null) {
            final Uri uri = pendingMidiUri;
            pendingMidiUri = null;
            importExternalMidiUri(uri);
        }
    }

    private void importExternalMidiUri(Uri uri) {
        new Thread(() -> {
            try {
                String fileName = queryDisplayName(uri);
                if (fileName == null || fileName.trim().isEmpty()) {
                    fileName = "外部导入乐谱.mid";
                }
                byte[] bytes;
                try (InputStream is = getContentResolver().openInputStream(uri)) {
                    if (is == null) throw new RuntimeException("无法读取文件流");
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int n;
                    int total = 0;
                    while ((n = is.read(buf)) > 0) {
                        total += n;
                        if (total > MAX_MIDI_IMPORT_BYTES) {
                            throw new RuntimeException("文件超过 16 MB 限制");
                        }
                        bos.write(buf, 0, n);
                    }
                    bytes = bos.toByteArray();
                }
                final String finalName = fileName.replace("\\", "\\\\").replace("'", "\\'");
                final String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                runOnUiThread(() -> {
                    if (webView == null) return;
                    webView.postDelayed(() -> {
                        if (webView == null) return;
                        webView.evaluateJavascript(
                                "window.__SY_ANDROID_IMPORT_MIDI && window.__SY_ANDROID_IMPORT_MIDI('"
                                        + finalName + "','" + b64 + "');",
                                null);
                    }, 350);
                });
            } catch (Exception ex) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        "无法导入 MIDI 文件：" + ex.getMessage(),
                        Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    private String queryDisplayName(Uri uri) {
        if (uri == null) return null;
        if ("content".equalsIgnoreCase(uri.getScheme())) {
            try (Cursor c = getContentResolver().query(
                    uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    return c.getString(0);
                }
            } catch (Exception ignored) { }
        }
        String last = uri.getLastPathSegment();
        if (last != null) {
            int slash = last.lastIndexOf('/');
            return slash >= 0 ? last.substring(slash + 1) : last;
        }
        return null;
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
        if (offlineOverlay != null && offlineOverlay.getVisibility() == View.VISIBLE) {
            triggerDoubleBackExit();
            return;
        }
        if (webView == null) {
            triggerDoubleBackExit();
            return;
        }
        // 二级网页（如 feedback.html）优先网页回退
        String curUrl = webView.getUrl();
        if (curUrl != null && !curUrl.contains("mobile.html") && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        // 主 SPA 页面优先交由网页分层关闭弹窗/抽屉或返回交响首页
        webView.evaluateJavascript(
                "(function(){return window.__SY_ANDROID_HANDLE_BACK ? window.__SY_ANDROID_HANDLE_BACK() : 'EXIT';})()",
                value -> {
                    if (value != null && value.contains("HANDLED")) {
                        return;
                    }
                    if (webView != null && webView.canGoBack()) {
                        webView.goBack();
                        return;
                    }
                    triggerDoubleBackExit();
                });
    }

    private void triggerDoubleBackExit() {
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
    protected void onPause() {
        // 若当前未播歌，暂停 WebView 定时器节电；若正在播歌，保留后台音频链路供通知栏与耳机控制
        if (webView != null && !isWebPlaying) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        for (String sid : exportSessions.keySet()) {
            abortSessionInternal(sid);
        }
        cancelMediaNotification();
        abandonAudioFocus();
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Exception ignored) { }
            mediaSession = null;
        }
        if (receiversRegistered) {
            try {
                unregisterReceiver(mediaControlReceiver);
            } catch (Exception ignored) { }
            receiversRegistered = false;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void abortSessionInternal(String sessionId) {
        if (sessionId == null) return;
        ExportSession s = exportSessions.remove(sessionId);
        if (s == null) return;
        try {
            s.outputStream.close();
        } catch (Exception ignored) { }
        try {
            if (Build.VERSION.SDK_INT >= 29 && s.mediaStoreUri != null) {
                getContentResolver().delete(s.mediaStoreUri, null, null);
            } else if (s.legacyFile != null && s.legacyFile.exists()) {
                s.legacyFile.delete();
            }
        } catch (Exception ignored) { }
    }

    private final class NativeAppBridge {
        @JavascriptInterface
        public String getAppVersion() {
            return APP_VERSION;
        }

        @JavascriptInterface
        public void syncPlaybackState(final String title, final String subtitle, final boolean playing) {
            runOnUiThread(() -> {
                if (title != null && !title.trim().isEmpty()) {
                    currentTrackTitle = title.trim();
                }
                if (subtitle != null && !subtitle.trim().isEmpty()) {
                    currentTrackSub = subtitle.trim();
                }
                boolean wasPlaying = isWebPlaying;
                isWebPlaying = playing;
                if (playing) {
                    pausedByTransientLoss = false;
                    requestAudioFocus();
                    updateMediaSessionState(true);
                    updateMediaNotification(true);
                } else {
                    updateMediaSessionState(false);
                    if (wasPlaying) {
                        updateMediaNotification(false);
                    }
                    if (!pausedByTransientLoss) {
                        abandonAudioFocus();
                    }
                }
            });
        }

        @JavascriptInterface
        public String beginFileSave(final String rawName, final String mimeType) {
            try {
                String safeName = (rawName == null || rawName.trim().isEmpty())
                        ? ("视乐导出_" + System.currentTimeMillis() + ".wav")
                        : rawName.replaceAll("[\\\\/:*?\"<>|]", "_");
                String mime = (mimeType == null || mimeType.trim().isEmpty())
                        ? "application/octet-stream"
                        : mimeType;
                String sid = UUID.randomUUID().toString();

                if (Build.VERSION.SDK_INT >= 29) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/视乐");
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri savedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (savedUri == null) return "";
                    OutputStream os = resolver.openOutputStream(savedUri);
                    if (os == null) {
                        resolver.delete(savedUri, null, null);
                        return "";
                    }
                    exportSessions.put(sid, new ExportSession(safeName, mime, savedUri, null, os));
                } else {
                    File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "视乐");
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    OutputStream os = new FileOutputStream(outFile);
                    exportSessions.put(sid, new ExportSession(safeName, mime, Uri.fromFile(outFile), outFile, os));
                }
                return sid;
            } catch (Exception ex) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        "创建导出文件失败：" + ex.getMessage(),
                        Toast.LENGTH_LONG).show());
                return "";
            }
        }

        @JavascriptInterface
        public boolean appendFileChunk(final String sessionId, final String base64Chunk) {
            ExportSession s = (sessionId != null) ? exportSessions.get(sessionId) : null;
            if (s == null || base64Chunk == null) return false;
            try {
                byte[] bytes = Base64.decode(base64Chunk, Base64.DEFAULT);
                s.outputStream.write(bytes);
                return true;
            } catch (Exception ex) {
                abortSessionInternal(sessionId);
                return false;
            }
        }

        @JavascriptInterface
        public void finishFileSave(final String sessionId, final boolean shareAfter) {
            ExportSession s = (sessionId != null) ? exportSessions.remove(sessionId) : null;
            if (s == null) return;
            new Thread(() -> {
                try {
                    s.outputStream.flush();
                    s.outputStream.close();
                    if (Build.VERSION.SDK_INT >= 29 && s.mediaStoreUri != null) {
                        ContentValues done = new ContentValues();
                        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        getContentResolver().update(s.mediaStoreUri, done, null, null);
                    }
                    runOnUiThread(() -> {
                        Toast.makeText(MainActivity.this,
                                "已保存到「下载/视乐/" + s.displayName + "」",
                                Toast.LENGTH_LONG).show();
                        if (shareAfter && s.mediaStoreUri != null) {
                            try {
                                Intent share = new Intent(Intent.ACTION_SEND);
                                share.setType(s.mimeType);
                                share.putExtra(Intent.EXTRA_STREAM, s.mediaStoreUri);
                                share.putExtra(Intent.EXTRA_SUBJECT, s.displayName);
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

        @JavascriptInterface
        public void abortFileSave(final String sessionId) {
            abortSessionInternal(sessionId);
        }

        // 向后兼容旧版一次性保存接口
        @JavascriptInterface
        public void saveFile(final String rawName, final String mimeType, final String base64Data, final boolean shareAfter) {
            new Thread(() -> {
                String sid = beginFileSave(rawName, mimeType);
                if (sid == null || sid.isEmpty()) return;
                if (appendFileChunk(sid, base64Data)) {
                    finishFileSave(sid, shareAfter);
                } else {
                    abortFileSave(sid);
                }
            }).start();
        }
    }
}
