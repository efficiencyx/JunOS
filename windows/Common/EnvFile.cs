using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;

namespace Jun
{
    static class EnvFile
    {
        static readonly Regex Line = new Regex("^([A-Z0-9_]+)=(.*)$", RegexOptions.IgnoreCase);

        public static Dictionary<string, string> Read(string folder)
        {
            var values = new Dictionary<string, string>();
            var file = Path.Combine(folder, ".env");
            if (!File.Exists(file)) return values;
            foreach (var line in File.ReadAllLines(file))
            {
                var m = Line.Match(line);
                if (m.Success) values[m.Groups[1].Value] = m.Groups[2].Value;
            }
            return values;
        }

        public static string Get(Dictionary<string, string> env, string key, string fallback = "") =>
            env.TryGetValue(key, out var v) && v.Length > 0 ? v : fallback;

        public static bool IsOn(string value, bool fallback) =>
            string.IsNullOrEmpty(value) ? fallback : Regex.IsMatch(value, "^(on|1|true|yes)$", RegexOptions.IgnoreCase);
    }
}
