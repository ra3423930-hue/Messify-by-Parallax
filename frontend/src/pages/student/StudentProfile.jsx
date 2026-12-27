export default function StudentProfile({ u }) {
  return (<section><h2>{u.name || 'Student'}</h2>
    <div className="fields">{[['SID',u.sid],['Email',u.id],['Hostel',u.hostel],['Room',u.room]].map(([a,v]) => <div key={a}><small>{a}</small><b>{v || '-'}</b></div>)}</div>
    <p>From your registration. Ask the mess office to correct any mistake.</p></section>);
}
