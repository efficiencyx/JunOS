using System;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Markup;

namespace Jun
{
    static class Ui
    {
        // XAML is loaded at runtime, no BAML compile, so it builds on any OS
        public static T Load<T>(string resource) where T : class
        {
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
            {
                if (stream == null) throw new InvalidOperationException(resource + " is missing from the build.");
                return (T)XamlReader.Load(stream);
            }
        }

        public static T Find<T>(FrameworkElement root, string name) where T : class =>
            root.FindName(name) as T ?? throw new InvalidOperationException(name + " is missing from the XAML.");

        public static Visibility Show(bool visible) => visible ? Visibility.Visible : Visibility.Collapsed;

        public static bool On(bool? isChecked) => isChecked == true;

        public static void Message(Window owner, string text, string title, MessageBoxImage icon = MessageBoxImage.Information) =>
            MessageBox.Show(owner, text, title, MessageBoxButton.OK, icon);

        public static bool Ask(Window owner, string text, string title, MessageBoxImage icon = MessageBoxImage.Question) =>
            MessageBox.Show(owner, text, title, MessageBoxButton.YesNo, icon) == MessageBoxResult.Yes;

        public static void OpenFolder(string path)
        {
            if (!string.IsNullOrEmpty(path) && Directory.Exists(path))
                System.Diagnostics.Process.Start("explorer.exe", "\"" + path + "\"");
        }

        public static void OpenUrl(string url) =>
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true });

        public static void FitWorkArea(Window window)
        {
            var work = SystemParameters.WorkArea;
            if (window.Height > work.Height) window.Height = work.Height;
        }
    }
}
