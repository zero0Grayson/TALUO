package com.zero.fateloom;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final int REQ_FILE = 1001;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#05070f"));
        webView.setVerticalScrollBarEnabled(true);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new NativeBridge(), "FateloomNative");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                boolean wantAny = false;
                boolean wantImage = false;
                boolean wantNonImage = false;
                ArrayList<String> mimeTypes = new ArrayList<>();
                String[] accepts = params != null ? params.getAcceptTypes() : null;
                if (accepts != null) {
                    for (String raw : accepts) {
                        if (raw == null) continue;
                        String t = raw.split(";")[0].trim().toLowerCase(Locale.ROOT);
                        if (t.isEmpty()) continue;
                        if (t.contains("zip") || t.contains("octet-stream") || t.equals("*/*") || t.equals(".zip")) {
                            wantAny = true;
                        } else if (t.equals(".txt")) {
                            wantNonImage = true;
                            if (!mimeTypes.contains("text/plain")) mimeTypes.add("text/plain");
                        } else if (t.equals(".json")) {
                            wantNonImage = true;
                            if (!mimeTypes.contains("application/json")) mimeTypes.add("application/json");
                        } else if (t.contains("/")) {
                            if (t.startsWith("image/")) wantImage = true;
                            else wantNonImage = true;
                            if (!mimeTypes.contains(t)) mimeTypes.add(t);
                        }
                    }
                }
                if (wantAny || mimeTypes.isEmpty()) {
                    intent.setType("*/*");
                } else if (wantImage && !wantNonImage) {
                    intent.setType("image/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toArray(new String[0]));
                } else if (mimeTypes.size() == 1) {
                    intent.setType(mimeTypes.get(0));
                } else {
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toArray(new String[0]));
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_FILE);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && APP_HOST.equals(uri.getHost())) {
                    return serveAsset(uri, request);
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                if ("https".equals(scheme) && APP_HOST.equals(uri.getHost())) return false;
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                return false;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            // 应用内导出走 FateloomNative.saveFile，这里只兜住其他下载链接
            Toast.makeText(MainActivity.this, "请使用应用内的导出按钮保存文件", Toast.LENGTH_SHORT).show();
        });

        setContentView(webView);
        hideSystemBars();
        webView.loadUrl("https://" + APP_HOST + "/index.html");
    }

    private WebResourceResponse serveAsset(Uri uri, WebResourceRequest request) {
        String path = uri.getPath();
        if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
        if (path.contains("..") || path.contains("\\") || path.indexOf('\0') >= 0) {
            Map<String, String> blockedHeaders = new HashMap<>();
            blockedHeaders.put("Content-Length", "0");
            return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", blockedHeaders, new ByteArrayInputStream(new byte[0]));
        }
        String assetPath = "www" + path;
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        try {
            byte[] all = readAll(getAssets().open(assetPath));
            String mime = guessMime(assetPath);
            String encoding = isTextMime(mime) ? "utf-8" : null;
            headers.put("Cache-Control", assetPath.endsWith(".html") ? "no-cache" : "public, max-age=3600");
            String range = request.getRequestHeaders() != null ? request.getRequestHeaders().get("Range") : null;
            if (range != null && range.startsWith("bytes=")) {
                String spec = range.substring(6).split(",")[0].trim();
                int dash = spec.indexOf('-');
                if (dash >= 0) {
                    int start;
                    int end;
                    String a = spec.substring(0, dash).trim();
                    String b = spec.substring(dash + 1).trim();
                    if (a.isEmpty()) {
                        int len = Integer.parseInt(b);
                        start = Math.max(0, all.length - len);
                        end = all.length - 1;
                    } else {
                        start = Integer.parseInt(a);
                        end = b.isEmpty() ? all.length - 1 : Integer.parseInt(b);
                    }
                    start = Math.max(0, Math.min(start, all.length > 0 ? all.length - 1 : 0));
                    end = Math.max(start, Math.min(end, all.length - 1));
                    byte[] slice = Arrays.copyOfRange(all, start, end + 1);
                    headers.put("Content-Range", "bytes " + start + "-" + end + "/" + all.length);
                    headers.put("Content-Length", String.valueOf(slice.length));
                    return new WebResourceResponse(mime, encoding, 206, "Partial Content", headers, new ByteArrayInputStream(slice));
                }
            }
            headers.put("Content-Length", String.valueOf(all.length));
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, new ByteArrayInputStream(all));
        } catch (IOException e) {
            headers.put("Content-Length", "0");
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("svg");
    }

    private static String guessMime(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".wav")) return "audio/wav";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        String guessed = java.net.URLConnection.guessContentTypeFromName(p);
        return guessed != null ? guessed : "application/octet-stream";
    }

    private class NativeBridge {
        private String validSecretScope(String scope) {
            if ("dev".equals(scope) || "share".equals(scope)) return scope;
            return null;
        }

        private String validSecretName(String name) {
            if (name == null || name.isEmpty() || name.length() > 32) return null;
            for (int i = 0; i < name.length(); i++) {
                char c = name.charAt(i);
                boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
                        || (c >= '0' && c <= '9') || c == '-' || c == '_';
                if (!ok) return null;
            }
            return name;
        }

        @JavascriptInterface
        public String secretGet(String name) {
            return secretGetScoped("dev", name);
        }

        @JavascriptInterface
        public boolean secretPut(String name, String value) {
            return secretPutScoped("dev", name, value);
        }

        @JavascriptInterface
        public boolean secretDelete(String name) {
            return secretDeleteScoped("dev", name);
        }

        @JavascriptInterface
        public String secretGetScoped(String scope, String name) {
            String safeScope = validSecretScope(scope);
            String safeName = validSecretName(name);
            if (safeScope == null || safeName == null) return null;
            String scopedKey = safeScope + "__" + safeName;
            try {
                android.content.SharedPreferences prefs = getSharedPreferences("fateloom_secrets", MODE_PRIVATE);
                String stored = prefs.getString(scopedKey, null);
                if (stored != null) return decryptSecret(stored);
                // 仅 dev 环境一次性兼容旧版未分命名空间的密钥，迁移校验通过后再停用旧键
                if ("dev".equals(safeScope)) {
                    String legacy = prefs.getString(safeName, null);
                    if (legacy != null) {
                        String plain = decryptSecret(legacy);
                        if (plain != null && !plain.isEmpty()) {
                            String reEncrypted = encryptSecret(plain);
                            if (prefs.edit().putString(scopedKey, reEncrypted).commit()) {
                                String check = prefs.getString(scopedKey, null);
                                if (check != null && plain.equals(decryptSecret(check))) {
                                    prefs.edit().remove(safeName).commit();
                                }
                            }
                        }
                        return plain;
                    }
                }
                return "";
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public boolean secretPutScoped(String scope, String name, String value) {
            String safeScope = validSecretScope(scope);
            String safeName = validSecretName(name);
            if (safeScope == null || safeName == null || value == null || value.isEmpty() || value.length() > 4096) {
                return false;
            }
            try {
                String enc = encryptSecret(value);
                return getSharedPreferences("fateloom_secrets", MODE_PRIVATE)
                        .edit()
                        .putString(safeScope + "__" + safeName, enc)
                        .commit();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean secretDeleteScoped(String scope, String name) {
            String safeScope = validSecretScope(scope);
            String safeName = validSecretName(name);
            if (safeScope == null || safeName == null) return false;
            android.content.SharedPreferences.Editor editor = getSharedPreferences("fateloom_secrets", MODE_PRIVATE)
                    .edit()
                    .remove(safeScope + "__" + safeName);
            if ("dev".equals(safeScope)) {
                editor.remove(safeName);
            }
            return editor.commit();
        }

        @JavascriptInterface
        public void saveFile(String name, String mime, String base64Data) {
            try {
                byte[] data = Base64.decode(base64Data, Base64.DEFAULT);
                String cleaned = (name == null ? "download.bin" : name).replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
                final String safe = cleaned.isEmpty() ? "download.bin" : cleaned;
                String type = (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    values.put(MediaStore.Downloads.MIME_TYPE, type);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IOException("无法创建下载文件");
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) throw new IOException("无法写入下载文件");
                        os.write(data);
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(uri, values, null, null);
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safe);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(data);
                    }
                    android.media.MediaScannerConnection.scanFile(MainActivity.this, new String[]{out.getAbsolutePath()}, new String[]{type}, null);
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "已保存到「下载」：" + safe, Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "保存失败：" + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }
    }

    private static final String KEYSTORE_ALIAS = "fateloom_secret_key";

    private javax.crypto.SecretKey secretKey() throws Exception {
        java.security.KeyStore ks = java.security.KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(KEYSTORE_ALIAS)) {
            javax.crypto.KeyGenerator gen = javax.crypto.KeyGenerator.getInstance("AES", "AndroidKeyStore");
            gen.init(new android.security.keystore.KeyGenParameterSpec.Builder(KEYSTORE_ALIAS,
                    android.security.keystore.KeyProperties.PURPOSE_ENCRYPT | android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(android.security.keystore.KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(android.security.keystore.KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build());
            gen.generateKey();
        }
        return (javax.crypto.SecretKey) ks.getKey(KEYSTORE_ALIAS, null);
    }

    private String encryptSecret(String plain) throws Exception {
        javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        c.init(javax.crypto.Cipher.ENCRYPT_MODE, secretKey());
        byte[] enc = c.doFinal(plain.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(enc, Base64.NO_WRAP);
    }

    private String decryptSecret(String stored) throws Exception {
        String[] parts = stored.split(":", 2);
        javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        c.init(javax.crypto.Cipher.DECRYPT_MODE, secretKey(),
                new javax.crypto.spec.GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), java.nio.charset.StandardCharsets.UTF_8);
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        hideSystemBars();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){return window.__fateloomHandleBack ? Boolean(window.__fateloomHandleBack()) : false;})()",
                    value -> {
                        if ("true".equals(value)) return;
                        runOnUiThread(() -> {
                            if (webView != null && webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                moveTaskToBack(true);
                            }
                        });
                    }
            );
            return;
        }
        moveTaskToBack(true);
    }
}
