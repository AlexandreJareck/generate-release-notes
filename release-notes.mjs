// release-notes.mjs
// Uso: node release-notes.mjs

import https from 'https';
import fs    from 'fs';
import path  from 'path';

// ─── CARREGAR .env ────────────────────────────────────────────────────────────
function loadEnv() {
  const envPath = path.resolve('.env');
  if (!fs.existsSync(envPath)) {
    console.warn('⚠️  Arquivo .env não encontrado. Usando variáveis de ambiente do sistema.');
    return;
  }
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [key, ...rest] = trimmed.split('=');
    if (key) process.env[key.trim()] = rest.join('=').trim();
  }
}
loadEnv();

// ─── CONFIGURAÇÃO ─────────────────────────────────────────────────────────────
const CONFIG = {
  // Azure DevOps
  org:       process.env.AZURE_ORG,
  project:   process.env.AZURE_PROJECT,
  releaseId: process.env.AZURE_RELEASE_ID,
  version:   process.env.RELEASE_VERSION || 'v1.0.0',
  patToken:  process.env.AZURE_PAT,

  // Provedor de IA: 'anthropic' ou 'gemini'
  aiProvider:   process.env.AI_PROVIDER || 'gemini',
  anthropicKey: process.env.ANTHROPIC_API_KEY,
  googleApiKey: process.env.GOOGLE_API_KEY,
};

// ─── VALIDAÇÃO ────────────────────────────────────────────────────────────────
function validate() {
  const required = ['org', 'project', 'releaseId', 'patToken'];
  const missing  = required.filter(k => !CONFIG[k]);
  if (missing.length) throw new Error(`Variáveis obrigatórias não definidas: ${missing.map(k => k.toUpperCase()).join(', ')}`);

  if (CONFIG.aiProvider === 'anthropic' && !CONFIG.anthropicKey)
    throw new Error('ANTHROPIC_API_KEY não definida no .env');

  if (CONFIG.aiProvider === 'gemini' && !CONFIG.googleApiKey)
    throw new Error('GOOGLE_API_KEY não definida no .env');

  const providers = ['anthropic', 'gemini'];
  if (!providers.includes(CONFIG.aiProvider))
    throw new Error(`AI_PROVIDER inválido. Use: ${providers.join(' | ')}`);
}
// ─────────────────────────────────────────────────────────────────────────────

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

// ── 1. Buscar Work Items da Release ──────────────────────────────────────────
async function getWorkItems() {
  const project = encodeURIComponent(CONFIG.project);
  const b64     = Buffer.from(':' + CONFIG.patToken).toString('base64');

  console.log(`\n🔍 Buscando Work Items da Release #${CONFIG.releaseId}...`);

  const res = await request({
    hostname: 'vsrm.dev.azure.com',
    path:     `/${CONFIG.org}/${project}/_apis/release/releases/${CONFIG.releaseId}/workitems?api-version=7.1`,
    method:   'GET',
    headers:  { 'Authorization': 'Basic ' + b64 }
  });

  if (res.status !== 200)
    throw new Error(`Azure DevOps API retornou ${res.status}. Verifique o PAT e o Release ID.`);

  const items = res.body.value || [];
  if (items.length === 0) throw new Error('Nenhum Work Item encontrado nessa Release.');

  console.log(`✅ ${items.length} Work Item(s) encontrado(s).`);
  return items;
}

// ── 2. Buscar detalhes dos Work Items ────────────────────────────────────────
async function getWorkItemDetails(items) {
  const b64 = Buffer.from(':' + CONFIG.patToken).toString('base64');
  console.log('📋 Buscando detalhes dos Work Items...');

  const results = [];
  for (const item of items) {
    const res = await request({
      hostname: 'dev.azure.com',
      path:     `/${CONFIG.org}/_apis/wit/workitems/${item.id}?fields=System.Title,System.WorkItemType,System.Description,System.State&api-version=7.1`,
      method:   'GET',
      headers:  { 'Authorization': 'Basic ' + b64 }
    });

    if (res.status === 200) {
      results.push(res.body);
    } else {
      console.log(`⚠️  Work Item #${item.id} não encontrado, ignorando.`);
    }
  }

  return results;
}

// ── 3a. Gerar com Anthropic ───────────────────────────────────────────────────
async function generateWithAnthropic(prompt) {
  const payload = JSON.stringify({
    model:      'claude-sonnet-4-20250514',
    max_tokens: 1000,
    messages:   [{ role: 'user', content: prompt }]
  });

  const res = await request({
    hostname: 'api.anthropic.com',
    path:     '/v1/messages',
    method:   'POST',
    headers:  {
      'Content-Type':      'application/json',
      'x-api-key':         CONFIG.anthropicKey,
      'anthropic-version': '2023-06-01',
      'Content-Length':    Buffer.byteLength(payload)
    }
  }, payload);

  if (res.status !== 200) throw new Error(`Anthropic API retornou ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.content?.[0]?.text;
}

// ── 3b. Gerar com Gemini ──────────────────────────────────────────────────────
async function generateWithGemini(prompt) {
  const payload = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }]
  });

  const res = await request({
    hostname: 'generativelanguage.googleapis.com',
    path:     `/v1beta/models/gemini-2.5-flash:generateContent?key=${CONFIG.googleApiKey}`,
    method:   'POST',
    headers:  {
      'Content-Type':   'application/json',
      'Content-Length': Buffer.byteLength(payload)
    }
  }, payload);

  if (res.status !== 200) throw new Error(`Gemini API retornou ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.candidates?.[0]?.content?.parts?.[0]?.text;
}

// ── 3. Gerar Release Notes (roteador de provedor) ─────────────────────────────
async function generateReleaseNotes(details) {
  console.log(`🤖 Gerando Release Notes com ${CONFIG.aiProvider}...`);

  const wiText = details.map(w => {
    const f    = w.fields;
    const desc = f['System.Description']
      ? f['System.Description'].replace(/<[^>]+>/g, '').substring(0, 200)
      : '';
    return `- [${f['System.WorkItemType']}] #${w.id}: ${f['System.Title']}${desc ? ' — ' + desc : ''}`;
  }).join('\n');

  const prompt = `Gere um Release Note profissional em português para a versão ${CONFIG.version} com base nos seguintes Work Items do Azure DevOps:\n\n${wiText}\n\nFormate com seções: Novidades, Correções, Melhorias Técnicas (inclua apenas as seções que tiverem itens). Use markdown. Seja objetivo e claro. Inclua a data de hoje.`;

  const generators = {
    anthropic: generateWithAnthropic,
    gemini:    generateWithGemini,
  };

  const notes = await generators[CONFIG.aiProvider](prompt);
  return notes || 'Não foi possível gerar o texto.';
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  Gerador de Release Notes — Azure DevOps');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  try {
    validate();

    const workItems = await getWorkItems();
    const details   = await getWorkItemDetails(workItems);

    if (details.length === 0)
      throw new Error('Nenhum Work Item válido encontrado para gerar o Release Note.');

    const notes    = await generateReleaseNotes(details);
    const filename = `release-notes-${CONFIG.version}-release${CONFIG.releaseId}.md`;

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`  Release Notes — ${CONFIG.version}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    console.log(notes);

    fs.writeFileSync(filename, notes, 'utf8');
    console.log(`\n💾 Salvo em: ${filename}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  } catch (err) {
    console.error('\n❌ Erro:', err.message);
    process.exit(1);
  }
}

main();
