// v3.0.0: progressive lab hints, the Diff vs. Solution viewer, the topology Resource Inspector and SVG export.
import { esc } from './canvas.js';
import { diffLines, compactRows } from './diff.js';

const CLOUD_LABEL = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Serializes the topology SVG with the page's CSS rules written inline, so it opens the same way anywhere. */
export function topologySvgText(svg, title) {
  const clone = svg.cloneNode(true);
  const rules = [];
  const walk = (list) => { for (const r of list) { if (r.cssRules && !r.selectorText) { walk(r.cssRules); } else if (r.selectorText && r.selectorText.split(',').some((one) => /(^|[\s>+~])(svg|text)\b|\.(node|edge|vpcBox|subPub|subPri|groupBox|subOpen|pill|hit-ok|hit-no)\b/.test(one.trim())) && !/:hover|:focus/.test(r.selectorText)) rules.push(r); } };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* other origin */ } }
  const rootStyle = getComputedStyle(document.documentElement);
  const resolve = (value) => value.replace(/var\((--[\w-]+)(?:,\s*([^)]*))?\)/g, (_, name, fallback) => (rootStyle.getPropertyValue(name).trim() || fallback || '').trim());
  const props = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'font-family', 'font-size', 'font-weight', 'opacity', 'cursor'];
  const src = [svg, ...svg.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el), style = [];
    for (const p of props) { const v = cs.getPropertyValue(p); if (v && !(p === 'cursor')) style.push(`${p}:${resolve(v)}`); }
    if (style.length) dst[i].setAttribute('style', style.join(';'));
  });
  for (const el of [clone, ...clone.querySelectorAll('*')]) for (const a of [...el.attributes]) if (a.value.includes('var(--')) el.setAttribute(a.name, resolve(a.value));
  const vb = (svg.getAttribute('viewBox') || '0 0 800 600').split(/\s+/).map(Number);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(Math.round(vb[2]) || 800));
  clone.setAttribute('height', String(Math.round(vb[3]) || 600));
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', String(vb[0])); bg.setAttribute('y', String(vb[1])); bg.setAttribute('width', String(vb[2])); bg.setAttribute('height', String(vb[3]));
  bg.setAttribute('fill', rootStyle.getPropertyValue('--bg').trim() || '#0d151d');
  clone.insertBefore(bg, clone.firstChild);
  if (title) { const t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = title; clone.insertBefore(t, clone.firstChild); }
  // Keep a copy of the matching rules too, for editors that read <style>.
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = rules.map((r) => resolve(r.cssText)).join('\n');
  clone.insertBefore(style, clone.firstChild);
  for (const el of clone.querySelectorAll('[tabindex]')) el.removeAttribute('tabindex');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone) + '\n';
}

