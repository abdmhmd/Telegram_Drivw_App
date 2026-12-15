import { TelegramClient } from 'telegram/index.js';
import { StringSession } from 'telegram/sessions/index.js';
import { Api } from 'telegram/tl/index.js';
import { CustomFile } from 'telegram/client/uploads.js';
import { PassThrough } from 'stream';
import path from 'path';
import logger from '../config/logger.js';
import fs from 'fs';

// LOCAL-DEV-ONLY: QR Login bypass — hard cap so abandoned sessions never poll Telegram forever
const QR_SESSION_LIFETIME_MS = 180000;
const QR_POST_COMPLETE_TTL_MS = 60000;

function serializeFileReference(fileReference) {
  if (fileReference === null || fileReference === undefined) return null;
  if (Buffer.isBuffer(fileReference) || fileReference instanceof Uint8Array) {
    return Buffer.from(fileReference).toString('base64');
  }
  if (typeof fileReference === 'object' && typeof fileReference.value !== 'undefined') {
    return serializeFileReference(fileReference.value);
  }
  if (typeof fileReference === 'number') {
    return String(fileReference);
  }
  return String(fileReference);
}

class TelegramService {
  constructor() {
    this.clients = new Map();
    this.verifyStates = new Map();
    // LOCAL-DEV-ONLY: QR Login bypass
    this.qrLoginStates = new Map();
    this._firstTokenResolvers = new Map();
  }

  async getClient(phone) {
    const entry = this.clients.get(phone);
    if (entry) {
      try {
        await entry.client.connect();
        return entry.client;
      } catch {
        this.clients.delete(phone);
      }
    }
    return null;
  }

  async loadSession(phone, sessionString, apiId, apiHash) {
    try {
      const client = new TelegramClient(
        new StringSession(sessionString),
        Number(apiId),
        apiHash,
        {
          connectionRetries: 5,
          useWSS: true,
        }
      );
      await client.connect();
      const me = await client.getMe();
      logger.info(`Session loaded for ${me.phone || phone}`);
      this.clients.set(phone, { client, apiId, apiHash });
      return client;
    } catch (err) {
      logger.error(`Failed to load session for ${phone}:`, err.message);
      throw err;
    }
  }

  async sendCode(phone, apiId, apiHash) {
    const client = new TelegramClient(
      new StringSession(''),
      Number(apiId),
      apiHash,
      { connectionRetries: 5, useWSS: true }
    );
    await client.connect();

    const result = await client.invoke(
      new Api.auth.SendCode({
        phoneNumber: phone,
        apiId: Number(apiId),
        apiHash: apiHash,
        settings: new Api.CodeSettings({
          allowFlashcall: false,
          currentNumber: true,
          allowAppHash: false,
        }),
      })
    );

    this.verifyStates.set(phone, {
      client,
      apiId,
      apiHash,
      phoneCodeHash: result.phoneCodeHash,
      timeout: setTimeout(() => {
        this.verifyStates.delete(phone);
        client.destroy();
      }, 300000),
    });

    logger.info(`Verification code sent to ${phone}`);
    return true;
  }

  async verifyCode(phone, code) {
    const state = this.verifyStates.get(phone);
    if (!state) {
      throw new Error('No verification in progress. Please request a code first.');
    }

    clearTimeout(state.timeout);

    try {
      await state.client.invoke(
        new Api.auth.SignIn({
          phoneNumber: phone,
          phoneCodeHash: state.phoneCodeHash,
          phoneCode: String(code),
        })
      );
    } catch (err) {
      if (err.errorMessage === 'SESSION_PASSWORD_NEEDED') {
        return { needPassword: true, phone };
      }
      this.verifyStates.delete(phone);
      state.client.destroy();
      throw err;
    }

    const sessionString = state.client.session.save();
    this.clients.set(phone, { client: state.client, apiId: state.apiId, apiHash: state.apiHash });
    this.verifyStates.delete(phone);
    logger.info(`Phone ${phone} verified successfully`);
    return { sessionString, phone, apiId: state.apiId, apiHash: state.apiHash };
  }

  async verify2FA(phone, password) {
    const state = this.verifyStates.get(phone);
    if (!state) {
      throw new Error('No verification in progress');
    }

    clearTimeout(state.timeout);

    const { computeCheck } = await import('telegram/Password.js');
    // Fetch SRP password parameters from Telegram before computing the check.
    // Without this, client.password.current is undefined and computeCheck
    // throws "Unsupported password algorithm undefined".
    await state.client.invoke(new Api.auth.password());
    const check = await computeCheck(state.client, password);

    await state.client.invoke(
      new Api.auth.CheckPassword({ password: check })
    );

    const sessionString = state.client.session.save();
    this.clients.set(phone, { client: state.client, apiId: state.apiId, apiHash: state.apiHash });
    this.verifyStates.delete(phone);
    logger.info(`Phone ${phone} verified with 2FA successfully`);
    return { sessionString, phone, apiId: state.apiId, apiHash: state.apiHash };
  }

