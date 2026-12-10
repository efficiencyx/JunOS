using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Management;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace Jun.Setup
{
    sealed class Hardware
    {
        public string Vendor = "cpu";
        public List<string> Names = new List<string>();
        public List<int> MemoryMb = new List<int>();

        public static Hardware Detect()
        {
            var hw = new Hardware();
            try { hw.ReadNvidia(); } catch { hw = new Hardware(); }
            if (hw.Vendor == "cpu")
            {
                try { hw.ReadAmd(); } catch { }
            }
            return hw;
        }

        void ReadNvidia()
        {
            var info = new ProcessStartInfo("nvidia-smi", "--query-gpu=name,memory.total --format=csv,noheader,nounits")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            string output;
            try
            {
                using (var p = Process.Start(info))
                {
                    output = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(15000);
                }
            }
            catch (System.ComponentModel.Win32Exception)
            {
                return;
            }
            foreach (var row in output.Split('\n').Select(r => r.Trim()).Where(r => Regex.IsMatch(r, @",\s*\d+\s*$")))
            {
                var parts = row.Split(new[] { ',' }, 2);
                Names.Add(parts[0].Trim());
                MemoryMb.Add(int.Parse(parts[1].Trim()));
            }
            if (MemoryMb.Count > 0) Vendor = "nvidia";
        }

        void ReadAmd()
        {
            var cards = new List<ManagementBaseObject>();
            using (var search = new ManagementObjectSearcher("SELECT Name, PNPDeviceID, AdapterRAM FROM Win32_VideoController"))
                foreach (var card in search.Get())
                    if (Regex.IsMatch(Convert.ToString(card["Name"]) ?? "", "AMD|Radeon", RegexOptions.IgnoreCase))
                        cards.Add(card);
            if (cards.Count == 0) return;
            Vendor = "amd";
            Names = cards.Select(c => Convert.ToString(c["Name"])).Distinct().OrderBy(n => n, StringComparer.OrdinalIgnoreCase).ToList();
            MemoryMb = AmdMemoryMb(cards);
        }

        // AdapterRAM is 32 bit, every card past 4GB says 4095 MB. the real
        // size is qwMemorySize in the registry, found by PCI id (AdapterString
        // sized a 9070 XT as 4GB). same rules as Get-AmdMemoryMb in install.ps1
        static List<int> AmdMemoryMb(List<ManagementBaseObject> cards)
        {
            var entries = new List<(string MatchingDeviceId, string DriverDesc, ulong Bytes)>();
            using (var video = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Video"))
            {
                foreach (var guid in video?.GetSubKeyNames() ?? new string[0])
                {
                    using (var adapters = video.OpenSubKey(guid))
                    {
                        foreach (var name in adapters?.GetSubKeyNames() ?? new string[0])
                        {
                            if (!name.StartsWith("000")) continue;
                            using (var key = adapters.OpenSubKey(name))
                            {
                                if (key == null) continue;
                                entries.Add((Convert.ToString(key.GetValue("MatchingDeviceId")) ?? "",
                                             Convert.ToString(key.GetValue("DriverDesc")) ?? "",
                                             QwordOf(key.GetValue("HardwareInformation.qwMemorySize"))));
                            }
                        }
                    }
                }
            }

            const int capMb = 4095;
            var result = new List<int>();
            foreach (var card in cards)
            {
                var pnp = Convert.ToString(card["PNPDeviceID"]) ?? "";
                var m = Regex.Match(pnp, @"^PCI\\VEN_[0-9A-F]{4}&DEV_[0-9A-F]{4}", RegexOptions.IgnoreCase);
                var pci = m.Success ? m.Value : "";
                var name = Convert.ToString(card["Name"]) ?? "";
                var sizes = entries
                    .Where(e => (pci.Length > 0 && e.MatchingDeviceId.StartsWith(pci, StringComparison.OrdinalIgnoreCase)) ||
                                string.Equals(e.DriverDesc, name, StringComparison.OrdinalIgnoreCase))
                    .Where(e => e.Bytes > 0)
                    .Select(e => (int)(e.Bytes / (1024UL * 1024UL)))
                    .OrderByDescending(mb => mb)
                    .ToList();
                int? mb = sizes.Count > 0 ? sizes[0] : (int?)null;
                if (mb == null)
                {
                    var ram = Convert.ToUInt64(card["AdapterRAM"] ?? 0UL);
                    var wmiMb = (int)(ram / (1024UL * 1024UL));
                    if (ram > 0 && wmiMb < capMb) mb = wmiMb;
                }
                if (mb >= 1024) result.Add(mb.Value);
            }
            return result;
        }

        static ulong QwordOf(object value)
        {
            if (value is byte[] bytes) return bytes.Length >= 8 ? BitConverter.ToUInt64(bytes, 0) : 0;
            if (value == null) return 0;
            try { return Convert.ToUInt64(value); } catch { return 0; }
        }

        public string RecommendedModel(bool allGpus)
        {
            if (MemoryMb.Count == 0) return "hf.co/efficiencyx/Jun-LoRA-E2B-GGUF:Q6_K";
            var mb = allGpus ? MemoryMb.Sum() : MemoryMb.Max();
            if (mb >= 23500) return "hf.co/efficiencyx/Jun-LoRA-12B-GGUF:Q8_0";
            if (mb >= 15500) return "hf.co/efficiencyx/Jun-LoRA-12B-GGUF:Q6_K";
            if (mb >= 11500) return "hf.co/efficiencyx/Jun-LoRA-12B-GGUF:Q4_K_M";
            if (mb >= 9500) return "hf.co/efficiencyx/Jun-LoRA-E4B-GGUF:Q8_0";
            if (mb >= 7500) return "hf.co/efficiencyx/Jun-LoRA-E4B-GGUF:Q6_K";
            if (mb >= 4500) return "hf.co/efficiencyx/Jun-LoRA-E2B-GGUF:Q6_K";
            return "hf.co/efficiencyx/Jun-LoRA-E2B-GGUF:Q4_K_M";
        }

        public string Summary()
        {
            if (Vendor == "cpu")
                return "No NVIDIA or AMD GPU was detected. The CPU-friendly Jun E2B model is recommended; local inference will still work.";
            if (Vendor == "amd")
            {
                var names = string.Join(", ", Names);
                return MemoryMb.Count > 0
                    ? $"Detected {names} with {MemoryMb.Max()} MB VRAM. llama.cpp uses ROCm when the card supports it, Vulkan otherwise; a matching model has been selected."
                    : $"Detected {names}, but Windows did not report its VRAM reliably. The CPU-friendly Jun E2B model is selected; llama.cpp can still use Vulkan acceleration.";
            }
            var gpus = MemoryMb.Count == 1 ? "1 NVIDIA GPU" : $"{MemoryMb.Count} NVIDIA GPUs";
            return $"Detected {gpus}; the largest has {MemoryMb.Max()} MB VRAM. A matching model has been selected.";
        }
    }
}
