import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion, useMultiFileAuthState } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { mkdir, rm } from 'node:fs/promises';
import { inspectMessage, MAX_MESSAGE_LENGTH } from './lib/message-guard.js';

const sessionDir = process.env.WHATSAPP_SESSION_DIR || './sessions/whatsapp';
let socket;
let starting = false;
let stopping = false;
let reconnectTimer;
let connectionState = 'disconnected';
let qrDataUrl = null;
let lastError = null;
let receivedMessages = [];

function messageText(message) {
  let content = message?.message;
  for (let i = 0; i < 3 && content; i++) {
    const wrapped = content.ephemeralMessage?.message || content.viewOnceMessage?.message ||
      content.viewOnceMessageV2?.message;
    if (!wrapped) break;
    content = wrapped;
  }
  return content?.conversation || content?.extendedTextMessage?.text ||
    content?.imageMessage?.caption || content?.videoMessage?.caption ||
    content?.documentMessage?.caption || content?.buttonsResponseMessage?.selectedDisplayText ||
    content?.listResponseMessage?.title || '';
}

function rememberMessage(item) {
  receivedMessages.push(item);
  if (receivedMessages.length > 100) receivedMessages = receivedMessages.slice(-100);
}

export function status() {
  return {
    state: connectionState,
    qr: qrDataUrl,
    connected: connectionState === 'connected',
    phone: socket?.user?.id?.split(':')[0] || null,
    lastError,
    experimental: true,
  };
}

export function listMessages() {
  return receivedMessages.slice(-100).reverse();
}

async function resolveWhatsAppVersion() {
  const validVersion = value =>
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(Number.isInteger);

  // Baileys 6.7.22 returns its bundled (old) revision on lookup failure
  // instead of throwing. Never mistake that fallback for the live revision.
  try {
    const live = await fetchLatestWaWebVersion({
      timeout: 8000,
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'sec-fetch-site': 'none',
      },
    });
    if (live?.isLatest === true && validVersion(live.version)) {
      console.info(JSON.stringify({
        event: 'whatsapp_protocol_version',
        version: live.version.join('.'),
        source: 'whatsapp-web-live',
      }));
      return live.version;
    }
    console.warn(JSON.stringify({
      event: 'whatsapp_live_version_unavailable',
      isLatest: live?.isLatest === true,
      fallbackVersion: validVersion(live?.version) ? live.version.join('.') : null,
      reason: String(live?.error?.message || live?.error?.code || 'live_revision_not_confirmed').slice(0, 160),
      statusCode: Number(live?.error?.response?.status || live?.error?.statusCode) || null,
    }));
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'whatsapp_live_version_unavailable',
      message: String(error?.message || 'fetch_failed').slice(0, 160),
    }));
  }

  // The maintainer endpoint is only a fallback when it explicitly confirms
  // a successful fetch. It must never return Baileys' bundled stale default.
  try {
    const maintained = await fetchLatestBaileysVersion({
      timeout: 8000,
      signal: AbortSignal.timeout(8000),
    });
    if (maintained?.isLatest === true && validVersion(maintained.version)) {
      console.warn(JSON.stringify({
        event: 'whatsapp_protocol_version',
        version: maintained.version.join('.'),
        source: 'baileys-maintained',
      }));
      return maintained.version;
    }
    console.warn(JSON.stringify({
      event: 'whatsapp_baileys_version_unavailable',
      isLatest: maintained?.isLatest === true,
      fallbackVersion: validVersion(maintained?.version) ? maintained.version.join('.') : null,
      reason: String(maintained?.error?.message || maintained?.error?.code || 'maintained_revision_not_confirmed').slice(0, 160),
      statusCode: Number(maintained?.error?.response?.status || maintained?.error?.statusCode) || null,
    }));
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'whatsapp_baileys_version_unavailable',
      message: String(error?.message || 'fetch_failed').slice(0, 160),
    }));
  }

  throw new Error('Não foi possível confirmar uma versão atual do protocolo WhatsApp Web. A conexão foi interrompida para evitar usar uma versão antiga.');
}

