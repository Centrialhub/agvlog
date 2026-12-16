import {getErrorMessage} from '@/lib/errors';

export function loadCreationMessage(error:unknown):string|null {
 const message=getErrorMessage(error,'');
 if(message.includes('document_history_requires_reconciliation'))return 'Uma das notas ainda possui vínculo com uma viagem anterior que exige conferência. Se já foram entregues em outro sistema, use Registrar como histórico externo. Para uma nova entrega, peça a revisão dos vínculos à operação.';
 return null;
}
