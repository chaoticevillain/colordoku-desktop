using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Колордоку")]
[assembly: AssemblyProduct("Колордоку")]
[assembly: AssemblyVersion("1.0.1.0")]

internal static class Program
{
    internal static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Colordoku");
    private static readonly Assembly Bundle = Assembly.GetExecutingAssembly();
    private static readonly string Build = Path.Combine(
        Data, "builds", Bundle.ManifestModule.ModuleVersionId.ToString("N"));
    internal static readonly string Bin = Path.Combine(Build, "bin");
    internal static readonly string Web = Path.Combine(Build, "web");

    [STAThread]
    private static void Main()
    {
        try
        {
            PrepareFiles();
            AppDomain.CurrentDomain.AssemblyResolve += ResolveWebView;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new GameWindow());
        }
        catch (Exception ex)
        {
            ReportError(ex);
        }
    }

    // Keep the browser profile across builds. Publish files atomically so an
    // interrupted first launch never leaves a half-written game or library.
    private static void PrepareFiles()
    {
        if (Directory.Exists(Build)) return;
        string staging = Build + "." + Guid.NewGuid().ToString("N");
        foreach (string resource in Bundle.GetManifestResourceNames())
        {
            string path = Path.Combine(staging, resource);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            using (Stream source = Bundle.GetManifestResourceStream(resource))
            using (Stream target = new FileStream(path, FileMode.CreateNew, FileAccess.Write))
                source.CopyTo(target);
        }
        Directory.Move(staging, Build);
    }

    private static Assembly ResolveWebView(object sender, ResolveEventArgs args)
    {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms")
            return null;
        return Assembly.LoadFrom(Path.Combine(Bin, name + ".dll"));
    }

    internal static void ReportError(Exception error)
    {
        MessageBox.Show("Не удалось открыть игру.\n\n" + error.GetBaseException().Message,
            "Колордоку", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}

internal sealed class GameWindow : Form
{
    private const string Home = "https://colordoku.invalid/index.html";

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    public GameWindow()
    {
        Text = "Колордоку";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(14, 18, 51);
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.CenterScreen;
        using (Graphics display = Graphics.FromHwnd(IntPtr.Zero))
        {
            float scale = display.DpiX / 96f;
            Size area = Screen.FromPoint(Cursor.Position).WorkingArea.Size;
            Size frame = SizeFromClientSize(Size.Empty);
            int width = area.Width - frame.Width - 24;
            int height = area.Height - frame.Height - 24;
            MinimumSize = SizeFromClientSize(new Size(
                Math.Min(width, (int)(390 * scale)), Math.Min(height, (int)(590 * scale))));
            ClientSize = new Size(
                Math.Min(width, (int)(1200 * scale)), Math.Min(height, (int)(840 * scale)));
        }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int enabled = 1;
        int color = ColorTranslator.ToWin32(BackColor);
        DwmSetWindowAttribute(Handle, 20, ref enabled, sizeof(int));
        DwmSetWindowAttribute(Handle, 35, ref color, sizeof(int));
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            CoreWebView2Environment.LoaderDllFolderPath = Program.Bin;
            var view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(view);
            var environment = await CoreWebView2Environment.CreateAsync(
                userDataFolder: Path.Combine(Program.Data, "Profile"));
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            var browser = view.CoreWebView2;
            browser.Settings.AreDefaultContextMenusEnabled = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.Settings.AreBrowserAcceleratorKeysEnabled = false;
            browser.Settings.IsZoomControlEnabled = false;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.Settings.IsWebMessageEnabled = false;
            browser.SetVirtualHostNameToFolderMapping(
                "colordoku.invalid", Program.Web, CoreWebView2HostResourceAccessKind.Deny);
            browser.NavigationStarting += (s, args) => args.Cancel = args.Uri != Home;
            browser.NewWindowRequested += (s, args) => args.Handled = true;
            browser.Navigate(Home);
            view.Focus();
        }
        catch (Exception ex)
        {
            if (IsDisposed) return;
            Program.ReportError(ex);
            Close();
        }
    }
}
