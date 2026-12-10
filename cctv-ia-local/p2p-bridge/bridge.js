"use strict";
/**
 * Puente Dahua P2P (Easy4ip Relay + Auth V2 + PTCP confiable) -> RTSP local
 * Peña Seguro 1410 — soporta dispositivos Dahua con y sin autenticación de canal (403 / randsalt).
 *
 * Uso:
 *   node bridge.js --serial <SN> --user <USER> --pass <PASS> --port <LOCAL_PORT> [--remote-port 554]
 */
const crypto = require("node:crypto");
const net = require("node:net");
const { DhSocket, resolveEndpoint, EASY4IP } = require("dahua-p2p/dist/dhhttp.js");
const { decryptDeviceInfo } = require("dahua-p2p/dist/crypto.js");
const { PtcpSession, bodies } = require("dahua-p2p/dist/ptcp.js");
const { Tunnel } = require("dahua-p2p/dist/tunnel.js");

const IV = Buffer.from("2z52*lk9o6HRyJrf", "utf8");

function getAuthKey(username, password, randsalt) {
  const raw = `${username}:Login to ${randsalt}:${password}`;
  return Buffer.from(crypto.createHash("md5").update(raw, "utf8").digest("hex").toUpperCase(), "utf8");
}

function getEnc(key, nonce, plainText) {
  const dk = crypto.pbkdf2Sync(key, String(nonce), 20000, 32, "sha256");
  const cipher = crypto.createCipheriv("aes-256-ofb", dk, IV);
  return Buffer.concat([cipher.update(Buffer.from(plainText, "utf8")), cipher.final()]).toString("base64");
}

function getAuthXml(username, key, nonce, randsalt, payload = "") {
  const curdate = Math.floor(Date.now() / 1000);
  const msg = Buffer.from(`${nonce}${curdate}${payload}`, "utf8");
  const devAuth = crypto.createHmac("sha256", key).update(msg).digest("base64");
  const saltXml = randsalt ? `<RandSalt>${randsalt}</RandSalt>` : "";
  return (
    `<CreateDate>${curdate}</CreateDate>` +
    `<DevAuth>${devAuth}</DevAuth>` +
    `<Nonce>${nonce}</Nonce>` +
    `${saltXml}` +
    `<UserName>${username}</UserName>`
  );
}

