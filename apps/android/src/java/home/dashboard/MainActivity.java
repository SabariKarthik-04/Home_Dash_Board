package home.dashboard;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Finds the home server, then shows the dashboard. */
public class MainActivity extends Activity {
    private static final String CHANGE = "home.dashboard.CHANGE", SERVER = "server", PAGE = "page";
    private static final int PICK_FILES = 1;

    private final Handler screen = new Handler(Looper.getMainLooper());
    private final ExecutorService work = Executors.newCachedThreadPool();
    private SharedPreferences saved;
    private WebView web;
    private View panel, busy, again, connect;
    private TextView status;
    private EditText address;
    private LinearLayout found;
    private ValueCallback<Uri[]> picking;
    private String server; // the one being shown, such as http://myhome.local:8080
    private boolean clearHistory;
    private int turn; // results of a search that was replaced by a newer one are ignored

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        saved = getPreferences(MODE_PRIVATE);
        web = findViewById(R.id.web);
        panel = findViewById(R.id.panel);
        busy = findViewById(R.id.busy);
        again = findViewById(R.id.again);
        connect = findViewById(R.id.connect);
        status = findViewById(R.id.status);
        address = findViewById(R.id.address);
        found = findViewById(R.id.found);
        again.setOnClickListener(v -> search(R.string.found, true));
        connect.setOnClickListener(v -> connectTyped());
        address.setOnEditorActionListener((v, action, key) -> { connectTyped(); return true; });
        setUpWeb();
        if (CHANGE.equals(getIntent().getAction())) search(R.string.found, true);
        else start(state == null ? null : state.getString(PAGE));
    }

    /* ---------- Finding the server ---------- */

    /** Goes straight to the server used last time. Anything else needs a tap, as it could be someone else's. */
    private void start(String page) {
        String last = saved.getString(SERVER, null);
        if (last == null) { search(R.string.found, false); return; }
        int mine = waiting(R.string.connecting);
        work.execute(() -> {
            useWifi();
            boolean ok = Finder.isDashboard(last) || Finder.isDashboard(last);
            screen.post(() -> {
                if (mine != turn) return;
                if (ok) open(last, page); else search(R.string.not_usual, false);
            });
        });
    }

    private void search(int message, boolean everything) {
        int mine = waiting(R.string.searching);
        work.execute(() -> {
            useWifi();
            List<String> servers = Finder.find(everything);
            screen.post(() -> {
                if (mine != turn) return;
                ready(servers.isEmpty() ? R.string.none : message);
                for (String s : servers) {
                    Button b = new Button(this);
                    b.setAllCaps(false);
                    b.setText(Uri.parse(s).getAuthority());
                    b.setBackgroundTintList(ColorStateList.valueOf(getColor(R.color.accent)));
                    b.setTextColor(getColor(R.color.on_accent));
                    b.setOnClickListener(v -> open(s, null));
                    found.addView(b);
                }
            });
        });
    }

    private void connectTyped() {
        List<String> tries = Finder.addresses(address.getText().toString());
        ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(address.getWindowToken(), 0);
        int mine = waiting(R.string.connecting);
        work.execute(() -> {
            useWifi();
            String s = Finder.firstDashboard(tries);
            screen.post(() -> {
                if (mine != turn) return;
                if (s != null) open(s, null); else ready(R.string.wrong_address);
            });
        });
    }

    private int waiting(int message) {
        showPanel(message, true);
        return ++turn;
    }
    private void ready(int message) { showPanel(message, false); }
    private void showPanel(int message, boolean waiting) {
        web.setVisibility(View.INVISIBLE);
        panel.setVisibility(View.VISIBLE);
        status.setText(message);
        busy.setVisibility(waiting ? View.VISIBLE : View.GONE);
        again.setEnabled(!waiting);
        connect.setEnabled(!waiting);
        found.removeAllViews();
    }

    /** When the home internet is down, Android may prefer mobile data, which can't reach the server. */
    private void useWifi() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        cm.bindProcessToNetwork(null);
        NetworkCapabilities now = cm.getNetworkCapabilities(cm.getActiveNetwork());
        if (now != null && !now.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return;
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && !c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                cm.bindProcessToNetwork(n);
                return;
            }
        }
    }

    /* ---------- Showing the dashboard ---------- */

    private void open(String url, String page) {
        turn++;
        server = url;
        saved.edit().putString(SERVER, url).apply();
        clearHistory = true;
        web.loadUrl(page != null && page.startsWith(url + "/") ? page : url + "/");
        panel.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
    }

    private boolean atHome(Uri url) {
        if (server == null || url.getHost() == null) return false;
        String host = url.getHost().toLowerCase(), home = Uri.parse(server).getHost();
        return host.equals(home) || host.endsWith("." + home); // such as remote.myhome.local
    }

    private void setUpWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " HomeDashboardApp"); // the dashboard then doesn't offer this app
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setBackgroundColor(getColor(R.color.page));
        web.setWebViewClient(new WebViewClient() {
            /** The dashboard and its apps, such as the TV remote, stay here. Other sites open in the browser. */
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri url = r.getUrl();
                if (!r.isForMainFrame() || atHome(url)) return false;
                if (String.valueOf(url.getScheme()).matches("https?|mailto|tel"))
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_LONG).show();
                    }
                return true;
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (clearHistory) v.clearHistory(); // Back shouldn't lead to the previous server
                clearHistory = false;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) lost();
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame() && e.getStatusCode() >= 500) lost(); // nginx is up, the dashboard isn't
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate(); // Android took the page's memory back
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(i, PICK_FILES);
                } catch (ActivityNotFoundException e) {
                    picking = null;
                    Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, type, size) -> download(url, disposition, type));
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILES || picking == null) return;
        picking.onReceiveValue(result == RESULT_OK ? picked(data) : null);
        picking = null;
    }
    static Uri[] picked(Intent data) {
        if (data == null) return null;
        ClipData many = data.getClipData();
        if (many == null) return data.getData() == null ? null : new Uri[] {data.getData()};
        Uri[] list = new Uri[many.getItemCount()];
        for (int i = 0; i < list.length; i++) list[i] = many.getItemAt(i).getUri();
        return list;
    }

    /** Android's own downloader, so large files carry on in the background. */
    private void download(String url, String disposition, String type) {
        Uri from = Uri.parse(url);
        if (!atHome(from) || !String.valueOf(from.getScheme()).startsWith("http")) return;
        String name = fileName(url, disposition, type);
        String ending = name.substring(name.lastIndexOf('.') + 1).toLowerCase();
        String known = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending);
        DownloadManager.Request r = new DownloadManager.Request(from).setTitle(name).setMimeType(known != null ? known : type)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null) r.addRequestHeader("Cookie", cookie);
        // Before Android 10 the shared Downloads folder needs a permission; the app's own folder doesn't.
        if (Build.VERSION.SDK_INT >= 29) r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        else r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name);
        ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
        Toast.makeText(this, getString(R.string.downloading, name), Toast.LENGTH_SHORT).show();
    }
    /** Android ignores the part of the header that holds names in other languages. */
    static String fileName(String url, String disposition, String type) {
        Matcher m = Pattern.compile("filename\\*=UTF-8''([^;]+)", Pattern.CASE_INSENSITIVE).matcher(String.valueOf(disposition));
        String name = m.find() ? Uri.decode(m.group(1)) : URLUtil.guessFileName(url, disposition, type);
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^\\.+", "_");
        return name.isEmpty() ? "download" : name;
    }

    private void lost() {
        turn++;
        web.stopLoading();
        ready(R.string.lost);
    }

    /* ---------- Android ---------- */

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (CHANGE.equals(i.getAction())) search(R.string.found, true);
    }
    @Override public void onBackPressed() {
        if (panel.getVisibility() == View.GONE && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (panel.getVisibility() == View.GONE) out.putString(PAGE, web.getUrl());
    }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onPause() {
        super.onPause();
        web.onPause();
        CookieManager.getInstance().flush(); // stay signed in
    }
    @Override protected void onDestroy() {
        turn++;
        work.shutdownNow();
        web.destroy();
        super.onDestroy();
    }
}
