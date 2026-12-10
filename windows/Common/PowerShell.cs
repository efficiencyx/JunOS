using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace Jun
{
    static class PowerShell
    {
        // Sysnative is how a 32 bit process reaches the 64 bit System32, it only exists for one
        public static readonly string Exe = Resolve();

        static string Resolve()
        {
            var root = Environment.GetEnvironmentVariable("SystemRoot") ?? @"C:\Windows";
            foreach (var dir in new[] { "Sysnative", "System32" })
            {
                var path = Path.Combine(root, dir, @"WindowsPowerShell\v1.0\powershell.exe");
                if (File.Exists(path)) return path;
            }
            return "powershell.exe";
        }

        public static string FileArgs(string script, string extra = "") =>
            $"-NoProfile -ExecutionPolicy Bypass -File \"{script}\"" + (extra.Length > 0 ? " " + extra : "");

        public static ProcessStartInfo Hidden(string script, string workingDirectory, string extra = "") =>
            new ProcessStartInfo(Exe, FileArgs(script, extra))
            {
                WorkingDirectory = workingDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };

        public static void KillTree(Process process)
        {
            if (process == null || process.HasExited) return;
            try
            {
                var info = new ProcessStartInfo("taskkill.exe", $"/PID {process.Id} /T /F") { CreateNoWindow = true, UseShellExecute = false };
                using (var taskkill = Process.Start(info)) taskkill.WaitForExit();
            }
            catch
            {
                try { process.Kill(); } catch { }
            }
        }
    }

    // output callbacks land on pool threads. the UI drains this on its own timer.
    sealed class OutputQueue
    {
        public readonly ConcurrentQueue<string> Lines = new ConcurrentQueue<string>();

        public void Attach(Process process)
        {
            process.OutputDataReceived += OnData;
            process.ErrorDataReceived += OnData;
        }

        void OnData(object sender, DataReceivedEventArgs args)
        {
            if (args.Data != null) Lines.Enqueue(args.Data);
        }
    }
}
