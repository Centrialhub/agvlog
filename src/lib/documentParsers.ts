// NF-e XML parser — extracts structured data from Brazilian electronic invoice XML
import { detectPaymentMethodDetailed } from './paymentMethodDetection';
import { normalizeIbgeCity, normalizeCep, normalizeUf, normalizePhone, normalizeCpfCnpj } from './fiscal/fiscalAddress';
import { normalizeNfeAccessKey } from './fiscalDocuments/nfeAccessKey';


/**
 * Regras configuráveis para extração do "número da carga do cliente" a partir do
 * texto livre da observação (infCpl/infAdFisco) da NF-e.
 *
 * Cada regra tem:
 *  - id: identificador estável para auditoria/log
 *  - label: descrição amigável
 *  - pattern: regex (case-insensitive) com 1 grupo de captura = o número
 *
 * A ordem importa: a primeira regra que casar é usada. Coloque as mais específicas no topo.
 * Para adicionar/ajustar padrões, basta editar este array.
 */
export const CLIENT_LOAD_OBSERVATION_RULES: Array<{ id: string; label: string; pattern: RegExp }> = [
  // Número explicitamente identificado como carga, inclusive "NroCarga".
  { id: 'numero_carga', label: 'Número da carga', pattern: /\b(?:nro\.?|nr\.?|n[úu]mero|n[º°o.]?)\s*(?:da\s+)?carga\b[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "Pedido de Carga: 12345" / "Ped. Carga 12345"
  { id: 'pedido_carga',  label: 'Pedido de Carga',     pattern: /(?:pedido|ped\.?)\s*(?:de\s*)?carga[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "Nº Carga 12345" / "Carga: 12345" / "CARGA Nº 12345"
  { id: 'carga',         label: 'Carga (genérico)',    pattern: /\b(?:n[ºo°.]?\s*)?carga\b[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "OC 12345" / "OC: 12345" / "Ordem de Coleta 12345"
  { id: 'oc',            label: 'Ordem de Coleta (OC)',pattern: /\b(?:oc|ordem\s+de\s+coleta)[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "OS 12345" / "Ordem de Serviço 12345"
  { id: 'os',            label: 'Ordem de Serviço (OS)', pattern: /\b(?:os|ordem\s+de\s+servi[çc]o)[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "Romaneio: 12345" / "Romaneio Nº 12345"
  { id: 'romaneio',      label: 'Romaneio',            pattern: /\bromaneio[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "Manifesto: 12345"
  { id: 'manifesto',     label: 'Manifesto',           pattern: /\bmanifesto[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "Lote 12345" / "Lote: 12345"
  { id: 'lote',          label: 'Lote',                pattern: /\blote[:\s#nº°.-]*([A-Za-z0-9][A-Za-z0-9/-]{0,30})/i },
  // "Pedido 12345" (último — só se nada mais casar)
  { id: 'pedido',        label: 'Pedido (genérico)',   pattern: /\b(?:pedido|ped\.?)[:\s#nº°.-]*([0-9][A-Za-z0-9/-]{0,30})/i },
];

export type ClientLoadExtraction = {
  value: string;
  source: 'xPed' | 'observation' | 'none';
  ruleId?: string;
  ruleLabel?: string;
};

/** Extrai número da carga a partir de um texto livre (infCpl/infAdFisco) usando as regras configuráveis. */
export function extractClientLoadFromObservation(observation: string): { value: string; ruleId?: string; ruleLabel?: string } {
  if (!observation) return { value: '' };
  for (const rule of CLIENT_LOAD_OBSERVATION_RULES) {
    const m = observation.match(rule.pattern);
    if (m && m[1]) {
      const cleaned = m[1].trim().replace(/[.,;:]+$/, '');
      if (cleaned) return { value: cleaned, ruleId: rule.id, ruleLabel: rule.label };
    }
  }
  return { value: '' };
}

export interface ParsedNFeItem {
  code?: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  ncm: string;
  cfop: string;
}

export interface ParsedNFe {
  invoiceNumber: string;
  series: string;
  model: string;
  accessKey: string;
  issueDate: string;
  emitterName: string;
  emitterCnpj: string;
  emitterStateRegistration?: string;
  recipientName: string;
  recipientCnpj: string;
  recipientFantasyName: string;
  recipientStateRegistration: string;
  recipientMunicipalRegistration: string;
  recipientIeIndicator: string; // '1' Contribuinte, '2' Isento, '9' Não contribuinte
  recipientPhone: string;
  recipientEmail: string;
  recipientCity: string;
  recipientCityCode: string;
  recipientState: string;
  recipientAddress: string;
  recipientAddressNumber: string;
  recipientAddressComplement: string;
  recipientNeighborhood: string;
  recipientZip: string;
  recipientCountry: string;
  recipientCountryCode: string;
  items: ParsedNFeItem[];
  totalValue: number;
  totalWeight: number;
  totalVolume: number;
  estimatedPallets: number;
  clientLoadNumber: string;
  observation: string;
  clientLoadSource?: 'xPed' | 'observation' | 'none';
  clientLoadRuleId?: string;
  clientLoadRuleLabel?: string;
  /** Forma de pagamento normalizada a partir de <pag>/<detPag>/<tPag> (ou indPag). */
  paymentMethod?: string | null;
  /** Código bruto tPag conforme NF-e (01..99) — para auditoria. */
  paymentMethodCode?: string | null;
  /** Camada que detectou a forma de pagamento (auditoria). */
  paymentMethodSource?: 'tpag' | 'xpag' | 'cobr' | 'infcpl_context' | 'infcpl_keyword' | 'indpag' | null;
  /** Número de parcelas (count de <dup>). */
  installmentCount?: number | null;
  /** Primeira data de vencimento (dVenc da 1ª <dup>), YYYY-MM-DD. */
  firstDueDate?: string | null;
  /** Período médio em dias entre emissão e vencimentos (média de dVenc - dhEmi). */
  averageDueDays?: number | null;
  /** Descrição amigável da forma de pagamento (ex.: "Boleto a prazo (3 parcelas)"). */
  paymentDescription?: string | null;
  /** Texto livre de prazo/cobrança preservado de documentos digitalizados (ORT). */
  paymentTerms?: string;
  /** Origem auditável; ORT escaneada não deve se passar por NF-e. */
  sourceKind?: 'xml' | 'scan_nfe' | 'scan_ort';
  /** Identidade operacional estável para documentos sem chave fiscal (ex.: ORT). */
  referenceNumber?: string | null;
  /** Resumo lido do documento quando não há itens estruturados. */
  productSummary?: string | null;
}

function elementsByLocalName(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter((element) => element.localName === localName);
}

function firstByLocalName(root: Document | Element | null | undefined, localName: string): Element | undefined {
  return root ? elementsByLocalName(root, localName)[0] : undefined;
}

function getTagText(parent: Element | null | undefined, tagName: string): string {
  return firstByLocalName(parent, tagName)?.textContent?.trim() || '';
}

/** Mapa tPag (NF-e v4) -> valor interno usado no sistema. */
const TPAG_MAP: Record<string, string> = {
  '01': 'dinheiro',
  '02': 'cheque',
  '03': 'cartao_credito',
  '04': 'cartao_debito',
  '14': 'boleto',        // duplicata mercantil
  '15': 'boleto',
  '16': 'transferencia', // depósito bancário
  '17': 'pix',
  '18': 'transferencia',
};

/** Rótulos amigáveis para UI a partir do paymentMethod normalizado. */
const PAYMENT_LABELS: Record<string, string> = {
  dinheiro: 'Dinheiro',
  cheque: 'Cheque',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  pix: 'PIX',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  a_prazo: 'A prazo',
  a_vista: 'À vista',
  faturado: 'Faturado',
};

type RecipientFields = Pick<ParsedNFe,
  'recipientName' | 'recipientCnpj' | 'recipientFantasyName' | 'recipientStateRegistration'
  | 'recipientMunicipalRegistration' | 'recipientIeIndicator' | 'recipientPhone' | 'recipientEmail'
  | 'recipientCity' | 'recipientCityCode' | 'recipientState' | 'recipientAddress'
  | 'recipientAddressNumber' | 'recipientAddressComplement' | 'recipientNeighborhood'
  | 'recipientZip' | 'recipientCountry' | 'recipientCountryCode'>;

function extractRecipient(infNFe: Element): RecipientFields {
  const dest = firstByLocalName(infNFe, 'dest');
  const enderDest = firstByLocalName(dest, 'enderDest');
  return {
    recipientName: getTagText(dest, 'xNome'),
    recipientCnpj: normalizeCpfCnpj(getTagText(dest, 'CNPJ') || getTagText(dest, 'CPF')) ?? '',
    recipientFantasyName: getTagText(dest, 'xFant'),
    recipientStateRegistration: getTagText(dest, 'IE'),
    recipientMunicipalRegistration: getTagText(dest, 'IM'),
    recipientIeIndicator: getTagText(dest, 'indIEDest'),
    recipientEmail: getTagText(dest, 'email'),
    recipientPhone: normalizePhone(getTagText(enderDest, 'fone') || getTagText(dest, 'fone')) || '',
    recipientCity: getTagText(enderDest, 'xMun'),
    recipientCityCode: normalizeIbgeCity(getTagText(enderDest, 'cMun')) ?? '',
    recipientState: normalizeUf(getTagText(enderDest, 'UF')) || getTagText(enderDest, 'UF'),
    recipientNeighborhood: getTagText(enderDest, 'xBairro'),
    recipientAddress: getTagText(enderDest, 'xLgr'),
    recipientAddressNumber: getTagText(enderDest, 'nro'),
    recipientAddressComplement: getTagText(enderDest, 'xCpl'),
    recipientZip: normalizeCep(getTagText(enderDest, 'CEP')) || getTagText(enderDest, 'CEP'),
    recipientCountry: getTagText(enderDest, 'xPais') || (dest ? 'BRASIL' : ''),
    recipientCountryCode: getTagText(enderDest, 'cPais') || (dest ? '1058' : ''),

  };
}

function extractItems(detElements: Element[]): ParsedNFeItem[] {
  const items: ParsedNFeItem[] = [];
  for (let i = 0; i < detElements.length; i++) {
    const prod = firstByLocalName(detElements[i], 'prod');
    if (!prod) continue;
    items.push({
      code: getTagText(prod, 'cProd'),
      description: getTagText(prod, 'xProd'),
      quantity: parseFloat(getTagText(prod, 'qCom')) || 0,
      unit: getTagText(prod, 'uCom'),
      unitPrice: parseFloat(getTagText(prod, 'vUnCom')) || 0,
      totalPrice: parseFloat(getTagText(prod, 'vProd')) || 0,
      ncm: getTagText(prod, 'NCM'),
      cfop: getTagText(prod, 'CFOP'),
    });
  }
  return items;
}

export function extractNFeTransportTotals(infNFe: Element): { totalWeight: number; totalVolume: number } {
  const transp = firstByLocalName(infNFe, 'transp');
  const volElements = transp ? elementsByLocalName(transp, 'vol') : [];
  let totalWeight = 0;
  let totalVolume = 0;
  if (volElements.length > 0) {
    for (let i = 0; i < volElements.length; i++) {
      const v = volElements[i];
      totalWeight += parseFloat(getTagText(v, 'pesoB')) || parseFloat(getTagText(v, 'pesoL')) || 0;
      totalVolume += parseFloat(getTagText(v, 'qVol')) || 0;
    }
  }
  return { totalWeight, totalVolume };
}

function extractClientLoad(
  detElements: Element[],
  observation: string,
): { clientLoadNumber: string; clientLoadSource: 'xPed' | 'observation' | 'none'; clientLoadRuleId?: string; clientLoadRuleLabel?: string } {
  // Source 1: <xPed> (campo estruturado em cada item)
  let xPedCandidate = '';
  for (let i = 0; i < detElements.length; i++) {
    const prod = firstByLocalName(detElements[i], 'prod');
    if (!prod) continue;
    const xPed = getTagText(prod, 'xPed');
    if (xPed) { xPedCandidate = xPed.trim(); break; }
  }
  // Source 2: observação livre via regras configuráveis
  const obsExtraction = extractClientLoadFromObservation(observation);
  const obsCandidate = obsExtraction.value;
  // xPed identifies a purchase order, not necessarily the shipper's load.
  // An explicitly labelled load wins by meaning, never by string length.
  const explicitLoad = ['numero_carga', 'pedido_carga', 'carga', 'romaneio', 'manifesto'].includes(obsExtraction.ruleId || '')
    && /[0-9]/.test(obsCandidate);
  if (obsCandidate && (explicitLoad || !xPedCandidate)) {
    return {
      clientLoadNumber: obsCandidate,
      clientLoadSource: 'observation',
      clientLoadRuleId: obsExtraction.ruleId,
      clientLoadRuleLabel: obsExtraction.ruleLabel,
    };
  }
  if (xPedCandidate) {
    return { clientLoadNumber: xPedCandidate, clientLoadSource: 'xPed' };
  }
  return { clientLoadNumber: '', clientLoadSource: 'none' };
}

type PaymentFields = Pick<ParsedNFe,
  'paymentMethod' | 'paymentMethodCode' | 'paymentMethodSource'
  | 'installmentCount' | 'firstDueDate' | 'averageDueDays' | 'paymentDescription'>;

function buildPaymentDescription(
  paymentMethod: string | null,
  installmentCount: number | null,
  averageDueDays: number | null,
): string | null {
  if (!paymentMethod) return null;
  let desc = PAYMENT_LABELS[paymentMethod] || paymentMethod;
  if (installmentCount && installmentCount >= 2) {
    desc = `${desc === 'Boleto' ? 'Boleto a prazo' : desc} (${installmentCount} parcelas)`;
  }
  if (averageDueDays && averageDueDays > 0 && !desc.includes('dias')) {
    desc += ` — ${averageDueDays} dias`;
  }
  return desc;
}

function extractPayment(infNFe: Element, ide: Element | undefined, observation: string, issueDate: string): PaymentFields {
  let paymentMethod: string | null = null;
  let paymentMethodCode: string | null = null;
  let paymentMethodSource: ParsedNFe['paymentMethodSource'] = null;

  // Camada 1: <pag>/<detPag>/<tPag>
  const pag = firstByLocalName(infNFe, 'pag');
  let xPagText = '';
  if (pag) {
    const detPagList = elementsByLocalName(pag, 'detPag');
    const candidates = detPagList.length ? detPagList : [pag];
    const xPagPieces: string[] = [];
    for (const detPag of candidates) {
      const tPag = getTagText(detPag, 'tPag');
      const xp = getTagText(detPag, 'xPag');
      if (xp) xPagPieces.push(xp);
      if (!tPag) continue;
      const mapped = TPAG_MAP[tPag] || null;
      if (!paymentMethodCode) paymentMethodCode = tPag;
      if (!paymentMethod && mapped && tPag !== '90' && tPag !== '99') {
        paymentMethod = mapped;
        paymentMethodCode = tPag;
        paymentMethodSource = 'tpag';
      }
    }
    xPagText = [...xPagPieces, getTagText(pag, 'xPag')].filter(Boolean).join(' | ');
  }
  // Camada 2: <xPag> — descrição livre (tPag=99)
  if (!paymentMethod && xPagText) {
    const r = detectPaymentMethodDetailed(xPagText);
    if (r.value) { paymentMethod = r.value; paymentMethodSource = 'xpag'; }
  }
  // Camada 3: <cobr>/<dup> — duplicatas (sempre extrai parcelas)
  const cobr = firstByLocalName(infNFe, 'cobr');
  const dups = cobr ? elementsByLocalName(cobr, 'dup') : [];
  let installmentCount: number | null = null;
  let firstDueDate: string | null = null;
  let averageDueDays: number | null = null;
  if (dups.length > 0) {
    installmentCount = dups.length;
    const dVencs = dups.map(d => getTagText(d, 'dVenc')).filter(Boolean);
    if (dVencs.length > 0) {
      firstDueDate = dVencs[0];
      const emiTs = issueDate ? Date.parse(issueDate) : NaN;
      if (!Number.isNaN(emiTs)) {
        const diffs = dVencs
          .map(d => (Date.parse(d) - emiTs) / 86_400_000)
          .filter(n => Number.isFinite(n) && n >= 0);
        if (diffs.length > 0) {
          averageDueDays = Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length);
        }
      }
    }
    if (!paymentMethod) {
      paymentMethod = dups.length >= 2 ? 'a_prazo' : 'boleto';
      paymentMethodSource = 'cobr';
    }
  }
  // Camada 4: texto livre da observação
  if (!paymentMethod && observation) {
    const r = detectPaymentMethodDetailed(observation);
    if (r.value) {
      paymentMethod = r.value;
      paymentMethodSource = r.source === 'context' ? 'infcpl_context' : 'infcpl_keyword';
    }
  }
  // Camada 5: fallback genérico antigo (indPag)
  if (!paymentMethod) {
    const indPag = getTagText(ide || infNFe, 'indPag');
    if (indPag === '0') { paymentMethod = 'a_vista'; paymentMethodSource = 'indpag'; }
    else if (indPag === '1') { paymentMethod = 'a_prazo'; paymentMethodSource = 'indpag'; }
  }

  return {
    paymentMethod,
    paymentMethodCode,
    paymentMethodSource,
    installmentCount,
    firstDueDate,
    averageDueDays,
    paymentDescription: buildPaymentDescription(paymentMethod, installmentCount, averageDueDays),
  };
}

export function parseNFeXml(xmlString: string): ParsedNFe {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'text/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) throw new Error('XML inválido: ' + parseError.textContent);

  const infNFe = firstByLocalName(doc, 'infNFe');
  if (!infNFe) throw new Error('Estrutura de NF-e não encontrada no XML');

  const accessKey = normalizeNfeAccessKey((infNFe.getAttribute('Id') || '').replace(/^NFe/, ''));
  const ide = firstByLocalName(infNFe, 'ide');
  const invoiceNumber = getTagText(ide || infNFe, 'nNF');
  const series = getTagText(ide || infNFe, 'serie');
  const model = getTagText(ide || infNFe, 'mod') || '55';
  const issueDate = (getTagText(ide || infNFe, 'dhEmi') || getTagText(ide || infNFe, 'dEmi') || '').substring(0, 10);

  const emit = firstByLocalName(infNFe, 'emit');
  const emitterName = getTagText(emit, 'xNome');
  const emitterCnpj = normalizeCpfCnpj(getTagText(emit, 'CNPJ') || getTagText(emit, 'CPF')) ?? '';
  const emitterStateRegistration = getTagText(emit, 'IE');

  const recipient = extractRecipient(infNFe);
  const detElements = elementsByLocalName(infNFe, 'det');
  const items = extractItems(detElements);

  const infAdic = firstByLocalName(infNFe, 'infAdic');
  const observation = getTagText(infAdic || infNFe, 'infCpl') || getTagText(infAdic || infNFe, 'infAdFisco') || '';
  const clientLoad = extractClientLoad(detElements, observation);

  const total = firstByLocalName(infNFe, 'ICMSTot');
  const totalValue = parseFloat(getTagText(total || infNFe, 'vNF')) || 0;
  const { totalWeight, totalVolume } = extractNFeTransportTotals(infNFe);
  const estimatedPallets = totalWeight > 0 ? Math.ceil(totalWeight / 800) : 0;

  const payment = extractPayment(infNFe, ide, observation, issueDate);

  return {
    invoiceNumber, series, model, accessKey, issueDate,
    emitterName, emitterCnpj, emitterStateRegistration,
    ...recipient,
    items, totalValue, totalWeight, totalVolume, estimatedPallets,
    observation,
    sourceKind: 'xml',
    ...clientLoad,
    ...payment,
  };
}

export { parseCsvOrders, parseExcelOrders } from './orderParsers';
export type { ParsedOrderRow } from './orderParsers';
