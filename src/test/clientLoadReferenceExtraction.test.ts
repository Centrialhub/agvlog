import {describe,it,expect} from 'vitest';
import {parseNFeXml} from '@/lib/documentParsers';
function parse(observation:string,xPed='purchase-code-001'){
 return parseNFeXml(`<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${'1'.repeat(44)}"><ide><nNF>123</nNF><mod>55</mod></ide><emit><xNome>Remetente sintético</xNome></emit><dest><xNome>Destinatário sintético</xNome></dest><det nItem="1"><prod><cProd>1</cProd><xProd>Produto</xProd><qCom>1</qCom><uCom>UN</uCom><vUnCom>10</vUnCom><vProd>10</vProd><xPed>${xPed}</xPed></prod></det><total><ICMSTot><vNF>10</vNF></ICMSTot></total><infAdic><infCpl>${observation}</infCpl></infAdic></infNFe></NFe></nfeProc>`);
}
describe('client load reference semantic priority',()=>{
 it('prefers explicit NroCarga to a longer structured customer order code',()=>{
  const result=parse('Cliente: Destinatário QA - NroCarga: 1234567 - NroPedido: 87654321 - NroPedidoCliente:abcde1234567890123456789','abcde12345678901');
  expect(result).toMatchObject({clientLoadNumber:'1234567',clientLoadSource:'observation',clientLoadRuleId:'numero_carga',clientLoadRuleLabel:'Número da carga'});
  expect(result.invoiceNumber).toBe('123');expect(result.recipientName).toBe('Destinatário sintético');
 });
 it.each(['Nro Carga: 12345','Nr. Carga: 12345','Número da Carga: 12345','Carga: 12345','Romaneio: 12345','Pedido de Carga: 12345'])('uses a shorter explicit load in %s',observation=>{
  expect(parse(observation)).toMatchObject({clientLoadNumber:'12345',clientLoadSource:'observation'});
 });
 it('preserves xPed when observations contain only a longer generic order',()=>{
  expect(parse('Pedido: 12345678901234567890','PED-01')).toMatchObject({clientLoadNumber:'PED-01',clientLoadSource:'xPed'});
 });
 it('does not interpret unloading prose as a load label',()=>{
  expect(parse('Descarga: 12345 - Pedido: 87654321','PED-01')).toMatchObject({clientLoadNumber:'PED-01',clientLoadSource:'xPed'});
 });
 it('keeps observation fallback when xPed is absent',()=>{
  expect(parse('Pedido: 12345','')).toMatchObject({clientLoadNumber:'12345',clientLoadSource:'observation',clientLoadRuleId:'pedido'});
 });
});
