// Loads the engine's data files in node, for tools and tests.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { unpackNets } from '../src/engine/weights.js';

const file = name => new URL(`../weights/${name}`, import.meta.url);
export const loadNets = () => unpackNets(new Uint8Array(zlib.gunzipSync(fs.readFileSync(file('nets.bin.gz')))));
// The bearoff table's bytes, for `new Bearoff(bytes)`.
export const loadBearoff = () => new Uint8Array(zlib.gunzipSync(fs.readFileSync(file('bearoff.bin.gz'))));
