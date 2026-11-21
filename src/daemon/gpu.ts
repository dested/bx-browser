// --gpu: put a profile's Chrome on a chosen GPU (Windows).
//
// Chrome's GPU process uses ONE D3D11 adapter for every WebGL context, picked
// from the OS's adapter order, so `powerPreference: 'high-performance'` can't
// leave it. On a desktop with an iGPU plus a discrete card that order can put
// the iGPU first (seen under Remote Desktop), and per-app Windows GPU
// preference didn't move it. What does: `--use-adapter-luid=<high>,<low>`
// (decimal), which pins ANGLE to one adapter. LUIDs are assigned at boot (and
// can change on a driver reset), so they're read from DXGI at every launch.
//
// Node runtime (daemon): node:* only.

import { execFile } from "node:child_process";

export interface GpuAdapter {
  description: string;
  vendorId: number;
  luidHigh: number;
  luidLow: number;
  /** Position in DXGI's high-performance order (0 = the OS's high-performance pick). */
  highPerfRank: number;
  /** Position in DXGI's minimum-power order (0 = the OS's low-power pick). */
  lowPowerRank: number;
}

export interface GpuChoice {
  adapter: GpuAdapter;
  /** The Chrome switch that pins it. */
  arg: string;
}

/** A --gpu value that can't be honoured; the launch fails with this message. */
export class GpuError extends Error {}

export const GPU_HELP =
  "--gpu takes high-performance, low-power, or part of an adapter name (nvidia, 4090, intel, radeon)";

// IDXGIFactory6::EnumAdapterByGpuPreference over raw vtable slots (no COM
// interop declarations to keep in sync): 29 on IDXGIFactory6, 10 = GetDesc1 on
// IDXGIAdapter1, 2 = Release. Prints one tab-separated line per hardware
// adapter per preference: pref, rank, luidHigh, luidLow, vendorId, description.
const CSHARP = String.raw`
using System;
using System.Runtime.InteropServices;
public static class BxDxgi {
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid riid, out IntPtr factory);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int QueryInterfaceFn(IntPtr self, ref Guid riid, out IntPtr obj);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate uint ReleaseFn(IntPtr self);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int EnumByPrefFn(IntPtr self, uint index, int pref, ref Guid riid, out IntPtr adapter);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int GetDesc1Fn(IntPtr self, IntPtr desc);
  static T Slot<T>(IntPtr obj, int slot) where T : class {
    IntPtr vtbl = Marshal.ReadIntPtr(obj);
    return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(vtbl, slot * IntPtr.Size), typeof(T));
  }
  public static string List() {
    Guid iidF1 = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
    Guid iidF6 = new Guid("c1b6694f-ff09-44a9-b03c-77900a0a1d17");
    Guid iidA1 = new Guid("29038f61-3839-4626-91fd-086879011a05");
    IntPtr f1, f6;
    int hr = CreateDXGIFactory1(ref iidF1, out f1);
    if (hr != 0) throw new Exception("CreateDXGIFactory1 failed: 0x" + hr.ToString("x8"));
    hr = Slot<QueryInterfaceFn>(f1, 0)(f1, ref iidF6, out f6);
    Slot<ReleaseFn>(f1, 2)(f1);
    if (hr != 0) throw new Exception("IDXGIFactory6 unavailable (needs Windows 10 1803+): 0x" + hr.ToString("x8"));
    var sb = new System.Text.StringBuilder();
    IntPtr desc = Marshal.AllocHGlobal(512);
    try {
      foreach (int pref in new int[] { 2, 1 }) {
        int rank = 0;
        for (uint i = 0; ; i++) {
          IntPtr a;
          if (Slot<EnumByPrefFn>(f6, 29)(f6, i, pref, ref iidA1, out a) != 0) break;
          int got = Slot<GetDesc1Fn>(a, 10)(a, desc);
          Slot<ReleaseFn>(a, 2)(a);
          if (got != 0) continue;
          int flags = Marshal.ReadInt32(desc, 304);
          if ((flags & 2) != 0) continue; // DXGI_ADAPTER_FLAG_SOFTWARE
          string name = Marshal.PtrToStringUni(desc, 128).TrimEnd('\0').Replace('\t', ' ');
          int vendor = Marshal.ReadInt32(desc, 256);
          uint luidLow = (uint)Marshal.ReadInt32(desc, 296);
          int luidHigh = Marshal.ReadInt32(desc, 300);
          sb.Append(pref).Append('\t').Append(rank++).Append('\t').Append(luidHigh).Append('\t').Append(luidLow)
            .Append('\t').Append(vendor).Append('\t').Append(name).Append('\n');
        }
      }
    } finally {
      Marshal.FreeHGlobal(desc);
      Slot<ReleaseFn>(f6, 2)(f6);
    }
    return sb.ToString();
  }
}
`;

