#!/usr/bin/env node
'use strict';
// One-time build for the "LLM and Security Literature Cluster" app.
//
// Downloads the public LLM Universe dataset and keeps only the two continents
// this app focuses on, then writes static/apps/llm-security-cluster/papers.json.
// The app loads that file locally, so it runs fully in the browser with no
// upstream request. Re-run any time the upstream data changes.
//
//   node scripts/build-llm-security-cluster.js   [base-url]

const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'https://ravishukla1112.github.io/llm-universe/data').replace(/\/$/, '');
// The two continents this app covers (ids as used in points.bin / topics.json):
//   3 = "Agents, Code & Cybersecurity", 6 = "Security, Privacy & Attacks"
const CONTINENTS = [3, 6];
const OUT = path.join(__dirname, '..', 'static', 'apps', 'llm-security-cluster', 'papers.json');

async function fetchWithRetry(url, tries = 5) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`GET ${url} -> HTTP ${r.status}`);
      return r;
    } catch (e) {
      lastErr = e;
      if (i < tries - 1) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}
async function getJson(url) { return (await fetchWithRetry(url)).json(); }
async function getBuf(url) { return Buffer.from(await (await fetchWithRetry(url)).arrayBuffer()); }

(async () => {
  const manifest = await getJson(BASE + '/manifest.json');
  const L = manifest.layout;
  const shardN = manifest.config.meta_chunk; // papers per meta shard (10000)
  const nPoints = L.continent.length;

  const topics = await getJson(BASE + '/topics.json');
  const continents = await getJson(BASE + '/continents.json');
  const pts = await getBuf(BASE + '/points.bin');
  if (pts.length < L.flags.offset + nPoints) throw new Error('points.bin is smaller than the manifest describes');

  const tOff = L.topic.offset, cOff = L.continent.offset, fOff = L.flags.offset;
  const keep = new Set(CONTINENTS);

  const meta = {};
  async function shard(i) {
    const s = Math.floor(i / shardN);
    if (!(s in meta)) {
      const name = String(s).padStart(3, '0');
      meta[s] = await getJson(BASE + `/meta/${name}.json`);
    }
    return meta[s];
  }

  const contIdx = new Map(continents.map(c => [c.continent, c]));

  // The subcategories (topics) inside the two continents, grouped and largest first.
  const outTopics = topics.filter(t => keep.has(t.continent))
    .sort((a, b) => a.continent - b.continent || b.size - a.size)
    .map(t => ({ topic: t.topic, continent: t.continent, label: t.label,
                 size: t.size, rising_stars: t.rising_stars, flag: t.flag || '' }));

  const papers = [];
  for (let i = 0; i < nPoints; i++) {
    const c = pts[cOff + i];
    if (!keep.has(c)) continue;
    const rec = (await shard(i))[i % shardN];
    if (!rec) continue;
    papers.push([
      rec[0],                        // title
      rec[1],                        // year
      rec[2],                        // authors (comma string)
      rec[3],                        // institutions (semicolon string)
      rec[4],                        // citations
      rec[5],                        // DOI
      rec[6],                        // OpenAlex work id
      c,                             // continent
      pts.readUInt16LE(tOff + i * 2), // topic
      pts[fOff + i],                 // flags (rising_star=1, landmark=2, prehistory=4, self_published=8)
    ]);
  }

  const out = {
    source: 'https://github.com/ravishukla1112/llm-universe',
    data: 'OpenAlex (CC0)',
    built_utc: new Date().toISOString(),
    continents: Object.fromEntries(CONTINENTS.map(c => {
      const cc = contIdx.get(c);
      return [c, { label: cc.label, size: cc.size, keywords: cc.keywords,
                   dominant_subfield: cc.dominant_subfield }];
    })),
    topics: outTopics,
    papers,
  };

  fs.writeFileSync(OUT, JSON.stringify(out));
  const mb = (fs.statSync(OUT).size / 1048576).toFixed(1);
  console.log(`wrote ${papers.length} papers (${outTopics.length} subcategories) in ` +
              `${CONTINENTS.map(c => contIdx.get(c).label).join(' + ')} -> ${OUT} (${mb} MB)`);
})().catch(e => {
  console.error((e && (e.message || e)) + (e && e.cause ? ` (${e.cause.code || e.cause.message})` : ''));
  process.exit(1);
});
