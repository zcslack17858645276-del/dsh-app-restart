/**
 * App Restart — host half.
 *
 * The DSH desktop shell ships no renderer-visible "restart application" action:
 * `app.relaunch()` only exists inside the Electron main process (development menu
 * and the fatal-error recovery dialog), the preload product API has no restart
 * method, and the desktop IPC channel list has no restart message. This host half
 * provides the missing bridge without patching the shell:
 *
 *   POST /dsh-app-restart/restart -> spawn a detached PowerShell helper, answer 202
 *   GET  /dsh-app-restart/health  -> process/pid facts for diagnostics
 *   GET  /dsh-app-restart/log     -> tails of the plugin and helper logs
 *
 * The helper kills the Electron main process (the parent of this Host process) and
 * then starts the app executable again. The Host is a child of Electron main with an
 * IPC channel; `process.once("disconnect")` in the desktop host shuts it down
 * gracefully as soon as Electron main dies, so the helper only ever has to terminate
 * Electron main and wait for both pids to disappear before relaunching.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const HELPER_SCRIPT = path.join(PACKAGE_ROOT, "restart.ps1");
const LAUNCH_SCRIPT = path.join(PACKAGE_ROOT, "launch-helper.vbs");
const STATE_DIR = path.join(os.tmpdir(), "dsh-app-restart");
const PLUGIN_LOG = path.join(STATE_DIR, "plugin.log");
const HELPER_LOG = path.join(STATE_DIR, "helper.log");

const RESTART_COOLDOWN_MS = 60 * 1000;

function log(message) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(PLUGIN_LOG, "[" + new Date().toISOString() + "] " + message + "\n", "utf8");
  } catch {
    /* logging is best-effort */
  }
}

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("content-length", Buffer.byteLength(payload));
  res.end(payload);
}

function tailFile(file, maxBytes) {
  try {
    const stat = fs.statSync(file);
    const start = Math.max(0, stat.size - maxBytes);
    const length = stat.size - start;
    const fd = fs.openSync(file, "r");
    try {
      const buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, start);
      return buffer.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "";
  }
}

function wscriptPath() {
  const root = process.env.SystemRoot || "C:\\Windows";
  const candidate = path.join(root, "System32", "wscript.exe");
  return fs.existsSync(candidate) ? candidate : "wscript.exe";
}

let restartRequestedAt = 0;

function processFacts() {
  const now = Date.now();
  const restarting = restartRequestedAt !== 0 && now - restartRequestedAt < RESTART_COOLDOWN_MS;
  return {
    ok: true,
    platform: process.platform,
    electronPid: process.ppid,
    hostPid: process.pid,
    execPath: process.execPath,
    restartRequestedAt: restartRequestedAt === 0 ? null : new Date(restartRequestedAt).toISOString(),
    restarting,
    helperExists: fs.existsSync(HELPER_SCRIPT),
    launcherExists: fs.existsSync(LAUNCH_SCRIPT),
    pluginLog: PLUGIN_LOG,
    helperLog: HELPER_LOG,
  };
}

function launchHelper() {
  const electronPid = process.ppid;
  if (!electronPid || electronPid === process.pid) throw new Error("no-parent-process");
  if (!fs.existsSync(HELPER_SCRIPT)) throw new Error("helper-missing");
  if (!fs.existsSync(LAUNCH_SCRIPT)) throw new Error("launcher-missing");
  fs.mkdirSync(STATE_DIR, { recursive: true });

  // wscript.exe is a GUI-subsystem process: it can be started with
  // DETACHED_PROCESS from this console-less host and the helper it launches keeps
  // running after the host is gone. (Spawning powershell.exe directly with
  // DETACHED_PROCESS creates a process that exits before running a statement.)
  const args = [
    LAUNCH_SCRIPT,
    HELPER_SCRIPT,
    String(electronPid),
    String(process.pid),
    process.execPath,
    path.dirname(process.execPath),
    HELPER_LOG,
  ];

  const child = spawn(wscriptPath(), args, {
    cwd: os.tmpdir(),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  log("spawned restart helper pid=" + child.pid + " electron=" + electronPid + " host=" + process.pid);
}

export default {
  name: "app-restart",
  apply(ctx) {
    log("host half ready electron=" + process.ppid + " host=" + process.pid + " exec=" + process.execPath);

    ctx.effect(() => () => log("host half disposed"), "app-restart: lifecycle");

    ctx.inject(["webServer"], (scope) => {
      const register = (routePath, handler) => {
        const route = {
          kind: "exact",
          path: routePath,
          handler: async (req, res) => {
            try {
              await handler(req, res);
            } catch (error) {
              log("route " + routePath + " failed: " + String(error));
              try {
                json(res, 500, { ok: false, error: "internal" });
              } catch {
                /* response already gone */
              }
            }
          },
        };
        const disposer = scope.webServer.register(route);
        scope.effect(
          () => () => {
            try {
              disposer();
            } catch {
              /* ignore */
            }
          },
          "app-restart: route " + routePath,
        );
      };

      register("/dsh-app-restart/health", (_req, res) => {
        json(res, 200, processFacts());
      });

      register("/dsh-app-restart/restart", async (req, res) => {
        if (req.method !== "POST") return json(res, 405, { ok: false, error: "method" });
        if (process.platform !== "win32") return json(res, 501, { ok: false, error: "unsupported-platform" });
        if (Date.now() - restartRequestedAt < RESTART_COOLDOWN_MS) {
          return json(res, 202, { ok: true, restarting: true, duplicate: true });
        }
        try {
          launchHelper();
        } catch (error) {
          log("restart failed: " + String(error));
          return json(res, 500, { ok: false, error: String((error && error.message) || error) });
        }
        restartRequestedAt = Date.now();
        return json(res, 202, {
          ok: true,
          restarting: true,
          electronPid: process.ppid,
          hostPid: process.pid,
        });
      });

      register("/dsh-app-restart/log", (_req, res) => {
        json(res, 200, {
          ok: true,
          plugin: tailFile(PLUGIN_LOG, 8192),
          helper: tailFile(HELPER_LOG, 8192),
        });
      });
    });
  },
};
