/**
 * App Restart — client half.
 *
 * Renders a small restart control in the Windows title bar of the desktop shell,
 * immediately to the left of the native minimize / maximize / close buttons. The
 * node mounts in `shell.overlay` (a frame-wide floating layer) and positions itself
 * with `position: fixed`, so it sits on top of the draggable title-bar strip.
 *
 * Visibility is gated on the shell-side attributes only the desktop preload sets on
 * `<html>`: `data-windows-titlebar` (set on Windows) and `data-fullscreen` (native
 * window controls are hidden in fullscreen). In a plain browser tab the button is
 * never rendered, so the web GUI stays untouched.
 *
 * The horizontal offset comes from `navigator.windowControlsOverlay
 * .getTitlebarAreaRect()` when the Window Controls Overlay API is available (the
 * same API the terminal add-on uses) and falls back to the Windows caption-button
 * width. The restart itself is performed by the host half over a same-origin fetch.
 */
window.__ModuleLoader__.load({
  id: "@local/dsh-app-restart",
  factory: (require) => {
    const React = require("react");
    const h = React.createElement;

    const NS = "app-restart";
    const STYLE_ID = "@local/dsh-app-restart/client.css";
    const SLOT_ID = "app-restart.button";
    const RESTART_ROUTE = "/dsh-app-restart/restart";
    const FALLBACK_RIGHT_INSET = 142; // ~138px caption buttons + 4px gap
    const TITLEBAR_HEIGHT_FALLBACK = 40;

    const inject = ["slots", "locale"];

    const zh = {
      "restart.label": "重启 DSH 应用",
      "restart.confirmTitle": "重启 DSH 应用？",
      "restart.confirmBody": "正在运行的任务会被中断，应用会关闭并自动重新打开。",
      "restart.confirmAction": "重启",
      "restart.cancel": "取消",
      "restart.startingTitle": "正在重启…",
      "restart.startingBody": "应用即将关闭并重新打开。",
      "restart.failedTitle": "重启失败",
      "restart.failedBody": "无法启动重启进程，请手动重启 DSH。",
      "restart.retry": "重试",
      "restart.close": "关闭",
    };

    const en = {
      "restart.label": "Restart DSH app",
      "restart.confirmTitle": "Restart the DSH app?",
      "restart.confirmBody": "Running tasks will be interrupted. The app will close and reopen automatically.",
      "restart.confirmAction": "Restart",
      "restart.cancel": "Cancel",
      "restart.startingTitle": "Restarting…",
      "restart.startingBody": "The app is about to close and reopen.",
      "restart.failedTitle": "Restart failed",
      "restart.failedBody": "Could not start the restart helper. Please restart DSH manually.",
      "restart.retry": "Retry",
      "restart.close": "Close",
    };

    const CSS = `
.dsh-app-restart {
  position: fixed;
  top: calc((var(--dsh-windows-titlebar-height, ${TITLEBAR_HEIGHT_FALLBACK}px) - 28px) / 2);
  z-index: 60;
  display: flex;
  align-items: center;
  -webkit-app-region: no-drag;
  font-family: var(--dsw-font-family, inherit);
}
.dsh-app-restart__button {
  width: 28px;
  height: 28px;
  padding: 0;
  margin: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: default;
  transition: background-color 120ms ease, color 120ms ease;
  -webkit-app-region: no-drag;
}
.dsh-app-restart__button:hover {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}
.dsh-app-restart__button:active {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dsh-app-restart__button:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: -2px;
}
.dsh-app-restart__button[data-busy="true"] {
  opacity: 0.7;
}
.dsh-app-restart__button[data-busy="true"] svg {
  animation: dsh-app-restart-spin 900ms linear infinite;
}
@keyframes dsh-app-restart-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.dsh-app-restart__popover {
  position: fixed;
  top: calc((var(--dsh-windows-titlebar-height, ${TITLEBAR_HEIGHT_FALLBACK}px) - 28px) / 2 + 34px);
  width: 268px;
  box-sizing: border-box;
  padding: 12px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 10px 28px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);
  font-size: 13px;
  line-height: 1.45;
  -webkit-app-region: no-drag;
}
.dsh-app-restart__title {
  font-size: 13px;
  font-weight: 600;
  margin: 0 0 6px;
}
.dsh-app-restart__body {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  margin: 0 0 12px;
}
.dsh-app-restart__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.dsh-app-restart__ghost,
.dsh-app-restart__primary {
  height: 26px;
  padding: 0 12px;
  border-radius: 6px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  cursor: default;
  -webkit-app-region: no-drag;
}
.dsh-app-restart__ghost {
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}
.dsh-app-restart__ghost:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dsh-app-restart__primary {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font-weight: 600;
}
.dsh-app-restart__primary:hover {
  filter: brightness(1.08);
}
.dsh-app-restart__ghost:focus-visible,
.dsh-app-restart__primary:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 1px;
}
`;

    function injectStyle() {
      const tag = document.createElement("style");
      tag.dataset.pluginCss = STYLE_ID;
      tag.textContent = CSS;
      (document.head ?? document.documentElement).appendChild(tag);
      return () => tag.remove();
    }

    function getWindowControlsOverlay() {
      try {
        return typeof navigator !== "undefined" ? navigator.windowControlsOverlay : undefined;
      } catch {
        return undefined;
      }
    }

    function isDesktopTitlebar() {
      try {
        const root = document.documentElement;
        return root !== null && root.hasAttribute("data-windows-titlebar") && !root.hasAttribute("data-fullscreen");
      } catch {
        return false;
      }
    }

    function captionRightInset() {
      const wco = getWindowControlsOverlay();
      if (wco && wco.visible && typeof wco.getTitlebarAreaRect === "function") {
        try {
          const rect = wco.getTitlebarAreaRect();
          const inset = Math.round(window.innerWidth - rect.right);
          if (Number.isFinite(inset) && inset > 0 && inset < 600) return inset + 4;
        } catch {
          /* fall through to the static caption width */
        }
      }
      return FALLBACK_RIGHT_INSET;
    }

    function RestartIcon() {
      return h(
        "svg",
        {
          width: 16,
          height: 16,
          viewBox: "0 0 16 16",
          fill: "none",
          xmlns: "http://www.w3.org/2000/svg",
          "aria-hidden": "true",
          focusable: "false",
        },
        h("path", {
          d: "M13.3 8A5.3 5.3 0 1 1 11.55 3.9",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinecap: "round",
        }),
        h("path", {
          d: "M13.6 1.9v3.9H9.7",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      );
    }

    async function postJson(route, payload) {
      const response = await fetch(route, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload ?? {}),
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      return { response, data };
    }

    function RestartButton(props) {
      const t = props.t;
      const [visible, setVisible] = React.useState(() => isDesktopTitlebar());
      const [right, setRight] = React.useState(() => captionRightInset());
      const [phase, setPhase] = React.useState("idle");
      const [errorText, setErrorText] = React.useState("");
      const rootRef = React.useRef(null);

      React.useEffect(() => {
        const sync = () => {
          setVisible(isDesktopTitlebar());
          setRight(captionRightInset());
        };
        sync();
        let observer = null;
        try {
          observer = new MutationObserver(sync);
          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["data-windows-titlebar", "data-fullscreen"],
          });
        } catch {
          observer = null;
        }
        window.addEventListener("resize", sync);
        const wco = getWindowControlsOverlay();
        if (wco && typeof wco.addEventListener === "function") {
          try {
            wco.addEventListener("geometrychange", sync);
          } catch {
            /* geometrychange is optional */
          }
        }
        return () => {
          try {
            if (observer) observer.disconnect();
          } catch {
            /* ignore */
          }
          window.removeEventListener("resize", sync);
          if (wco && typeof wco.removeEventListener === "function") {
            try {
              wco.removeEventListener("geometrychange", sync);
            } catch {
              /* ignore */
            }
          }
        };
      }, []);

      React.useEffect(() => {
        if (phase === "idle") return undefined;
        const onKeyDown = (event) => {
          if (event.key === "Escape") {
            setPhase("idle");
            setErrorText("");
          }
        };
        const onPointerDown = (event) => {
          const node = rootRef.current;
          const target = event.target;
          if (!node || !target || typeof node.contains !== "function") return;
          if (!node.contains(target)) {
            setPhase("idle");
            setErrorText("");
          }
        };
        document.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("pointerdown", onPointerDown, true);
        return () => {
          document.removeEventListener("keydown", onKeyDown, true);
          document.removeEventListener("pointerdown", onPointerDown, true);
        };
      }, [phase]);

      const startRestart = React.useCallback(async () => {
        setErrorText("");
        setPhase("starting");
        try {
          const { response, data } = await postJson(RESTART_ROUTE, { source: "titlebar" });
          if (!response.ok || !data || data.ok !== true) {
            const reason = data && data.error ? String(data.error) : "http-" + response.status;
            throw new Error(reason);
          }
          setPhase("restarting");
        } catch (error) {
          setErrorText(t("restart.failedBody"));
          setPhase("failed");
        }
      }, [t]);

      const openConfirm = React.useCallback(() => {
        setErrorText("");
        setPhase((current) => (current === "idle" ? "confirm" : "idle"));
      }, []);

      if (!visible) return null;

      const popoverOpen = phase === "confirm" || phase === "starting" || phase === "restarting" || phase === "failed";
      const busy = phase === "starting" || phase === "restarting";

      let popover = null;
      if (popoverOpen) {
        let title = t("restart.confirmTitle");
        let body = t("restart.confirmBody");
        let actions = [
          h(
            "button",
            {
              key: "cancel",
              type: "button",
              className: "dsh-app-restart__ghost",
              onClick: () => {
                setPhase("idle");
                setErrorText("");
              },
            },
            t("restart.cancel"),
          ),
          h(
            "button",
            { key: "confirm", type: "button", className: "dsh-app-restart__primary", onClick: startRestart },
            t("restart.confirmAction"),
          ),
        ];

        if (phase === "starting" || phase === "restarting") {
          title = phase === "starting" ? t("restart.startingTitle") : t("restart.confirmTitle");
          body = t("restart.startingBody");
          actions = [];
        } else if (phase === "failed") {
          title = t("restart.failedTitle");
          body = errorText || t("restart.failedBody");
          actions = [
            h(
              "button",
              {
                key: "close",
                type: "button",
                className: "dsh-app-restart__ghost",
                onClick: () => {
                  setPhase("idle");
                  setErrorText("");
                },
              },
              t("restart.close"),
            ),
            h(
              "button",
              { key: "retry", type: "button", className: "dsh-app-restart__primary", onClick: startRestart },
              t("restart.retry"),
            ),
          ];
        }

        popover = h(
          "div",
          {
            className: "dsh-app-restart__popover",
            style: { right: right + "px" },
            role: "dialog",
            "aria-label": title,
          },
          h("div", { className: "dsh-app-restart__title" }, title),
          h("div", { className: "dsh-app-restart__body" }, body),
          actions.length > 0 ? h("div", { className: "dsh-app-restart__actions" }, actions) : null,
        );
      }

      return h(
        "div",
        { className: "dsh-app-restart", style: { right: right + "px" }, ref: rootRef },
        h(
          "button",
          {
            type: "button",
            className: "dsh-app-restart__button",
            title: t("restart.label"),
            "aria-label": t("restart.label"),
            "aria-haspopup": "dialog",
            "aria-expanded": popoverOpen,
            "data-busy": busy ? "true" : "false",
            disabled: phase === "restarting",
            onClick: openConfirm,
          },
          h(RestartIcon),
        ),
        popover,
      );
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "app-restart: dictionaries");
      ctx.effect(() => injectStyle(), "app-restart: styles");
      ctx.slots.inject("shell.overlay", () =>
        ctx.slots.register(
          {
            name: "shell.overlay",
            id: SLOT_ID,
            order: 60,
            locale: NS,
          },
          RestartButton,
        ),
      );
    }

    return { inject, apply };
  },
});
