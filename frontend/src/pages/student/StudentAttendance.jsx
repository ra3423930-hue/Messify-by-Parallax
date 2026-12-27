import { useState } from 'react';
import { mark } from './studentStore';
import StudentQR from './StudentQR';
export default function StudentAttendance({ u }) {
  const [scanning, setScanning] = useState(false);
  return (<section><h2 data-i="📷">Attendance scanner</h2>
    {u.due ? <p className="warn">Scanner disabled. Pay ₹50 to turn it back on.</p> : <>
      <p>Scan the QR shown at the mess counter.</p>
      <div className="row"><button className="on" onClick={() => setScanning(true)}>📷 Scan counter QR</button><button onClick={() => mark(u)}>Demo scan (no camera)</button></div>
      <div id="cam">{scanning && <StudentQR u={u} onDone={() => setScanning(false)} />}</div></>}
  </section>);
}
