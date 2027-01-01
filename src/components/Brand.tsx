export const half =
  "M214 0Q228 47 184 65L83 100C31 119 49 202 110 187Q155 176 171 219L126 234A94 94 0 0 1 63 56Z";
export function Mark() {
  return (
    <svg aria-hidden="true" viewBox="-2 -2 262 350" fill="currentColor">
      <path className="join" d={half} />
      <g transform="translate(258 346) rotate(180)">
        <path className="join second" d={half} />
      </g>
    </svg>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <Mark />
      <span>
        Sarisa <span>GPT</span>
      </span>
    </span>
  );
}