export function assistTools(ctx) {
  const { S, api, toast, saveFile, run, refreshFiles, setView } = ctx;
  const dialog = document.createElement('dialog');
  dialog.id = 'assistDialog'; dialog.className = 'assistDialog'; dialog.setAttribute('aria-label', 'Compare with the solution');
  document.body.append(dialog);
  const cache = new Map();
  const hintState = new Map();

  const isDrill = (p) => /^(drill[1-3]|(azure|gcp|oci)-drill[1-3])$/.test(p || '');
  const drillIdOf = (p) => (p.startsWith('drill') ? 'aws-' + p : p);
  const isCustom = (p) => /^custom-[a-z0-9][a-z0-9-]{0,47}$/.test(p || '');
  const isLab = (p) => /^(lab([1-9]|1[0-2])|(azure|gcp|oci)-lab([1-9]|1[0-2]))$/.test(p || '');

  async function reference(project) {
    if (cache.has(project)) return cache.get(project);
    let r = null;
    if (isLab(project)) r = await api(`/labs/${project}/assist`);
    else if (isCustom(project)) r = await api('/custom-labs/' + project + '/assist');
    else if (isDrill(project)) { const s = await api(`/drills/${drillIdOf(project)}/solution`); r = { id: drillIdOf(project), hints: ctx.drillHints(drillIdOf(project)), solution: s.solution }; }
    if (r) cache.set(project, r);
    return r;
  }

  // ---------- buttons in the editor action bar ----------
  const bar = document.getElementById('tfbar');
  const hintsBtn = document.createElement('button');
  hintsBtn.id = 'hintsBtn'; hintsBtn.type = 'button'; hintsBtn.textContent = 'Hint (1/3)'; hintsBtn.title = 'Show the next hint for this lab or drill';
  const diffBtn = document.createElement('button');
  diffBtn.id = 'diffBtn'; diffBtn.type = 'button'; diffBtn.textContent = 'Diff vs. Solution'; diffBtn.title = 'Compare your file with the solution, line by line';
  const state = bar.querySelector('.state');
  bar.insertBefore(hintsBtn, state); bar.insertBefore(diffBtn, state);

  const panel = document.createElement('div');
  panel.id = 'hintsPanel'; panel.className = 'hintsPanel'; panel.hidden = true; panel.setAttribute('aria-live', 'polite');
  bar.parentElement.insertBefore(panel, bar);

  function buttonsUi() {
    const ok = isLab(S.project) || isDrill(S.project) || isCustom(S.project);
    hintsBtn.hidden = !ok; diffBtn.hidden = !ok;
    const n = hintState.get(S.project) || 0;
    hintsBtn.textContent = n >= 3 ? 'Hints (3/3)' : `Hint (${n + 1}/3)`;
    if (panel.dataset.project !== S.project) panel.hidden = true;
  }

  async function showHints() {
    const ref = await reference(S.project);
    if (!ref) return toast('Open a lab or an incident drill to get hints.');
    const n = Math.min(3, (hintState.get(S.project) || 0) + 1);
    hintState.set(S.project, n);
    const labels = ['Where to look', 'Resource and attribute', 'Exact change'];
    panel.dataset.project = S.project;
    panel.innerHTML = `<div class="hintsHead"><b>Hints for ${esc(ref.title || ref.id)}</b><span class="grow"></span><button class="ghost" data-hide>Hide</button></div>` +
      ref.hints.slice(0, n).map((h, i) => `<div class="hintItem" data-hint="${i + 1}"><small>Hint ${i + 1}/3 · ${labels[i]}</small><pre>${esc(h)}</pre></div>`).join('') +
      (n < 3 ? `<button class="ghost" data-more>Show hint ${n + 1}/3</button>` : '<small class="dim">That was the last hint. Diff vs. Solution shows every difference.</small>');
    panel.hidden = false;
    panel.querySelector('[data-hide]').onclick = () => { panel.hidden = true; };
    const more = panel.querySelector('[data-more]'); if (more) more.onclick = () => showHints().catch((e) => toast(e.message));
    buttonsUi();
  }
  hintsBtn.onclick = () => showHints().catch((e) => toast(e.message));

  // ---------- diff viewer ----------
  function currentText(file) {
    const f = S.files.find((x) => x.name === file);
    return f ? f.content : '';
  }
  async function openDiff() {
    const ref = await reference(S.project);
    if (!ref) return toast('Open a lab or an incident drill to compare with its solution.');
    const names = Object.keys(ref.solution);
    const file = names.includes(S.file) ? S.file : names[0];
    const mine = currentText(file), sol = ref.solution[file];
    const d = diffLines(mine, sol);
    const rows = d.same ? d.rows : compactRows(d.rows, 3);
    const sign = { same: ' ', add: '+', del: '-', gap: '' };
    dialog.innerHTML = `<div class="diffHead"><div><h2>Diff vs. Solution</h2><span class="dim">${esc(ref.title || ref.id)} · ${esc(file)}</span></div><button class="close" data-close aria-label="Close">×</button></div>
      <p class="diffSummary" id="diffSummary">${d.same ? 'Your file already matches the solution.' : `<span class="add">+${d.added} ${d.added === 1 ? 'line' : 'lines'}</span> to add from the solution · <span class="del">-${d.removed} ${d.removed === 1 ? 'line' : 'lines'}</span> in your file only`}</p>
      <div class="diffTable" role="table" aria-label="Differences">${rows.map((r) => r.type === 'gap' ? `<div class="diffRow gap"><span></span><span></span><span class="txt">⋯ ${r.count} unchanged ${r.count === 1 ? 'line' : 'lines'}</span></div>` : `<div class="diffRow ${r.type}"><span class="ln">${r.a ?? ''}</span><span class="ln">${r.b ?? ''}</span><span class="txt">${sign[r.type]} ${esc(r.text)}</span></div>`).join('')}</div>
      <p class="dim diffNote">Left numbers are lines in your file, right numbers are lines in the solution. Nothing in the editor changes until you choose Apply Solution.</p>
      <div class="actions"><button data-copy>Copy Solution</button><button data-apply class="primary" ${d.same ? 'disabled' : ''}>Apply Solution</button><button class="ghost" data-close>Close</button></div>`;
    dialog.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => dialog.close(); });
    dialog.querySelector('[data-copy]').onclick = async (e) => { const ok = await copyText(sol); e.target.textContent = ok ? 'Copied' : 'Copy failed'; };
    dialog.querySelector('[data-apply]').onclick = async () => {
      const f = S.files.find((x) => x.name === file);
      if (!f) return toast(`${file} is not in this project.`);
      f.content = sol; f.dirty = true;
      await saveFile();
      await refreshFiles();
      dialog.close();
      toast(`The solution is now in ${file}.`);
    };
    if (!dialog.open) dialog.showModal();
  }
  diffBtn.onclick = () => openDiff().catch((e) => toast(e.message));

  // ---------- topology: export SVG ----------
  const tools = document.querySelector('.canvasTools');
  const exportBtn = document.createElement('button');
  exportBtn.id = 'exportSvg'; exportBtn.className = 'ghost'; exportBtn.type = 'button'; exportBtn.textContent = 'Export SVG'; exportBtn.title = 'Download the topology as a standalone SVG image';
  tools.append(exportBtn);
  exportBtn.onclick = () => {
    const svg = document.getElementById('canvas');
    if (!svg.querySelector('.node')) return toast('There is nothing on the topology to export yet.');
    const ws = (S.ws || 'main').replace(/[^a-z0-9-]/gi, '-'), cloud = S.info?.cloud || 'aws';
    const text = topologySvgText(svg, `Cloud Simulator topology · ${ws} · ${CLOUD_LABEL[cloud]}`);
    download(`cloud-topology-${ws}-${cloud}.svg`, text, 'image/svg+xml');
    toast('Topology exported as SVG.');
  };

  // ---------- topology: resource inspector ----------
  const drawer = document.getElementById('drawer');
  function findResource(id) {
    const t = S.topo; if (!t) return null;
    for (const [key, list] of Object.entries(t)) {
      if (!Array.isArray(list)) continue;
      const x = list.find((q) => q && typeof q === 'object' && q.id === id);
      if (x) return { x, key };
    }
    return null;
  }
  const AWS_KIND = { vpc: 'VPC', subnet: 'Subnet', igw: 'Internet gateway', nat: 'NAT gateway', rtb: 'Route table', sg: 'Security group', i: 'EC2 instance', tgw: 'Transit gateway', s3: 'S3 bucket', lambda: 'Lambda function', role: 'IAM role', user: 'IAM user', policy: 'IAM policy', vpce: 'VPC endpoint', pcx: 'VPC peering', db: 'RDS database', ddb: 'DynamoDB table', sqs: 'SQS queue', sns: 'SNS topic', acm: 'TLS certificate', waf: 'Web ACL', logs: 'Log group', alb: 'Load balancer', zone: 'Hosted zone' };
  const OTHER_KIND = {
    azure: { group: 'Resource group', vnet: 'Virtual network', subnet: 'Subnet', nsg: 'Network security group', nic: 'Network card', vm: 'Virtual machine', lb: 'Load balancer', routes: 'Route table', storage: 'Storage account', vault: 'Key Vault', identity: 'Managed identity', ip: 'Public IP', nat: 'NAT gateway', zone: 'DNS zone', law: 'Log Analytics workspace' },
    gcp: { vpc: 'VPC network', subnet: 'Subnet', fw: 'Firewall rule', vm: 'Compute Engine VM', ip: 'External IP address', lb: 'Application load balancer', neg: 'Network endpoint group', bucket: 'Cloud Storage bucket', account: 'Service account', secret: 'Secret', zone: 'Cloud DNS zone' },
    oci: { vcn: 'Virtual cloud network', subnet: 'Subnet', igw: 'Internet gateway', nat: 'NAT gateway', sgw: 'Service gateway', rt: 'Route table', sl: 'Security list', nsg: 'Network security group', instance: 'Compute instance', lb: 'Load balancer', bucket: 'Object Storage bucket', vault: 'Vault', secret: 'Secret', compartment: 'Compartment', user: 'User', group: 'Group', policy: 'Policy' },
  };
  const show = (v) => {
    if (v === null || v === undefined || v === '') return '';
    if (Array.isArray(v)) return v.map(show).filter(Boolean).join(', ');
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  };
  const q = (s) => `'${String(s ?? '').replace(/'/g, '')}'`;

  function cliFor(cloud, kind, x, t) {
    const acct = t.account || '';
    if (cloud === 'aws') {
      const id = x.id;
      return {
        vpc: `aws ec2 describe-vpcs --vpc-ids ${id}`, subnet: `aws ec2 describe-subnets --subnet-ids ${id}`, igw: `aws ec2 describe-internet-gateways --internet-gateway-ids ${id}`,
        nat: `aws ec2 describe-nat-gateways --nat-gateway-ids ${id}`, rtb: `aws ec2 describe-route-tables --route-table-ids ${id}`, sg: `aws ec2 describe-security-groups --group-ids ${id}`,
        i: `aws ec2 describe-instances --instance-ids ${id}`, tgw: `aws ec2 describe-transit-gateways --transit-gateway-ids ${id}`, s3: `aws s3api get-bucket-location --bucket ${x.name || id}`,
        lambda: `aws lambda get-function --function-name ${x.name}`, role: `aws iam get-role --role-name ${x.name}`, user: `aws iam get-user --user-name ${x.name}`,
        policy: `aws iam get-policy --policy-arn ${x.arn || id}`, vpce: `aws ec2 describe-vpc-endpoints --vpc-endpoint-ids ${id}`, pcx: `aws ec2 describe-vpc-peering-connections --vpc-peering-connection-ids ${id}`,
        db: `aws rds describe-db-instances --db-instance-identifier ${x.name}`, ddb: `aws dynamodb describe-table --table-name ${x.name}`, sqs: `aws sqs get-queue-attributes --queue-url ${x.url} --attribute-names All`,
        sns: `aws sns get-topic-attributes --topic-arn ${x.arn}`, acm: `aws acm describe-certificate --certificate-arn ${x.arn || id}`, waf: `aws wafv2 get-web-acl --name ${x.name} --scope REGIONAL --id ${String(id).replace(/^waf:/, '')}`,
        logs: `aws logs describe-log-groups --log-group-name-prefix ${q(x.name)}`, alb: `aws elbv2 describe-load-balancers --names ${x.name}`, zone: `aws route53 list-resource-record-sets --hosted-zone-id ${String(id).replace(/^zone:/, '')}`,
      }[kind] || 'aws ec2 describe-vpcs';
    }
    const g = x.group ? ` -g ${x.group}` : '';
    if (cloud === 'azure') {
      return {
        group: `az group show -n ${x.name}`, vnet: `az network vnet show${g} -n ${x.name}`, subnet: `az network vnet subnet show${g} --vnet-name ${(t.vnets || []).find((v) => v.id === x.vnet)?.name || '<vnet>'} -n ${x.name}`,
        nsg: `az network nsg show${g} -n ${x.name}`, nic: `az network nic show${g} -n ${x.name}`, vm: `az vm show${g} -n ${x.name} -d`, lb: `az network lb show${g} -n ${x.name}`,
        routes: `az network route-table show${g} -n ${x.name}`, storage: `az storage account show${g} -n ${x.name}`, vault: `az keyvault show -n ${x.name}`, identity: `az identity show${g} -n ${x.name}`,
        ip: `az network public-ip show${g} -n ${x.name}`, nat: `az network nat gateway show${g} -n ${x.name}`,
      }[kind] || 'az resource list -o table';
    }
    if (cloud === 'gcp') {
      return {
        vpc: `gcloud compute networks describe ${x.name}`, subnet: `gcloud compute networks subnets describe ${x.name} --region ${x.region || 'us-central1'}`, fw: `gcloud compute firewall-rules describe ${x.name}`,
        vm: `gcloud compute instances describe ${x.name} --zone ${x.zone || 'us-central1-a'}`, ip: `gcloud compute addresses describe ${x.name} --region ${x.region || 'us-central1'}`, lb: `gcloud compute forwarding-rules describe ${x.name} --global`,
        neg: `gcloud compute network-endpoint-groups describe ${x.name} --zone ${x.zone || 'us-central1-a'}`, bucket: `gcloud storage buckets describe gs://${x.name}`, account: `gcloud iam service-accounts describe ${x.email || x.name}`,
        secret: `gcloud secrets describe ${x.name}`,
      }[kind] || 'gcloud compute networks list';
    }
    const c = `--compartment-id ${x.compartment || acct}`;
    return {
      vcn: `oci network vcn get --vcn-id ${x.id}`, subnet: `oci network subnet get --subnet-id ${x.id}`, igw: `oci network internet-gateway get --ig-id ${x.id}`, nat: `oci network nat-gateway get --nat-gateway-id ${x.id}`,
      sgw: `oci network service-gateway get --service-gateway-id ${x.id}`, rt: `oci network route-table get --rt-id ${x.id}`, sl: `oci network security-list get --security-list-id ${x.id}`, nsg: `oci network nsg get --nsg-id ${x.id}`,
      instance: `oci compute instance get --instance-id ${x.id}`, lb: `oci lb load-balancer get --load-balancer-id ${x.id}`, bucket: `oci os bucket get --bucket-name ${x.name}`, vault: `oci kms management vault get --vault-id ${x.id}`,
      compartment: `oci iam compartment get --compartment-id ${x.id}`, policy: `oci iam policy get --policy-id ${x.id}`, user: `oci iam user get --user-id ${x.id}`, group: `oci iam group get --group-id ${x.id}`,
    }[kind] || `oci network vcn list ${c}`;
  }

  const SKIP = new Set(['id', 'kind', 'name', 'raw']);
  function attributes(x, t) {
    const out = {};
    for (const [k, v] of Object.entries(x)) {
      if (SKIP.has(k)) continue;
      const label = k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
      if (Array.isArray(v) && v.some((i) => i && typeof i === 'object')) {
        out[label] = v.slice(0, 12).map((i) => Object.entries(i).filter(([, w]) => w !== null && w !== undefined && w !== '' && typeof w !== 'object').map(([a, w]) => `${a}: ${Array.isArray(w) ? w.join('/') : w}`).join(', ')).join(' | ');
      } else out[label] = show(v);
    }
    return out;
  }

  function inspectorFor(id) {
    if (!id || id === 'internet') return;
    if (drawer.querySelector('.inspector')) return;
    const found = findResource(id); if (!found) return;
    const { x } = found, t = S.topo, cloud = t.cloud || 'aws';
    const kind = cloud === 'aws' ? (id.includes(':') ? id.split(':')[0] : id.split('-')[0]) : x.kind;
    const type = (cloud === 'aws' ? AWS_KIND[kind] : OTHER_KIND[cloud]?.[kind]) || kind || 'Resource';
    const status = x.state || x.status || x.health || (x.public === true ? 'public' : x.public === false ? 'private' : 'available');
    const attrs = attributes(x, t);
    const cmd = cliFor(cloud, kind, x, t);
    const box = document.createElement('section');
    box.className = 'inspector'; box.id = 'resourceInspector'; box.setAttribute('aria-label', 'Resource inspector');
    box.innerHTML = `<h3>Resource inspector</h3><dl class="facts"><dt>Type</dt><dd>${esc(type)}</dd><dt>Name</dt><dd>${esc(x.name || id)}</dd><dt>ID</dt><dd>${esc(id)}</dd><dt>Provider</dt><dd>${esc(CLOUD_LABEL[cloud] || cloud)}</dd><dt>Status</dt><dd>${esc(status)}</dd>${Object.entries(attrs).filter(([, v]) => v !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <h3>Live CLI inspect command</h3><pre class="cliCmd" id="inspectCmd">${esc(cmd)}</pre><div class="row"><button data-copy-cmd>Copy</button><button data-run-cmd>Run in Terminal</button></div>`;
    const details = drawer.querySelector('details');
    if (details) drawer.insertBefore(box, details); else drawer.append(box);
    box.querySelector('[data-copy-cmd]').onclick = async (e) => { const ok = await copyText(cmd); e.target.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => { e.target.textContent = 'Copy'; }, 1500); };
    box.querySelector('[data-run-cmd]').onclick = async () => {
      await copyText(cmd);
      try { await run(cmd); } catch (e) { toast(e.message); }
    };
  }
  drawer.addEventListener('click', () => {}, true);
  new MutationObserver(() => {
    const sel = document.querySelector('#canvas .node.sel');
    if (!drawer.hidden && sel) inspectorFor(sel.dataset.id);
  }).observe(drawer, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('canvas').addEventListener('click', () => setTimeout(() => {
    const sel = document.querySelector('#canvas .node.sel');
    if (!drawer.hidden && sel) inspectorFor(sel.dataset.id);
  }, 50));

  return { buttonsUi, reference, isDrill, isLab, openDiff, copyText, forget: (p) => cache.delete(p) };
}