  async uploadFile(phone, filePath, fileName, mimeType, fileSize, progressCb) {
    const client = await this.getClient(phone);
    if (!client) throw new Error('Telegram client not connected');

    const resolvedPath = path.resolve(filePath);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`File not found at path: ${resolvedPath}`);
    }

    const toUpload = new CustomFile(fileName, fileSize, resolvedPath);
    const uploadResult = await client.uploadFile({
      file: toUpload,
      workers: 5,
      fileSize: fileSize || undefined,
      progressCallback: progressCb,
    });

    const randomId = BigInt(Date.now()) * BigInt(1000) + BigInt(Math.floor(Math.random() * 1000));

    const result = await client.invoke(
      new Api.messages.SendMedia({
        peer: 'me',
        media: new Api.InputMediaUploadedDocument({
          file: uploadResult,
          mimeType: mimeType || 'application/octet-stream',
          attributes: [
            new Api.DocumentAttributeFilename({ fileName: fileName }),
            ...(mimeType?.startsWith('image/')
              ? [new Api.DocumentAttributeImageSize({ w: 0, h: 0 })]
              : []),
          ],
          forceFile: true,
        }),
        message: fileName,
        randomId,
      })
    );

    const msg = result?.updates?.[0];
    const messageId = msg?.id;
    if (!messageId) {
      throw new Error('Failed to get message ID after upload');
    }

    const sentMsg = await this.getMessage(phone, messageId);
    if (!sentMsg?.media) {
      throw new Error('Upload verification failed: message has no media');
    }

    const doc = sentMsg.media.document || sentMsg.media;
    return {
      telegramMessageId: messageId,
      documentId: doc.id?.toString(),
      accessHash: doc.accessHash?.toString(),
      fileReference: serializeFileReference(doc.fileReference),
      dcId: doc.dcId,
    };
  }

  async getMessage(phone, messageId) {
    const client = await this.getClient(phone);
    if (!client) throw new Error('Telegram client not connected');

    const result = await client.invoke(
      new Api.messages.GetMessages({
        peer: 'me',
        id: [Number(messageId)],
      })
    );
    return result.messages[0];
  }

  async downloadFile(phone, messageId) {
    const client = await this.getClient(phone);
    if (!client) throw new Error('Telegram client not connected');

    const msg = await this.getMessage(phone, messageId);
    if (!msg?.media) throw new Error('Message has no media');

    const buffer = await client.downloadMedia(msg.media, {});
    return buffer;
  }

  async downloadFileStream(phone, messageId) {
    const client = await this.getClient(phone);
    if (!client) throw new Error('Telegram client not connected');

    const msg = await this.getMessage(phone, messageId);
    if (!msg?.media) throw new Error('Message has no media');

    const stream = new PassThrough();

    // Swallow to avoid an unhandled 'error' crash in the brief window before the
    // HTTP layer attaches its own handler; the real handling happens downstream.
    stream.on('error', () => {});

    const downloadPromise = client.downloadMedia(msg.media, { outputFile: stream });

    // Resolve only once bytes are available (or the download already finished /
    // errored), so the caller can fail *before* piping to the HTTP response.
    // We listen for 'readable' (never 'data') so no bytes are consumed early.
    await new Promise((resolve, reject) => {
      let settled = false;
      const settle = (err) => {
        if (settled) return;
        settled = true;
        stream.removeListener('readable', onReadable);
        stream.removeListener('error', onError);
        if (err) reject(err);
        else resolve();
      };
      const onReadable = () => settle();
      const onError = (err) => settle(err);

      stream.once('readable', onReadable);
      stream.once('error', onError);

      // Surface GramJS failures on the readable stream (early and mid-stream).
      downloadPromise.then(
        () => settle(),
        (err) => {
          if (!stream.destroyed) stream.destroy(err);
          settle(err);
        }
      );
    });

    return stream;
  }

  async deleteFile(phone, messageId) {
    const client = await this.getClient(phone);
    if (!client) throw new Error('Telegram client not connected');

    await client.invoke(
      new Api.messages.DeleteMessages({
        peer: 'me',
        id: [Number(messageId)],
      })
    );
  }

  // LOCAL-DEV-ONLY: QR Login bypass — tear down a QR session (timer + client + memory)
  cleanupQrLogin(sessionKey) {
    const state = this.qrLoginStates.get(sessionKey);
    if (state) {
      if (state.cleanupTimer) {
        clearTimeout(state.cleanupTimer);
        state.cleanupTimer = null;
      }
      if (state.client) {
        try { state.client.destroy(); } catch {}
      }
    }
    this.qrLoginStates.delete(sessionKey);
    this._firstTokenResolvers.delete(sessionKey);
  }

  // LOCAL-DEV-ONLY: QR Login bypass
  async startQrLogin(sessionKey, apiId, apiHash) {
    const client = new TelegramClient(
      new StringSession(''),
      Number(apiId),
      String(apiHash),
      { connectionRetries: 5, useWSS: true }
    );
    await client.connect();

    const state = {
      client,
      promise: null,
      token: null,
      expires: null,
      completed: false,
      user: null,
      error: null,
      apiId: Number(apiId),
      apiHash: String(apiHash),
      startedAt: Date.now(),
      loggedError: false,
      cleanupTimer: null,
    };
    this.qrLoginStates.set(sessionKey, state);

    // Absolute lifetime cap: destroy any abandoned session so its GramJS loop stops.
    state.cleanupTimer = setTimeout(() => {
      const cur = this.qrLoginStates.get(sessionKey);
      if (cur && !cur.completed) {
        logger.warn(`QR login session ${sessionKey} exceeded ${QR_SESSION_LIFETIME_MS}ms — cleaning up`);
      }
      this.cleanupQrLogin(sessionKey);
    }, QR_SESSION_LIFETIME_MS);

    let firstToken = null;
    const firstTokenReady = new Promise(resolve => {
      this._firstTokenResolvers.set(sessionKey, resolve);
    });

    const qrPromise = client.signInUserWithQrCode(
      { apiId: Number(apiId), apiHash: String(apiHash) },
      {
        qrCode: async (code) => {
          const token = code.token.toString('base64url');
          state.token = token;
          state.expires = code.expires;
          const resolver = this._firstTokenResolvers.get(sessionKey);
          if (resolver) {
            resolver(token);
            this._firstTokenResolvers.delete(sessionKey);
          }
        },
        onError: async (err) => {
          // Log at most once per session to avoid log spam from retries.
          if (!state.loggedError) {
            logger.warn(`QR login onError for ${sessionKey}:`, err.message);
            state.loggedError = true;
          }
          // Stop GramJS from fetching more tokens for a dead/fatal auth process.
          return true;
        },
        password: async () => {
          // LOCAL-DEV-ONLY: 2FA not supported in QR bypass
          return null;
        }
      }
    );
    state.promise = qrPromise;

    // Wait for first token (max 8 seconds)
    try {
      firstToken = await Promise.race([
        firstTokenReady,
        new Promise((_, rej) => setTimeout(() => rej(new Error('QR token timeout')), 8000)),
      ]);
    } catch (err) {
      logger.warn(`QR login first token timeout for ${sessionKey}:`, err.message);
    }

    // Resolve/reject: mark terminal, stop the GramJS loop, and drop the client.
    qrPromise.then(user => {
      if (!this.qrLoginStates.has(sessionKey)) return;
      state.completed = true;
      state.user = user;
      state.sessionString = client.session.save();
      state.phone = user.phone || sessionKey;
      state.authorized = true;
      if (state.cleanupTimer) { clearTimeout(state.cleanupTimer); state.cleanupTimer = null; }
      try { client.destroy(); } catch {}
      // Keep the terminal state briefly so the frontend can read it, then free memory.
      state.cleanupTimer = setTimeout(() => this.cleanupQrLogin(sessionKey), QR_POST_COMPLETE_TTL_MS);
      logger.info(`QR login success for ${sessionKey} (phone ${state.phone})`);
    }).catch(err => {
      if (!this.qrLoginStates.has(sessionKey)) return;
      state.completed = true;
      state.error = err.message;
      if (state.cleanupTimer) { clearTimeout(state.cleanupTimer); state.cleanupTimer = null; }
      try { client.destroy(); } catch {}
      state.cleanupTimer = setTimeout(() => this.cleanupQrLogin(sessionKey), QR_POST_COMPLETE_TTL_MS);
      logger.warn(`QR login failed for ${sessionKey}: ${err.message}`);
    });

    return {
      qrUrl: firstToken ? `tg://login?token=${firstToken}` : null,
      token: firstToken,
      expires: state.expires,
    };
  }

  // LOCAL-DEV-ONLY: QR Login bypass
  getQrLoginStatus(sessionKey) {
    const state = this.qrLoginStates.get(sessionKey);
    if (!state) return { status: 'not_found' };

    // Defense-in-depth: expire stale pending sessions that outlived their lifetime.
    if (!state.completed && Date.now() - state.startedAt > QR_SESSION_LIFETIME_MS) {
      this.cleanupQrLogin(sessionKey);
      return { status: 'expired' };
    }

    if (state.completed) {
      if (state.error) return { status: 'error', error: state.error };
      return {
        status: 'authorized',
        phone: state.phone,
        sessionString: state.sessionString,
        apiId: state.apiId,
        apiHash: state.apiHash,
      };
    }

    return { status: 'pending', token: state.token, expires: state.expires };
  }
}

export default new TelegramService();
