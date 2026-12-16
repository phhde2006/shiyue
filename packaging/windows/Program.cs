using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("视乐 (ShiYue)")]
[assembly: AssemblyDescription("视乐 · 原生表单交响与黑胶压盘工坊（Windows 桌面版）")]
[assembly: AssemblyProduct("视乐 ShiYue")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace ShiYueDesktop
{
    internal static class Program
    {
        private const string LoaderVersion = "1.0.2903.40";

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibrary(string lpFileName);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        private static void Main()
        {
            try { SetProcessDPIAware(); } catch { }

            try
            {
                BootstrapEmbeddedWebView2();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "初始化视乐运行组件失败：\n" + ex.Message,
                    "视乐启动异常",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            RunMainWindow();
        }

        private static void BootstrapEmbeddedWebView2()
        {
            string runtimeDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ShiYue",
                "runtime",
                LoaderVersion,
                Environment.Is64BitProcess ? "x64" : "x86"
            );
            Directory.CreateDirectory(runtimeDir);

            string loaderResName = Environment.Is64BitProcess
                ? "WebView2Loader.x64.dll"
                : "WebView2Loader.x86.dll";
            string loaderPath = Path.Combine(runtimeDir, "WebView2Loader.dll");

            ExtractResourceIfNeeded(loaderResName, loaderPath);
            LoadLibrary(loaderPath);

            AppDomain.CurrentDomain.AssemblyResolve += (sender, args) =>
            {
                string shortName = new AssemblyName(args.Name).Name;
                if (shortName == "Microsoft.Web.WebView2.Core" || shortName == "Microsoft.Web.WebView2.WinForms")
                {
                    return LoadEmbeddedAssembly(shortName + ".dll");
                }
                return null;
            };
        }

        private static void ExtractResourceIfNeeded(string resName, string destPath)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(resName))
            {
                if (s == null) throw new FileNotFoundException("缺少内置资源：" + resName);
                bool needWrite = !File.Exists(destPath) || new FileInfo(destPath).Length != s.Length;
                if (needWrite)
                {
                    string tmp = destPath + ".tmp." + Process.GetCurrentProcess().Id;
                    using (FileStream fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        s.CopyTo(fs);
                    }
                    try
                    {
                        if (File.Exists(destPath)) File.Delete(destPath);
                        File.Move(tmp, destPath);
                    }
                    catch
                    {
                        try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
                    }
                }
            }
        }

        private static Assembly LoadEmbeddedAssembly(string resName)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(resName))
            {
                if (s == null) return null;
                byte[] bytes = new byte[s.Length];
                int offset = 0;
                while (offset < bytes.Length)
                {
                    int read = s.Read(bytes, offset, bytes.Length - offset);
                    if (read <= 0) break;
                    offset += read;
                }
                return Assembly.Load(bytes);
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void RunMainWindow()
        {
            Application.Run(new MainForm());
        }
    }

    internal sealed class MainForm : Form
    {
        private const string AppBasePrefix = "https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/";
        private const string StartUrl = AppBasePrefix + "index.html?view=desktop";
        private const string WebView2DownloadUrl = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

        private WebView2 _webView;
        private Panel _splashPanel;
        private Label _splashStatus;
        private bool _isFullscreen;
        private FormWindowState _prevWindowState = FormWindowState.Normal;
        private Rectangle _prevBounds;

        public MainForm()
        {
            Text = "视乐 · 原生表单交响与黑胶压盘工坊";
            BackColor = Color.FromArgb(244, 243, 238);
            AutoScaleMode = AutoScaleMode.None;
            StartPosition = FormStartPosition.Manual;
            MinimumSize = new Size(960, 620);
            KeyPreview = true;

            Rectangle workArea = Screen.PrimaryScreen.WorkingArea;
            float dpiScale = 1.0f;
            try
            {
                using (Graphics g = CreateGraphics())
                {
                    dpiScale = Math.Max(1.0f, g.DpiX / 96.0f);
                }
            }
            catch { }

            int logicalWorkW = (int)(workArea.Width / dpiScale);
            int targetW = Math.Min((int)(1460 * dpiScale), (int)(workArea.Width * 0.94));
            int targetH = Math.Min((int)(920 * dpiScale), (int)(workArea.Height * 0.92));
            int w = Math.Min(workArea.Width, Math.Max((int)(960 * dpiScale), targetW));
            int h = Math.Min(workArea.Height, Math.Max((int)(620 * dpiScale), targetH));
            int x = workArea.Left + Math.Max(0, (workArea.Width - w) / 2);
            int y = workArea.Top + Math.Max(0, (workArea.Height - h) / 2);
            Bounds = new Rectangle(x, y, w, h);

            LoadWindowIcon();
            BuildLayout();

            Load += MainForm_Load;
            Shown += (s, e) =>
            {
                if (logicalWorkW < 1380)
                {
                    WindowState = FormWindowState.Maximized;
                }
            };
            KeyDown += MainForm_KeyDown;
        }

        private void LoadWindowIcon()
        {
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("shiyue.ico"))
                {
                    if (s != null) Icon = new Icon(s);
                }
            }
            catch { }
        }

        private void BuildLayout()
        {
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(244, 243, 238),
                Visible = true
            };
            Controls.Add(_webView);

            _splashPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(244, 243, 238)
            };

            TableLayoutPanel centerBox = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 4
            };
            centerBox.RowStyles.Add(new RowStyle(SizeType.Percent, 44f));
            centerBox.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            centerBox.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            centerBox.RowStyles.Add(new RowStyle(SizeType.Percent, 56f));

            Label titleLbl = new Label
            {
                Text = "视乐 · ShiYue",
                AutoSize = true,
                Anchor = AnchorStyles.None,
                Font = new Font("Microsoft YaHei UI", 24f, FontStyle.Bold),
                ForeColor = Color.FromArgb(24, 23, 21),
                Padding = new Padding(0, 0, 0, 8)
            };

            _splashStatus = new Label
            {
                Text = "正在连接云端交响厅与 16,795 首免费曲库…",
                AutoSize = true,
                Anchor = AnchorStyles.None,
                Font = new Font("Microsoft YaHei UI", 10.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(124, 92, 30)
            };

            centerBox.Controls.Add(titleLbl, 0, 1);
            centerBox.Controls.Add(_splashStatus, 0, 2);
            _splashPanel.Controls.Add(centerBox);
            Controls.Add(_splashPanel);
            _splashPanel.BringToFront();
        }

        private async void MainForm_Load(object sender, EventArgs e)
        {
            try
            {
                string ver = CoreWebView2Environment.GetAvailableBrowserVersionString();
                if (string.IsNullOrEmpty(ver))
                {
                    PromptInstallWebView2();
                    return;
                }
            }
            catch
            {
                PromptInstallWebView2();
                return;
            }

            try
            {
                string userDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "ShiYue",
                    "WebView2Data"
                );
                Directory.CreateDirectory(userDataDir);

                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
                await _webView.EnsureCoreWebView2Async(env);

                CoreWebView2 core = _webView.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = true;
                core.Settings.AreDevToolsEnabled = true;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = true;
                core.Settings.AreBrowserAcceleratorKeysEnabled = true;

                core.DocumentTitleChanged += (s2, e2) =>
                {
                    string t = core.DocumentTitle;
                    if (!string.IsNullOrWhiteSpace(t)) Text = t;
                };

                core.DOMContentLoaded += (s2, e2) => HideSplash();

                core.NavigationCompleted += (s2, e2) =>
                {
                    HideSplash();
                    if (!e2.IsSuccess && e2.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    {
                        ShowOfflinePage(e2.WebErrorStatus.ToString());
                    }
                };

                core.NewWindowRequested += (s2, e2) =>
                {
                    string uri = e2.Uri ?? "";
                    if (uri.StartsWith(AppBasePrefix, StringComparison.OrdinalIgnoreCase))
                    {
                        e2.Handled = true;
                        core.Navigate(uri);
                    }
                    else if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                          || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        e2.Handled = true;
                        OpenExternal(uri);
                    }
                };

                core.Navigate(StartUrl);
            }
            catch (Exception ex)
            {
                _splashStatus.Text = "启动桌面内核失败：" + ex.Message;
            }
        }

        private void HideSplash()
        {
            if (_splashPanel != null && _splashPanel.Visible)
            {
                _splashPanel.Visible = false;
            }
        }

        private void ShowOfflinePage(string errCode)
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            string html = "<!DOCTYPE html><html lang='zh-CN'><head><meta charset='UTF-8'>"
                + "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F4F3EE;color:#181715;"
                + "font-family:'Microsoft YaHei UI',system-ui,sans-serif;}"
                + ".card{background:#FCFBF7;border:1px solid #DFD8C8;border-radius:18px;padding:32px 36px;max-width:440px;text-align:center;"
                + "box-shadow:0 16px 40px rgba(24,23,21,.08);}"
                + "h2{margin:0 0 10px;font-size:20px;}p{margin:0 0 20px;color:#635D52;font-size:13.5px;line-height:1.6;}"
                + "button{border:none;border-radius:10px;background:#181715;color:#F8E6BE;font-size:14px;font-weight:700;"
                + "padding:11px 24px;cursor:pointer;}button:hover{background:#312C24;}"
                + ".code{margin-top:14px;font-size:11.5px;color:#968E7F;font-family:Consolas,monospace;}</style></head>"
                + "<body><div class='card'><h2>暂时无法连接视乐云端</h2>"
                + "<p>当前设备似乎没有连接到互联网，请检查网络后点击下方按钮重新进入视乐交响厅。</p>"
                + "<button onclick=\"location.href='" + StartUrl + "'\">↻ 重新连接视乐</button>"
                + "<div class='code'>错误状态：" + errCode + "</div></div></body></html>";
            _webView.CoreWebView2.NavigateToString(html);
        }

        private void PromptInstallWebView2()
        {
            DialogResult dr = MessageBox.Show(
                "当前系统尚未安装 Microsoft Edge WebView2 运行时。\n\n是否立即打开微软官方页面一键安装（约 2 MB，装完即可运行视乐）？",
                "需要 WebView2 运行时",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information
            );
            if (dr == DialogResult.Yes)
            {
                OpenExternal(WebView2DownloadUrl);
            }
            Close();
        }

        private static void OpenExternal(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch { }
        }

        private void MainForm_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F11)
            {
                ToggleFullscreen();
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.F5 || (e.Control && e.KeyCode == Keys.R))
            {
                if (_webView != null && _webView.CoreWebView2 != null)
                {
                    _webView.CoreWebView2.Reload();
                    e.Handled = true;
                }
            }
            else if (e.Alt && e.KeyCode == Keys.Left)
            {
                if (_webView != null && _webView.CoreWebView2 != null && _webView.CoreWebView2.CanGoBack)
                {
                    _webView.CoreWebView2.GoBack();
                    e.Handled = true;
                }
            }
            else if (e.Alt && e.KeyCode == Keys.Right)
            {
                if (_webView != null && _webView.CoreWebView2 != null && _webView.CoreWebView2.CanGoForward)
                {
                    _webView.CoreWebView2.GoForward();
                    e.Handled = true;
                }
            }
        }

        private void ToggleFullscreen()
        {
            if (!_isFullscreen)
            {
                _prevWindowState = WindowState;
                _prevBounds = Bounds;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Normal;
                Bounds = Screen.FromControl(this).Bounds;
                _isFullscreen = true;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                WindowState = _prevWindowState;
                if (_prevWindowState == FormWindowState.Normal) Bounds = _prevBounds;
                _isFullscreen = false;
            }
        }
    }
}
