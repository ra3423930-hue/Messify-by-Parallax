import { useRef, useState } from 'react';
import { M, DAYS, S, save, toast, day, cutoff, dish } from './studentStore';
const left = ms => { const t = Math.max(0,ms)/1000|0; return t ? (t>=86400?(t/86400|0)+'d ':'')+[t/3600%24,t/60%60,t%60].map(v => String(v|0).padStart(2,'0')).join(':') : 'Closed'; };
export default function MealChoice({ u, now }) {
  const [cd, setCd] = useState(0);
  const armed = useRef('');
  function lock(k) {
    if (armed.current != k) { armed.current = k; return toast('Tap Lock again to confirm. A locked choice cannot be changed.'); }
    S.choice[k] = S.draft[k]; delete S.draft[k]; save();
  }
  return (<>
    <h2>Your meals for the week</h2>
    <div className="days">{[0,1,2,3,4,5,6].map(n => { const d = new Date(day(n)+'T12:00'); return <button key={n} className={n==cd?'on':''} onClick={() => setCd(n)}>{n ? DAYS[d.getDay()].slice(0,3) : 'Today'}<small>{d.getDate()}/{d.getMonth()+1}</small></button>; })}</div>
    <div className="meals">{Object.keys(M).map(m => {
      const d = day(cd), k = u.id+'|'+d+'|'+m, c = S.choice[k], p = c || S.draft[k], shut = !!c || now >= cutoff(d,m);
      return (<div className="meal" key={m}><div className="mhead"><h3>{m}</h3><span className="timer">{left(cutoff(d,m)-now)}</span></div>
        <div className="mbody"><p>{dish(m,d)}</p>
          <div className="pick">{['Eat','Skip'].map(x => <button key={x} className={p==x?'on':''} disabled={shut} onClick={() => { S.draft[k] = x; save(); }}>{x}</button>)}</div>
          <button className="lock" disabled={shut||!p} onClick={() => lock(k)}>🔒 {c?'Locked':'Lock my choice'}</button>
          <small>{c ? 'You chose '+c : p ? (shut?'Submitting':'Selected, not locked yet') : 'No choice made'}</small></div></div>);
    })}</div>
  </>);
}
