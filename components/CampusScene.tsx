/** A compact campus skyline. All geometry stays inside the illustration. */
export function CampusScene() {
  return (
    <svg
      className="campus-scene"
      viewBox="0 0 520 300"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="353" cy="104" r="75" fill="#ffd571" />
      <g stroke="#ffebae" opacity=".56">
        <circle cx="353" cy="104" r="90" />
        <circle cx="353" cy="104" r="106" />
      </g>
      <path
        d="M0 258L88 193 126 199 248 120 333 182 447 113 520 158V300H0"
        fill="#6286e7"
      />
      <path d="M0 265L130 221 277 180 348 194 520 138V300H0" fill="#355ac0" />
      <path
        d="M156 88q11-5 20 3 2-9 14-12M113 119q9-3 14 3 4-8 13-9M221 60q9-3 14 4 2-8 11-9"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <g fill="#bcd4ff">
        <path d="M129 272V173H456V272Z" />
        <path d="M109 172l24-27h318l21 27" fill="#142f74" />
        {[130, 191, 341, 402].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M0 172v-19l23-25 23 25v19" fill="#e5edff" />
            <path d="M-4 155l27-29 27 29" stroke="#173273" strokeWidth="6" />
            <path d="M18 166v-13q5-10 10 0v13" fill="#425fa3" />
            {[5, 21, 37].map((i) => (
              <path
                key={i}
                d={`M${i} 185h8v22h-8zm0 38h8v23h-8z`}
                fill="#294882"
              />
            ))}
          </g>
        ))}
      </g>
      <path d="M249 267V119h81v148" fill="#f7f4df" />
      <path d="M253 119l36-33 37 33" fill="#173273" />
      <path
        d="M245 119h89M245 177h89M245 211h89"
        stroke="#839ecf"
        strokeWidth="5"
      />
      <path d="M289 86V51" stroke="#e4efff" strokeWidth="3" />
      <path d="M290 50l30 9-30 9" fill="#ffd571" />
      <circle
        cx="289"
        cy="147"
        r="17"
        fill="#ffdc89"
        stroke="#294882"
        strokeWidth="4"
      />
      <path d="M289 135v12l8 5" stroke="#294882" strokeWidth="3" />
      <path
        d="M272 265v-29q17-30 34 0v29M265 186h9v17h-9zm20 0h9v17h-9zm20 0h9v17h-9z"
        fill="#244176"
      />
      <path d="M60 269h448" stroke="#d5e5ff" strokeWidth="10" />
      {[90, 133, 206, 372, 446, 500].map((x, i) => (
        <g
          key={x}
          transform={`translate(${x},275) scale(${[1.4, 0.94, 0.7, 0.7, 1.1, 1.65][i]})`}
        >
          <path
            d="M-24-16Q-30-49 0-93Q33-44 24-16Q3 8-24-16"
            fill={i % 2 ? "#193776" : "#168e9e"}
          />
          <path
            d="M0 0v-61m0 38 13-15M0-36l-10-12"
            stroke="#112c63"
            strokeWidth="3"
          />
        </g>
      ))}
      <path d="M0 300q99-53 229-27l119-2q88-23 172-12v41" fill="#12295d" />
      <path d="M270 267h42l40 33H220" fill="#7799e4" />
    </svg>
  );
}
