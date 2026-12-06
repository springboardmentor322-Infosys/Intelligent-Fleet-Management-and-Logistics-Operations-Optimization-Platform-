import React, { useRef, useState } from 'react';

export default function Tilt3DCard({
  as: Tag = 'div',
  className = '',
  maxTilt = 8,
  children,
  style,
  ...rest
}) {
  const cardRef = useRef(null);
  const [tiltStyle, setTiltStyle] = useState({});
  const [glareStyle, setGlareStyle] = useState({ opacity: 0 });

  const handleMouseMove = (e) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotateY = ((px - 0.5) * 2 * maxTilt).toFixed(2);
    const rotateX = (((0.5 - py) * 2) * maxTilt).toFixed(2);
    setTiltStyle({
      transform: `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateZ(8px) scale3d(1.01, 1.01, 1.01)`,
      transition: 'transform 0.08s ease-out, box-shadow 0.2s ease',
    });
    setGlareStyle({
      opacity: 0.45,
      background: `radial-gradient(circle at ${Math.round(px * 100)}% ${Math.round(py * 100)}%, rgba(255,255,255,0.65), rgba(255,255,255,0) 62%)`,
    });
  };

  const handleMouseLeave = () => {
    setTiltStyle({
      transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0px) scale3d(1, 1, 1)',
      transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.35s ease',
    });
    setGlareStyle({ opacity: 0, transition: 'opacity 0.35s ease' });
  };

  return (
    <Tag
      ref={cardRef}
      className={`tilt-3d-card ${className}`.trim()}
      style={{ ...style, ...tiltStyle }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      {...rest}
    >
      <span className="tilt-3d-glare" style={glareStyle} aria-hidden="true" />
      {children}
    </Tag>
  );
}
