import { createAppClient } from './createAppClient';
import {preparePasswordLinkRoute} from '@/lib/auth/passwordLink';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

const isolatedPasswordRoute=preparePasswordLinkRoute();
export const supabase = createAppClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { storage: localStorage,detectSessionInUrl:!isolatedPasswordRoute });
