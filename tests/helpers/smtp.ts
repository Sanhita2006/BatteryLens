import net from "node:net";

/** Minimal local SMTP sink (no auth, no TLS) that records every message. Used only to test the code path; not a provider test. */
export function smtpSink() {
  const received: string[] = [];
  const server = net.createServer((sock) => {
    let data = false, buf = "", msg = "";
    sock.write("220 sink ESMTP\r\n");
    sock.on("data", (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === ".") { data = false; received.push(msg); sock.write("250 queued\r\n"); } else msg += line.replace(/^\.\./, ".") + "\n"; continue; }
        const c = line.toUpperCase();
        if (c.startsWith("EHLO") || c.startsWith("HELO")) sock.write("250 sink\r\n");
        else if (c.startsWith("DATA")) { data = true; msg = ""; sock.write("354 go\r\n"); }
        else if (c.startsWith("QUIT")) { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("250 ok\r\n");
      }
    });
  });
  return new Promise<{ port: number; received: string[]; close: () => void; waitFor: (n: number) => Promise<void> }>((res) =>
    server.listen(0, "127.0.0.1", () =>
      res({
        port: (server.address() as net.AddressInfo).port,
        received,
        close: () => server.close(),
        waitFor: async (n: number) => { for (let i = 0; i < 100 && received.length < n; i++) await new Promise((r) => setTimeout(r, 50)); },
      })));
}

/** Extracts the first https link containing `#/<kind>/<token>` from a recorded message (handles quoted-printable soft breaks). */
export function linkIn(msg: string, kind: "reset" | "verify"): { link: string; token: string } {
  const flat = msg.replace(/=\n/g, "").replace(/=3D/g, "=");
  const m = flat.match(new RegExp(`(https?://[^\\s]+#/${kind}/([A-Za-z0-9_-]+))`));
  if (!m) throw new Error(`no ${kind} link in message:\n${msg.slice(0, 400)}`);
  return { link: m[1], token: m[2] };
}