export async function start() {
  if (socket || starting) return status();
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  starting = true;
  stopping = false;
  connectionState = 'connecting';
  qrDataUrl = null;
  lastError = null;
  try {
    await mkdir(sessionDir, { recursive: true, mode: 0o700 });
    const { state: auth, saveCreds } = await useMultiFileAuthState(sessionDir);
    // Resolve the live WhatsApp Web protocol revision and pass it to the socket.
    // Without this option Baileys silently uses its bundled default revision.
    const version = await resolveWhatsAppVersion();
    const current = makeWASocket({
      version,
      auth,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      printQRInTerminal: false,
    });
    socket = current;
    current.ev.on('creds.update', saveCreds);
    current.ev.on('connection.update', async update => {
      if (socket !== current) return;
      if (update.qr) {
        connectionState = 'pairing';
        try {
          const image = await QRCode.toDataURL(update.qr, { errorCorrectionLevel: 'M', margin: 2, width: 280 });
          if (socket === current && connectionState === 'pairing') qrDataUrl = image;
        } catch {
          qrDataUrl = null;
          lastError = 'Não foi possível gerar o QR Code.';
        }
      }
      if (update.connection === 'open') {
        connectionState = 'connected';
        qrDataUrl = null;
        lastError = null;
      }
      if (update.connection === 'close') {
        const code = update.lastDisconnect?.error?.output?.statusCode;
        console.warn(JSON.stringify({ event: 'whatsapp_connection_closed', code: code ?? null }));
        socket = undefined;
        qrDataUrl = null;
        if (stopping) {
          connectionState = 'disconnected';
          return;
        }
        if (code === DisconnectReason.loggedOut) {
          connectionState = 'logged_out';
          lastError = 'A sessão foi encerrada pelo WhatsApp. Gere um novo QR Code para parear novamente.';
          await rm(sessionDir, { recursive: true, force: true }).catch(() => {});
          return;
        }
        connectionState = 'disconnected';
        lastError = 'Conexão interrompida. Tentando reconectar automaticamente.';
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = undefined;
            void start().catch(() => {});
          }, 2500);
        }
      }
    });
    current.ev.on('messages.upsert', event => {
      if (event.type !== 'notify') return;
      for (const item of event.messages || []) {
        if (item.key?.fromMe || !item.key?.remoteJid || item.key.remoteJid.endsWith('@g.us') ||
            item.key.remoteJid === 'status@broadcast') continue;
        const rawText = messageText(item).trim();
        if (!rawText) continue;
        const inspection = inspectMessage(rawText);
        const safeText = inspection.allowed
          ? rawText
          : '[Mensagem ocultada pelo filtro de segurança]';
        rememberMessage({
          id: String(item.key.id || ''),
          remoteJid: item.key.remoteJid,
          phone: item.key.remoteJid.split('@')[0].split(':')[0],
          name: String(item.pushName || 'Contato').slice(0, 80),
          text: safeText.slice(0, MAX_MESSAGE_LENGTH + 60),
          direction: 'inbound',
          blocked: !inspection.allowed,
          reason: inspection.allowed ? null : inspection.reason,
          timestamp: Number(item.messageTimestamp || Math.floor(Date.now() / 1000)) * 1000,
        });
        if (!inspection.allowed) {
          console.warn(JSON.stringify({
            event: 'whatsapp_message_blocked',
            reason: inspection.reason,
            length: rawText.length,
            at: new Date().toISOString(),
          }));
        }
      }
    });
    return status();
  } catch (error) {
    socket = undefined;
    connectionState = 'error';
    lastError = 'Não foi possível iniciar a conexão WhatsApp.';
    throw error;
  } finally {
    starting = false;
  }
}

export async function stop() {
  stopping = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  const current = socket;
  socket = undefined;
  qrDataUrl = null;
  connectionState = 'disconnected';
  if (current) {
    try { current.end(new Error('Disconnected by operator')); } catch {}
  }
  stopping = false;
  return status();
}

export async function sendMessage(phone, text) {
  if (!socket || connectionState !== 'connected') throw new Error('WhatsApp não está conectado.');
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_MESSAGE_LENGTH) {
    throw new Error('A mensagem deve ter entre 1 e 200 caracteres.');
  }
  const inspection = inspectMessage(text);
  if (!inspection.allowed) throw new Error('Mensagem bloqueada pelo filtro de segurança.');
  const digits = String(phone || '').replace(/\D/g, '');
  if (!/^\d{10,15}$/.test(digits)) throw new Error('Informe um telefone com DDI e DDD, somente números.');
  const jid = digits + '@s.whatsapp.net';
  await socket.sendMessage(jid, { text: text.trim() });
  rememberMessage({
    id: 'out-' + Date.now(),
    remoteJid: jid,
    phone: digits,
    name: digits,
    text: text.trim(),
    direction: 'outbound',
    blocked: false,
    timestamp: Date.now(),
  });
  return { ok: true };
}
