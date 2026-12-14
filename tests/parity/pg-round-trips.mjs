import { writeFileSync } from 'node:fs';
import pg from 'pg';

const sourcePort = new URL(process.env.SOURCE_DATABASE_URL).port || '5432';
const tally = { source: { roundTrips: 0, largestBatch: 0 }, target: { roundTrips: 0, largestBatch: 0 } };
const query = pg.Client.prototype.query;

pg.Client.prototype.query = function (config, values, callback) {
  const side = tally[String(this.port) === sourcePort ? 'source' : 'target'];
  side.roundTrips += 1;
  for (const value of Array.isArray(values) ? values : []) {
    if (typeof value === 'string' && value.startsWith('[')) side.largestBatch = Math.max(side.largestBatch, JSON.parse(value).length);
  }
  return query.call(this, config, values, callback);
};

process.on('exit', () => writeFileSync(process.env.PG_ROUND_TRIPS_OUT, JSON.stringify(tally)));