const SCRIPT = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
Add-Type -TypeDefinition @'
${CSHARP}
'@
[Console]::Out.Write([BxDxgi]::List())`;

/** Parses the probe's lines into one entry per adapter (keyed by LUID). */
export function parseAdapters(out: string): GpuAdapter[] {
  const byLuid = new Map<string, GpuAdapter>();
  for (const line of out.split(/\r?\n/)) {
    const [pref, rank, high, low, vendor, ...name] = line.split("\t");
    if (pref === undefined || rank === undefined || high === undefined || low === undefined || vendor === undefined) {
      continue;
    }
    if (name.length === 0) continue;
    const key = `${high},${low}`;
    const adapter = byLuid.get(key) ?? {
      description: name.join(" ").trim(),
      vendorId: Number(vendor),
      luidHigh: Number(high),
      luidLow: Number(low),
      highPerfRank: Number.POSITIVE_INFINITY,
      lowPowerRank: Number.POSITIVE_INFINITY,
    };
    if (pref === "2") adapter.highPerfRank = Math.min(adapter.highPerfRank, Number(rank));
    if (pref === "1") adapter.lowPowerRank = Math.min(adapter.lowPowerRank, Number(rank));
    byLuid.set(key, adapter);
  }
  return [...byLuid.values()].sort((a, b) => a.highPerfRank - b.highPerfRank);
}

/**
 * Picks the adapter for a --gpu value: the OS's high-performance or low-power
 * pick, or the highest-performance adapter whose name contains the value
 * (case-insensitive). Throws a message that lists what exists.
 */
export function chooseAdapter(pref: string, adapters: GpuAdapter[]): GpuChoice {
  const want = pref.trim().toLowerCase();
  let adapter: GpuAdapter | undefined;
  if (want === "high-performance") {
    adapter = [...adapters].sort((a, b) => a.highPerfRank - b.highPerfRank)[0];
  } else if (want === "low-power") {
    adapter = [...adapters].sort((a, b) => a.lowPowerRank - b.lowPowerRank)[0];
  } else if (want.length > 0) {
    adapter = adapters.find((a) => a.description.toLowerCase().includes(want));
  }
  if (adapter === undefined) {
    const names = adapters.map((a) => a.description).join(", ") || "none";
    throw new GpuError(`no GPU matches --gpu "${pref}" (adapters: ${names}). ${GPU_HELP}`);
  }
  return { adapter, arg: `--use-adapter-luid=${adapter.luidHigh},${adapter.luidLow}` };
}

/** Reads the hardware adapters from DXGI (Windows only; ~1-2 s for PowerShell's compile). */
export function listAdapters(): Promise<GpuAdapter[]> {
  if (process.platform !== "win32") {
    return Promise.reject(new GpuError("--gpu is Windows-only (it pins Chrome's D3D11 adapter)"));
  }
  const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new GpuError(`reading GPU adapters failed: ${String(stderr).trim() || err.message}`));
          return;
        }
        resolve(parseAdapters(String(stdout)));
      },
    );
  });
}

/** listAdapters + chooseAdapter: what a launch with --gpu calls. */
export async function resolveGpu(pref: string): Promise<GpuChoice> {
  return chooseAdapter(pref, await listAdapters());
}
