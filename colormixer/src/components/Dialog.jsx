import { useEffect, useRef } from 'react';
import { CloseIcon } from './Icons.jsx';

export default function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (!el.open) el.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="dialoghead">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon" aria-label="Close" onClick={() => ref.current.close()}><CloseIcon /></button>
      </div>
      {children}
    </dialog>
  );
}
