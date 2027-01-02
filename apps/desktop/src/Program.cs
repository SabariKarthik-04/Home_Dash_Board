using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Home")]
[assembly: AssemblyProduct("Home dashboard")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Program
{
    /// Sign-in and settings are kept here.
    public static readonly string Folder = Environment.GetEnvironmentVariable("HOME_DASHBOARD_DATA")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HomeDashboard");

    [STAThread]
    static void Main()
    {
        // The libraries are inside this file, so there is only one file to share.
        AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
        {
            var data = Packed(new AssemblyName(e.Name).Name + ".dll");
            return data == null ? null : Assembly.Load(data);
        };
        ServicePointManager.DefaultConnectionLimit = 200;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Run();
    }
    [MethodImpl(MethodImplOptions.NoInlining)] // needs the libraries, so only after the lines above
    static void Run() { Application.Run(new Window()); }

    public static byte[] Packed(string name)
    {
        using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        {
            if (from == null) return null;
            using (var to = new MemoryStream()) { from.CopyTo(to); return to.ToArray(); }
        }
    }
}

/// Finds the home server, then shows the dashboard.
class Window : Form
{
    const int ChangeServer = 0x1000, SystemCommand = 0x112;
    static readonly string ServerFile = Path.Combine(Program.Folder, "server.txt"), PlaceFile = Path.Combine(Program.Folder, "window.txt");

    readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill, Visible = false };
    readonly Panel panel = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
    readonly FlowLayoutPanel column = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true };
    readonly Label status;
    readonly ProgressBar busy = new ProgressBar { Style = ProgressBarStyle.Marquee, Height = 6 };
    readonly FlowLayoutPanel found = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, Margin = Padding.Empty };
    readonly Button again, connect;
    readonly TextBox address = new TextBox { AccessibleName = "Server address" };
    readonly bool dark = Equals(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1), 0);
    readonly Color ink, accent, onAccent;
    string server; // the one being shown, such as http://myhome.local:8080
    int turn;      // results of a search that was replaced by a newer one are ignored

    public Window()
    {
        Text = "Home";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        Font = new Font("Segoe UI", 10f);
        BackColor = dark ? Color.FromArgb(0x12, 0x16, 0x1b) : Color.FromArgb(0xee, 0xf1, 0xf4);
        ForeColor = ink = dark ? Color.FromArgb(0xe6, 0xea, 0xee) : Color.FromArgb(0x16, 0x1d, 0x26);
        accent = dark ? Color.FromArgb(0x84, 0xb6, 0xf4) : Color.FromArgb(0x1f, 0x5f, 0xa8);
        onAccent = dark ? BackColor : Color.White;
        ClientSize = new Size(1180, 780);
        MinimumSize = new Size(380, 480);
        StartPosition = FormStartPosition.CenterScreen;

        status = Line("", 10f);
        again = Press("Search again", false, () => Search("Choose your server. Only pick one you recognise, because you’ll type your password there.", true));
        connect = Press("Connect", false, ConnectTyped);
        address.Width = busy.Width = 340;
        address.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter && connect.Enabled) { e.SuppressKeyPress = true; ConnectTyped(); } };
        var or = Line("Or type its address, such as myhome.local:8080", 10f);
        or.Margin = new Padding(3, 24, 3, 6);
        column.Controls.AddRange(new Control[] { Line("Find your home server", 17f), status, busy, found, again, or, address, connect });
        panel.Controls.Add(column);
        panel.Resize += (s, e) => Centre();
        column.SizeChanged += (s, e) => Centre();
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Controls.Add(panel);
        Show("Connecting…", true);
        Load += async (s, e) => { RestorePlace(); await Begin(); };
        FormClosing += (s, e) => SavePlace();
    }

    Label Line(string text, float size)
    {
        return new Label { Text = text, AutoSize = true, MaximumSize = new Size(size > 12 ? 0 : 340, 0), Margin = new Padding(3, 3, 3, 9), Font = new Font(size > 12 ? "Segoe UI Semibold" : "Segoe UI", size) };
    }
    Button Press(string text, bool main, Action action)
    {
        var b = new Button { Text = text, Size = new Size(340, 38), Margin = new Padding(3, 6, 3, 3), FlatStyle = FlatStyle.Flat, UseVisualStyleBackColor = false };
        b.FlatAppearance.BorderColor = accent;
        b.BackColor = main ? accent : BackColor;
        b.ForeColor = main ? onAccent : ink;
        b.Click += (s, e) => action();
        return b;
    }
    void Centre()
    {
        column.Location = new Point(Math.Max(16, (panel.ClientSize.Width - column.Width) / 2), Math.Max(16, (panel.ClientSize.Height - column.Height) / 2));
    }

    /* ---------- Finding the server ---------- */

    async Task Begin()
    {
        try
        {
            Directory.CreateDirectory(Program.Folder);
            var loader = Path.Combine(Program.Folder, "WebView2Loader.dll");
            var packed = Program.Packed("WebView2Loader.dll");
            if (!File.Exists(loader) || !File.ReadAllBytes(loader).SequenceEqual(packed)) File.WriteAllBytes(loader, packed);
            CoreWebView2Environment.SetLoaderDllFolderPath(Program.Folder);
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Folder, "web")));
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show(this, "This app needs Microsoft Edge WebView2, which is missing on this computer. Open Microsoft’s download page?", Text, MessageBoxButtons.YesNo) == DialogResult.Yes)
                OpenOutside("https://developer.microsoft.com/microsoft-edge/webview2/");
            Close();
            return;
        }
        catch (Exception e)
        {
            MessageBox.Show(this, "The app couldn’t start: " + e.Message, Text);
            Close();
            return;
        }
        SetUpWeb();

        // Goes straight to the server used last time. Anything else needs a click, as it could be someone else's.
        var last = File.Exists(ServerFile) ? File.ReadAllText(ServerFile).Trim() : "";
        if (last == "") { Search("Choose your server. Only pick one you recognise, because you’ll type your password there.", false); return; }
        var mine = ++turn;
        var ok = await Task.Run(() => Finder.IsDashboard(last) || Finder.IsDashboard(last));
        if (mine != turn) return;
        if (ok) Open(last); else Search("Your server isn’t at its usual address. Is this it?", false);
    }

    async void Search(string message, bool everything)
    {
        var mine = ++turn;
        Show("Looking on your network…", true);
        var servers = await Task.Run(() => Finder.Find(everything));
        if (mine != turn || IsDisposed) return;
        Show(servers.Count == 0 ? "No server found. Check that this computer is on your home network and the dashboard is running." : message, false);
        foreach (var s in servers)
        {
            var one = s;
            var b = Press(new Uri(one).Authority, true, () => Open(one));
            found.Controls.Add(b);
            if (found.Controls.Count == 1) b.Focus();
        }
    }

    async void ConnectTyped()
    {
        var tries = Finder.Addresses(address.Text);
        var mine = ++turn;
        Show("Connecting…", true);
        var s = await Task.Run(() => tries.FirstOrDefault(Finder.IsDashboard));
        if (mine != turn || IsDisposed) return;
        if (s != null) Open(s); else Show("No dashboard answered at that address.", false);
    }

    void Show(string message, bool waiting)
    {
        Text = "Home";
        web.Visible = false;
        panel.Visible = true;
        status.Text = message;
        busy.Visible = waiting;
        again.Enabled = connect.Enabled = !waiting;
        foreach (var b in found.Controls.Cast<Control>().ToList()) b.Dispose();
    }

    /* ---------- Showing the dashboard ---------- */

    void Open(string url)
    {
        turn++;
        server = url;
        File.WriteAllText(ServerFile, url);
        web.CoreWebView2.Navigate(url + "/");
        panel.Visible = false;
        web.Visible = true;
        web.Focus();
    }

    bool AtHome(string url)
    {
        Uri u;
        if (server == null || !Uri.TryCreate(url, UriKind.Absolute, out u) || !u.Scheme.StartsWith("http")) return false;
        var home = new Uri(server).Host;
        return u.Host.Equals(home, StringComparison.OrdinalIgnoreCase) || u.Host.EndsWith("." + home, StringComparison.OrdinalIgnoreCase); // such as remote.myhome.local
    }

    void SetUpWeb()
    {
        var core = web.CoreWebView2;
        core.Settings.UserAgent += " HomeDashboardApp"; // the dashboard then doesn't offer this app
        core.Settings.IsStatusBarEnabled = false;
        core.DocumentTitleChanged += (s, e) => { if (web.Visible) Text = core.DocumentTitle == "" ? "Home" : core.DocumentTitle; };
        // The dashboard and its apps, such as the TV remote, stay here. Other sites open in the browser.
        core.NavigationStarting += (s, e) =>
        {
            if (AtHome(e.Uri) || e.Uri == "about:blank") return;
            e.Cancel = true;
            OpenOutside(e.Uri);
        };
        core.NewWindowRequested += (s, e) =>
        {
            if (AtHome(e.Uri)) return;
            e.Handled = true;
            OpenOutside(e.Uri);
        };
        core.NavigationCompleted += (s, e) =>
        {
            var left = e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled || e.WebErrorStatus == CoreWebView2WebErrorStatus.ConnectionAborted; // such as a download
            if (e.HttpStatusCode >= 500 || (!e.IsSuccess && e.HttpStatusCode == 0 && !left)) Lost();
        };
        core.ProcessFailed += (s, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload(); };
    }
    void Lost()
    {
        turn++;
        Show("Can’t reach the dashboard. Check your network and that the server is on.", false);
    }
    static void OpenOutside(string url)
    {
        Uri u;
        if (!Uri.TryCreate(url, UriKind.Absolute, out u) || !new[] { "http", "https", "mailto" }.Contains(u.Scheme)) return;
        try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (System.ComponentModel.Win32Exception) { /* no browser */ }
    }

    /* ---------- Windows ---------- */

    void RestorePlace()
    {
        try
        {
            var n = File.ReadAllText(PlaceFile).Split(' ').Select(int.Parse).ToArray();
            var place = new Rectangle(n[0], n[1], n[2], n[3]);
            if (Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(Rectangle.Inflate(place, -60, -60)))) Bounds = place;
            if (n[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch (Exception) { /* first start */ }
    }
    void SavePlace()
    {
        var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try { File.WriteAllText(PlaceFile, string.Join(" ", b.X, b.Y, b.Width, b.Height, WindowState == FormWindowState.Maximized ? 1 : 0)); } catch (IOException) { /* not important */ }
    }

    [DllImport("user32.dll")] static extern IntPtr GetSystemMenu(IntPtr window, bool reset);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool AppendMenu(IntPtr menu, int flags, IntPtr id, string text);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int what, ref int value, int size);
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var menu = GetSystemMenu(Handle, false);
        AppendMenu(menu, 0x800, IntPtr.Zero, null);
        AppendMenu(menu, 0, (IntPtr)ChangeServer, "Change server…");
        var on = dark ? 1 : 0;
        DwmSetWindowAttribute(Handle, 20, ref on, 4); // a dark title bar
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == SystemCommand && ((long)m.WParam & 0xfff0) == ChangeServer && web.CoreWebView2 != null)
            Search("Choose your server. Only pick one you recognise, because you’ll type your password there.", true);
        else base.WndProc(ref m);
    }
}
