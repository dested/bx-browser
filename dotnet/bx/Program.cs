// The native front door for the bx CLI: dist\bx.exe on Windows, dist/linux/bx on Linux.
//
// A single bx command costs a Bun start-up (~70 ms) before it does anything.
// This starts in a few ms, reads ~/.bx/run/<profile>.json, posts the whole
// command line to the daemon's POST /argv, and writes back the stdout, stderr
// and exit code the Bun CLI would have produced (src/argv/serve.ts renders
// them with the CLI's own code). Anything it can't serve runs
// `bun <repo>\src\cli.ts <args>` instead, with inherited stdio:
//   - no run file, or the connection is refused (no daemon: the CLI spawns one)
//   - a verb only the CLI runs (LocalVerbs, mirrored from src/argv/parse.ts)
//   - the daemon answers {"fallback":true}, or 400/401/404 (nothing ran)
// A request that reached the daemon is never re-sent, so an action can't run twice.
//
// In WSL the browsers and their daemons are Windows ones. The Linux build finds
// them through ~/.bx/windows-home (scripts/build-frontdoor.ts writes it), talks to
// them directly (localhost is shared), tells them which distro is calling so paths
// come and go in Linux form, and hands what it can't serve to bx.exe.

using System;
using System.Buffers;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text;
using System.Text.Json;

namespace Bx;

internal static partial class Program
{
    // Keep in step with LOCAL_VERBS in src/argv/parse.ts.
    private static readonly HashSet<string> LocalVerbs = new(StringComparer.Ordinal)
    {
        "run", "agent", "bench", "-", "do", "install-skill", "chrome", "profiles", "stop", "doctor", "gc", "help", "-h", "--help",
    };

    // Environment the daemon needs to render exactly as the CLI would.
    private static readonly string[] ForwardedEnv = ["BX_TIMING", "MSYSTEM", "EXEPATH", "CLAUDE_CODE_SESSION_ID"];

    // What the Windows side needs of our environment when bx.exe takes over: WSL passes on only what WSLENV names.
    private static readonly string[] HandedOver =
    [
        "CLAUDE_CODE_SESSION_ID", "BX_WSL", "BX_TIMING", "BX_GPU", "BX_CHROME_ARGS", "BX_IDLE_MINUTES", "BX_SNAP_DAYS", "BX_PROFILE_DAYS", "BX_CHROME_PORT",
    ];

    private const int FallbackCode = -1;

    /// <summary>`js -`: the caller's stdin, once read. A fallback has to hand it on.</summary>
    private static byte[]? s_stdin;

    /// <summary>The Windows user's home as this distro mounts it (/mnt/c/Users/me); null outside WSL.</summary>
    private static readonly string? WindowsHome = ReadWindowsHome();

    // Daemon deadlines are the real limit (drive and recordings set their own);
    // this only guarantees bx.exe can never hang forever on a wedged daemon.
    private const int SocketCeilingMs = 15 * 60 * 1000;

    private static int Main(string[] args)
    {
        var code = TryDaemon(args);
        if (code != FallbackCode) return code;
        return OperatingSystem.IsWindows() ? RunBun(args) : Replace(args);
    }

    private static string Home => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    private static string? ReadWindowsHome()
    {
        if (OperatingSystem.IsWindows()) return null;
        try
        {
            var path = File.ReadAllText(Path.Combine(Home, ".bx", "windows-home")).Trim();
            return path.Length == 0 ? null : path;
        }
        catch (IOException)
        {
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static string Distro => Environment.GetEnvironmentVariable("WSL_DISTRO_NAME") ?? "";

    /// <summary>The repo (or package) this binary was built into: dist\ on Windows, dist/linux/ on Linux.</summary>
    private static string Root
    {
        get
        {
            var home = Environment.GetEnvironmentVariable("BX_HOME");
            if (!string.IsNullOrEmpty(home)) return home;
            return Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, OperatingSystem.IsWindows() ? ".." : "../.."));
        }
    }

    /// <summary>Profile and verb, located the way extractGlobals does; null means "let the CLI decide".</summary>
    private static (string Profile, string Verb)? Locate(string[] args)
    {
        var profile = "default";
        string? verb = null;
        for (var i = 0; i < args.Length; i++)
        {
            var arg = args[i];
            if (arg == "--help" || arg == "-h") return null;
            if (arg == "--profile")
            {
                if (i + 1 >= args.Length) return null;
                profile = args[++i];
                continue;
            }
            // --chrome is --profile chrome (src/constants.ts CHROME_PROFILE); extractGlobals refuses the mixes.
            if (arg == "--chrome")
            {
                profile = "chrome";
                continue;
            }
            if (arg == "--deadline" || arg == "--gpu" || arg == "--chrome-arg")
            {
                i++;
                continue;
            }
            if (arg == "--headless" || arg == "--json" || arg == "--sound") continue;
            verb ??= arg;
        }
        if (verb is null || LocalVerbs.Contains(verb)) return null;
        return (profile, verb);
    }

