// Shared romaneio HTML print utility — must stay visually identical across:
// - Ingestion / Grouping (analise primária)
// - Route Planning (roteirização)
// - Loads (reimpressão)

import { normalizeCityKey } from '@/lib/utils/normalizeCity';

export type RomaneioDoc = {
  city: string;
  state: string;
  remetente: string;
  destinatario: string;
  bairro: string;
  nfNumber: string;
  emissao: string;
  valor: number;
  peso: number;
  volumes: number | null;
  recipientTaxId?: string | null;
  recipientId?: string | null;
};

export type RomaneioRoute = {
  routeName: string;
  loadNumber?: string;
  vehicleInfo?: string;
  driverInfo?: string;
  docs: RomaneioDoc[];
};

const printStyles = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #000; padding: 8mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: A4 landscape; margin: 6mm; }
  h1 { font-size: 15px; font-weight: 900; margin-bottom: 2px; border-bottom: 3px solid #000; padding-bottom: 4px; text-transform: uppercase; }
  .subtitle { font-size: 10px; color: #333; margin-bottom: 10px; font-weight: 600; }
  .city-section { margin-bottom: 6px; break-inside: auto; }
  .city-header { background: #d9d9d9; padding: 5px 8px; font-size: 12px; font-weight: 900; color: #000; border: 2px solid #000; display: flex; justify-content: space-between; align-items: center; }
  .city-meta { display: flex; gap: 20px; padding: 3px 8px; background: #eee; border: 1px solid #000; border-top: none; font-size: 10px; font-weight: 700; }
  table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 9px; }
  th { text-align: left; background: #e0e0e0; padding: 4px 5px; border: 1.5px solid #000; font-weight: 900; font-size: 9px; white-space: nowrap; color: #000; text-transform: uppercase; }
  td { padding: 3px 5px; border: 1px solid #000; color: #000; font-weight: 600; overflow-wrap: anywhere; }
  tr:nth-child(even) td { background: #f5f5f5; }
  .right { text-align: right; }
  .center { text-align: center; }
  .total-row td { background: #d9d9d9 !important; font-weight: 900; font-size: 10px; border-top: 2.5px solid #000; }
  .grand-totals { margin-top: 8px; background: #000; color: #fff; font-size: 10px; font-weight: 900; }
  .grand-totals td { background: #000 !important; color: #fff; font-weight: 900; padding: 5px; }
  .grand-totals .totals-label span { display: inline-block; margin-right: 12px; }
  .footer { margin-top: 10px; text-align: center; font-size: 8px; color: #666; border-top: 1px solid #999; padding-top: 4px; }
  .route-break { break-before: page; page-break-before: always; margin-top: 12px; padding-top: 8px; border-top: 2px solid #000; }
  .assign-info { font-size: 11px; color: #000; background: #e8f5e9; padding: 4px 8px; border: 1px solid #000; margin-bottom: 8px; font-weight: 700; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  h1, .subtitle, .assign-info, .city-header, .city-meta { break-after: avoid; page-break-after: avoid; }
  .grand-totals, .footer { break-inside: avoid; }
  .total-row, .grand-totals { break-before: avoid; }
  .print-guide { padding: 10px; margin-bottom: 12px; background: #e8f0fb; border: 1px solid #aabbd3; font-size: 12px; }
  @media screen {
    body:has(> .romaneio-route) { background: #e8e8e8; }
    .romaneio-route { background: #fff; border: 1px solid #aaa; padding: 8mm; margin: 0 auto 10mm; max-width: 285mm; box-shadow: 0 2px 6px #0002; }
    .romaneio-route.route-break { border-top: 1px solid #aaa; padding-top: 8mm; margin-top: 0; }
  }
  @media print {
    body { padding: 0; background: #fff; }
    .print-guide { display: none; }
    .romaneio-route { display: block; margin: 0; padding: 0; border: 0; box-shadow: none; break-inside: auto; page-break-inside: auto; }
    .romaneio-route:not(:last-child) { break-after: page; page-break-after: always; }
    .romaneio-route + .romaneio-route { break-before: page; page-break-before: always; }
    .city-section, table { break-before: auto; page-break-before: auto; break-after: auto; page-break-after: auto; }
    .route-break { margin-top: 0; padding-top: 0; border-top: 0; }
    .city-section { break-inside: auto; page-break-inside: auto; }
    .subtitle { margin-bottom: 5px; }
    th { padding: 3px 4px; }
    td { padding: 2px 4px; }
    .city-header { padding: 3px 6px; }
    .city-meta { padding: 2px 6px; }
    .grand-totals { margin-top: 5px; font-size: 9px; }
    .footer { margin-top: 4px; padding-top: 2px; }
  }
`;

const fmt = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
const fmtN = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
// One column grid shared by every municipality and the final totals.
const romaneioColumns = '<colgroup><col style="width:18%"><col style="width:25%"><col style="width:12%"><col style="width:10%"><col style="width:7%"><col style="width:7%"><col style="width:10%"><col style="width:6%"><col style="width:5%"></colgroup>';

/** Remove an explicitly repeated neighbourhood and UF, never infer a municipality from a bairro. */
export function romaneioCityName(city:string|null|undefined,state:string|null|undefined,neighborhood:string|null|undefined):string{
 let result=(city||'').trim();const uf=(state||'').trim().toUpperCase();
 if(/^[A-Z]{2}$/.test(uf))result=result.replace(new RegExp('\\s+[-–—/]\\s*'+uf+'$','i'),'').trim();
 const parts=result.split(/\s+[-–—]\s+/);
 if(parts.length===2&&normalizeCityKey(parts[0])===normalizeCityKey(neighborhood)&&neighborhood?.trim())result=parts[1].trim();
 return result||'SEM CIDADE';
}
const knownVolumes=(value:number|null)=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const volumeText=(value:number|null)=>knownVolumes(value)?String(value):'Não inf.';
const deliveryText=(value:string|null|undefined)=>(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/\s+/g,' ');
/** A trade name can belong to multiple branches. Supplier and invoice number are not delivery identities. */
function deliveryIdentity(doc:RomaneioDoc,index:number):string {
  const tax=(doc.recipientTaxId||'').replace(/\D/g,'');
  const recipient=/^(\d{11}|\d{14})$/.test(tax)?`tax:${tax}`:doc.recipientId?`client:${doc.recipientId}`:`name:${deliveryText(doc.destinatario)}`;
  if(recipient==='name:'||recipient==='name:—')return `unknown:${index}`;
  return `${recipient}|neighborhood:${deliveryText(doc.bairro).replace(/^—$/,'')}`;
}

export function escapePrintHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] as string);
}

const sortByRecipient = (docs: RomaneioDoc[]) => [...docs].sort((a, b) =>
  collator.compare(a.destinatario || '—', b.destinatario || '—') ||
  collator.compare(a.bairro || '—', b.bairro || '—') ||
  collator.compare(a.nfNumber || '—', b.nfNumber || '—')
);

export function buildRomaneioCityBlocks(docs: RomaneioDoc[]) {
  // Group by normalized city key (accent-insensitive) so "Janaúba" and "Janauba"
  // merge; preserve the first-seen display spelling for the header.
  const cityMap = new Map<string, RomaneioDoc[]>();
  const cityDisplay = new Map<string, string>();
  sortByRecipient(docs).forEach(original => {
    const d={...original,city:romaneioCityName(original.city,original.state,original.bairro)};
    const key = normalizeCityKey(d.city);
    if (!cityMap.has(key)) {
      cityMap.set(key, []);
      cityDisplay.set(key, (d.city || 'SEM CIDADE').trim().toUpperCase());
    }
    cityMap.get(key)!.push(d);
  });

  let totalNotas = 0, totalEntregas = 0, totalValor = 0, totalPeso = 0, totalVolumes = 0, missingVolumeNotes=0;
  let html = '';

  Array.from(cityMap.entries()).sort(([a], [b]) => collator.compare(a, b)).forEach(([key, cityDocs]) => {
    const cityName = cityDisplay.get(key) || key;
    const entregas = new Set(cityDocs.map(deliveryIdentity)).size;
    const notas = cityDocs.length;
    const valor = cityDocs.reduce((s, d) => s + d.valor, 0);
    const peso = cityDocs.reduce((s, d) => s + d.peso, 0);
    const volumes = cityDocs.reduce((s, d) => s + (knownVolumes(d.volumes)?d.volumes!:0), 0);
    const missing=cityDocs.filter(d=>!knownVolumes(d.volumes)).length;missingVolumeNotes+=missing;
    totalNotas += notas; totalEntregas += entregas; totalValor += valor; totalPeso += peso; totalVolumes += volumes;

    const state = cityDocs[0]?.state || '';
    const rows = cityDocs.map(d => `
      <tr>
        <td>${escapePrintHtml(d.remetente)}</td>
        <td>${escapePrintHtml(d.destinatario)}</td>
        <td>${escapePrintHtml(d.city)}</td>
        <td class="center">${escapePrintHtml(d.bairro)}</td>
        <td class="center">${escapePrintHtml(d.nfNumber)}</td>
        <td class="center">${escapePrintHtml(d.emissao)}</td>
        <td class="right">${fmt(d.valor)}</td>
        <td class="right">${fmtN(d.peso)}</td>
        <td class="center">${volumeText(d.volumes)}</td>
      </tr>`).join('');

    html += `
      <div class="city-section">
        <div class="city-header">
          <span>Cidade: ${escapePrintHtml(cityName)}${state ? ` - ${escapePrintHtml(state)}` : ''}</span>
        </div>
        <div class="city-meta">
          <span>Qtd Entregas: ${entregas}</span>
          <span>Qtd Notas: ${notas}</span>
        </div>
        <table>${romaneioColumns}
          <thead><tr>
            <th>Remetente</th><th>Destinatário</th><th>Cidade</th><th class="center">Bairro</th>
            <th class="center">Nº Nota</th><th class="center">Emissão</th>
            <th class="right">Vlr. Nota</th><th class="right">Peso</th><th class="center">Volumes</th>
          </tr></thead>
          <tbody>
            ${rows}
            <tr class="total-row">
              <td colspan="5">Total Cidade:</td>
              <td></td>
              <td class="right">${fmt(valor)}</td>
              <td class="right">${fmtN(peso)}</td>
              <td class="center">${missing===notas?'Não inf.':missing?`${volumes} informados` : volumes}</td>
            </tr>
          </tbody>
        </table>
      </div>`;
  });

  return { html, totalNotas, totalEntregas, totalValor, totalPeso, totalVolumes, missingVolumeNotes };
}

type OverviewOptions = {
  title?: string;
  heading?: string;
  subtitle?: string;
  footer?: string;
};

function totalsHtml(label: string, totals: ReturnType<typeof buildRomaneioCityBlocks>) {
  return `<table class="grand-totals" aria-label="Totais da carga">${romaneioColumns}<tbody><tr>
    <td colspan="6" class="totals-label"><span>${escapePrintHtml(label)}</span>
    <span>Qtd Total Entregas: ${totals.totalEntregas}</span>
    <span>Qtd Total Notas: ${totals.totalNotas}</span></td>
    <td class="right">${fmt(totals.totalValor)}</td>
    <td class="right">${fmtN(totals.totalPeso)}</td>
    <td class="center">${totals.missingVolumeNotes&&totals.missingVolumeNotes===totals.totalNotas?'Não inf.':totals.totalVolumes}</td>
  </tr></tbody></table>${totals.missingVolumeNotes?`<p class="volume-warning">${totals.missingVolumeNotes} nota(s)/item(ns) sem quantidade de volumes informada. Paletes não são volumes; o total acima considera apenas valores informados.</p>`:''}`;
}

function wrapDocument(title: string, body: string) {
  return `<html><head><title>${escapePrintHtml(title)}</title><style>${printStyles}</style></head><body>${body}</body></html>`;
}

function openPrintDocument(documentHtml: string, reservedWindow?: Window, print = true) {
  const win = reservedWindow ?? window.open('', '_blank');
  if (!win) throw new Error('O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente novamente.');
  if (win.closed) throw new Error('A janela de impressão foi fechada. Clique em reimprimir novamente.');
  win.opener = null;
  win.document.write(documentHtml);
  win.document.close();
  win.focus();
  if (print) setTimeout(() => { if (!win.closed) win.print(); }, 300);
  return win;
}

export function renderRomaneioOverview(docs: RomaneioDoc[], options: OverviewOptions = {}) {
  const totals = buildRomaneioCityBlocks(docs);
  const body = `
    <h1>${escapePrintHtml(options.heading ?? 'ANÁLISE DE CARGAS — CONFERÊNCIA GALPÃO')}</h1>
    <div class="subtitle">${escapePrintHtml(options.subtitle ?? new Date().toLocaleDateString('pt-BR'))}</div>
    ${totals.html}
    ${totalsHtml('TOTAL GERAL', totals)}
    <div class="footer">${escapePrintHtml(options.footer ?? `Gerado em ${new Date().toLocaleString('pt-BR')} — Sistema de Ingestão Logística`)}</div>`;
  return wrapDocument(options.title ?? 'Análise de Cargas', body);
}

export function printRomaneioOverview(docs: RomaneioDoc[], options: OverviewOptions = {}) {
  openPrintDocument(renderRomaneioOverview(docs, options));
}

export function renderRomaneioRoutes(routes: RomaneioRoute[], title = 'Romaneio') {
  const pages: string[] = [];
  const printableRoutes=routes.filter(route=>route.docs.length>0);
  printableRoutes.forEach((route, index) => {
    const totals = buildRomaneioCityBlocks(route.docs);
    const currentCities = new Map(route.docs.map(doc => {
      const city = romaneioCityName(doc.city, doc.state, doc.bairro);
      return [normalizeCityKey(city), city] as const;
    }));
    const heading = route.loadNumber
      ? [...currentCities.values()].sort(collator.compare).join(' - ')
      : route.routeName;
    const assignment = [route.vehicleInfo, route.driverInfo].filter(Boolean).map(escapePrintHtml).join(' | ');
    const assignLine = assignment ? `<div class="assign-info">${assignment}</div>` : '';

    pages.push(`
      <div class="romaneio-route${index > 0 ? ' route-break' : ''}">
        <h1>ROTA: ${escapePrintHtml((heading || '—').toUpperCase())}</h1>
        <div class="subtitle">${new Date().toLocaleDateString('pt-BR')}${route.loadNumber?` | Nº da carga: ${escapePrintHtml(route.loadNumber)}`:''} | Carga ${index + 1} de ${printableRoutes.length}</div>
        ${assignLine}
        ${totals.html}
        ${totalsHtml('TOTAL ROTA', totals)}
        <div class="footer">Gerado em ${new Date().toLocaleString('pt-BR')} — Sistema de Impressão Logística</div>
      </div>`);
  });
  const guide=printableRoutes.length>1?'<aside class="print-guide">Cada carga começa em uma nova folha. As cidades da mesma carga seguem em sequência. Em Imprimir / Salvar como PDF, escolha 1 página por folha.</aside>':'';
  return wrapDocument(title, guide + pages.join(''));
}

/** Every nonempty load starts a new page; its cities can flow across pages. */
export function printRomaneioRoutes(routes: RomaneioRoute[], title = 'Romaneio') {
  openPrintDocument(renderRomaneioRoutes(routes, title));
}

/** Reserve the popup during the click, before any asynchronous data preparation. */
export async function printPreparedRomaneioRoutes(prepare: (signal: AbortSignal) => Promise<RomaneioRoute[]>, title = 'Romaneio') {
  const win = openPrintDocument(wrapDocument(title, '<p role="status">Preparando romaneio para impressão…</p>'), undefined, false);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const routes = await Promise.race([
      Promise.resolve().then(() => prepare(controller.signal)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('A consulta do romaneio excedeu o tempo de espera. Tente reimprimir novamente.'));
        }, 30000);
      }),
    ]);
    if (!routes.some(route => route.docs.length)) throw new Error('Não há notas para imprimir nas cargas consultadas.');
    openPrintDocument(renderRomaneioRoutes(routes, title), win);
  } catch (error) {
    if (!win.closed) win.close();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
