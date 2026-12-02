import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** False until the two values from Supabase are put into the .env file (or the hosting settings). */
export const configured = Boolean(url && key && !url.includes('YOUR-PROJECT') && !key.includes('YOUR-ANON'));

// The anon key is designed to be public. What protects the data is Row Level Security in the database.
export const supabase = createClient(configured ? url! : 'http://localhost:54321', configured ? key! : 'not-configured');
