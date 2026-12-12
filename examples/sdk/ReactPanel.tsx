'use client';
import { useState } from 'react';
import { useGravity, useGravitySurface } from 'gravity-field/sdk/react';

export function ReactPanel() {
  const [gel, setGel] = useState(false);
  const {rootRef, gravity} = useGravity({material: gel ? 'elastic-gel' : 'glass'});
  const buttonRef = useGravitySurface(gravity, {kind: 'button', shape: 'capsule'});
  return (
    <section ref={rootRef} style={{display:'grid', placeItems:'center', height:240, overflow:'hidden', borderRadius:28}}>
      <button type="button" ref={buttonRef} aria-pressed={gel} onClick={() => setGel(v => !v)}
        style={{background:'#10121044', color:'white', border:'1px solid #ffffff55', borderRadius:28,
          padding:'0 24px', height:56, font:'600 16px system-ui', cursor:'pointer'}}>
        {gel ? 'Elastic gel' : 'Glass'}
      </button>
    </section>
  );
}
