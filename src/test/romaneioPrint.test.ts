import { describe, expect, it } from 'vitest';
import {
  buildRomaneioCityBlocks,
  renderRomaneioOverview,
  renderRomaneioRoutes,
  type RomaneioDoc,
  romaneioCityName,
} from '@/lib/romaneioPrint';

const dangerousDoc: RomaneioDoc = {
  city: 'São Paulo <script>alert(1)</script>',
  state: 'SP" onmouseover="alert(2)',
  remetente: '<img src=x onerror=alert(3)>',
  destinatario: 'Cliente & Filhos',
  bairro: '<svg/onload=alert(4)>',
  nfNumber: "NF'123",
  emissao: '16/09/2026',
  valor: 1250.5,
  peso: 42.25,
  volumes: 3,
};

describe('romaneio print renderer', () => {
  it('counts branches with the same trade name separately and merges supplier notes for the same branch', () => {
    const base={...dangerousDoc,city:'Aracuai',state:'MG',destinatario:'Comercial QA',bairro:'Centro',recipientTaxId:'12345678000199'};
    const totals=buildRomaneioCityBlocks([base,{...base,nfNumber:'456',remetente:'Outro fornecedor',destinatario:'COMERCIAL QA'},
      {...base,nfNumber:'789',recipientTaxId:'12345678000270'},
      {...base,nfNumber:'321',bairro:'Fazenda QA'}]);
    expect(totals).toMatchObject({totalNotas:4,totalEntregas:3});
    expect(totals.html).toContain('Qtd Entregas: 3');
    expect(totals.html).not.toContain('12345678000199');
  });
  it('rebuilds a saved load heading from current notes instead of stale destinations', () => {
    const html=renderRomaneioRoutes([{routeName:'CARBONITA - FELIXLÂNDIA',loadNumber:'1043',docs:[{...dangerousDoc,city:'Carbonita',state:'MG'}]}]);
    expect(html).toContain('<h1>ROTA: CARBONITA</h1>');
    expect(html).not.toContain('FELIXLÂNDIA');
  });
  it('includes the real load number in the printed body, separately from the batch index',()=>{
    const html=renderRomaneioRoutes([{routeName:'JANAÚBA',loadNumber:'20261002',docs:[dangerousDoc]}]);
    expect(html).toContain('Nº da carga: 20261002');expect(html).toContain('Carga 1 de 1');
    expect(renderRomaneioRoutes([{routeName:'QA',loadNumber:'<script>',docs:[dangerousDoc]}])).toContain('Nº da carga: &lt;script&gt;');
  });
  it('does not truncate legitimate city names or infer a city when only a bairro exists',()=>{
    expect(romaneioCityName('São João del-Rei','MG','Centro')).toBe('São João del-Rei');
    expect(romaneioCityName('ESPLANADA','MG','ESPLANADA')).toBe('ESPLANADA');
    expect(romaneioCityName(null,'MG','ESPLANADA')).toBe('SEM CIDADE');
  });
  it('starts each load on a separate page, keeps its cities together in the flow and skips empty loads',()=>{
    const doc={...dangerousDoc,city:'Mirabela',state:'MG',destinatario:'Cliente QA'};
    const html=renderRomaneioRoutes([
      {routeName:'Vazia',docs:[]},
      {routeName:'Carga A',docs:[doc,{...doc,city:'Brasília de Minas',nfNumber:'QA2'}]},
      {routeName:'Carga B',docs:[{...doc,nfNumber:'QA3'}]},
    ]);
    document.documentElement.innerHTML=html;
    const loads=document.querySelectorAll('.romaneio-route');
    expect(loads).toHaveLength(2);
    expect(loads[0].querySelectorAll('.city-section')).toHaveLength(2);
    expect(getComputedStyle(loads[0]).breakBefore).not.toBe('page');
    expect(getComputedStyle(loads[1]).breakBefore).toBe('page');
    expect(getComputedStyle(loads[1]).pageBreakBefore).toBe('always');
    expect(getComputedStyle(loads[0].querySelector('.city-section')!).breakInside).toBe('auto');
    expect(loads[0].textContent).toContain('Carga 1 de 2');expect(loads[1].textContent).toContain('Carga 2 de 2');
    expect(loads[0].querySelectorAll('.grand-totals')).toHaveLength(1);expect(loads[1].querySelectorAll('.grand-totals')).toHaveLength(1);
    document.documentElement.innerHTML='<head></head><body></body>';
  });
  it('escapes every imported text field before writing printable HTML', () => {
    const rendered = renderRomaneioOverview([dangerousDoc], {
      title: '<title injection>',
      heading: '<script>heading()</script>',
      subtitle: 'Carga & conferência',
      footer: '<img onerror=footer>',
    });

    expect(rendered).not.toContain('<script>');
    expect(rendered).not.toContain('<img src=x');
    expect(rendered).not.toContain('<svg/onload');
    expect(rendered).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rendered).toContain('Cliente &amp; Filhos');
    expect(rendered).toContain('NF&#39;123');
    expect(rendered).toContain('R$&nbsp;1.250,50'.replace('&nbsp;', ' '));
  });

  it('uses the same city grouping and totals for overview and route printing', () => {
    const second = {
      ...dangerousDoc,
      city: dangerousDoc.city,
      destinatario: 'Outro cliente',
      valor: 10,
      peso: 2,
      volumes: 1,
    };
    const totals = buildRomaneioCityBlocks([dangerousDoc, second]);
    const rendered = renderRomaneioRoutes([{
      routeName: '<Rota Centro>',
      vehicleInfo: '<Veículo malicioso>',
      driverInfo: 'Motorista & Cia',
      docs: [dangerousDoc, second],
    }], '<Rotas>');

    expect(totals.totalNotas).toBe(2);
    expect(totals.totalEntregas).toBe(2);
    expect(totals.totalValor).toBe(1260.5);
    expect(rendered).toContain('ROTA: &lt;ROTA CENTRO&gt;');
    expect(rendered).toContain('&lt;Veículo malicioso&gt; | Motorista &amp; Cia');
    expect(rendered.match(/<div class="city-section">/g)).toHaveLength(1);
    expect(rendered).toContain('Qtd Total Notas: 2');
  });
});
