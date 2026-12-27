import { M, S, save, toast, day, dish } from './studentStore';
export default function StudentComplaint({ u, part }) {
  function report(e) {
    e.preventDefault(); const t = e.target.pq.value.trim(); if (!t) return;
    S.tickets.push({ d:day(), by:u.id, t, status:'Open' }); save(); e.target.reset(); toast('Sent to admin.');
  }
  function rate(e) {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    S.reviews.push({ d:day(), dish:f.rd, stars:+f.st, c:f.rc }); save(); e.target.reset(); toast('Thanks for rating.');
  }
  if (part === 'report') return (<section><h2 data-i="💬">Report a problem</h2>
    <form onSubmit={report}><textarea id="pq" name="pq" rows="3" style={{ width:'100%' }} aria-label="Your problem" placeholder="Can’t pay, or something looks wrong? Tell the admin." required /><button className="on">Send to admin</button></form>
    {S.tickets.filter(t => t.by==u.id).reverse().map((t,i) => <div className="ticket" key={i}><span className={`tag ${t.status=='Resolved'?'ok':t.seen?'seen':''}`}>{t.status=='Resolved'?'✅ Resolved':t.seen?'👀 Seen by admin':'📨 Sent, not seen yet'}</span> {t.d}<br />{t.t}{t.reply && <><br /><b>Admin:</b> {t.reply}</>}</div>)}
  </section>);
  const rated = Object.keys(M).flatMap(m => dish(m).split(',').map(x => m+': '+x.trim()));
  return (<section><h2 data-i="⭐">Rate today’s food</h2>
    <form className="row" onSubmit={rate}>
      <label>Meal and dish<br /><select id="rd" name="rd">{rated.map(x => <option key={x}>{x}</option>)}</select></label>
      <fieldset className="stars" aria-label="Star rating">{[5,4,3,2,1].flatMap(n => [<input key={'i'+n} type="radio" name="st" id={'s'+n} value={n} required />, <label key={'l'+n} htmlFor={'s'+n} title={n+' stars'}>★</label>])}</fieldset>
      <label style={{ flex:1 }}>Review<br /><input id="rc" name="rc" style={{ width:'100%' }} /></label><button className="on">Send rating</button></form>
  </section>);
}
