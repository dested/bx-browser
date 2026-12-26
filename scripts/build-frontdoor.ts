// Builds the native front door (dotnet/bx) for the system this runs on:
//   Windows: dist/bx.exe. Needs the .NET 10 SDK and the C++ build tools NativeAOT
//            links with.
//   Linux:   dist/linux/bx, in the .NET SDK container (needs docker, nothing else).
//            In a folder of its own, because Windows has dist/ on its PATH and Git
//            Bash would pick a file called `bx` over bx.exe. In WSL it also notes
//            where the Windows home is, which is how that build finds the daemons.
// Nothing here touches PATH or the global bx link.
//
//   bun scripts/build-frontdoor.ts [--rebuild]

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const started = performance.now();

function run(file: string, args: string[], env: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(file, args, { stdio: "inherit", windowsHide: true, env });
  if (result.error !== undefined) {
    console.error(`can't run ${file}: ${result.error.message}`);
    process.exit(3);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function done(target: string): void {
  const kb = Math.round(fs.statSync(target).size / 1024);
  console.log(`✓ ${target} (${kb} KB, ${((performance.now() - started) / 1000).toFixed(1)}s)`);
}

if (process.platform === "win32") buildWindows();
else if (process.platform === "linux") buildLinux();
else {
  console.error("only Windows and Linux have a native front door; macOS uses the Bun CLI.");
  process.exit(2);
}

function buildWindows(): void {
  const project = path.join(root, "dotnet", "bx", "bx.csproj");
  const publishDir = path.join(root, "dotnet", "bx", "bin", "publish");
  // The ILCompiler finds the linker through vcvarsall.bat, whose helpers call a
  // bare `vswhere.exe`; without its folder on PATH that output lands in the
  // linker's path and the link fails.
  const programFilesX86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const vswhereDir = path.join(programFilesX86, "Microsoft Visual Studio", "Installer");
  // No build servers and no node reuse: MSBuild nodes and VBCSCompiler left
  // running detached have no console, so the link step they run later (cmd for
  // vcvarsall, vswhere, link.exe) would each open a visible console window.
  const env = {
    ...process.env,
    PATH: `${process.env.PATH ?? ""}${path.delimiter}${vswhereDir}`,
    DOTNET_CLI_TELEMETRY_OPTOUT: "1",
    MSBUILDDISABLENODEREUSE: "1",
  };

  // --rebuild forces the compile, ILCompiler and link steps even when nothing
  // changed, by removing their outputs (single files, never a folder).
  if (process.argv.includes("--rebuild")) {
    const obj = path.join(root, "dotnet", "bx", "obj", "Release", "net10.0", "win-x64");
    for (const file of ["bx.dll", "bx.csproj.CoreCompileInputs.cache", path.join("native", "bx.obj")]) {
      fs.rmSync(path.join(obj, file), { force: true });
    }
  }

  const flags = ["--nologo", "-nodeReuse:false", "-p:UseSharedCompilation=false", "--disable-build-servers"];
  run("dotnet", ["publish", project, "-c", "Release", "-r", "win-x64", "-o", publishDir, ...flags], env);

  const target = path.join(root, "dist", "bx.exe");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(publishDir, "bx.exe"), target);
  done(target);
}

function buildLinux(): void {
  const out = path.join(root, "dist", "linux");
  fs.mkdirSync(out, { recursive: true });
  // Built on a copy inside the container, so the Windows build's obj/ (which names
  // Windows paths) stays out of it. The volume keeps NuGet's packages between builds.
  const build = [
    "mkdir /tmp/b && cp /src/*.cs /src/bx.csproj /tmp/b && cd /tmp/b",
    `dotnet publish bx.csproj -c Release -r linux-${process.arch === "arm64" ? "arm64" : "x64"} -o /tmp/p --nologo -v quiet`,
    // Replaced, not overwritten: a running bx keeps the file it started from.
    `cp /tmp/p/bx /out/bx.new && chown ${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0} /out/bx.new && chmod 755 /out/bx.new && mv -f /out/bx.new /out/bx`,
  ].join(" && ");
  run("docker", [
    "run",
    "--rm",
    ...["-v", `${path.join(root, "dotnet", "bx")}:/src:ro`, "-v", `${out}:/out`, "-v", "bx-nuget:/root/.nuget"],
    ...["-e", "DOTNET_CLI_TELEMETRY_OPTOUT=1", "-e", "DOTNET_NOLOGO=1"],
    "mcr.microsoft.com/dotnet/sdk:10.0-noble-aot",
    "sh",
    "-c",
    build,
  ]);
  noteWindowsHome();
  done(path.join(out, "bx"));
}

/** WSL only: ~/.bx/windows-home, e.g. /mnt/c/Users/me. */
function noteWindowsHome(): void {
  if (process.env.WSL_DISTRO_NAME === undefined) return;
  // From C:\: cmd complains on stderr about a \\wsl.localhost folder.
  const said = spawnSync("cmd.exe", ["/d", "/c", "echo %USERPROFILE%"], { encoding: "utf8", cwd: "/mnt/c" });
  const home = spawnSync("wslpath", ["-u", said.stdout?.trim() ?? ""], { encoding: "utf8" }).stdout?.trim() ?? "";
  if (!home.startsWith("/") || !fs.existsSync(home)) {
    console.error("can't tell where the Windows home folder is: put its path (like /mnt/c/Users/me) in ~/.bx/windows-home");
    return;
  }
  const file = path.join(os.homedir(), ".bx", "windows-home");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${home}\n`);
  console.log(`  Windows daemons: ${home}/.bx`);
}
