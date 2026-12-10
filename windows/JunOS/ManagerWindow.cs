using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace Jun.Manager
{
    sealed class ManagerWindow
    {
        const string Title = "Jun OS";

        // same list as setup and install.ps1, a stray pasted line never reaches .env
        static readonly string[] CloudKeys =
        {
            "AI_PROVIDER", "OLLAMA_URL", "OLLAMA_API_KEY", "OLLAMA_MODELS_TO_PULL", "TITLE_MODEL",
            "OMEGA_NUM_CTX", "VLLM_URL", "VLLM_API_KEY", "VLLM_MODEL",
        };

        static readonly Regex Ansi = new Regex("\u001b\\[[0-9;]*[A-Za-z]");
        static readonly Regex OnValue = new Regex("^(on|1|true|yes)$", RegexOptions.IgnoreCase);

        readonly string root;
        readonly Window window;
        readonly DispatcherTimer timer;

        bool busy;
        string then;
        string action;
        string pairLink;
        int ticks;
        Process process;
        OutputQueue output;
        Dictionary<string, string> modelAnswers = new Dictionary<string, string>();

        TextBlock FolderText, StateText, DetailText;
        Button StartButton, StopButton, OpenButton, FolderButton, LogsButton, LinkButton, PhoneButton, ConfigureButton,
               UpdateButton, RestartButton, MtpButton, BridgeButton, TrustButton, UninstallButton;
        TextBox OutputBox;

        public ManagerWindow(string root)
        {
            this.root = root;
            window = Ui.Load<Window>("Manager.xaml");
            foreach (var field in GetType().GetFields(System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic))
            {
                if (field.IsInitOnly || !typeof(FrameworkElement).IsAssignableFrom(field.FieldType)) continue;
                field.SetValue(this, window.FindName(field.Name) ?? throw new InvalidOperationException(field.Name + " is missing from Manager.xaml."));
            }
            FolderText.Text = root;

            timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(200) };
            timer.Tick += (s, e) => Tick();
            WireEvents();
        }

        public void Run()
        {
            UpdateStatus();
            timer.Start();
            new Application().Run(window);
        }

        string EnvPath => Path.Combine(root, ".env");

        string EnvValue(string key, string fallback)
        {
            if (!File.Exists(EnvPath)) return fallback;
            var line = File.ReadAllLines(EnvPath).LastOrDefault(l => Regex.IsMatch(l, "^" + Regex.Escape(key) + "=", RegexOptions.IgnoreCase));
            if (line == null) return fallback;
            var value = line.Substring(line.IndexOf('=') + 1).Trim();
            var quoted = Regex.Match(value, "^([\"'])(.*)\\1$");
            if (quoted.Success) value = quoted.Groups[2].Value;
            return value.Length > 0 ? value : fallback;
        }

        bool EnvOn(string key, string fallback) => OnValue.IsMatch(EnvValue(key, fallback));

        void SetEnv(IEnumerable<KeyValuePair<string, string>> values)
        {
            var lines = File.Exists(EnvPath) ? File.ReadAllLines(EnvPath).ToList() : new List<string>();
            foreach (var pair in values)
            {
                lines.RemoveAll(l => Regex.IsMatch(l, "^" + Regex.Escape(pair.Key) + "=", RegexOptions.IgnoreCase));
                lines.Add(pair.Key + "=" + pair.Value);
            }
            File.WriteAllLines(EnvPath, lines, new UTF8Encoding(false));
        }

        string SiteUrl => "https://127.0.0.1:" + EnvValue("JUN_PORT", "8080");

        static bool PortOpen(int port)
        {
            using (var tcp = new TcpClient())
            {
                try { return tcp.ConnectAsync("127.0.0.1", port).Wait(300) && tcp.Connected; }
                catch { return false; }
            }
        }

        // runtime\pids.json, because spawning `start.ps1 status` every 3 s would not be cheap
        List<string> RunningServices()
        {
            var running = new List<string>();
            var pidFile = Path.Combine(root, "runtime", "pids.json");
            if (!File.Exists(pidFile)) return running;
            Dictionary<string, object> pids;
            try { pids = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(pidFile)); }
            catch { return running; }
            foreach (var pair in pids ?? new Dictionary<string, object>())
            {
                try
                {
                    using (var p = Process.GetProcessById(Convert.ToInt32(pair.Value)))
                        if (!p.HasExited) running.Add(pair.Key);
                }
                catch { }
            }
            return running;
        }

        void SetState(string text, string color)
        {
            StateText.Text = text;
            StateText.Foreground = (Brush)new BrushConverter().ConvertFromString(color);
        }

        void UpdateStatus()
        {
            var services = RunningServices();
            // another app on JUN_PORT answers too, so it has to be our caddy
            var webUp = services.Contains("caddy") && int.TryParse(EnvValue("JUN_PORT", "8080"), out var port) && PortOpen(port);
            if (busy) SetState("Working...", "#FFC870");
            else if (webUp) SetState("Running", "#7BD88F");
            else if (services.Count > 0) SetState("Partly running", "#FFC870");
            else SetState("Stopped", "#AEB5C2");
            DetailText.Text = services.Count > 0
                ? "Services: " + string.Join(", ", services) + (webUp ? "\nOpen at " + SiteUrl : "")
                : "Nothing running. Press Start to bring her up.";
            StartButton.IsEnabled = !busy;
            StopButton.IsEnabled = !busy && (services.Count > 0 || webUp);
            OpenButton.IsEnabled = webUp;
            MtpButton.IsEnabled = !busy && webUp;
            foreach (var b in new[] { UpdateButton, ConfigureButton, RestartButton, BridgeButton, TrustButton, PhoneButton, UninstallButton })
                b.IsEnabled = !busy;
        }

        void AddOutputLine(string line)
        {
            OutputBox.AppendText(Ansi.Replace(line, "") + Environment.NewLine);
            OutputBox.ScrollToEnd();
        }

        string StartScript => Path.Combine(root, "start.ps1");

        void InvokeStartScript(string startAction)
        {
            var info = PowerShell.Hidden(StartScript, root, startAction);
            if (startAction == "start" || startAction.StartsWith("phone")) info.EnvironmentVariables["JUN_LINK_CHECKED"] = "1";
            if (startAction == "start")
            {
                foreach (var pair in modelAnswers) info.EnvironmentVariables[pair.Key] = pair.Value;
                modelAnswers = new Dictionary<string, string>();
            }
            action = startAction;
            pairLink = null;

            OutputBox.Clear();
            process = new Process { StartInfo = info };
            output = new OutputQueue();
            output.Attach(process);
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            busy = true;
            UpdateStatus();
        }

        // scripts that ask questions get their own console. ShellExecute can't
        // take an env block, so it goes through our own process env
        void StartConsoleScript(string file, bool fullSetup = false, string only = "")
        {
            Environment.SetEnvironmentVariable("JUN_DIR", root);
            Environment.SetEnvironmentVariable("JUN_ONLY", only.Length > 0 ? only : null);
            if (file == "install.ps1") Environment.SetEnvironmentVariable("JUN_REUSE", fullSetup ? "0" : "1");
            Process.Start(new ProcessStartInfo(PowerShell.Exe, PowerShell.FileArgs(Path.Combine(root, file)))
            {
                WorkingDirectory = root,
                UseShellExecute = true,
            });
        }

        bool Confirm(string text) => Ui.Ask(window, text, Title);

        static string Gb(string bytes) =>
            (double.TryParse(bytes, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var b) ? b / 1e9 : 0).ToString("N1");

        // start.ps1 can't ask through our hidden pipe. `start.ps1 model` says
        // whether her model changed on Hugging Face, the answers ride the env
        void ConfirmModelUpdate()
        {
            modelAnswers = new Dictionary<string, string>();
            if (!EnvValue("AI_PROVIDER", "ollama").Equals("llamacpp", StringComparison.OrdinalIgnoreCase)) return;
            var info = new ProcessStartInfo(PowerShell.Exe, PowerShell.FileArgs(StartScript, "model"))
            {
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                StandardOutputEncoding = Encoding.UTF8,
            };
            string text;
            try
            {
                // model starts nothing, so the pipe closes when it exits
                using (var check = Process.Start(info)) text = check.StandardOutput.ReadToEnd();
            }
            catch { return; }
            var line = Regex.Split(text, "\r?\n").FirstOrDefault(l => l.StartsWith("model-", StringComparison.OrdinalIgnoreCase));
            if (line == null) return;
            var parts = line.Split('|').Concat(new[] { "", "", "", "" }).ToArray();
            string kind = parts[0], reference = parts[1], a = parts[2], b = parts[3];
            if (kind == "model-update")
            {
                if (!Confirm($"Her model has a new version on Hugging Face ({reference}, {Gb(a)} GB).\n\nDownload it now? No keeps the one you have, the next Start asks again."))
                {
                    modelAnswers["JUN_MODEL_UPDATE"] = "no";
                    return;
                }
                modelAnswers["JUN_MODEL_UPDATE"] = "yes";
                modelAnswers["JUN_MODEL_PRUNE"] = Confirm($"Delete the old version once the new one is loaded? It frees about {Gb(b)} GB.") ? "yes" : "no";
            }
            else if (kind == "model-old")
            {
                modelAnswers["JUN_MODEL_PRUNE"] = Confirm($"An old version of her model ({reference}) is still on disk, {Gb(a)} GB.\n\nDelete it?") ? "yes" : "no";
            }
        }

        void Tick()
        {
            if (output != null)
            {
                while (output.Lines.TryDequeue(out var line))
                {
                    var m = Regex.Match(line, @"(junos://pair\?\S+)");
                    if (m.Success) pairLink = m.Groups[1].Value;
                    AddOutputLine(line);
                }
            }
            // HasExited, NEVER WaitForExit(). start.ps1's services keep its pipe open forever
            if (busy && process != null && process.HasExited)
            {
                busy = false;
                var code = process.ExitCode;
                UpdateStatus();
                // 3 = start.ps1 refused to start over a -security release
                if (code == 3)
                {
                    if (Confirm("A release that fixes a security vulnerability is out, so Jun OS won't start on this version.\n\nUpdate now? The installer opens in its own window. Chats and settings stay."))
                        StartConsoleScript("install.ps1");
                }
                else if (code != 0)
                {
                    then = null;
                    AddOutputLine($"start.ps1 exited with code {code}. The Logs button has the details.");
                }
                else if (action.StartsWith("phone") && pairLink != null)
                {
                    ShowPhoneDialog(pairLink);
                }
                else if (then != null)
                {
                    var next = then;
                    then = null;
                    InvokeStartScript(next);
                }
            }
            if (++ticks % 15 == 0) UpdateStatus();
        }

        // hidden start.ps1 can't ask for the notebook's new URL and key (every
        // run changes them), so we check here and JUN_LINK_CHECKED tells it so
        (string Url, string Key, string Probe)? CloudLink()
        {
            switch (EnvValue("AI_PROVIDER", "ollama").ToLowerInvariant())
            {
                case "vllm":
                    return (EnvValue("VLLM_URL", ""), EnvValue("VLLM_API_KEY", ""), "/v1/models");
                case "ollama":
                    var url = EnvValue("OLLAMA_URL", "");
                    // ollama:11434 is .env.example's docker default, start.ps1 runs a local one for it
                    if (url.Length == 0 || Regex.IsMatch(url, @"://(127\.0\.0\.1|localhost|\[::1\]|ollama)(:|/|$)", RegexOptions.IgnoreCase)) return null;
                    return (url, EnvValue("OLLAMA_API_KEY", ""), "/api/tags");
            }
            return null;
        }

        static bool CloudLinkAnswers((string Url, string Key, string Probe) link)
        {
            if (link.Url.Length == 0) return false;
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            try
            {
                var request = (HttpWebRequest)WebRequest.Create(link.Url.TrimEnd('/') + link.Probe);
                request.Timeout = 8000;
                request.ReadWriteTimeout = 8000;
                if (link.Key.Length > 0) request.Headers[HttpRequestHeader.Authorization] = "Bearer " + link.Key;
                using (request.GetResponse()) return true;
            }
            catch
            {
                return false;
            }
        }

        void SaveCloudLines(string text)
        {
            var values = new List<KeyValuePair<string, string>>();
            foreach (var raw in Regex.Split(text, "\r?\n"))
            {
                var line = raw.Trim();
                var eq = line.IndexOf('=');
                if (eq < 1) continue;
                var key = line.Substring(0, eq);
                if (CloudKeys.Contains(key)) values.Add(new KeyValuePair<string, string>(key, line.Substring(eq + 1)));
            }
            SetEnv(values);
        }

        Window Dialog(string resource)
        {
            var dialog = Ui.Load<Window>(resource);
            dialog.Owner = window;
            return dialog;
        }

        // true = go ahead (saved, or start anyway), false = the box got closed
        bool ShowCloudDialog(string reason, string saveLabel, string skipLabel)
        {
            var dialog = Dialog("CloudDialog.xaml");
            Ui.Find<TextBlock>(dialog, "ReasonText").Text = reason;
            var save = Ui.Find<Button>(dialog, "SaveButton");
            var skip = Ui.Find<Button>(dialog, "AnywayButton");
            var box = Ui.Find<TextBox>(dialog, "LinesBox");
            save.Content = saveLabel;
            skip.Content = skipLabel;
            save.Click += (s, e) =>
            {
                if (box.Text.Trim().Length > 0) SaveCloudLines(box.Text);
                dialog.DialogResult = true;
            };
            skip.Click += (s, e) => dialog.DialogResult = skipLabel != "Cancel";
            return dialog.ShowDialog() == true;
        }

        bool ConfirmCloudLink()
        {
            var link = CloudLink();
            if (link == null || CloudLinkAnswers(link.Value)) return true;
            var reason = link.Value.Url.Length > 0
                ? $"Her model server at {link.Value.Url} isn't answering. A new notebook run means a new URL and key."
                : "There is no link to her model server in .env yet.";
            return ShowCloudDialog(reason, "Save and start", "Start anyway");
        }

        string Php()
        {
            var bundled = Path.Combine(root, "runtime", "php", "php.exe");
            return File.Exists(bundled) ? bundled : "php";
        }

        void ShowPhoneDialog(string link)
        {
            List<string> rows;
            try
            {
                var info = new ProcessStartInfo(Php(), $"\"{Path.Combine(root, "tools", "qr.php")}\" \"{link}\" rows")
                {
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                };
                using (var p = Process.Start(info))
                    rows = Regex.Split(p.StandardOutput.ReadToEnd(), "\r?\n").Where(r => r.Length > 0).ToList();
            }
            catch
            {
                rows = new List<string>();
            }
            if (rows.Count == 0)
            {
                AddOutputLine("Couldn't draw the QR code. The link above works too, paste it into the app.");
                return;
            }
            const int quiet = 4;
            var n = rows[0].Length + 2 * quiet;
            var pixels = Enumerable.Repeat((byte)255, n * n).ToArray();
            for (var y = 0; y < rows.Count; y++)
                for (var x = 0; x < rows[y].Length; x++)
                    if (rows[y][x] == '1') pixels[(y + quiet) * n + x + quiet] = 0;

            var dialog = Dialog("PhoneDialog.xaml");
            Ui.Find<Image>(dialog, "QrImage").Source = BitmapSource.Create(n, n, 96, 96, PixelFormats.Gray8, null, pixels, n);
            Ui.Find<TextBox>(dialog, "LinkBox").Text = link;
            var copy = Ui.Find<Button>(dialog, "CopyButton");
            copy.Click += (s, e) => { Clipboard.SetText(link); copy.Content = "Copied"; };
            Ui.Find<Button>(dialog, "CloseButton").Click += (s, e) => dialog.Close();
            dialog.ShowDialog();
        }

        static string OnOff(bool on) => on ? "on" : "off";

        void ShowConfigureDialog()
        {
            var dialog = Dialog("ConfigureDialog.xaml");
            var voice = Ui.Find<CheckBox>(dialog, "VoiceBox");
            var karaoke = Ui.Find<CheckBox>(dialog, "KaraokeBox");
            var bridge = Ui.Find<CheckBox>(dialog, "BridgeBox");
            var updates = Ui.Find<CheckBox>(dialog, "UpdateBox");
            bool wasVoice = EnvOn("VOICE", "on"), wasKaraoke = EnvOn("KARAOKE", "off"), wasBridge = EnvOn("GAME_BRIDGE", "off");
            voice.IsChecked = wasVoice;
            karaoke.IsChecked = wasVoice && wasKaraoke;
            karaoke.IsEnabled = wasVoice;
            bridge.IsChecked = wasBridge;
            updates.IsChecked = EnvOn("UPDATE_CHECK", "off");
            voice.Click += (s, e) =>
            {
                karaoke.IsEnabled = Ui.On(voice.IsChecked);
                if (!karaoke.IsEnabled) karaoke.IsChecked = false;
            };
            Ui.Find<Button>(dialog, "CancelButton").Click += (s, e) => dialog.Close();
            Ui.Find<Button>(dialog, "SetupButton").Click += (s, e) =>
            {
                dialog.Close();
                StartConsoleScript("install.ps1", fullSetup: true);
            };
            Ui.Find<Button>(dialog, "SaveButton").Click += (s, e) =>
            {
                bool nowVoice = Ui.On(voice.IsChecked), nowKaraoke = Ui.On(karaoke.IsChecked), nowBridge = Ui.On(bridge.IsChecked);
                var values = new List<KeyValuePair<string, string>>
                {
                    new KeyValuePair<string, string>("VOICE", OnOff(nowVoice)),
                    new KeyValuePair<string, string>("KARAOKE", OnOff(nowKaraoke)),
                    new KeyValuePair<string, string>("GAME_BRIDGE", OnOff(nowBridge)),
                    new KeyValuePair<string, string>("UPDATE_CHECK", OnOff(Ui.On(updates.IsChecked))),
                };
                if (nowKaraoke) values.Add(new KeyValuePair<string, string>("SEP_DEVICE", "cpu"));
                SetEnv(values);
                dialog.Close();
                var only = new List<string>();
                if ((nowVoice && !wasVoice) || (nowKaraoke && !wasKaraoke)) only.Add("voice");
                if (nowBridge && !wasBridge) only.Add("bridge");
                if (only.Count > 0) StartConsoleScript("install.ps1", only: string.Join(",", only));
                else if (RunningServices().Count > 0) AddOutputLine("Saved. Restart her to use it.");
            };
            dialog.ShowDialog();
        }

        void WireEvents()
        {
            ConfigureButton.Click += (s, e) => ShowConfigureDialog();
            RestartButton.Click += (s, e) =>
            {
                if (!ConfirmCloudLink()) return;
                ConfirmModelUpdate();
                if (RunningServices().Count > 0)
                {
                    then = "start";
                    InvokeStartScript("stop");
                }
                else
                {
                    InvokeStartScript("start");
                }
            };
            TrustButton.Click += (s, e) => InvokeStartScript("trust");
            MtpButton.Click += (s, e) => StartConsoleScript("mtp-autotune.ps1");
            BridgeButton.Click += (s, e) =>
            {
                var game = EnvValue("JUN_GAME_DIR", "");
                if (game.Length > 0 && File.Exists(Path.Combine(game, "Mods", "JunBridge.dll"))) { InvokeStartScript("bridge"); return; }
                if (Confirm("The game mod isn't installed yet.\n\nInstall it now? A window opens and looks for the game, nothing else changes."))
                    StartConsoleScript("install.ps1", only: "bridge");
            };
            StartButton.Click += (s, e) =>
            {
                if (!ConfirmCloudLink()) return;
                ConfirmModelUpdate();
                InvokeStartScript("start");
            };
            LinkButton.Click += (s, e) => ShowCloudDialog("Lend her brain to the Colab or Kaggle notebook in inference only mode. Stop then Start afterwards to use it.", "Save", "Cancel");
            PhoneButton.Click += (s, e) =>
            {
                var bind = EnvValue("BIND_ADDR", "127.0.0.1");
                var off = !EnvOn("LAN_INFERENCE", "off") || EnvValue("JUN_LAN_TOKEN", "").Length < 32 ||
                          bind == "127.0.0.1" || bind == "localhost" || bind == "::1";
                if (off && !Confirm("Pairing a phone turns on LAN mode. Jun OS then listens on your network (BIND_ADDR=0.0.0.0): other devices on this wifi can reach her login page, and her model with the token in the code.\n\nWrite that to .env and restart her?")) return;
                InvokeStartScript("phone -Yes");
            };
            StopButton.Click += (s, e) => InvokeStartScript("stop");
            OpenButton.Click += (s, e) => Ui.OpenUrl(SiteUrl);
            FolderButton.Click += (s, e) => Ui.OpenFolder(root);
            LogsButton.Click += (s, e) =>
            {
                var logs = Path.Combine(root, "runtime", "logs");
                Ui.OpenFolder(Directory.Exists(logs) ? logs : root);
            };
            UpdateButton.Click += (s, e) =>
            {
                if (Confirm("Update Jun OS now?\n\nThe installer opens in its own window, moves her to the newest version on her release channel and restarts her. Chats and settings stay."))
                    StartConsoleScript("install.ps1");
            };
            UninstallButton.Click += (s, e) =>
            {
                if (!Confirm("Uninstall Jun OS?\n\nThe uninstaller opens in its own window and asks before deleting anything. This window closes so it can remove the folder.")) return;
                StartConsoleScript("uninstall.ps1");
                window.Close();
            };
            window.Closed += (s, e) => timer.Stop();
        }
    }

    static class Program
    {
        [STAThread]
        static int Main()
        {
            // a second window would race the first one on start.ps1
            using (var mutex = new Mutex(false, @"Local\JunOS-Manager"))
            {
                if (!mutex.WaitOne(0)) return 0;
                try
                {
                    var root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
                    if (!File.Exists(Path.Combine(root, "start.ps1")))
                    {
                        MessageBox.Show($"start.ps1 isn't next to this program ({root}). Keep JunOS.exe inside the Jun OS folder.",
                            "Jun OS", MessageBoxButton.OK, MessageBoxImage.Error);
                        return 1;
                    }
                    new ManagerWindow(root).Run();
                    return 0;
                }
                finally
                {
                    mutex.ReleaseMutex();
                }
            }
        }
    }
}
