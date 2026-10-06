package com.pumpledger.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.view.Gravity;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.net.URI;

public class MainActivity extends Activity {
  private WebView web;
  private TextView status;
  private String server;
  private ValueCallback<Uri[]> chooser;
  private Uri cameraUri;
  private static final int PICK = 11, CAMERA = 12;

  private int dp(int value) {
    return Math.round(value * getResources().getDisplayMetrics().density);
  }

  private void styleToolbarButton(Button button) {
    button.setAllCaps(false);
    button.setTextSize(12);
    button.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
    button.setTextColor(Color.rgb(18, 75, 141));
    button.setMinWidth(0);
    button.setMinimumWidth(0);
    button.setMinHeight(dp(44));
    button.setMinimumHeight(dp(44));
    button.setPadding(dp(14), 0, dp(14), 0);
    GradientDrawable surface = new GradientDrawable();
    surface.setColor(Color.rgb(237, 243, 252));
    surface.setCornerRadius(dp(12));
    surface.setStroke(dp(1), Color.rgb(214, 226, 244));
    button.setBackground(new RippleDrawable(ColorStateList.valueOf(Color.rgb(255, 214, 182)), surface, null));
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-2, dp(44));
    params.setMarginStart(dp(8));
    button.setLayoutParams(params);
  }

  private static boolean sameOrigin(String first, String second) {
    try {
      URI a = URI.create(first), b = URI.create(second);
      int ap = a.getPort() == -1 ? ("https".equals(a.getScheme()) ? 443 : 80) : a.getPort();
      int bp = b.getPort() == -1 ? ("https".equals(b.getScheme()) ? 443 : 80) : b.getPort();
      return a.getScheme().equals(b.getScheme())
          && a.getHost().equalsIgnoreCase(b.getHost())
          && ap == bp;
    } catch (Exception e) {
      return false;
    }
  }

  @Override
  public void onCreate(Bundle bundle) {
    super.onCreate(bundle);
    server =
        getPreferences(MODE_PRIVATE)
            .getString("server", BuildConfig.DEBUG ? "http://10.0.2.2:3002" : BuildConfig.PUMP_SERVER_URL);
    // Test-only loopback override avoids pointing QA at a customer's database.
    if (BuildConfig.DEBUG) {
      String testServer = getIntent().getStringExtra("local_test_server");
      if (testServer != null) {
        try {
          URI uri = URI.create(testServer);
          if ("http".equals(uri.getScheme())
              && ("10.0.2.2".equals(uri.getHost()) || "127.0.0.1".equals(uri.getHost()))
              && uri.getPort() > 0
              && uri.getPort() <= 65535
              && uri.getUserInfo() == null
              && (uri.getPath() == null || uri.getPath().isEmpty())
              && uri.getQuery() == null
              && uri.getFragment() == null) server = testServer;
        } catch (Exception ignored) {
        }
      }
    }
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setBackgroundColor(Color.rgb(245, 247, 251));
    root.setOnApplyWindowInsetsListener(
        (v, insets) -> {
          if (android.os.Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets bars =
                insets.getInsets(
                    android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
          } else
            v.setPadding(
                insets.getSystemWindowInsetLeft(),
                insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),
                insets.getSystemWindowInsetBottom());
          return insets;
        });
    LinearLayout bar = new LinearLayout(this);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.setPadding(dp(18), dp(4), dp(12), dp(4));
    bar.setBackgroundColor(Color.rgb(245, 247, 251));
    status = new TextView(this);
    status.setText(R.string.app_name);
    status.setTextSize(14);
    status.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
    status.setMaxLines(2);
    status.setPadding(0, dp(8), dp(8), dp(8));
    status.setTextColor(Color.rgb(18, 75, 141));
    bar.addView(status, new LinearLayout.LayoutParams(0, -2, 1));
    Button reload = new Button(this);
    reload.setText(R.string.retry);
    styleToolbarButton(reload);
    reload.setOnClickListener(
        v -> {
          if (server.isEmpty()) chooseServer();
          else web.loadUrl(server + "/login");
        });
    bar.addView(reload);
    Button connect = new Button(this);
    connect.setText(R.string.server);
    styleToolbarButton(connect);
    connect.setOnClickListener(v -> chooseServer());
    bar.addView(connect);
    root.addView(bar);
    web = new WebView(this);
    root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
    setContentView(root);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(true);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setUserAgentString(settings.getUserAgentString() + " PumpLedgerAndroid/0.3");
    CookieManager.getInstance().setAcceptCookie(true);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    web.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (sameOrigin(server, url)) return false;
            if ("https".equals(request.getUrl().getScheme())) {
              try {
                startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
              } catch (Exception e) {
                Toast.makeText(MainActivity.this, "No browser available", Toast.LENGTH_SHORT)
                    .show();
              }
            }
            return true;
          }

          @Override
          public void onPageFinished(WebView view, String url) {
            status.setText(R.string.app_name);
            CookieManager.getInstance().flush();
          }

          @Override
          public void onReceivedError(
              WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
              status.setText(R.string.server_unavailable);
              Toast.makeText(
                      MainActivity.this,
                      "Connection unavailable. Reconnect to continue. Saved device captures remain available.",
                      Toast.LENGTH_LONG)
                  .show();
            }
          }
        });
    web.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public boolean onShowFileChooser(
              WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (!sameOrigin(server, view.getUrl())) return false;
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = callback;
            new AlertDialog.Builder(MainActivity.this)
                .setTitle("Reading evidence")
                .setItems(
                    new String[] {"Choose image", "Take photo"},
                    (dialog, which) -> {
                      try {
                        if (which == 0) {
                          Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                          intent.addCategory(Intent.CATEGORY_OPENABLE);
                          intent.setType("image/*");
                          startActivityForResult(intent, PICK);
                        } else {
                          cameraUri =
                              Uri.parse(
                                  "content://" + getPackageName() + ".capture/capture/photo.jpg");
                          Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                          intent.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                          intent.addFlags(
                              Intent.FLAG_GRANT_READ_URI_PERMISSION
                                  | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                          startActivityForResult(intent, CAMERA);
                        }
                      } catch (Exception e) {
                        finishChooser(null);
                        Toast.makeText(
                                MainActivity.this,
                                "Image capture is unavailable on this device",
                                Toast.LENGTH_LONG)
                            .show();
                      }
                    })
                .setOnCancelListener(d -> finishChooser(null))
                .show();
            return true;
          }
        });
    web.setDownloadListener(
        (url, agent, disposition, mime, length) -> {
          if (!sameOrigin(server, url)) return;
          try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) request.addRequestHeader("Cookie", cookie);
            request.addRequestHeader("User-Agent", agent);
            request.setMimeType(mime);
            request.setNotificationVisibility(
                DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            String name = android.webkit.URLUtil.guessFileName(url, disposition, mime);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
            Toast.makeText(this, "Export saved to Downloads", Toast.LENGTH_SHORT).show();
          } catch (Exception e) {
            Toast.makeText(
                    this, "Unable to download export. Retry when connected.", Toast.LENGTH_LONG)
                .show();
          }
        });
    if (android.os.Build.VERSION.SDK_INT >= 33)
      getOnBackInvokedDispatcher()
          .registerOnBackInvokedCallback(
              android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
              () -> {
                if (web.canGoBack()) web.goBack();
                else finish();
              });
    if (server.isEmpty()) chooseServer();
    else if (bundle != null) web.restoreState(bundle);
    else web.loadUrl(server + "/login");
  }

  private void chooseServer() {
    EditText input = new EditText(this);
    input.setSingleLine(true);
    input.setInputType(
        android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
    input.setText(server);
    new AlertDialog.Builder(this)
        .setTitle("Station server")
        .setMessage(
            BuildConfig.DEBUG
                ? "Emulator: http://10.0.2.2:3002\nPhone: your computer's LAN address and port."
                : "Enter your hosted HTTPS station server.")
        .setView(input)
        .setNegativeButton("Cancel", null)
        .setPositiveButton(
            "Connect",
            (d, w) -> {
              String value = input.getText().toString().trim().replaceAll("/+$", "");
              try {
                URI uri = URI.create(value);
                if (uri.getHost() == null
                    || uri.getUserInfo() != null
                    || uri.getQuery() != null
                    || uri.getFragment() != null
                    || uri.getPath() != null && !uri.getPath().isEmpty()
                    || !("https".equals(uri.getScheme())
                        || BuildConfig.DEBUG && "http".equals(uri.getScheme())))
                  throw new IllegalArgumentException();
                if (!server.equals(value)) web.clearHistory();
                server = value;
                getPreferences(MODE_PRIVATE).edit().putString("server", server).apply();
                web.loadUrl(server + "/login");
              } catch (Exception e) {
                Toast.makeText(this, "Enter a valid server origin", Toast.LENGTH_LONG).show();
                chooseServer();
              }
            })
        .show();
  }

  private void finishChooser(Uri[] result) {
    if (chooser != null) {
      chooser.onReceiveValue(result);
      chooser = null;
    }
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (request == PICK)
      finishChooser(result == RESULT_OK && data != null ? new Uri[] {data.getData()} : null);
    if (request == CAMERA) finishChooser(result == RESULT_OK ? new Uri[] {cameraUri} : null);
  }

  @Override
  protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    web.saveState(state);
  }

  // API 33+ uses the registered native predictive-back callback; this fallback serves API 29-32.
  @android.annotation.SuppressLint("GestureBackNavigation")
  @Override
  public void onBackPressed() {
    if (web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }

  @Override
  protected void onPause() {
    // React navigation can set cookies without another onPageFinished callback.
    CookieManager.getInstance().flush();
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    finishChooser(null);
    CookieManager.getInstance().flush();
    if (web != null) web.destroy();
    super.onDestroy();
  }
}
