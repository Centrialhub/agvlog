import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {printPreparedRomaneioRoutes,type RomaneioRoute} from '@/lib/romaneioPrint';
const routes:RomaneioRoute[]=[{routeName:'Rota QA',docs:[{city:'Cidade QA',state:'MG',remetente:'Remetente QA',destinatario:'Cliente QA',bairro:'Centro',nfNumber:'123',emissao:'07/12/2026',valor:10,peso:2,volumes:1}]}];
function printWindow(){return {closed:false,opener:window,document:{write:vi.fn(),close:vi.fn()},focus:vi.fn(),print:vi.fn(),close:vi.fn()};}
let target:ReturnType<typeof printWindow>;
beforeEach(()=>{vi.useFakeTimers();target=printWindow();vi.spyOn(window,'open').mockReturnValue(target as unknown as Window);});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
describe('prepared romaneio printing',()=>{
 it('reserves the popup before the first async read and prints in the same window',async()=>{
  let finish!:(value:RomaneioRoute[])=>void;const prepare=vi.fn(()=>new Promise<RomaneioRoute[]>(resolve=>{finish=resolve;}));
  const pending=printPreparedRomaneioRoutes(prepare,'Romaneio QA');
  expect(window.open).toHaveBeenCalledTimes(1);expect(prepare).not.toHaveBeenCalled();expect(target.opener).toBeNull();
  expect(target.document.write.mock.calls[0][0]).toContain('Preparando romaneio');expect(target.print).not.toHaveBeenCalled();
  await Promise.resolve();finish(routes);await pending;await vi.advanceTimersByTimeAsync(300);
  expect(window.open).toHaveBeenCalledTimes(1);expect(target.document.write.mock.calls[1][0]).toContain('ROTA: ROTA QA');
  expect(target.print).toHaveBeenCalledTimes(1);expect(target.close).not.toHaveBeenCalled();
 });
 it('reports popup blocking before starting a query',async()=>{
  vi.mocked(window.open).mockReturnValue(null);const prepare=vi.fn();
  await expect(printPreparedRomaneioRoutes(prepare)).rejects.toThrow('Permita pop-ups');expect(prepare).not.toHaveBeenCalled();
 });
 it('closes its reserved window and surfaces read errors without printing',async()=>{
  const failure=new Error('Falha de leitura');await expect(printPreparedRomaneioRoutes(async()=>{throw failure;})).rejects.toBe(failure);
  expect(target.close).toHaveBeenCalledOnce();expect(target.print).not.toHaveBeenCalled();
 });
 it('aborts timed-out reads and does not print a response arriving after the timeout',async()=>{
  let signal:AbortSignal|undefined,finish!:(value:RomaneioRoute[])=>void;
  const pending=printPreparedRomaneioRoutes(value=>{signal=value;return new Promise(resolve=>{finish=resolve;});});
  const rejection=expect(pending).rejects.toThrow('excedeu o tempo');await vi.advanceTimersByTimeAsync(30000);await rejection;
  expect(signal?.aborted).toBe(true);expect(target.close).toHaveBeenCalledOnce();finish(routes);await vi.advanceTimersByTimeAsync(500);
  expect(target.document.write).toHaveBeenCalledTimes(1);expect(target.print).not.toHaveBeenCalled();
 });
 it('does not open another popup if the user closed the prepared window',async()=>{
  await expect(printPreparedRomaneioRoutes(async()=>{target.closed=true;return routes;})).rejects.toThrow('foi fechada');
  expect(window.open).toHaveBeenCalledTimes(1);expect(target.print).not.toHaveBeenCalled();
 });
 it('does not print an empty report',async()=>{
  await expect(printPreparedRomaneioRoutes(async()=>[])).rejects.toThrow('Não há notas');
  expect(target.close).toHaveBeenCalledOnce();expect(target.print).not.toHaveBeenCalled();
 });
});
