import { once } from 'node:events';
import net from 'node:net';
import type { TestContext } from 'node:test';

type Rows = Record<string, string>[];
export type Answer = { rows?: Rows; thenDrop?: boolean } | 'drop';

export const DROPPED = '57P01 terminating connection due to administrator command';

function message(type: string, ...parts: Buffer[]) {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(5);
  head.write(type, 0, 'latin1');
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}

const text = (value: string) => Buffer.from(`${value}\0`);
const int16 = (value: number) => { const b = Buffer.alloc(2); b.writeInt16BE(value); return b; };
const int32 = (value: number) => { const b = Buffer.alloc(4); b.writeInt32BE(value); return b; };

const READY = message('Z', Buffer.from('I'));
const WELCOME = Buffer.concat([message('R', int32(0)), READY]);
const PARSED = Buffer.concat([message('1'), message('2')]);
const TERMINATED = message('E', text('SFATAL'), text('C57P01'), text('Mterminating connection due to administrator command'), Buffer.alloc(1));

function result(rows: Rows) {
  const columns = Object.keys(rows[0] ?? {});
  const described = message('T', int16(columns.length), ...columns.flatMap(name => [text(name), int32(0), int16(0), int32(25), int16(-1), int32(-1), int16(0)]));
  const data = rows.map(row => message('D', int16(columns.length), ...columns.flatMap(name => {
    const value = Buffer.from(row[name]);
    return [int32(value.length), value];
  })));
  return Buffer.concat([...(rows.length ? [described, ...data] : []), message('C', text(`SELECT ${rows.length}`)), READY]);
}

export async function listen(server: net.Server) {
  await once(server.listen(0, '127.0.0.1'), 'listening');
  return (server.address() as net.AddressInfo).port;
}

export async function fakeDatabase(t: TestContext, answer: (sql: string) => Answer) {
  const sockets = new Set<net.Socket>();
  const state = {
    connections: 0,
    dropNextAtStart: false,
    terminate: () => sockets.forEach(socket => socket.end(TERMINATED)),
  };
  const server = net.createServer(socket => {
    let pending = Buffer.alloc(0);
    let started = false;
    let prepared = '';
    state.connections += 1;
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});

    const reply = (sql: string, before = Buffer.alloc(0)) => {
      const answered = answer(sql);
      if (answered === 'drop') return socket.end(TERMINATED);
      const sent = Buffer.concat([before, result(answered.rows ?? [])]);
      return answered.thenDrop ? socket.end(Buffer.concat([sent, TERMINATED])) : socket.write(sent);
    };

    socket.on('data', chunk => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 5) {
        const length = started ? pending.readInt32BE(1) + 1 : pending.readInt32BE(0);
        if (pending.length < length) return;
        const type = started ? String.fromCharCode(pending[0]) : 'startup';
        const fields = pending.subarray(5, length).toString().split('\0');
        pending = pending.subarray(length);
        started = true;
        if (type === 'startup') {
          if (state.dropNextAtStart) socket.end(Buffer.concat([WELCOME, TERMINATED]));
          else socket.write(WELCOME);
          state.dropNextAtStart = false;
        }
        if (type === 'Q') reply(fields[0]);
        if (type === 'P') prepared = fields[1];
        if (type === 'S') reply(prepared, PARSED);
        if (type === 'X') socket.end();
      }
    });
  });
  const port = await listen(server);
  t.after(() => {
    sockets.forEach(socket => socket.destroy());
    server.close();
  });
  return { port, state };
}
