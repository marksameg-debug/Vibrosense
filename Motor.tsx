export default function Motor() {
  return (
    <svg className="motor" aria-hidden="true" viewBox="0 0 420 230" fill="none">
      <defs>
        <linearGradient id="steel" x2="0" y2="1">
          <stop stopColor="#77ccff" />
          <stop offset=".18" stopColor="#236aba" />
          <stop offset=".65" stopColor="#104580" />
          <stop offset="1" stopColor="#041b40" />
        </linearGradient>
        <radialGradient id="end">
          <stop stopColor="#286ab4" />
          <stop offset=".72" stopColor="#113b77" />
          <stop offset="1" stopColor="#071e47" />
        </radialGradient>
      </defs>
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          stroke="#3ba6fd"
          opacity={0.27 - i * 0.035}
          d={
            "M0 " +
            (128 + i * 2) +
            " Q24 115 36 122 T55 123 L62 112 70 133 76 " +
            (84 + i * 8) +
            " 84 " +
            (164 - i * 6) +
            " 92 105 99 125 109 120 H312 L328 113 337 131 343 " +
            (93 + i * 4) +
            " 350 " +
            (145 - i * 3) +
            " 357 112 365 130 373 120 H420"
          }
        />
      ))}
      <g
        transform="translate(2 -9) rotate(-9 210 120)"
        stroke="#6bbfff"
        strokeWidth=".95"
        strokeLinejoin="round"
      >
        <path
          fill="#0b305f"
          d="M125 160L107 188V197H283L305 181V174L263 151Z"
        />
        <path d="M107 188H278L305 174M278 188V197M133 188L154 158H227L243 188" />
        <path fill="url(#steel)" d="M139 54H274a43 63 0 0 1 0 126H139z" />
        {Array.from({ length: 13 }, (_, i) => (
          <path
            key={i}
            d={
              "M" +
              (267 + i * 3) +
              " " +
              (54 + i * 0.63) +
              " q57 63 0 " +
              (126 - i * 1.26)
            }
            opacity=".65"
          />
        ))}
        <path fill="url(#steel)" d="M143 48H254a42 69 0 0 1 0 138H143z" />
        {Array.from({ length: 16 }, (_, i) => {
          let t = (i * Math.PI) / 15;
          let y = 117 - 65 * Math.cos(t);
          return (
            <path
              key={i}
              strokeWidth="2"
              stroke="#64b5fb"
              d={"M170 " + y + "h" + (82 + Math.sin(t) * 40) + "l-4 3H170"}
              fill="#08296a"
            />
          );
        })}
        <path fill="url(#steel)" d="M139 47H161a46 70 0 0 1 0 140H139Z" />
        <ellipse
          cx="139"
          cy="117"
          rx="47"
          ry="70"
          fill="url(#end)"
          strokeWidth="2"
        />
        {[63, 47, 32, 26, 17].map((r) => (
          <ellipse key={r} cx="139" cy="117" rx={r * 0.67} ry={r} />
        ))}
        {Array.from({ length: 12 }, (_, i) => {
          let a = (i * Math.PI) / 6;
          return (
            <g key={i}>
              <path
                d={`M${139 + 21 * Math.cos(a)} ${117 + 32 * Math.sin(a)}l${19 * Math.cos(a)} ${28 * Math.sin(a)}`}
              />
              <circle
                cx={139 + 37 * Math.cos(a)}
                cy={117 + 55 * Math.sin(a)}
                r="2.5"
                fill="#9cdeff"
              />
            </g>
          );
        })}
        <path fill="url(#steel)" d="M70 106H139a8 11 0 0 1 0 22H70Z" />
        <ellipse cx="70" cy="117" rx="7" ry="11" fill="#11335e" />
        <path fill="url(#steel)" d="M177 26L197 16H251L261 23V56L241 67H177Z" />
        <path d="M177 26H241V67M241 26L259 19M177 34H241L261 27M185 42H227V60H185Z" />
        <path
          stroke="#9aefff"
          strokeWidth="2"
          d="M191 51H198L201 45L205 56L210 48L213 51H221"
        />
      </g>
    </svg>
  );
}
