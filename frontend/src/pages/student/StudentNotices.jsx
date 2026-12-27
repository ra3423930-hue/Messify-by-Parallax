import { useEffect } from 'react';
import { M, S, day, cutoff } from './studentStore';
const RULES = ['Choices lock at cutoff (breakfast 12 AM midnight at the start of that day, lunch 10 AM, dinner 6 PM), or earlier if you lock them. Locked choices cannot be changed.','Meals are served from 8 AM, 12 PM and 8 PM.','You get 5 strikes, reset every 2 weeks. Doing the opposite of your choice removes 1. Making no choice removes 1, even if you eat, so choose Skip if you will not.','If all 5 are gone, your scanner is disabled until you pay ₹50 online or to the admin, which restores all 5.'];
const told = {};
export default function StudentNotices({ u, now, part }) {
  const due = Object.keys(M).flatMap(m => [0,1].map(n => [m,day(n)])).filter(([m,d]) => { const t = cutoff(d,m)-now; return t>0 && t<36e5 && !S.choice[u.id+'|'+d+'|'+m] && !S.draft[u.id+'|'+d+'|'+m]; });
  useEffect(() => {
    if (part !== 'reminder') return;
    due.forEach(([m,d]) => { if (!told[d+m] && window.Notification?.permission=='granted') { told[d+m]=1; try { new Notification(m+' cutoff is within an hour'); } catch {} } });
  });
  if (part === 'reminder') return <div id="remind">{due.map(([m,d]) => <section className="warn" key={d+m}>⏰ Choose {m.toLowerCase()} before the cutoff.</section>)}</div>;
  return <section className="rules"><h2>Before you go ahead</h2><ul className="food">{RULES.map((x,i) => <li key={x}>{['⏰','🍽️','🥚','💰'][i]} {x}</li>)}</ul></section>;
}