    private static int TryDaemon(string[] args)
    {
        var located = Locate(args);
        if (located is null) return FallbackCode;
        var profile = located.Value.Profile;
        // Without a distro name the daemon can't tell where our paths are.
        if (WindowsHome is not null && Distro.Length == 0) return FallbackCode;

        var run = ReadRunFile(profile);
        if (run is null) return FallbackCode;
        var (port, token) = run.Value;

        using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp)
        {
            NoDelay = true,
            SendTimeout = SocketCeilingMs,
            ReceiveTimeout = SocketCeilingMs,
        };
        try
        {
            socket.Connect(new IPEndPoint(IPAddress.Loopback, port));
        }
        catch (SocketException)
        {
            // Nothing was sent: the CLI discovers or spawns a daemon and runs the command.
            return FallbackCode;
        }
        if (located.Value.Verb == "js" && args[^1] == "-")
        {
            using var stdin = new MemoryStream();
            Console.OpenStandardInput().CopyTo(stdin);
            s_stdin = stdin.ToArray();
        }

        byte[] response;
        try
        {
            socket.Send(BuildRequest(port, token, args));
            response = ReadToEnd(socket);
        }
        catch (SocketException e)
        {
            return Fail($"daemon unreachable for profile \"{profile}\": {e.Message}");
        }

