const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const fs = require('node:fs');

for (const [moduleName, path] of [
  ['image', '/view-asset/:id'],
  ['note', '/read-note/:id'],
  ['audio', '/stream-voice/:id'],
  ['audio', '/skin/:id'],
]) {
  const mod = require('../routes/' + moduleName);
  const route = (mod.audioRouter || mod).stack.find(layer => layer.route?.path === path);
  const handler = route.route.stack.at(-1).handle;
  test(path, async t => {
    t.mock.method(jwt, 'verify', token => {
      if (!token || token === 'invalid') throw new Error('Invalid session');
      return { id: token };
    });
    if (moduleName === 'image') t.mock.method(fs, 'existsSync', () => true);
    const row = {
      user_id: 'sender', recipient_id: 'friend',
      allowed_views: 1, allowed_plays: 1, current_views: 0, current_plays: 0,
      image_path: 'test.jpg', audio_data: Buffer.from('test'),
    };
    let writes = 0;
    const pool = {
      async query(sql) {
        if (sql.trim().startsWith('SELECT')) {
          assert.match(sql, /\.user_id,/);
          assert.match(sql, /\.recipient_id/);
          return [[row]];
        }
        writes++;
        return [{ affectedRows: 1 }];
      },
    };
    async function read(account, expected, count = 0) {
      writes = 0;
      const req = {
        app: { get: () => pool }, params: { id: 'moment' }, query: {},
        headers: account ? { authorization: 'Bearer ' + account } : {},
      };
      const res = {
        status(code) { this.code = code; return this; },
        setHeader() {}, writeHead(code) { this.code = code; },
        json() { this.code ??= 200; }, sendFile() { this.code = 200; }, end() {},
      };
      await handler(req, res);
      assert.equal(res.code, expected, account || 'anonymous');
      assert.equal(writes, count);
    }
    const usesView = path === '/skin/:id' ? 0 : 1;
    await read(null, 401);
    await read('invalid', 401);
    await read('stranger', 403);
    await read('sender', 200);
    await read('friend', 200, usesView);
    if (usesView) {
      row.expired_at = new Date();
      await read('sender', 410);
      await read('friend', 410);
      row.expired_at = null;
    }
    row.recipient_id = null;
    await read(null, 200, usesView);
  });
}
