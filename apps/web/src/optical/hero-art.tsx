// Optical prototype artwork with the official four-petal Vistanology mark.
export function HeroArt() {
  return <div className="optic-art" aria-hidden="true">
    <svg viewBox="0 0 600 270" preserveAspectRatio="xMidYMid slice">
    <defs>
    <radialGradient id="orbBody" cx="32%" cy="25%" r="78%">
    <stop stopColor="#fff"/>
    <stop offset=".19" stopColor="#c9f5ff"/>
    <stop offset=".48" stopColor="#8ed5f7" stopOpacity=".55"/>
    <stop offset=".77" stopColor="#726dde" stopOpacity=".56"/>
    <stop offset=".94" stopColor="#386eba" stopOpacity=".7"/>
    <stop offset="1" stopColor="#eefcff"/>
    </radialGradient>
    <linearGradient id="ringRay">
    <stop stopColor="#fff"/>
    <stop offset=".35" stopColor="#89dcfa"/>
    <stop offset=".72" stopColor="#9e83e8"/>
    <stop offset="1" stopColor="#fff"/>
    </linearGradient>
    <radialGradient id="halo">
    <stop stopColor="#8fdcff" stopOpacity=".65"/>
    <stop offset="1" stopColor="#a1c9f2" stopOpacity="0"/>
    </radialGradient>
    <linearGradient id="leafOptic" x2=".85" y2="1">
    <stop stopColor="#f1ffff"/>
    <stop offset=".3" stopColor="#a8d8ff"/>
    <stop offset=".6" stopColor="#559ade"/>
    <stop offset="1" stopColor="#6350b7"/>
    </linearGradient>
    </defs>
    <ellipse cx="335" cy="143" rx="240" ry="130" fill="url(#halo)"/>
    <g fill="none" stroke="url(#ringRay)">
    <ellipse cx="335" cy="135" rx="200" ry="66" transform="rotate(-19 335 135)" opacity=".65"/>
    <ellipse cx="335" cy="135" rx="215" ry="83" transform="rotate(23 335 135)" opacity=".5"/>
    <ellipse cx="335" cy="135" rx="156" ry="115" strokeDasharray="2 9" opacity=".55"/>
    </g>
    <g className="optic-track">
    <circle cx="180" cy="135" r="5" fill="#f9ffff"/>
    <circle cx="490" cy="135" r="3" fill="#a8c8ff"/>
    </g>
    <g className="optic-core">
    <ellipse cx="335" cy="232" rx="104" ry="13" fill="#426eb8" opacity=".14"/>
    <circle cx="335" cy="135" r="94" fill="url(#orbBody)" stroke="#f8ffff" strokeWidth="1.8"/>
    <circle cx="335" cy="135" r="86" fill="none" stroke="#fff" opacity=".45"/>
    <path d="M258 94Q302 35 359 52" stroke="#fff" strokeWidth="8" opacity=".8" strokeLinecap="round" fill="none"/>
    <image href="/aurora-optical-mark.svg" x="276" y="76" width="118" height="118"/>
    </g>
    <g fill="url(#orbBody)" stroke="#fff" strokeOpacity=".75">
    <circle cx="148" cy="185" r="18"/>
    <circle cx="503" cy="56" r="23"/>
    <circle cx="531" cy="193" r="10"/>
    <circle cx="207" cy="42" r="8"/>
    </g>
    <path d="M477 103v16m-8-8h16M201 203v10m-5-5h10" stroke="#fff" strokeWidth="1.4" strokeLinecap="round"/>
    </svg>
  </div>;
}
