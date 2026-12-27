import { useRef } from 'react';
import { S, save, toast, nice } from './studentStore';
const RAZORPAY_KEY = ''; // paste your Razorpay Key ID. Never put the Key Secret here.
export default function StudentPayment({ u }) {
  const armed = useRef(false);
  const paid = ref => { Object.assign(S.users[u.id], { paidRef:ref, due:false, strikes:5, log:[] }); save(); toast('₹50 paid. Your 5 strikes are restored.'); };
  const open = () => new window.Razorpay({ key:RAZORPAY_KEY, amount:5000, currency:'INR', name:'Messify', description:'Strike penalty', prefill:{ email:u.id }, handler:x => paid(x.razorpay_payment_id) }).open();
  function payOnline() {
    if (!RAZORPAY_KEY) { if (!armed.current) { armed.current = true; return toast('Demo mode: no Razorpay key set. Tap again to simulate paying ₹50.'); } armed.current = false; return paid('demo'); }
    if (window.Razorpay) return open();
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = open; s.onerror = () => toast('Razorpay did not load. Check your connection.'); document.body.append(s);
  }
  return (<section><h2 data-i="🥚">Your strikers</h2><div className="strk">
    <div><span className="big">{u.strikes}</span> of 5 left<div>{[1,2,3,4,5].map(i => <span key={i} className={`ball ${u.strikes>=i?'full':u.strikes>=i-.5?'half':''}`} aria-hidden="true" />)}</div>
      {u.due && <><p className="warn">₹50 due.</p><button className="on wide" onClick={payOnline}>Pay ₹50 with Razorpay</button></>}
      <p>Resets to 5 on {new Date(u.since+((u.period||0)+1)*12096e5).toLocaleDateString('en-GB',{day:'2-digit',month:'2-digit'})}</p>
      <button className="wide" onClick={() => window.Notification && Notification.requestPermission()}>Turn on meal reminders</button></div>
    <div className="why"><h3>Why you lost strikes</h3>{u.log?.length ? <ul>{u.log.slice().reverse().map(x => <li key={x.d+x.m} style={{ listStyle:'none', marginLeft:-18 }}>{x.why.includes('did not')?'❌':x.why.includes('No choice')?'⌛':'🍽️'} <b>{nice(x.d)}, {x.m}</b><br />{x.why} (−{x.lost})</li>)}</ul> : <p>No strikes lost since your last reset.</p>}</div>
  </div></section>);
}
