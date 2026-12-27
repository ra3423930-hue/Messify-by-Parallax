import { supabase } from "../supabaseClient";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

// Calls the backend, sending the login token when someone is logged in.
export async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  const session = supabase && (await supabase.auth.getSession()).data.session;
  if (session) headers.Authorization = `Bearer ${session.access_token}`;

  let response;
  try {
    response = await fetch(API_URL + path, {
      method, headers, body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("The server could not be reached. Please try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}