        return HandleResponse(response, profile);
    }

    private static (int Port, string Token)? ReadRunFile(string profile)
    {
        byte[] raw;
        try
        {
            raw = File.ReadAllBytes(Path.Combine(WindowsHome ?? Home, ".bx", "run", profile + ".json"));
        }
        catch (IOException)
        {
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return null;
        }

        int? port = null;
        string? token = null;
        try
        {
            var reader = new Utf8JsonReader(raw);
            while (reader.Read())
            {
                if (reader.TokenType != JsonTokenType.PropertyName || reader.CurrentDepth != 1) continue;
                if (reader.ValueTextEquals("port"))
                {
                    reader.Read();
                    if (reader.TokenType == JsonTokenType.Number && reader.TryGetInt32(out var p)) port = p;
                }
                else if (reader.ValueTextEquals("token"))
                {
                    reader.Read();
                    if (reader.TokenType == JsonTokenType.String) token = reader.GetString();
                }
            }
        }
        catch (JsonException)
        {
            return null;
        }
        if (port is null || token is null) return null;
        return (port.Value, token);
    }

    private static byte[] BuildRequest(int port, string token, string[] args)
    {
        var body = new ArrayBufferWriter<byte>();
        using (var w = new Utf8JsonWriter(body))
        {
            w.WriteStartObject();
            w.WriteStartArray("argv");
            foreach (var arg in args) w.WriteStringValue(arg);
            w.WriteEndArray();
            w.WriteString("cwd", Environment.CurrentDirectory);
            w.WriteNumber("pid", Environment.ProcessId);
            if (WindowsHome is not null) w.WriteString("wsl", Distro);
            if (s_stdin is not null) w.WriteString("stdin", s_stdin);
            w.WriteStartObject("env");
            foreach (var key in ForwardedEnv)
            {
                var value = Environment.GetEnvironmentVariable(key);
                if (value is not null) w.WriteString(key, value);
            }
            w.WriteEndObject();
            w.WriteEndObject();
        }

        var head = Encoding.ASCII.GetBytes(
            $"POST /argv HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nx-bx-token: {token}\r\n" +
            $"Content-Length: {body.WrittenCount}\r\nConnection: close\r\n\r\n");
        var request = new byte[head.Length + body.WrittenCount];
        head.CopyTo(request, 0);
        body.WrittenSpan.CopyTo(request.AsSpan(head.Length));
        return request;
    }

    private static byte[] ReadToEnd(Socket socket)
    {
        using var ms = new MemoryStream();
        var buf = new byte[16384];
        int n;
        while ((n = socket.Receive(buf)) > 0) ms.Write(buf, 0, n);
        return ms.ToArray();
    }

    private static int HandleResponse(byte[] response, string profile)
    {
        var split = response.AsSpan().IndexOf("\r\n\r\n"u8);
        if (split < 0) return Fail($"daemon unreachable for profile \"{profile}\": truncated response");
        var status = ParseStatus(response.AsSpan(0, split));
        // An old daemon without /argv (404), a stale token (401) or a body it
        // refused (400): the command never ran, so the CLI can run it.
        if (status == 404 || status == 401 || status == 400) return FallbackCode;
        if (status != 200) return Fail($"daemon unreachable for profile \"{profile}\": HTTP {status}");

        string? stdout = null;
        string? stderr = null;
        int? exit = null;
        var fallback = false;
        try
        {
            var reader = new Utf8JsonReader(response.AsSpan(split + 4));
            while (reader.Read())
            {
                if (reader.TokenType != JsonTokenType.PropertyName || reader.CurrentDepth != 1) continue;
                if (reader.ValueTextEquals("stdout"))
                {
                    reader.Read();
                    stdout = reader.GetString();
                }
                else if (reader.ValueTextEquals("stderr"))
                {
                    reader.Read();
                    stderr = reader.GetString();
                }
                else if (reader.ValueTextEquals("exit"))
                {
                    reader.Read();
                    exit = reader.GetInt32();
                }
                else if (reader.ValueTextEquals("fallback"))
                {
                    reader.Read();
                    fallback = reader.TokenType == JsonTokenType.True;
                }
            }
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or FormatException)
        {
            return Fail($"unexpected daemon response: {e.Message}");
        }

        if (fallback) return FallbackCode;
        if (stdout is null || stderr is null || exit is null) return Fail("unexpected daemon response (HTTP 200)");
        Write(Console.OpenStandardOutput(), stdout);
        Write(Console.OpenStandardError(), stderr);
        return exit.Value;
    }

    private static int ParseStatus(ReadOnlySpan<byte> head)
    {
        // "HTTP/1.1 200 OK"
        var space = head.IndexOf((byte)' ');
        if (space < 0 || head.Length < space + 4) return 0;
        var digits = head.Slice(space + 1, 3);
        var status = 0;
        foreach (var b in digits)
        {
            if (b < (byte)'0' || b > (byte)'9') return 0;
            status = status * 10 + (b - '0');
        }
        return status;
    }

    private static void Write(Stream stream, string text)
    {
        if (text.Length == 0) return;
        var bytes = Encoding.UTF8.GetBytes(text);
        stream.Write(bytes, 0, bytes.Length);
        stream.Flush();
    }

    private static int Fail(string message)
    {
        Write(Console.OpenStandardError(), $"✗ {message}\n");
        return 3;
    }

    [LibraryImport("kernel32.dll")]
    private static partial IntPtr GetConsoleWindow();

    [LibraryImport("kernel32.dll")]
    private static partial IntPtr GetStdHandle(int nStdHandle);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool SetHandleInformation(IntPtr hObject, uint dwMask, uint dwFlags);

    private const int StdOutputHandle = -11;
    private const int StdErrorHandle = -12;
    private const uint HandleFlagInherit = 1;

    // After bun exits, how long its last output may take to drain from the
    // pipe. The relays never see EOF when bun started a daemon: the daemon
    // inherits the write ends and keeps them for its whole life.
    private const int DrainMs = 250;

    /// <summary>
    /// The Bun CLI, same arguments; its exit code is ours. stdout and stderr
    /// always go through pipes bx.exe relays, and bx.exe's own output handles
    /// are made non-inheritable first: otherwise a daemon that bun spawns
    /// inherits them and holds the caller's pipe open after bx.exe exits (a
    /// `bx … | cat` or a script reading our output would hang). Run from a
    /// terminal (bx.exe has a console window) the child shares that console,
    /// so Ctrl+C and stdin behave as if bun had been run directly. Spawned
    /// hidden (no console window, e.g. a script's windowsHide), the child also
    /// gets CREATE_NO_WINDOW and piped stdin, so it can never open a console
    /// window of its own.
    /// </summary>
    private static int RunBun(string[] args)
    {
        var hidden = GetConsoleWindow() == IntPtr.Zero;
        var start = new ProcessStartInfo("bun")
        {
            UseShellExecute = false,
            CreateNoWindow = hidden,
            RedirectStandardInput = hidden || s_stdin is not null,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.ArgumentList.Add(Path.Combine(Root, "src", "cli.ts"));
        foreach (var arg in args) start.ArgumentList.Add(arg);

        // Our own stdout/stderr must not leak into bun (and from bun into a
        // daemon it spawns); bun gets the relay pipes instead.
        SetHandleInformation(GetStdHandle(StdOutputHandle), HandleFlagInherit, 0);
        SetHandleInformation(GetStdHandle(StdErrorHandle), HandleFlagInherit, 0);

        // With a shared console, Ctrl+C reaches the child too; stay alive to
        // collect its exit code.
        if (!hidden) Console.CancelKeyPress += (_, e) => e.Cancel = true;
        try
        {
            using var child = Process.Start(start);
            if (child is null) return Fail("bx.exe: bun did not start");

            var stdout = Relay(child.StandardOutput.BaseStream, Console.OpenStandardOutput(), closeTarget: false);
            var stderr = Relay(child.StandardError.BaseStream, Console.OpenStandardError(), closeTarget: false);
            // stdin may stay open forever (a parent that never closes its end):
            // relay it in the background and never wait for it.
            if (s_stdin is not null) Relay(new MemoryStream(s_stdin), child.StandardInput.BaseStream, closeTarget: true);
            else if (hidden) Relay(Console.OpenStandardInput(), child.StandardInput.BaseStream, closeTarget: true);
            child.WaitForExit();
            stdout.Join(DrainMs);
            stderr.Join(DrainMs);
            return child.ExitCode;
        }
        catch (Win32Exception e)
        {
            return Fail($"bx.exe: can't start bun ({e.Message}); is it on PATH?");
        }
    }

    [LibraryImport("libc", SetLastError = true)]
    private static unsafe partial int execvpe(byte* file, byte** argv, byte** envp);

    [LibraryImport("libc", StringMarshalling = StringMarshalling.Utf8, SetLastError = true)]
    private static partial int memfd_create(string name, uint flags);

    [LibraryImport("libc", SetLastError = true)]
    private static partial int dup2(int from, int to);

    [LibraryImport("libc")]
    private static partial IntPtr signal(int number, IntPtr handler);

    private const int SigPipe = 13;

    /// <summary>
    /// Linux: becomes the CLI, so its stdio, signals and exit code are simply ours.
    /// In WSL that is bx.exe, whose daemon and Chrome live on Windows; elsewhere the
    /// Bun CLI. Only returns when it can't start.
    /// </summary>
    private static unsafe int Replace(string[] args)
    {
        var environment = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (System.Collections.DictionaryEntry entry in Environment.GetEnvironmentVariables())
        {
            if (entry.Key is string key && entry.Value is string value) environment[key] = value;
        }

        string file;
        var argv = new List<string>();
        if (WindowsHome is null)
        {
            file = "bun";
            argv.Add(file);
            argv.Add(Path.Combine(Root, "src", "cli.ts"));
        }
        else
        {
            file = Path.Combine(Root, "dist", "bx.exe");
            argv.Add(file);
            if (Distro.Length > 0) environment["BX_WSL"] = Distro;
            var passed = environment.TryGetValue("WSLENV", out var already) && already.Length > 0 ? already : "";
            foreach (var key in HandedOver)
            {
                if (environment.ContainsKey(key)) passed = passed.Length == 0 ? key : $"{passed}:{key}";
            }
            environment["WSLENV"] = passed;
        }
        argv.AddRange(args);

        if (s_stdin is not null)
        {
            var fd = memfd_create("bx-stdin", 0);
            if (fd < 0) return Fail("can't hand stdin on");
            using var handle = new Microsoft.Win32.SafeHandles.SafeFileHandle(fd, ownsHandle: true);
            RandomAccess.Write(handle, s_stdin, 0);
            if (dup2(fd, 0) < 0) return Fail("can't hand stdin on");
        }

        // .NET ignores SIGPIPE, and an ignored signal stays ignored across exec.
        signal(SigPipe, IntPtr.Zero);
        var envp = new List<string>();
        foreach (var (key, value) in environment) envp.Add($"{key}={value}");
        execvpe(Utf8(file), Utf8Array(argv), Utf8Array(envp));
        return Fail($"can't start {file} (errno {Marshal.GetLastPInvokeError()}); is it installed?");
    }

    // Never freed: exec takes the whole address space with it.
    private static unsafe byte* Utf8(string s) => (byte*)Marshal.StringToCoTaskMemUTF8(s);

    private static unsafe byte** Utf8Array(List<string> items)
    {
        var array = (byte**)Marshal.AllocCoTaskMem((items.Count + 1) * sizeof(byte*));
        for (var i = 0; i < items.Count; i++) array[i] = Utf8(items[i]);
        array[items.Count] = null;
        return array;
    }

    private static Thread Relay(Stream from, Stream to, bool closeTarget)
    {
        var thread = new Thread(() =>
        {
            try
            {
                var buf = new byte[16384];
                int n;
                while ((n = from.Read(buf, 0, buf.Length)) > 0)
                {
                    to.Write(buf, 0, n);
                    to.Flush();
                }
            }
            catch (IOException)
            {
                // The other end went away (child exited, reader closed): stop relaying.
            }
            catch (ObjectDisposedException)
            {
                // Same, after the child's streams were disposed.
            }
            finally
            {
                if (closeTarget) to.Dispose();
            }
        })
        {
            IsBackground = true,
        };
        thread.Start();
        return thread;
    }
}
