import { useSyncExternalStore } from 'react';
export const M = { Breakfast:{cut:0,start:8,end:10}, Lunch:{cut:10,start:12,end:14}, Dinner:{cut:18,start:20,end:22} };
export const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const WEEK = [['Chole Bhature, Lassi','Veg Biryani, Raita','Dal Makhani, Naan'],['Idli, Sambar','Kadhi, Rice','Aloo Gobi, Roti'],['Aloo Paratha, Curd','Chole, Jeera Rice','Matar Paneer, Roti'],['Upma, Coffee','Dal Fry, Rice','Bhindi Masala, Roti'],['Masala Dosa, Chutney','Rajma, Rice','Mix Veg, Chapati'],['Besan Chilla, Tea','Sambar, Lemon Rice','Manchurian, Fried Rice'],['Puri Sabzi, Milk','Lobia, Rice','Shahi Paneer, Roti']];
export const day = (n=0, from) => { const d = from ? new Date(from+'T12:00') : new Date(); d.setDate(d.getDate()+n); return d.toLocaleDateString('en-CA'); };
export const at = (d,h) => new Date(d+'T00:00').setHours(h);
export const cutoff = (d,m) => at(M[m].prev ? day(-1,d) : d, M[m].cut);
export const nice = d => new Date(d+'T12:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'});

export const DEMO_ID = 'test@pec.edu.in';
export let S = { users:{}, choice:{}, draft:{}, attend:{}, done:{}, reviews:[], menu:{}, tickets:[] };
try { S = { ...S, ...JSON.parse(localStorage.messify) }; } catch {}
S.users[DEMO_ID] ??= { role:'Student', id:DEMO_ID, name:'Demo student', sid:'26100001', hostel:'Demo Hostel', room:'102', strikes:2.5, due:false, since:Date.now(), period:0 };
let version = 0; const subs = new Set();
export function save() { try { localStorage.messify = JSON.stringify(S); } catch {} version++; subs.forEach(f => f()); }
export const useStore = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => version);
export const dish = (m, d=day()) => S.menu[new Date(d+'T12:00').getDay()+'|'+m] || WEEK[new Date(d+'T12:00').getDay()][Object.keys(M).indexOf(m)];

export function toast(t) {
  let b = document.getElementById('msg');
  if (!b) { b = document.createElement('div'); b.id='msg'; b.setAttribute('role','status'); b.style.cssText='position:fixed;left:12px;right:12px;bottom:12px;background:#ffd25a;color:#1b1400;padding:12px;border-radius:12px;text-align:center;z-index:9'; document.body.append(b); }
  b.textContent = t; clearTimeout(b.t); b.t = setTimeout(() => b.remove(), 6000);
}
// Two-week reset and strike removal, as in the HTML
export function settle(id) {
  const u = S.users[id]; if (!u) return; let n = 0;
  const p = Math.floor((Date.now()-u.since)/12096e5);
  if (p > (u.period||0)) { u.period = p; if (!u.due) { u.strikes = 5; u.log = []; } n++; }
  for (let d = day(0,new Date(u.since).toLocaleDateString('en-CA')); d <= day(); d = day(1,d)) for (const m in M) {
    const k = u.id+'|'+d+'|'+m;
    if (S.done[k] || cutoff(d,m) < u.since || Date.now() < at(d,M[m].end)) continue;
    const c = S.choice[k], came = S.attend[d+'|'+m]?.includes(u.id);
    const lost = !c ? 1 : (c=='Eat') != !!came ? 1 : 0; S.done[k] = 1; n++;
    if (!u.due) { if (lost) (u.log ??= []).push({ d, m, why: !c ? 'No choice made before the cutoff' : c=='Eat' ? 'Chose Eat but did not come' : 'Chose Skip but ate', lost }); u.strikes = Math.max(0,u.strikes-lost); if (!u.strikes) u.due = true; }
  }
  if (n) save();
}
export function mark(u) {
  const h = Date.now(), m = Object.keys(M).find(m => h >= at(day(),M[m].start) && h < at(day(),M[m].end));
  if (u.due) return toast('Scanner disabled: penalty unpaid.');
  if (!m) return toast('No meal is being served now.');
  const a = S.attend[day()+'|'+m] ??= []; if (!a.includes(u.id)) a.push(u.id); save(); toast(m+' attendance marked.');
}
