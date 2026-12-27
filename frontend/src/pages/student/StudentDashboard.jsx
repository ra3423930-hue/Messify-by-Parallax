import { useEffect, useState } from 'react';
import './StudentDashboard.css';
import { M, DEMO_ID, S, useStore, settle, dish } from './studentStore';
import Header from './StudentHeader';
import StudentNotices from './StudentNotices';
import StudentProfile from './StudentProfile';
import StudentPayment from './StudentPayment';
import StudentAttendance from './StudentAttendance';
import StudentComplaint from './StudentComplaint';
import MealChoice from './MealChoice';
import StudentLeave from './StudentLeave';

export default function StudentDashboard() {
  useStore();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    settle(DEMO_ID);
    const t = setInterval(() => { settle(DEMO_ID); setNow(Date.now()); }, 1000);
    return () => clearInterval(t);
  }, []);
  const u = S.users[DEMO_ID];
  return (<>
    <Header u={u} />
    <main id="app">
      <StudentNotices u={u} now={now} part="reminder" />
      <StudentProfile u={u} />
      <section><h2 data-i="🍽️">What’s on your plate today</h2><div className="fields">{Object.keys(M).map(m => <div key={m}><small>{m}, from {M[m].start%12||12} {M[m].start<12?'AM':'PM'}</small><b>{dish(m)}</b></div>)}</div></section>
      <StudentNotices u={u} now={now} />
      <StudentPayment u={u} />
      <StudentAttendance u={u} />
      <StudentComplaint u={u} part="report" />
      <MealChoice u={u} now={now} />
      <StudentComplaint u={u} part="rating" />
      <StudentLeave />
    </main>
  </>);
}
