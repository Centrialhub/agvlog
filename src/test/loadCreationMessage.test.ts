import {expect,it} from 'vitest';
import {loadCreationMessage} from '@/lib/loads/loadCreationMessage';
it('explains a historical link that still needs review',()=>{
 expect(loadCreationMessage({code:'23514',message:'document_history_requires_reconciliation'})).toContain('viagem anterior');
});
it('keeps unrelated and uncertain failures available to the original handlers',()=>{
 expect(loadCreationMessage(new Error('offline'))).toBeNull();expect(loadCreationMessage(null)).toBeNull();
});
