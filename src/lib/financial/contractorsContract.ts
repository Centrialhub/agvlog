import {z} from 'zod';
import {receivablePortfolioSchema} from './receivablePortfolioContract';
const id=z.string().uuid(),count=z.number().int().nonnegative();
const scope={version:z.literal(1),tenant_id:id,actor_id:id};
export const contractorDirectorySchema=z.object({...scope,rows:z.array(z.object({id,tenant_id:id,company_name:z.string(),tax_id:z.string().nullable(),active:z.boolean()}).passthrough())});
export const contractorGroupsSchema=z.object({...scope,from:z.string().nullable(),to:z.string().nullable(),unassigned_documents:count,unassigned_titles:count,
 rows:z.array(z.object({id,name:z.string(),tax_id:z.string().nullable(),document_count:count,recipient_count:count,portfolio:receivablePortfolioSchema}))});
