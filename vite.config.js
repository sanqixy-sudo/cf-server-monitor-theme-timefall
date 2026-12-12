import { defineConfig, loadEnv } from "vite";

function origins(input) {
  return (input || "").split(",").map(s => s.trim()).filter(Boolean).map(value => {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) throw new Error("Expected an HTTP(S) origin");
    return url.origin;
  });
}
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_API_TARGET;
  const api = origins(env.API_BASE);
  return {
    base: "./",
    build: { modulePreload: { polyfill: false } },
    plugins: [{
      name: "timefall-runtime",
      transformIndexHtml(html) {
        if (!api.length) return html;
        const connect = [...new Set([...api, ...origins(env.CSP_API)])];
        const back = env.BACKGROUND_IMAGE ? new URL(env.BACKGROUND_IMAGE) : null;
        const images = [...origins(env.CSP_STATIC), ...back ? [back.origin] : []];
        const challenge = "https://challenges.cloudflare.com";
        const csp = [
          "default-src 'self'", "object-src 'none'", "base-uri 'self'",
          "script-src 'self' 'unsafe-inline' " + challenge, "style-src 'self' 'unsafe-inline'",
          "connect-src 'self' " + challenge + " " + connect.flatMap(o => [o, o.replace(/^http/, "ws")]).join(" "),
          "frame-src " + challenge, "media-src 'self' " + images.join(" "),
          "img-src 'self' data: " + images.join(" "),
        ].join("; ");
        const title = (env.TITLE || "Timefall").replaceAll("&","&amp;").replaceAll("<","&lt;");
        return html.replace('<meta name="apiBase" content="">',
          '<meta name="apiBase" content="' + api.join(",") + '"><meta http-equiv="Content-Security-Policy" content="' + csp + '">')
          .replace("<title>Timefall</title>", () => "<title>" + title + "</title>")
          .replace("</head>", () => (back && /^https?:$/.test(back.protocol) ?
            '<style>body{background-image:url("' + back.href + '")!important}</style>' : "") + "</head>");
      },
    }],
    server: { proxy: target ? {
      "/api": { target, changeOrigin: true, ws: true, rewriteWsOrigin: true },
      "/admin": { target, changeOrigin: true },
      "/os-icons": { target, changeOrigin: true },
    } : undefined },
  };
});
