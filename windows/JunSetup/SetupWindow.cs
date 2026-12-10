using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace Jun.Setup
{
    sealed class SetupWindow
    {
        // publish.sh rewrites this literal to JunOS for the public tree
        const string DefaultFolder = "JunOS";
        const string Title = "Jun OS Setup";

        static readonly (string Label, string Ref)[] ModelChoices =
        {
            ("Jun 12B Q8_0, highest quality and largest", "hf.co/efficiencyx/Jun-LoRA-12B-GGUF:Q8_0"),
            ("Jun 12B Q6_K, high quality", "hf.co/efficiencyx/Jun-LoRA-12B-GGUF:Q6_K"),
            ("Jun 12B Q4_K_M", "hf.co/efficiencyx/Jun-LoRA-12B-GGUF:Q4_K_M"),
            ("Jun E4B Q8_0, balanced", "hf.co/efficiencyx/Jun-LoRA-E4B-GGUF:Q8_0"),
            ("Jun E4B Q6_K, balanced", "hf.co/efficiencyx/Jun-LoRA-E4B-GGUF:Q6_K"),
            ("Jun E4B Q4_K_M, balanced", "hf.co/efficiencyx/Jun-LoRA-E4B-GGUF:Q4_K_M"),
            ("Jun E2B Q8_0, lightweight", "hf.co/efficiencyx/Jun-LoRA-E2B-GGUF:Q8_0"),
            ("Jun E2B Q6_K, lightweight", "hf.co/efficiencyx/Jun-LoRA-E2B-GGUF:Q6_K"),
            ("Jun E2B Q4_K_M, lightest", "hf.co/efficiencyx/Jun-LoRA-E2B-GGUF:Q4_K_M"),
        };

        // the names the notebook prints, same list as install.ps1. a stray pasted line never reaches .env
        static readonly string[] CloudKeys =
        {
            "AI_PROVIDER", "OLLAMA_URL", "OLLAMA_API_KEY", "OLLAMA_MODELS_TO_PULL", "TITLE_MODEL",
            "OMEGA_NUM_CTX", "VLLM_URL", "VLLM_API_KEY", "VLLM_MODEL",
        };

        static readonly string[] ManagedKeys =
        {
            "JUN_YES", "JUN_EXPRESS", "JUN_DIR", "JUN_CHANNEL", "JUN_REF", "JUN_PIN_SHA", "JUN_PROVIDER", "JUN_MODEL", "JUN_LANG", "JUN_HF_TOKEN", "HF_TOKEN",
            "JUN_TENSOR_PARALLEL", "JUN_MTP", "JUN_MTP_DEPTH", "JUN_KARAOKE",
            "JUN_EXTRACT", "JUN_BRIDGE", "JUN_SHORTCUTS", "JUN_UPDATE_CHECK", "JUN_TRUST_CA", "JUN_MANAGER_EXE", "JUN_GAME_DIR", "JUN_BOOTSTRAP_WINGET", "VOICE",
            "KARAOKE", "OPENAI_COMPAT_BASE_URL", "OPENAI_COMPAT_API_KEY", "OPENAI_COMPAT_MODEL", "LLAMACPP_URL", "JUN_CLOUD", "JUN_CLOUD_ASK", "JUN_REUSE",
        };

        static readonly Brush StepCurrent = Hex("#F3F4F6"), StepDone = Hex("#AEB5C2"), StepAhead = Hex("#5F6675"), StepCurrentBack = Hex("#20242C");

        readonly Window window;
        readonly Hardware hw;
        readonly string pinnedRef;
        readonly string pinnedSha;
        readonly string recommendedModel;
        readonly Grid[] pages;
        readonly Button[] rail;
        readonly DispatcherTimer pollTimer;

        Dictionary<string, string> existingEnv = new Dictionary<string, string>();
        int pageIndex;
        bool installing;
        Process process;
        OutputQueue output;
        string installPath;
        string tempInstaller;

        TextBlock TensorParallelHint, HeaderSubtitle, HardwareText, UpdateSummaryText, ExpressSummaryText, InstallHeading, InstallStatus;
        Grid WelcomePage, OptionsPage, AssetsPage, ReviewPage, InstallPage, ReviewGrid;
        Image HeaderIcon;
        TextBox InstallLocation, CloudLines, CompatUrl, CompatModel, LlamaUrl, GameLocation, InstallLog;
        PasswordBox HfTokenBox, CompatKey;
        Button BrowseInstallButton, BrowseGameButton, OpenFolderButton, OpenSiteButton, BackButton, NextButton, CancelButton, DetailsButton,
               RailLocation, RailOptions, RailGame, RailReview, RailInstall;
        StackPanel LanguagePanel, ClonePanel, CloneDetails, ChannelPanel, CompatPanel, LlamaPanel, LocalModelPanel, MtpDepthPanel, CompletionActions;
        ComboBox LanguageCombo, ChannelCombo, ProviderCombo, ModelCombo, MtpDepthCombo;
        CheckBox CloneCheck, CloudVoiceCheck, CloudKaraokeCheck, TensorParallelCheck, VoiceCheck, KaraokeCheck, ShortcutCheck, MtpCheck,
                 ExtractCheck, BridgeCheck, AssetAgreement, UpdateCheck, DependencyAgreement;
        RadioButton UpdateRadio, ExpressRadio, CustomRadio, CloudRadio;
        Border UpdateSummary, ExpressSummary, CloudOptions, CustomOptions, AssetOptions;
        ProgressBar InstallProgress;

        public SetupWindow()
        {
            window = Ui.Load<Window>("Setup.xaml");
            BindControls();

            var meta = Assembly.GetExecutingAssembly().GetCustomAttributes<AssemblyMetadataAttribute>().ToDictionary(a => a.Key, a => a.Value ?? "");
            meta.TryGetValue("JunPinnedRef", out pinnedRef);
            meta.TryGetValue("JunPinnedSha", out pinnedSha);
            pinnedRef = pinnedRef ?? "";
            pinnedSha = pinnedSha ?? "";

            foreach (var (label, reference) in ModelChoices)
                ModelCombo.Items.Add(new ComboBoxItem { Content = label, Tag = reference });

            hw = Hardware.Detect();
            recommendedModel = hw.RecommendedModel(false);
            SelectModel(recommendedModel);
            var recommendedLabel = ModelChoices.FirstOrDefault(c => c.Ref == recommendedModel).Label;
            var versionLine = pinnedRef.Length > 0 ? $"Jun OS {pinnedRef} (this installer's version)" : "Stable release channel";
            if (pinnedRef.Length > 0)
            {
                ChannelPanel.Visibility = Visibility.Collapsed;
                window.Title = $"{Title} {pinnedRef}";
                HeaderSubtitle.Text = "Setup " + pinnedRef;
            }
            using (var icon = Assembly.GetExecutingAssembly().GetManifestResourceStream("jun.ico"))
                if (icon != null) HeaderIcon.Source = BitmapFrame.Create(icon, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
            ExpressSummaryText.Text = $"{versionLine}\nllama.cpp with {recommendedLabel}\nVoice conversation and karaoke enabled\nMulti-token prediction on, draft depth measured after install\nJun OS shortcut on the desktop and in the Start menu\nLive2D recovery from your game on the next page";

            HardwareText.Text = hw.Summary();
            TensorParallelCheck.Visibility = Ui.Show(hw.Vendor == "nvidia" && hw.MemoryMb.Count >= 2);
            TensorParallelHint.Visibility = TensorParallelCheck.Visibility;

            InstallLocation.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), DefaultFolder);

            pages = new[] { WelcomePage, OptionsPage, AssetsPage, ReviewPage, InstallPage };
            rail = new[] { RailLocation, RailOptions, RailGame, RailReview, RailInstall };
            pollTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(150) };
            pollTimer.Tick += (s, e) => Poll();

            WireEvents();
            UpdateMode();
            UpdateProviderPanels();
            SetPage(0);
            Ui.FitWorkArea(window);
        }

        public void Run() => new Application().Run(window);

        void BindControls()
        {
            foreach (var field in GetType().GetFields(BindingFlags.Instance | BindingFlags.NonPublic))
            {
                if (field.IsInitOnly || !typeof(FrameworkElement).IsAssignableFrom(field.FieldType)) continue;
                var control = window.FindName(field.Name) ?? throw new InvalidOperationException(field.Name + " is missing from Setup.xaml.");
                field.SetValue(this, control);
            }
        }

        static Brush Hex(string color) => (Brush)new BrushConverter().ConvertFromString(color);

        static string SelectedTag(ComboBox combo) => (combo.SelectedItem as ComboBoxItem)?.Tag as string ?? "";

        static void SelectTag(ComboBox combo, string tag)
        {
            foreach (ComboBoxItem item in combo.Items)
                if ((item.Tag as string) == tag) { combo.SelectedItem = item; return; }
        }

        void SelectModel(string modelRef)
        {
            foreach (ComboBoxItem item in ModelCombo.Items)
                if ((item.Tag as string) == modelRef) { ModelCombo.SelectedItem = item; return; }
            ModelCombo.SelectedIndex = ModelCombo.Items.Count - 1;
        }

        string Env(string key) => EnvFile.Get(existingEnv, key);

        string ExistingModel()
        {
            if (Env("LLAMACPP_MODEL_HF").Length > 0) return "hf.co/" + Env("LLAMACPP_MODEL_HF");
            if (Env("OLLAMA_MODELS_TO_PULL").Length > 0) return Env("OLLAMA_MODELS_TO_PULL").Split(',')[0].Trim();
            return "";
        }

        static bool IsManagedLlamaUrl(string url) =>
            string.IsNullOrEmpty(url) || Regex.IsMatch(url, @"://(127\.0\.0\.1:8081|llamacpp:8080)", RegexOptions.IgnoreCase);

        void SetCustomFromEnv()
        {
            if (Env("AI_PROVIDER").Length == 0) return;
            var provider = Env("AI_PROVIDER").ToLowerInvariant();
            if (provider == "llamacpp" || provider == "openai-compatible" || provider == "ollama") SelectTag(ProviderCombo, provider);
            if (Env("JUN_CHANNEL").Length > 0) SelectTag(ChannelCombo, Env("JUN_CHANNEL"));
            var model = ExistingModel();
            if (model.Length > 0) SelectModel(model);
            if (Env("OPENAI_COMPAT_MODEL").Length > 0) CompatModel.Text = Env("OPENAI_COMPAT_MODEL");
            if (Env("OPENAI_COMPAT_BASE_URL").Length > 0) CompatUrl.Text = Env("OPENAI_COMPAT_BASE_URL");
            if (provider == "llamacpp" && !IsManagedLlamaUrl(Env("LLAMACPP_URL"))) LlamaUrl.Text = Env("LLAMACPP_URL");
            var voice = EnvFile.IsOn(Env("VOICE"), true);
            VoiceCheck.IsChecked = voice;
            KaraokeCheck.IsChecked = voice && EnvFile.IsOn(Env("KARAOKE"), false);
            KaraokeCheck.Visibility = Ui.Show(voice);
            ShortcutCheck.IsChecked = EnvFile.IsOn(Env("JUN_SHORTCUTS"), true);
            TensorParallelCheck.IsChecked = EnvFile.IsOn(Env("TENSOR_PARALLEL"), false);
        }

        void UseExistingSettings(string path)
        {
            existingEnv = EnvFile.Read(path);
            var found = Env("AI_PROVIDER").Length > 0;
            UpdateRadio.Visibility = Ui.Show(found);
            if (!found)
            {
                if (Ui.On(UpdateRadio.IsChecked)) ExpressRadio.IsChecked = true;
                UpdateMode();
                return;
            }
            var voice = EnvFile.IsOn(Env("VOICE"), true);
            var karaoke = voice && EnvFile.IsOn(Env("KARAOKE"), false);
            var model = ExistingModel();
            var modelLine = Env("AI_PROVIDER") == "openai-compatible" ? Env("OPENAI_COMPAT_MODEL")
                : model.Length > 0 ? Regex.Replace(model, @"^hf\.co/efficiencyx/", "", RegexOptions.IgnoreCase) : "";
            var lines = new List<string> { "Provider: " + Env("AI_PROVIDER") };
            if (modelLine.Length > 0) lines.Add("Model: " + modelLine);
            lines.Add($"Voice {OnOff(voice)}, karaoke {OnOff(karaoke)}, game bridge {OnOff(EnvFile.IsOn(Env("GAME_BRIDGE"), false))}");
            lines.Add("Only the code moves. Chats, memories, accounts and .env stay as they are. Custom starts from these settings too.");
            UpdateSummaryText.Text = string.Join("\n", lines);

            UpdateCheck.IsChecked = EnvFile.IsOn(Env("UPDATE_CHECK"), true);
            BridgeCheck.IsChecked = EnvFile.IsOn(Env("GAME_BRIDGE"), false);
            if (Env("JUN_GAME_DIR").Length > 0) GameLocation.Text = Env("JUN_GAME_DIR");
            if (Directory.Exists(Path.Combine(path, "webapp", "assets"))) ExtractCheck.IsChecked = false;
            UpdateAssetOptions();
            UpdateRadio.IsChecked = true;
            UpdateMode();
        }

        static string OnOff(bool on) => on ? "on" : "off";

        void UpdateMode()
        {
            var update = Ui.On(UpdateRadio.IsChecked);
            var custom = Ui.On(CustomRadio.IsChecked);
            var cloud = Ui.On(CloudRadio.IsChecked);
            UpdateSummary.Visibility = Ui.Show(update);
            LanguagePanel.Visibility = Ui.Show(!update);
            ClonePanel.Visibility = LanguagePanel.Visibility;
            ExpressSummary.Visibility = Ui.Show(!(custom || cloud || update));
            CustomOptions.Visibility = Ui.Show(custom);
            CloudOptions.Visibility = Ui.Show(cloud);
            if (custom) return;
            ProviderCombo.SelectedIndex = 0;
            SelectModel(recommendedModel);
            TensorParallelCheck.IsChecked = false;
            VoiceCheck.IsChecked = true;
            KaraokeCheck.IsChecked = true;
            ShortcutCheck.IsChecked = true;
            KaraokeCheck.Visibility = Visibility.Visible;
            MtpCheck.IsChecked = true;
            MtpDepthPanel.Visibility = Visibility.Visible;
            SetCustomFromEnv();
        }

        void UpdateProviderPanels()
        {
            var provider = SelectedTag(ProviderCombo);
            CompatPanel.Visibility = Ui.Show(provider == "openai-compatible");
            LlamaPanel.Visibility = Ui.Show(provider == "llamacpp");
            var managedLocal = provider == "ollama" || (provider == "llamacpp" && LlamaUrl.Text.Trim().Length == 0);
            LocalModelPanel.Visibility = Ui.Show(managedLocal);
            TensorParallelCheck.Visibility = Ui.Show(managedLocal && hw.MemoryMb.Count >= 2);
            TensorParallelHint.Visibility = TensorParallelCheck.Visibility;
            MtpCheck.Visibility = Ui.Show(managedLocal);
            if (managedLocal) return;
            TensorParallelCheck.IsChecked = false;
            MtpCheck.IsChecked = false;
            MtpDepthPanel.Visibility = Visibility.Collapsed;
        }

        string ResolveInstallLocation()
        {
            var raw = InstallLocation.Text.Trim();
            if (raw.Length == 0) throw new UserError("Choose an installation folder.");
            string path;
            try { path = Path.GetFullPath(Environment.ExpandEnvironmentVariables(raw)); }
            catch { throw new UserError("The installation folder is not a valid Windows path."); }
            if (Directory.Exists(path) && !Directory.Exists(Path.Combine(path, ".git")) && Directory.EnumerateFileSystemEntries(path).Any())
                throw new UserError("The selected folder is not empty and is not an existing Jun repository. Choose an empty folder.");
            return path;
        }

        Dictionary<string, string> CloudValues()
        {
            var values = new Dictionary<string, string>();
            foreach (var raw in Regex.Split(CloudLines.Text, "\r?\n"))
            {
                var line = raw.Trim();
                var eq = line.IndexOf('=');
                if (eq < 1) continue;
                var key = line.Substring(0, eq);
                if (CloudKeys.Contains(key)) values[key] = line.Substring(eq + 1);
            }
            return values;
        }

        static string CloudUrl(Dictionary<string, string> cloud) =>
            EnvFile.Get(cloud, EnvFile.Get(cloud, "AI_PROVIDER") == "vllm" ? "VLLM_URL" : "OLLAMA_URL");

        void ValidateOptions()
        {
            if (Ui.On(UpdateRadio.IsChecked)) return;
            if (Ui.On(CloudRadio.IsChecked))
            {
                if (CloudLines.Text.Trim().Length > 0 && CloudUrl(CloudValues()).Length == 0)
                    throw new UserError("Those lines have no AI_PROVIDER and URL in them. Copy everything Step 3 printed, or leave the box empty.");
                return;
            }
            var provider = SelectedTag(ProviderCombo);
            if (provider == "openai-compatible")
            {
                if (!Regex.IsMatch(CompatUrl.Text.Trim(), "^https?://", RegexOptions.IgnoreCase))
                    throw new UserError("Enter the server address, starting with https:// or http://.");
                if (string.IsNullOrWhiteSpace(CompatModel.Text))
                    throw new UserError("Enter a model ID.");
            }
            var llama = LlamaUrl.Text.Trim();
            if (provider == "llamacpp" && llama.Length > 0 && !Regex.IsMatch(llama, "^https?://", RegexOptions.IgnoreCase))
                throw new UserError("The llama-server URL must begin with http:// or https://.");
        }

        void ValidateAssets()
        {
            if (!Ui.On(ExtractCheck.IsChecked) && !Ui.On(BridgeCheck.IsChecked)) return;
            if (Ui.On(ExtractCheck.IsChecked) && !Ui.On(AssetAgreement.IsChecked))
                throw new UserError("Confirm the personal-use asset agreement to enable recovery.");
            var game = GameLocation.Text.Trim();
            if (game.Length > 0 && !Directory.Exists(game) && !File.Exists(game))
                throw new UserError("The selected game folder does not exist.");
        }

        sealed class SetupValues
        {
            public bool Update, Express, Cloud, TensorParallel, Voice, Karaoke, Shortcuts, Mtp, Extract, Bridge;
            public string Channel, Provider, Model, Language, HfToken, MtpDepth;
        }

        SetupValues Values()
        {
            var update = Ui.On(UpdateRadio.IsChecked);
            var express = Ui.On(ExpressRadio.IsChecked);
            var cloud = Ui.On(CloudRadio.IsChecked);
            return new SetupValues
            {
                Update = update,
                Express = express,
                Cloud = cloud,
                // Express and Cloud leave it to install.ps1: stable for a new
                // folder, whatever an existing install already follows.
                Channel = express || cloud || pinnedRef.Length > 0 ? "" : SelectedTag(ChannelCombo),
                Provider = update ? Env("AI_PROVIDER") : cloud ? "cloud" : express ? "llamacpp" : SelectedTag(ProviderCombo),
                Model = express ? recommendedModel : SelectedTag(ModelCombo),
                Language = SelectedTag(LanguageCombo),
                HfToken = Ui.On(CloneCheck.IsChecked) ? HfTokenBox.Password.Trim() : "",
                TensorParallel = !express && !cloud && Ui.On(TensorParallelCheck.IsChecked),
                Voice = cloud ? Ui.On(CloudVoiceCheck.IsChecked) : express || Ui.On(VoiceCheck.IsChecked),
                Karaoke = cloud ? Ui.On(CloudKaraokeCheck.IsChecked) : express || Ui.On(KaraokeCheck.IsChecked),
                Shortcuts = express || cloud || Ui.On(ShortcutCheck.IsChecked),
                Mtp = !cloud && (express || Ui.On(MtpCheck.IsChecked)),
                MtpDepth = SelectedTag(MtpDepthCombo),
                Extract = Ui.On(ExtractCheck.IsChecked),
                Bridge = Ui.On(BridgeCheck.IsChecked),
            };
        }

        void UpdateReview()
        {
            var v = Values();
            var path = ResolveInstallLocation();
            var pinned = pinnedRef.Length > 0 ? pinnedRef + ", pinned" : null;
            if (v.Update)
            {
                ShowReview(new[]
                {
                    ("Folder", path),
                    ("Setup", "Update, settings from .env"),
                    ("Version", pinned ?? "The channel this install already follows"),
                    ("Live2D", v.Extract ? "Recover from your game copy" : "Keep what is there"),
                    ("Game bridge", v.Bridge ? "On, the mod gets updated" : "Off"),
                });
                return;
            }
            string modelText;
            if (v.Cloud)
            {
                var url = CloudUrl(CloudValues());
                modelText = url.Length > 0 ? "On the notebook, at " + url : "On the notebook, link goes in .env later";
            }
            else if (v.Provider == "openai-compatible") modelText = CompatModel.Text.Trim();
            else if (v.Provider == "llamacpp" && LlamaUrl.Text.Trim().Length > 0) modelText = "Existing server at " + LlamaUrl.Text.Trim();
            else modelText = Regex.Replace(v.Model, @"^hf\.co/efficiencyx/", "", RegexOptions.IgnoreCase);

            var providerNames = new Dictionary<string, string>
            {
                ["ollama"] = "Ollama (local)",
                ["openai-compatible"] = "OpenAI-compatible server",
                ["llamacpp"] = "llama.cpp (local)",
                ["cloud"] = "Your Colab or Kaggle notebook",
            };
            var version = pinned ?? (v.Channel.Length > 0 ? char.ToUpper(v.Channel[0]) + v.Channel.Substring(1) + " channel" : "Stable channel");
            var rows = new List<(string, string)>
            {
                ("Folder", path),
                ("Setup", v.Express ? "Express" : v.Cloud ? "Cloud inference" : "Custom"),
                ("Version", version),
                ("Language", (LanguageCombo.SelectedItem as ComboBoxItem)?.Content as string),
                ("Provider", EnvFile.Get(providerNames, v.Provider)),
                ("Model", modelText),
                ("Voice", v.Voice ? "On" : "Off"),
                ("Karaoke", v.Karaoke ? "On" : "Off"),
                ("Cloning", v.Voice && v.HfToken.Length > 0 ? "On, token checked during install" : "Off"),
                ("Shortcut", v.Shortcuts ? "Desktop and Start menu" : "None"),
                ("Live2D", v.Extract ? "Recover from your game copy" : "Use placeholders for now"),
                ("Game bridge", v.Bridge ? "On" : "Off"),
            };
            if (v.TensorParallel) rows.Add(("Multi-GPU", "On"));
            if (v.Mtp) rows.Add(("MTP", $"On (depth: {v.MtpDepth})"));
            ShowReview(rows);
        }

        void ShowReview(IEnumerable<(string Label, string Value)> rows)
        {
            ReviewGrid.Children.Clear();
            ReviewGrid.RowDefinitions.Clear();
            foreach (var (label, value) in rows)
            {
                var row = ReviewGrid.RowDefinitions.Count;
                ReviewGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
                var name = new TextBlock { Text = label, Foreground = StepDone, Margin = new Thickness(0, 0, 28, 10) };
                var text = new TextBlock { Text = value ?? "", TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 10) };
                Grid.SetRow(name, row);
                Grid.SetRow(text, row);
                Grid.SetColumn(text, 1);
                ReviewGrid.Children.Add(name);
                ReviewGrid.Children.Add(text);
            }
        }

        void SetPage(int index)
        {
            for (var i = 0; i < pages.Length; i++) pages[i].Visibility = Ui.Show(i == index);
            pageIndex = index;
            for (var i = 0; i < rail.Length; i++)
            {
                rail[i].Tag = i < index ? "\u2713" : (i + 1).ToString();
                rail[i].Foreground = i == index ? StepCurrent : i < index ? StepDone : StepAhead;
                rail[i].Background = i == index ? StepCurrentBack : Brushes.Transparent;
                rail[i].FontWeight = i == index ? FontWeights.SemiBold : FontWeights.Normal;
                rail[i].IsEnabled = i < index && index < 4;
            }
            BackButton.IsEnabled = index > 0 && index < 4;
            BackButton.Visibility = Ui.Show(index < 4);
            NextButton.Visibility = Ui.Show(index < 4);
            NextButton.Content = index == 3 ? "Install" : "Next";
            NextButton.IsEnabled = index != 3 || Ui.On(DependencyAgreement.IsChecked);
        }

        static string BrowseForFolder(string description, string initialPath)
        {
            using (var dialog = new Forms.FolderBrowserDialog { Description = description, ShowNewFolderButton = true })
            {
                if (!string.IsNullOrEmpty(initialPath) && Directory.Exists(initialPath)) dialog.SelectedPath = initialPath;
                return dialog.ShowDialog() == Forms.DialogResult.OK ? dialog.SelectedPath : null;
            }
        }

        static readonly Regex Ansi = new Regex("\u001b\\[[0-9;]*[A-Za-z]");
        static readonly Regex Marker = new Regex(@"^[▸✓⚠✗]\s*(.+)$");
        static readonly Regex StepWord = new Regex(@"^(install|download|clone|update|configure|check|set up|starting|tune)\b", RegexOptions.IgnoreCase);

        void AddInstallerLine(string line)
        {
            if (string.IsNullOrWhiteSpace(line)) return;
            var plain = Ansi.Replace(line, "");
            InstallLog.AppendText(plain + Environment.NewLine);
            InstallLog.ScrollToEnd();
            var trimmed = plain.Trim();
            var m = Marker.Match(trimmed);
            if (m.Success) InstallStatus.Text = m.Groups[1].Value;
            else if (StepWord.IsMatch(trimmed)) InstallStatus.Text = trimmed;
        }

        string JunUrl() => "https://127.0.0.1:" + EnvFile.Get(EnvFile.Read(installPath ?? ""), "JUN_PORT", "8080").Trim();

        void CompleteInstallation(int exitCode)
        {
            installing = false;
            DeleteTempInstaller();
            InstallProgress.IsIndeterminate = false;
            InstallProgress.Value = exitCode == 0 ? 100 : 0;
            CancelButton.Content = "Close";
            CompletionActions.Visibility = Visibility.Visible;
            if (exitCode == 0)
            {
                InstallHeading.Text = "Jun OS is ready";
                InstallStatus.Text = "Open it any time at " + JunUrl();
                RailInstall.Tag = "\u2713";
                OpenSiteButton.IsEnabled = true;
            }
            else
            {
                InstallHeading.Text = "Installation needs attention";
                InstallStatus.Text = $"The installer exited with code {exitCode}. The log below says what went wrong. Fix that and run this installer again, it picks up where it stopped.";
                RailInstall.Tag = "!";
                ShowLog(true);
                OpenSiteButton.IsEnabled = false;
            }
        }

        void Poll()
        {
            if (output != null)
                while (output.Lines.TryDequeue(out var line)) AddInstallerLine(line);
            if (process == null || !process.HasExited) return;
            // NO WaitForExit(). it waits for the pipe too, and php/caddy/ollama
            // inherited it and never close it. froze the window after every install
            pollTimer.Stop();
            if (installing) CompleteInstallation(process.ExitCode);
        }

        bool ConfirmStopInstallation(string text, string title)
        {
            if (!Ui.Ask(window, text, title, MessageBoxImage.Warning)) return false;
            PowerShell.KillTree(process);
            installing = false;
            DeleteTempInstaller();
            return true;
        }

        string WriteTempInstaller()
        {
            var temp = Path.Combine(Path.GetTempPath(), $"jun-install-{Process.GetCurrentProcess().Id}.ps1");
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("install.ps1"))
            using (var file = File.Create(temp))
            {
                if (stream == null) throw new InvalidOperationException("install.ps1 is missing from this build.");
                stream.CopyTo(file);
            }
            tempInstaller = temp;
            return temp;
        }

        void DeleteTempInstaller()
        {
            if (tempInstaller == null) return;
            try { File.Delete(tempInstaller); } catch { }
            tempInstaller = null;
        }

        void StartInstallation()
        {
            var v = Values();
            installPath = ResolveInstallLocation();
            var parent = Path.GetDirectoryName(installPath);
            if (string.IsNullOrEmpty(parent)) throw new UserError("Choose an installation folder below the drive root.");
            Directory.CreateDirectory(parent);

            // NOT the exe's folder: it can sit on a read only stick or in
            // Downloads, and install.ps1 writes next to its working dir.
            var info = PowerShell.Hidden(WriteTempInstaller(), parent);
            var env = info.EnvironmentVariables;
            foreach (var key in ManagedKeys.Concat(CloudKeys)) env.Remove(key);

            env["JUN_YES"] = "1";
            env["JUN_DIR"] = installPath;
            if (v.Channel.Length > 0) env["JUN_CHANNEL"] = v.Channel;
            if (pinnedRef.Length > 0)
            {
                env["JUN_REF"] = pinnedRef;
                env["JUN_PIN_SHA"] = pinnedSha;
            }
            env["JUN_REUSE"] = v.Update ? "1" : "0";
            if (!v.Update)
            {
                env["JUN_PROVIDER"] = v.Provider;
                env["JUN_MODEL"] = v.Model;
                env["JUN_LANG"] = v.Language;
                if (v.Voice && v.HfToken.Length > 0) env["JUN_HF_TOKEN"] = v.HfToken;
                env["JUN_TENSOR_PARALLEL"] = OnOff(v.TensorParallel);
                env["VOICE"] = OnOff(v.Voice);
                env["JUN_KARAOKE"] = OnOff(v.Karaoke);
                env["JUN_MTP"] = OnOff(v.Mtp);
                env["JUN_MTP_DEPTH"] = v.MtpDepth;
                env["JUN_SHORTCUTS"] = OnOff(v.Shortcuts);
            }
            env["JUN_EXTRACT"] = OnOff(v.Extract);
            env["JUN_BRIDGE"] = v.Bridge ? "1" : "0";
            env["JUN_UPDATE_CHECK"] = OnOff(Ui.On(UpdateCheck.IsChecked));
            env["JUN_BOOTSTRAP_WINGET"] = "1";

            var game = GameLocation.Text.Trim();
            if ((v.Extract || v.Bridge) && game.Length > 0) env["JUN_GAME_DIR"] = game;
            if (!v.Update && v.Provider == "openai-compatible")
            {
                env["OPENAI_COMPAT_BASE_URL"] = CompatUrl.Text.Trim();
                env["OPENAI_COMPAT_API_KEY"] = CompatKey.Password.Length > 0 ? CompatKey.Password : Env("OPENAI_COMPAT_API_KEY");
                env["OPENAI_COMPAT_MODEL"] = CompatModel.Text.Trim();
            }
            if (!v.Update && v.Provider == "llamacpp" && LlamaUrl.Text.Trim().Length > 0) env["LLAMACPP_URL"] = LlamaUrl.Text.Trim();
            if (v.Cloud)
            {
                env["JUN_CLOUD"] = "1";
                foreach (var pair in CloudValues()) env[pair.Key] = pair.Value;
            }

            process = new Process { StartInfo = info };
            output = new OutputQueue();
            output.Attach(process);
            if (!process.Start()) throw new UserError("Windows could not start the installer process.");
            installing = true;
            SetPage(4);
            AddInstallerLine("Installing to " + installPath);
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            pollTimer.Start();
        }

        void UpdateAssetOptions()
        {
            AssetOptions.Visibility = Ui.Show(Ui.On(ExtractCheck.IsChecked) || Ui.On(BridgeCheck.IsChecked));
            AssetAgreement.Visibility = Ui.Show(Ui.On(ExtractCheck.IsChecked));
        }

        void ShowLog(bool show)
        {
            InstallLog.Visibility = Ui.Show(show);
            DetailsButton.Content = show ? "Hide details" : "Show details";
            if (show) InstallLog.ScrollToEnd();
        }

        void WireEvents()
        {
            for (var i = 0; i < rail.Length; i++)
            {
                var target = i;
                rail[i].Click += (s, e) =>
                {
                    if (target < pageIndex && pageIndex < 4) SetPage(target);
                };
            }
            DetailsButton.Click += (s, e) => ShowLog(InstallLog.Visibility != Visibility.Visible);
            BrowseInstallButton.Click += (s, e) =>
            {
                var selected = BrowseForFolder("Choose the Jun OS installation folder", InstallLocation.Text.Trim());
                if (selected != null) InstallLocation.Text = selected;
            };
            BrowseGameButton.Click += (s, e) =>
            {
                var selected = BrowseForFolder("Choose the My Dystopian Robot Girlfriend folder", GameLocation.Text.Trim());
                if (selected != null) GameLocation.Text = selected;
            };
            foreach (var radio in new[] { UpdateRadio, ExpressRadio, CustomRadio, CloudRadio })
                radio.Checked += (s, e) => UpdateMode();
            ProviderCombo.SelectionChanged += (s, e) => UpdateProviderPanels();
            LlamaUrl.TextChanged += (s, e) => UpdateProviderPanels();
            TensorParallelCheck.Click += (s, e) => SelectModel(hw.RecommendedModel(Ui.On(TensorParallelCheck.IsChecked)));
            CloneCheck.Click += (s, e) => CloneDetails.Visibility = Ui.Show(Ui.On(CloneCheck.IsChecked));
            VoiceCheck.Click += (s, e) =>
            {
                var on = Ui.On(VoiceCheck.IsChecked);
                KaraokeCheck.Visibility = Ui.Show(on);
                if (!on) KaraokeCheck.IsChecked = false;
            };
            CloudVoiceCheck.Click += (s, e) =>
            {
                var on = Ui.On(CloudVoiceCheck.IsChecked);
                CloudKaraokeCheck.Visibility = Ui.Show(on);
                if (!on) CloudKaraokeCheck.IsChecked = false;
            };
            MtpCheck.Click += (s, e) => MtpDepthPanel.Visibility = Ui.Show(Ui.On(MtpCheck.IsChecked));
            ExtractCheck.Click += (s, e) => UpdateAssetOptions();
            BridgeCheck.Click += (s, e) => UpdateAssetOptions();
            DependencyAgreement.Click += (s, e) =>
            {
                if (pageIndex == 3) NextButton.IsEnabled = Ui.On(DependencyAgreement.IsChecked);
            };
            BackButton.Click += (s, e) =>
            {
                if (pageIndex > 0 && pageIndex < 4) SetPage(pageIndex - 1);
            };
            NextButton.Click += (s, e) =>
            {
                try
                {
                    switch (pageIndex)
                    {
                        case 0: UseExistingSettings(ResolveInstallLocation()); SetPage(1); break;
                        case 1: ValidateOptions(); SetPage(2); break;
                        case 2: ValidateAssets(); UpdateReview(); SetPage(3); break;
                        case 3:
                            if (!Ui.On(DependencyAgreement.IsChecked))
                                throw new UserError("Confirm installation of missing prerequisites before continuing.");
                            StartInstallation();
                            break;
                    }
                }
                catch (Exception ex)
                {
                    Ui.Message(window, ex.Message, Title);
                }
            };
            CancelButton.Click += (s, e) =>
            {
                if (installing && !ConfirmStopInstallation("Installation is still running. Stop it now?", "Cancel installation")) return;
                window.Close();
            };
            OpenFolderButton.Click += (s, e) => Ui.OpenFolder(installPath);
            OpenSiteButton.Click += (s, e) => Ui.OpenUrl(JunUrl());
            window.Closing += (s, e) =>
            {
                if (installing && !ConfirmStopInstallation("Installation is still running. Stop it and close setup?", "Close Jun OS Setup"))
                    e.Cancel = true;
            };
            window.Closed += (s, e) => DeleteTempInstaller();
        }
    }

    sealed class UserError : Exception
    {
        public UserError(string message) : base(message) { }
    }

    static class Program
    {
        [STAThread]
        static void Main() => new SetupWindow().Run();
    }
}
