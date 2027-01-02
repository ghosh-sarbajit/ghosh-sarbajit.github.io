// LLM and Security Literature Cluster: a browser-only map of two LLM-Universe
// continents — "Agents, Code & Cybersecurity" and "Security, Privacy & Attacks" —
// with their subcategories. The whole corpus (papers.json) is bundled with the
// page, so it loads locally and nothing is sent anywhere.
(function (root) {
  'use strict';
  const A = root.Apps;

  const CONTINENTS = [3, 6]; // ids, as in points.bin / topics.json
  const DATA_URL = 'papers.json';
  const PAGE = 80;

  // flags bitmask, as in manifest.json
  const FLAG = { rising_star: 1, landmark: 2, prehistory: 4, self_published: 8 };

  const esc = A.escapeHtml;
  const $ = (sel, el = document) => el.querySelector(sel);
  const printf02 = n => String(n).padStart(2, '0');

  const app = $('[data-app="llm-security-cluster"]');
  if (!app) return;

  const state = {
    data: null, papers: [], selected: new Set(), shown: PAGE,
    continent: null, topic: null,
  };

  // ------------------------------------------------------------------ derived

  const urlOf = p => p.doi ? `https://doi.org/${p.doi}` : `https://openalex.org/W${p.work}`;
  const arxivOf = p => {
    const m = /^10\.48550\/arxiv\.(.+)$/i.exec(p.doi || '');
    return m ? `https://arxiv.org/abs/${m[1].replace(/v\d+$/, '')}` : null;
  };
  const topicName = id => { const t = state.data.topicsById[id]; return t ? t.label : 'unclassified'; };
  const contName = c => (state.data.continents[c] || {}).label || `cont ${c}`;

  // ------------------------------------------------------------------ load

  boot();
  async function boot() {
    const hint = $('[data-loading]', app);
    try {
      const r = await fetch(DATA_URL);
      if (!r.ok) throw new Error(`papers.json: HTTP ${r.status}`);
      const data = await r.json();

      // topic id -> {continent, label}; paper rows (arrays) -> objects
      data.topicsById = Object.fromEntries(data.topics.map(t => [t.topic, t]));
      const papers = data.papers.map((x, i) => ({
        id: i, title: x[0], year: x[1], authors: x[2], institutions: x[3],
        cites: x[4], doi: x[5], work: x[6], continent: x[7], topic: x[8], flags: x[9],
      }));

      state.data = data;
      state.papers = papers;
      renderFrontiers();
      renderFilters();
      render();
      const ex = $('[data-explorer]', app);
      ex.hidden = false;
      ex.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      hint.hidden = false;
      hint.textContent = `Could not load the bundled dataset (${DATA_URL}): ${err.message}`;
    }
  }

  // ------------------------------------------------------------------ frontiers

  function renderFrontiers() {
    const box = $('[data-frontiers]', app);
    const built = new Date(state.data.built_utc);
    $('[data-built]', app).innerHTML =
      `${state.papers.length} papers · ${state.data.topics.length} subcategories · ` +
      `<a href="${esc(state.data.source)}" target="_blank" rel="noopener">LLM Universe</a> (${esc(state.data.data)}), ` +
      `bundled ${esc(built.toISOString().slice(0, 10))}`;

    box.innerHTML = CONTINENTS.map((c, i) => {
      const cc = state.data.continents[c];
      const n = state.papers.filter(p => p.continent === c).length;
      const nsub = state.data.topics.filter(t => t.continent === c).length;
      return `
      <button type="button" class="app-card frontier${state.continent === c ? ' on' : ''}" data-continent="${c}">
        <span class="app-num">${printf02(i + 1)}</span>
        <span class="app-text">
          <span class="app-name">${esc(cc.label)}</span>
          <span class="app-sum">${n.toLocaleString()} papers · ${nsub} subcategories · ${esc(cc.dominant_subfield)}</span>
          <span class="app-steps">${esc(cc.keywords)}</span>
        </span>
        <span class="app-go" aria-hidden="true">❯</span>
      </button>`;
    }).join('');
  }

  // ------------------------------------------------------------------ filters

  function renderFilters() {
    // continent chips
    const cbox = $('[data-continent-filter]', app);
    const ccounts = {};
    state.papers.forEach(p => { ccounts[p.continent] = (ccounts[p.continent] || 0) + 1; });
    cbox.innerHTML = CONTINENTS.map(c =>
      `<button type="button" class="tpc${state.continent === c ? ' on' : ''}" data-continent="${c}">` +
      `${esc(contName(c))} <small>${ccounts[c] || 0}</small></button>`).join('');

    // topic chips, grouped by the current continent (or both)
    const tbox = $('[data-topic-filter]', app);
    const pool = state.data.topics.filter(t => !state.continent || t.continent === state.continent);
    const tcounts = {};
    state.papers.forEach(p => { tcounts[p.topic] = (tcounts[p.topic] || 0) + 1; });
    tbox.innerHTML = pool.map(t =>
      `<button type="button" class="tpc${state.topic === t.topic ? ' on' : ''}" data-topic="${t.topic}">` +
      `${esc(t.label)} <small>${tcounts[t.topic] || 0}</small>` +
      `${t.flag === 'hot' ? ' <span title="rising fast">&#128293;</span>' : ''}</button>`).join('');

    // year bounds
    const years = state.papers.map(p => p.year);
    $('[data-tools]', app).yfrom.min = Math.min(...years);
    $('[data-tools]', app).yto.max = Math.max(...years);
  }

  function filtered() {
    const t = $('[data-tools]', app);
    const q = t.q.value.trim().toLowerCase();
    const yf = +t.yfrom.value || 0, yt = +t.yto.value || 9999, mc = +t.minc.value || 0;
    const known = A.bibliography().titles;
    let rows = state.papers.filter(p =>
      (!state.continent || p.continent === state.continent) &&
      (!state.topic || p.topic === state.topic) &&
      p.year >= yf && p.year <= yt && p.cites >= mc &&
      (!t.hideknown.checked || !known.has(A.normTitle(p.title))) &&
      (!q || (p.title + ' ' + p.authors).toLowerCase().includes(q)));
    const cmp = {
      newest: (a, b) => b.year - a.year || b.cites - a.cites,
      oldest: (a, b) => a.year - b.year || a.title.localeCompare(b.title),
      cited: (a, b) => b.cites - a.cites || b.year - a.year,
      title: (a, b) => a.title.localeCompare(b.title),
    }[t.sort.value];
    return rows.sort(cmp);
  }

  // selection if there is one, otherwise the filtered list
  function scope() {
    const rows = filtered();
    if (!state.selected.size) return { rows, label: `the ${rows.length} papers shown` };
    const sel = state.papers.filter(p => state.selected.has(p.id));
    return { rows: sel, label: `the ${sel.length} selected papers` };
  }

  // ------------------------------------------------------------------ cards

  function badge(f, name) {
    if (!(f & FLAG[name])) return '';
    const label = { rising_star: 'rising star', landmark: 'landmark',
                    prehistory: 'pre-2018', self_published: 'self-published' }[name];
    return `<span class="tag flag-${name}" title="${label}">${label}</span>`;
  }

  function card(p) {
    const url = urlOf(p), ax = arxivOf(p);
    const inst = p.institutions ? (p.institutions.length > 70 ? p.institutions.slice(0, 67) + '…' : p.institutions) : '';
    const have = A.bibliography().titles.has(A.normTitle(p.title));
    return `
    <article class="paper${state.selected.has(p.id) ? ' picked' : ''}" data-id="${p.id}">
      <label class="pick" title="Select"><input type="checkbox" data-pick ${state.selected.has(p.id) ? 'checked' : ''}><span class="sr">Select</span></label>
      <div class="paper-main">
        <h3 class="pub-title"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(p.title)}</a></h3>
        <p class="pub-authors">${esc(p.authors)}</p>
        <p class="pub-venue">${esc(p.year)}${inst ? ' · ' + esc(inst) : ''} · ${p.cites.toLocaleString()} citations</p>
        <p class="paper-tags">
          <button type="button" class="tpc" data-topic="${p.topic}">${esc(topicName(p.topic))}</button>
          <span class="file">→ ${esc(contName(p.continent))}</span>
          ${badge(p.flags, 'rising_star')}${badge(p.flags, 'landmark')}${badge(p.flags, 'self_published')}
          ${have ? '<span class="have">in your bibliography</span>' : ''}
        </p>
        <p class="paper-links">
          <a href="${esc(url)}" target="_blank" rel="noopener">${p.doi ? 'DOI' : 'OpenAlex'}</a>
          ${ax ? `<a href="${esc(ax)}" target="_blank" rel="noopener">arXiv</a>` : ''}
          <a href="https://openalex.org/W${esc(p.work)}" target="_blank" rel="noopener">OpenAlex</a>
          <button type="button" data-copy>Copy title</button>
          <button type="button" data-cite>Get BibTeX →</button>
        </p>
      </div>
      <div class="score" title="Citations on OpenAlex"><b>${p.cites.toLocaleString()}</b><span>citations</span></div>
    </article>`;
  }

  function render() {
    const rows = filtered();
    $('[data-count]', app).textContent = `${rows.length.toLocaleString()} of ${state.papers.length.toLocaleString()} papers` +
      (state.selected.size ? ` · ${state.selected.size} selected` : '');
    $('[data-scope]', app).textContent = `Downloads use ${scope().label}.`;
    const list = $('[data-list]', app);
    list.innerHTML = rows.length
      ? rows.slice(0, state.shown).map(card).join('')
      : '<p class="empty">No papers match these filters.</p>';
    const more = $('[data-more]', app);
    more.hidden = rows.length <= state.shown;
    more.textContent = `Show ${Math.min(PAGE, rows.length - state.shown)} more`;
  }

  // ------------------------------------------------------------------ wiring

  const tools = $('[data-tools]', app);
  tools.addEventListener('input', () => { state.shown = PAGE; render(); });
  tools.addEventListener('submit', e => e.preventDefault());
  $('[data-more]', app).addEventListener('click', () => { state.shown += PAGE; render(); });

  // frontier tiles and the continent chips both toggle the same state
  function pickContinent(el) {
    const c = +el.dataset.continent;
    state.continent = state.continent === c ? null : c;
    state.topic = null; state.shown = PAGE;
    renderFrontiers(); renderFilters(); render();
  }
  $('[data-frontiers]', app).addEventListener('click', e => {
    const b = e.target.closest('[data-continent]'); if (b) pickContinent(b);
  });
  $('[data-continent-filter]', app).addEventListener('click', e => {
    const b = e.target.closest('[data-continent]'); if (b) pickContinent(b);
  });

  $('[data-topic-filter]', app).addEventListener('click', e => {
    const b = e.target.closest('[data-topic]'); if (!b) return;
    const t = +b.dataset.topic;
    state.topic = state.topic === t ? null : t;
    state.shown = PAGE;
    renderFilters(); render();
  });

  const ex = $('[data-explorer]', app);
  ex.addEventListener('click', e => {
    const tpc = e.target.closest('.paper [data-topic]');
    if (tpc) { state.topic = +tpc.dataset.topic; state.shown = PAGE; renderFilters(); render(); return; }
    const art = e.target.closest('.paper');
    const p = art && state.papers.find(x => x.id === +art.dataset.id);
    if (!p) return;
    if (e.target.matches('[data-copy]')) A.copy(p.title, e.target);
    if (e.target.matches('[data-cite]')) sendToCitation([p]);
  });
  ex.addEventListener('change', e => {
    if (!e.target.matches('[data-pick]')) return;
    const id = +e.target.closest('.paper').dataset.id;
    e.target.checked ? state.selected.add(id) : state.selected.delete(id);
    e.target.closest('.paper').classList.toggle('picked', e.target.checked);
    render();
  });

  $('[data-select-shown]', app).addEventListener('click', () => {
    filtered().forEach(p => state.selected.add(p.id));
    render();
  });
  $('[data-select-none]', app).addEventListener('click', () => { state.selected.clear(); render(); });

  A.bibPanel($('[data-bib-panel]', app), render);

  // ------------------------------------------------------------------ exports

  $('[data-downloads]', app).addEventListener('click', e => {
    const kind = e.target.dataset.dl;
    if (!kind) return;
    const { rows } = scope();
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'csv') A.download(`LLMSecurityCluster_${stamp}.csv`, toCsv(rows), 'text/csv');
    if (kind === 'json') A.download(`LLMSecurityCluster_${stamp}.json`, toJson(rows), 'application/json');
    if (kind === 'cite') sendToCitation(rows);
  });

  function csvRow(p) {
    return [p.title, p.year, p.authors, p.institutions, p.cites, p.doi,
            urlOf(p), contName(p.continent), topicName(p.topic)];
  }
  function toCsv(rows) {
    return A.toCsv([['title', 'year', 'authors', 'institutions', 'citations', 'doi', 'url', 'continent', 'subcategory']]
      .concat(rows.map(csvRow)));
  }
  function toJson(rows) {
    return JSON.stringify({
      source: state.data.source, generated: new Date().toISOString(),
      papers: rows.map(p => ({ title: p.title, year: p.year, authors: p.authors, institutions: p.institutions,
        citations: p.cites, doi: p.doi, openalex: p.work, url: urlOf(p),
        continent: contName(p.continent), subcategory: topicName(p.topic) })),
    }, null, 2);
  }

  function sendToCitation(rows) {
    if (!rows.length) return;
    const url = app.dataset.citationUrl;
    const titles = rows.map(p => p.title);
    if (A.save(A.HANDOFF_KEY, { titles, at: Date.now() })) location.href = url;
    else location.href = url + '#titles=' + encodeURIComponent(titles.join('\n'));
  }
})(this);
