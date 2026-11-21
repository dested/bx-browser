// --gpu adapter parsing and choice (no browser, no DXGI): the probe's lines in,
// the adapter and Chrome switch out. Captured from the RTX 4090 + UHD 770 box.
import { describe, expect, test } from "bun:test";
import { launchArgs } from "../src/client.ts";
import { chooseAdapter, GpuError, parseAdapters } from "../src/daemon/gpu.ts";

// Intel enumerated first in the OS order is what broke WebGL; DXGI's
// preference orders still rank the 4090 high-performance.
const PROBE = [
  "2\t0\t0\t74913\t4318\tNVIDIA GeForce RTX 4090",
  "2\t1\t0\t110251\t32902\tIntel(R) UHD Graphics 770",
  "2\t2\t0\t1140897212\t4318\tNVIDIA GeForce RTX 4090",
  "1\t0\t0\t110251\t32902\tIntel(R) UHD Graphics 770",
  "1\t1\t0\t74913\t4318\tNVIDIA GeForce RTX 4090",
  "1\t2\t0\t1140897212\t4318\tNVIDIA GeForce RTX 4090",
  "",
].join("\r\n");

describe("gpu", () => {
  const adapters = parseAdapters(PROBE);

  test("one adapter per LUID, ranked in both preference orders", () => {
    expect(adapters.map((a) => [a.luidLow, a.highPerfRank, a.lowPowerRank])).toEqual([
      [74913, 0, 1],
      [110251, 1, 0],
      [1140897212, 2, 2],
    ]);
  });

  test("keywords take the OS's pick; a name takes the highest-performance match", () => {
    expect(chooseAdapter("high-performance", adapters).arg).toBe("--use-adapter-luid=0,74913");
    expect(chooseAdapter("low-power", adapters).arg).toBe("--use-adapter-luid=0,110251");
    expect(chooseAdapter("NVIDIA", adapters).arg).toBe("--use-adapter-luid=0,74913");
    expect(chooseAdapter("4090", adapters).adapter.description).toBe("NVIDIA GeForce RTX 4090");
    expect(chooseAdapter("intel", adapters).arg).toBe("--use-adapter-luid=0,110251");
  });

  test("no match fails the launch and names what exists", () => {
    expect(() => chooseAdapter("radeon", adapters)).toThrow(GpuError);
    expect(() => chooseAdapter("radeon", adapters)).toThrow(/Intel\(R\) UHD Graphics 770/);
    expect(() => chooseAdapter("high-performance", [])).toThrow(GpuError);
  });

  test("daemon argv: --gpu beats BX_GPU; BX_CHROME_ARGS comes before --chrome-arg", () => {
    expect(launchArgs({ chromeArgs: [] }, {})).toEqual([]);
    expect(launchArgs({ chromeArgs: [] }, { BX_GPU: " nvidia " })).toEqual(["--gpu", "nvidia"]);
    expect(launchArgs({ gpu: "intel", chromeArgs: ["--b"] }, { BX_GPU: "nvidia", BX_CHROME_ARGS: " --a  junk " })).toEqual([
      "--gpu",
      "intel",
      "--chrome-arg",
      "--a",
      "--chrome-arg",
      "--b",
    ]);
  });
});
