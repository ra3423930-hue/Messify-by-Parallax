import { createClient } from '@supabase/supabase-js'
import './lib/emailLink' // must read the page address before the client does

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL

const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Null until frontend/.env is filled in, so the menu works without it.
export const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null
