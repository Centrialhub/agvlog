import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {useState} from 'react';
import DeliveryReceiptScanner from '@/components/driver/DeliveryReceiptScanner';
import {BASELINE_RECEIPT_SCAN_QUALITY_THRESHOLDS} from '@/lib/driver/receiptQualityPolicy';
import type {ReceiptScanResult} from '@/lib/driver/receiptScan';
const mocks=vi.hoisted(()=>({scan:vi.fn()}));
vi.mock('@/lib/driver/receiptScan',async original=>({...await original<typeof import('@/lib/driver/receiptScan')>(),processReceiptScan:mocks.scan}));
const policy={source:'baseline' as const,policy_id:null,version:1,tenant_id:'10000000-0000-4000-8000-000000000001',client_id:null,thresholds:BASELINE_RECEIPT_SCAN_QUALITY_THRESHOLDS,resolved_at:'2026-11-30T00:00:00Z'};
const file=new File(['photo'],'canhoto.jpg',{type:'image/jpeg'});
const result={original:file,processed:file,quality:{accepted:true,requiresConfirmation:false,warnings:[],rejectionReasons:[]}} as unknown as ReceiptScanResult;
beforeEach(()=>{mocks.scan.mockReset();vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:test'),revokeObjectURL:vi.fn()});vi.stubGlobal('requestAnimationFrame',(callback:FrameRequestCallback)=>{callback(0);return 1;});});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('opens the native rear camera and prepares one photo without a scanner or corner editor',async()=>{
 mocks.scan.mockResolvedValue(result);const changed=vi.fn();
 function Story(){const [value,setValue]=useState<ReceiptScanResult|null>(null);return <DeliveryReceiptScanner value={value} qualityPolicy={policy} onChange={next=>{changed(next);setValue(next);}} onError={vi.fn()}/>;}
 render(<Story/>);const input=screen.getByLabelText('Fotografar canhoto pela câmera nativa');const click=vi.spyOn(input,'click');
 fireEvent.click(screen.getByRole('button',{name:'Tirar foto do canhoto'}));expect(click).toHaveBeenCalledOnce();expect(input).toHaveAttribute('capture','environment');
 fireEvent.change(input,{target:{files:[file]}});await waitFor(()=>expect(changed).toHaveBeenLastCalledWith(result));
 expect(mocks.scan).toHaveBeenCalledWith(file,{qualityPolicy:policy,preserveFullFrame:true});expect(await screen.findByAltText('Prévia do canhoto digitalizado')).toBeVisible();
 expect(screen.queryByRole('button',{name:/scanner|cantos|Capturar agora/i})).not.toBeInTheDocument();
});
it('shows a rejected photograph with a direct retake action',()=>{
 render(<DeliveryReceiptScanner value={{...result,quality:{...result.quality,accepted:false,rejectionReasons:['A imagem parece desfocada.']}}} qualityPolicy={policy} onChange={vi.fn()} onError={vi.fn()}/>);
 expect(screen.getByRole('alert')).toHaveTextContent('desfocada');expect(screen.getByRole('button',{name:'Tirar outra foto'})).toBeEnabled();
});
it('keeps a legibility warning visible for the final delivery confirmation without a separate checkbox',()=>{
 render(<DeliveryReceiptScanner value={{...result,quality:{...result.quality,requiresConfirmation:true,warnings:['Confira a nitidez.']}}} qualityPolicy={policy} onChange={vi.fn()} onError={vi.fn()}/>);
 expect(screen.getByText(/Ao confirmar o envio/)).toBeVisible();expect(screen.queryByRole('button',{name:/confirmo que está legível/i})).not.toBeInTheDocument();
});