async function authRelayHandshake(sock, serial, opts = {}) {
  const { username = "", password = "", timeoutMs = 10000, joinTimeoutMs = 5000 } = opts;
  const t0 = Date.now();
  const timings = {};
  const mark = (k) => (timings[k] = Date.now() - t0);

  const main = await resolveEndpoint(EASY4IP.server);
  await sock.call(main, "/probe/p2psrv");
  const online = await sock.call(main, `/online/p2psrv/${serial}`);
  const us = online.body["body/US"];
  if (!us) throw new Error(`Dispositivo ${serial} no está en línea en Easy4ip`);

  const relayRes = await sock.call(main, "/online/relay");
  const relayAddr = relayRes.body["body/Address"];
  if (!relayAddr) throw new Error("Easy4ip no devolvió servidor relay");
  mark("cloud");

  const p2psrv = await resolveEndpoint(us);
  await sock.call(p2psrv, `/probe/device/${serial}`);
  let info = null;
  try {
    const res = await sock.call(p2psrv, `/info/device/${serial}`, undefined, { tries: 2, timeoutMs: 3000 });
    info = decryptDeviceInfo(res.body["body/Info"]);
  } catch (err) {
    console.error(`[P2P ${serial}] info no disponible: ${err.message}`);
  }
  mark("p2psrv");

  const randsalt = (info && info.randsalt) ? String(info.randsalt) : "";
  const useAuth = Boolean(username && password);
  const key = useAuth ? getAuthKey(username, password, randsalt) : null;

  const cid = crypto.randomBytes(8);
  const cidHex = [...cid].map((b) => b.toString(16)).join(" ");
  let laddr = `127.0.0.1:${sock.localPort}`;
  let authXml = "";
  let ipXml = `<IpEncrpt>true</IpEncrpt><LocalAddr>${laddr}</LocalAddr>`;

  if (useAuth) {
    const nonce = crypto.randomInt(1, 0x7fffffff);
    const encAddr = getEnc(key, nonce, laddr);
    ipXml = `<IpEncrptV2>true</IpEncrptV2><LocalAddr>${encAddr}</LocalAddr>`;
    authXml = getAuthXml(username, key, nonce, randsalt, encAddr);
  }

  const channelCseq = sock.request(
    main,
    `/device/${serial}/p2p-channel`,
    `<body>${authXml}<Identify>${cidHex}</Identify>${ipXml}<version>5.0.0</version></body>`
  );

  const relay = await resolveEndpoint(relayAddr);
  const agentRes = await sock.call(relay, "/relay/agent");
  const token = agentRes.body["body/Token"];
  const agentAddr = agentRes.body["body/Agent"];
  if (!token || !agentAddr) throw new Error("Relay no devolvió agente");

  const agent = await resolveEndpoint(agentAddr);
  await sock.call(agent, `/relay/start/${token}`, "<body><Client>:0</Client></body>");
  mark("agent");

  const channel = await sock.readFinal(main, timeoutMs, [channelCseq]);
  if (channel.code >= 300) {
    throw new Error(`p2p-channel rechazado: ${channel.code} ${channel.status}`);
  }
  const device = { localAddr: channel.body["body/LocalAddr"], pubAddr: channel.body["body/PubAddr"] };
  mark("channel");

  let relayAuthXml = "";
  if (useAuth) {
    const relayNonce = channel.body["body/Nonce"] ? Number(channel.body["body/Nonce"]) : crypto.randomInt(1, 0x7fffffff);
    relayAuthXml = getAuthXml(username, key, relayNonce, randsalt, "");
  }
  sock.request(
    main,
    `/device/${serial}/relay-channel`,
    `<body>${relayAuthXml}<agentAddr>${agentAddr}</agentAddr></body>`
  );

  await sock.readFinal(agent, joinTimeoutMs).catch(() => {
    const e = new Error("DEVICE_BUSY");
    e.code = "DEVICE_BUSY";
    throw e;
  });
  mark("relay-channel");

  const session = new PtcpSession({ transmit: (d) => sock.send(agent, d) });
  sock.onOther = (msg, rinfo) => {
    if (rinfo.address === agent.host && rinfo.port === agent.port) {
      session.input(msg);
    }
  };

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      session.off("body", onBody);
      session.close("sync timeout");
      reject(new Error("El dispositivo no respondió PTCP SYNC por relay"));
    }, timeoutMs);
    const onBody = (b) => {
      if (b.type !== "sync") return;
      clearTimeout(timer);
      session.off("body", onBody);
      resolve();
    };
    session.on("body", onBody);
    session.send(bodies.sync());
  });
  mark("sync");

  return { peer: agent, session, info, device, timings };
}

