import logo0 from '../../assets/messify-logo.png';

export default function StudentHeader({ u }) {
  return (
    <header className="topbar"><div className="brand"><span className="logo-wrap"><img className="logo" src={logo0} alt="PEC logo" /></span><span className="brand-divider" aria-hidden="true"></span><span className="brand-text"><svg className="brand-svg" viewBox="0 0 218 44" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="MESSIFY"><text x="128" y="34" textAnchor="end" fontFamily="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" fontSize="33" fontWeight="900" letterSpacing="1.5" fill="#f3f8f5">MESS</text><g transform="translate(135, 4)"><path d="M9 0 C4 4.5 1 11 0.4 19 L0.7 21 L3.8 21 L9 18.5 Z" fill="#ffd25a"/><path d="M9 21 L4.1 23.4 L4.1 33 C4.1 34.7 5.3 35.8 6.6 35.8 C7.9 35.8 9 34.7 9 33 Z" fill="#ffd25a"/></g><text x="151" y="34" textAnchor="start" fontFamily="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" fontSize="33" fontWeight="900" letterSpacing="1.5" fill="#f3f8f5">FY</text></svg><small className="brand-sub">Campus Dining</small></span></div><div id="who"><div className="user-chip"><span className="u-av" aria-hidden="true">{(u.name||'U')[0].toUpperCase()}</span><span className="u-meta"><span className="u-name">{u.name}</span><span className="u-role">{u.role}</span></span></div></div></header>
  );
}
