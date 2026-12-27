import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { mark, toast } from './studentStore';
export default function StudentQR({ u, onDone }) {
  const video = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stream, frame, stopped = false;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    const read = () => {
      const v = video.current;
      if (v?.videoWidth) {
        c.width = v.videoWidth; c.height = v.videoHeight; x.drawImage(v,0,0);
        const q = jsQR(x.getImageData(0,0,c.width,c.height).data, c.width, c.height);
        if (q?.data) {
          const [tag,t] = q.data.split('|'); onDone();
          return tag!='MESSIFY' || Math.abs(Math.floor(Date.now()/4e4)-t)>1 ? toast('This QR is not valid or has expired.') : mark(u);
        }
      }
      frame = requestAnimationFrame(read);
    };
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:'environment' } });
        if (stopped) return s.getTracks().forEach(t => t.stop());
        stream = s; video.current.srcObject = s; await video.current.play(); read();
      } catch (e) { if (!stopped) setError('The camera could not start. Allow camera access, or open the file directly in Chrome. (' + e.name + ')'); }
    })();
    return () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  return error ? <>{error}</> : <><video ref={video} playsInline muted /><p>Point the camera at the counter QR.</p></>;
}