async function openAuthTunnel(opts) {
  const deadline = Date.now() + (opts.busyRetryMs || 45000);
  const maxAttempts = 4;
  for (let attempt = 1; ; attempt++) {
    const sock = new DhSocket();
    await sock.bind();
    try {
      const hs = await authRelayHandshake(sock, opts.serial, opts);
      return new Tunnel(sock, hs.session, hs);
    } catch (err) {
      sock.close();
      const msg = String(err && err.message || "");
      const isTransient = err.code === "DEVICE_BUSY" || msg.includes("timeout") || msg.includes("PTCP SYNC");
      if (!isTransient || attempt >= maxAttempts || Date.now() + 3000 > deadline) {
        throw err;
      }
      const waitMs = err.code === "DEVICE_BUSY" ? 4000 : 1800;
      console.error(`[P2P ${opts.serial}] reintento ${attempt}/${maxAttempts} (${msg}) en ${waitMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

function parseArgs(argv) {
  const out = { serial: "", user: "", pass: "", port: 18554, remotePort: 0 };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === "--serial") { out.serial = v; i++; }
    else if (k === "--user") { out.user = v; i++; }
    else if (k === "--pass") { out.pass = v; i++; }
    else if (k === "--port") { out.port = Number(v); i++; }
    else if (k === "--remote-port") { out.remotePort = Number(v); i++; }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.serial) {
    console.error("Uso: node bridge.js --serial <SN> --user <USER> --pass <PASS> --port <LOCAL_PORT>");
    process.exit(2);
  }

  let tunnel = await openAuthTunnel({
    serial: args.serial,
    username: args.user,
    password: args.pass,
    timeoutMs: 10000,
    joinTimeoutMs: 5000,
    busyRetryMs: 30000,
  });

  const remotePort = args.remotePort || (tunnel.handshake.info && tunnel.handshake.info.rtspport) || 554;

  const attachCloseHandler = (t) => {
    t.on("closed", (reason) => {
      console.error(`[P2P ${args.serial}] túnel cerrado (${reason}), reconectando...`);
      setTimeout(async () => {
        try {
          tunnel = await openAuthTunnel({
            serial: args.serial,
            username: args.user,
            password: args.pass,
          });
          attachCloseHandler(tunnel);
          console.log(`P2P_RECONNECTED serial=${args.serial} port=${args.port}`);
        } catch (err) {
          console.error(`[P2P ${args.serial}] error reconectando: ${err.message}`);
          process.exit(1);
        }
      }, 2000);
    });
  };
  attachCloseHandler(tunnel);

  // Multiplexación real de múltiples cámaras/canales sobre un mismo túnel PTCP Dahua:
  // Serializamos SOLO el instante del handshake BIND (150ms), NO toda la vida del stream,
  // para poder abrir CH01, CH02, CH03, CH04 simultáneamente en el mismo NVR sin bloquearse.
  const { Duplex } = require("node:stream");
  let bindQueue = Promise.resolve();

  function connectMultiplexed(t, port) {
    const doBind = async () => {
      if (t.closed) throw new Error(`tunnel closed (${t.closeReason})`);
      const id = crypto.randomInt(1, 0x7fffffff);
      const realm = new Duplex({
        allowHalfOpen: false,
        read() {},
        write(chunk, _enc, cb) {
          if (t.closed) return cb(new Error("tunnel closed"));
          t.session.sendData(id, chunk);
          cb();
        },
        final(cb) {
          t.disconnect(realm);
          cb();
        },
        destroy(err, cb) {
          t.disconnect(realm);
          cb(err);
        },
      });
      realm.id = id;
      realm.finished = false;
      realm.remoteClosed = () => {
        if (realm.finished) return;
        realm.finished = true;
        realm.push(null);
      };
      t.realms.set(id, realm);
      const ok = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          t.pendingBinds.delete(id);
          resolve(false);
        }, 10000);
        t.pendingBinds.set(id, (v) => {
          clearTimeout(timer);
          resolve(v);
        });
        t.session.send(bodies.bind(id, port));
      });
      if (!ok) {
        t.realms.delete(id);
        throw new Error(`El NVR rechazó el canal multiplexado en puerto ${port}`);
      }
      // Pequeña pausa de 150ms entre BINDs consecutivos del mismo NVR
      await new Promise((r) => setTimeout(r, 150));
      return realm;
    };
    const p = bindQueue.then(doBind, doBind);
    bindQueue = p.then(() => undefined, () => undefined);
    return p;
  }

  const server = net.createServer(async (client) => {
    try {
      const realm = await connectMultiplexed(tunnel, remotePort);
      client.pipe(realm).pipe(client);
      const cleanup = () => {
        try { realm.destroy(); } catch {}
        try { client.destroy(); } catch {}
      };
      client.on("error", cleanup);
      client.on("close", cleanup);
      realm.on("error", cleanup);
      realm.on("close", cleanup);
    } catch (err) {
      console.error(`[P2P ${args.serial}] error conectando realm: ${err.message}`);
      try { client.destroy(); } catch {}
    }
  });

  server.listen(args.port, "127.0.0.1", () => {
    console.log(`P2P_READY serial=${args.serial} port=${args.port} remotePort=${remotePort} handshakeMs=${tunnel.stats.handshakeMs}`);
  });

  const shutdown = () => {
    try { server.close(); } catch {}
    try { tunnel.close("shutdown"); } catch {}
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  // Si el proceso padre (Python / INICIAR_IA_CCTV.bat) se cierra, stdin termina y este puente se apaga limpio (cero zombis)
  if (!process.stdin.isTTY) {
    process.stdin.resume();
    process.stdin.on("end", shutdown);
    process.stdin.on("close", shutdown);
  }
}

main().catch((err) => {
  console.error(`P2P_ERROR: ${err.message}`);
  process.exit(1);
});
