export function Scene({
  type,
  active = false,
  dachser = false,
}: {
  type: "truck" | "site" | "mita" | "mansouriah" | "box" | "vt";
  active?: boolean;
  dachser?: boolean;
}) {
  const blue = type === "mansouriah" ? "#087f78" : "#2161ba";
  const light = type === "mansouriah" ? "#3ecbb3" : "#53adfa";
  const box = (x: number, y: number, s = 1) => (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path fill="#f3ac46" d="M0 0 22 9V31L0 21Z" />
      <path fill="#cc7622" d="M22 9 44 0V21L22 31Z" />
      <path fill="#ffdc91" d="M0 0 22-9 44 0 22 9Z" />
      <path stroke="#fff0bd" strokeWidth="4" fill="none" d="M33-4 11 4V13" />
      <path stroke="#75441a" strokeWidth="2" d="m26 23 9-4" />
    </g>
  );
  return (
    <svg
      className={"lg-scene scene-" + type + (active ? " scene-active" : "")}
      viewBox="0 0 240 126"
      fill="none"
      aria-hidden
    >
      <path d="M5 93 104 57 232 90 132 125Z" fill="#355eac" opacity=".1" />
      {type === "vt" ? (
        <g>
          <rect
            x="80"
            y="13"
            width="80"
            height="102"
            rx="13"
            fill="#c3dfef"
            stroke="#3675a5"
            strokeWidth="4"
          />
          <rect x="87" y="20" width="66" height="87" rx="9" fill="white" />
          <rect x="100" y="6" width="40" height="21" rx="8" fill="#13567b" />
          <text
            x="120"
            y="21"
            fontSize="13"
            fontWeight="bold"
            fill="white"
            textAnchor="middle"
          >
            VT
          </text>
          <circle
            cx="120"
            cy="66"
            r="26"
            fill={active ? "#00846d" : "#e6eff7"}
          />
          {active ? (
            <path
              className="scene-check"
              pathLength="1"
              d="M105 65l11 11 20-23"
              stroke="white"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <path
              d="M107 66h26"
              stroke="#8fa9be"
              strokeWidth="5"
              strokeLinecap="round"
            />
          )}
        </g>
      ) : type === "box" ? (
        <>
          {box(74, 41, 2.1)}
          {box(139, 83, 0.9)}
        </>
      ) : type === "truck" ? (
        <>
          <path
            className="scene-road"
            d="M4 79L150 125M90 44L235 90"
            stroke="#70a9cd"
            strokeWidth="3"
            strokeDasharray="14 10"
          />
          <g className="lg-truck">
            <path d="M19 39 64 21 156 49 112 68Z" fill="#fff" />
            <path d="M19 39 112 68V109L19 79Z" fill="#b7d6f5" />
            <path d="M112 68 156 49V89L112 109Z" fill="#648ab9" />
            <path stroke="#1859a8" strokeWidth="8" d="m19 65 93 29" />
            <path stroke="#ffb631" strokeWidth="4" d="m19 72 93 29" />
            {dachser && (
              <g transform="translate(28 46) skewY(17)">
                <rect width="74" height="17" fill="#ffda00" />
                <text
                  x="37"
                  y="13"
                  fontSize="13"
                  fontWeight="900"
                  fill="#013575"
                  textAnchor="middle"
                >
                  DACHSER
                </text>
              </g>
            )}
            <path
              d="m120 70 41-18 27 7 23 20v19l-45 19-46-15Z"
              fill="#0b438d"
            />
            <path d="m120 70 41-18 27 7-43 19Z" fill="#4fb6ef" />
            <path
              d="m145 78 43-19 23 20-45 18Z"
              fill="#8ce3f6"
              stroke="#195db2"
              strokeWidth="4"
            />
            <path d="m127 77 14 4 13 14-27-8Z" fill="#9addf4" />
            <path stroke="#fff" strokeWidth="4" d="m170 103 9-4m19-7 9-4" />
            {[39, 66, 136].map((x, i) => (
              <g
                key={x}
                transform={`translate(${x} ${[86, 94, 108][i]}) skewY(15)`}
              >
                <circle r="11" fill="#123459" />
                <circle r="5" fill="#aecfe9" />
                <path
                  className="scene-wheel"
                  d="M-7 0h14M0-7V7"
                  stroke="#e4f2ff"
                  strokeWidth="2"
                />
              </g>
            ))}
          </g>
        </>
      ) : type === "site" ? (
        <>
          <path
            stroke="#859ab4"
            strokeWidth="11"
            strokeDasharray="3 9"
            d="M30 75 164 114M75 57 209 96"
          />
          <path
            stroke="#224467"
            strokeWidth="3"
            d="M16 78 159 120M29 68 172 110M63 60 206 102M75 50 218 92"
          />
          <path stroke="#14355a" strokeWidth="5" d="M76 74V35m100 40V40" />
          {[64, 164].map((x) => (
            <g key={x}>
              <rect
                x={x}
                y="14"
                width="24"
                height="45"
                rx="11"
                fill="#112e51"
              />
              <circle cx={x + 12} cy="26" r="7" fill="#405269" />
              <circle cx={x + 12} cy="45" r="7" fill="#405269" />
              {active && (
                <g
                  className="scene-lamp"
                  style={{ animationDelay: x === 64 ? "0s" : ".35s" }}
                >
                  <circle
                    cx={x + 12}
                    cy="45"
                    r="16"
                    fill="#16ffd0"
                    opacity=".22"
                  />
                  <circle cx={x + 12} cy="45" r="8" fill="#04e1a7" />
                  <circle cx={x + 12} cy="45" r="4" fill="#edfff4" />
                </g>
              )}
            </g>
          ))}
          {box(100, 64, 0.9)}
        </>
      ) : (
        <>
          <path d="M30 51 97 26 194 55V91L129 115 30 86Z" fill={blue} />
          <path d="m30 51 36-24 63 44v44L30 86Z" fill={light} />
          <path d="m19 52 44-34 72 54-7 5-64-44-33 24Z" fill="#fff" />
          <path d="m63 18 71-12 73 42-72 24Z" fill="#9dc6ed" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={`M${78 + i * 12} ${16 - i * 2} l72 49`}
              stroke="white"
              strokeWidth="2"
              opacity=".55"
            />
          ))}
          <path d="m47 58 62 18v33L47 91Z" fill="#12385e" />
          <path d="m47 58 62 18v9L47 67Z" fill="#fff" />
          <path stroke="#c2e9ff" strokeWidth="8" d="m144 80 42-15" />
          {box(52, 79, 0.7)}
          {box(84, 89, 0.7)}
          {box(154, 87, 0.95)}
          {box(182, 79, 0.7)}
        </>
      )}
    </svg>
  );
}
