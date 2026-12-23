import {expect,it} from 'vitest';
import {parseNFeXml} from '@/lib/documentParsers';
import {parseFiscalXml} from '@/lib/loadImports/xmlLoadImport';

it('uses all fiscal transport groups in both XML importers without using commercial quantity as a substitute',()=>{
 const xml='<NFe><infNFe><ide><nNF>123</nNF></ide><det><prod><cProd>A</cProd><xProd>Produto QA</xProd><qCom>99999</qCom><uCom>UN</uCom><vProd>100</vProd></prod></det><transp><vol><qVol>36</qVol><pesoB>200</pesoB></vol><vol><qVol>01928</qVol><pesoB>300</pesoB></vol></transp></infNFe></NFe>';
 expect(parseNFeXml(xml)).toMatchObject({totalVolume:1964,totalWeight:500});
 expect(parseFiscalXml(xml)).toMatchObject({kind:'nfe',volume_count:1964,weight_kg:500});
});
it('keeps a single leading-zero fiscal volume count and does not guess absent volumes from product units',()=>{
 expect(parseFiscalXml('<NFe><infNFe><transp><vol><qVol>01964</qVol></vol></transp></infNFe></NFe>')).toMatchObject({volume_count:1964});
 expect(parseFiscalXml('<NFe><infNFe><det><prod><qCom>1964</qCom><uCom>CX</uCom></prod></det></infNFe></NFe>')).toMatchObject({volume_count:0});
});
