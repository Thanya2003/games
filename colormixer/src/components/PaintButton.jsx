export default function PaintButton({ index, paint, amount, pouring, onPress, onRelease }) {
  const release = () => onRelease(index);
  return (
    <button
      className={`paint ${pouring ? 'on' : ''}`}
      data-paint={index}
      aria-label={`Pour ${paint.name.toLowerCase()}`}
      style={{ '--c': paint.hex }}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
        onPress(index);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      // screen readers send a click without any pointer events: treat it as a tap
      onClick={(e) => { if (e.detail === 0 && !pouring) { onPress(index); onRelease(index); } }}
    >
      <i />{paint.name}<small>{amount > 0 ? `${amount.toFixed(1)} ml` : '0 ml'}</small>
    </button>
  );
}
