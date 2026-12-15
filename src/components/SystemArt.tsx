const drawings = {
  engine: <>
    <path d="m11 14 4-5h28l3 5v6h5v-4h5v24h-5v-4h-5v4l-5 6H24l-5-6h-8zM6 18v19M6 28h5M19 5h17M27 5v4M12 15h33"/>
    <path stroke="#b47628" d="M18 21h7v11h-7zm13 0h7v11h-7zM21 33l3 5m11-5-3 5"/>
  </>,
  brakes: <>
    <circle cx="29" cy="26" r="20"/><circle cx="29" cy="26" r="10"/><circle cx="29" cy="26" r="4"/>
    <path d="M15 19l3-3m-4 13 1-4m4 13-3-3m12 7-4-1m13-2-4 2M24 11l4-1m6 1 3 1"/>
    <path fill="#faebcd" stroke="#ae6d21" d="M38 8l4-3q15 9 10 28l-9-3q2-9-8-15zM42 12q6 5 6 14"/>
  </>,
  electrical: <>
    <path d="M8 14h44v30H8zM8 20h44M13 14V8h8v6m18 0V8h8v6M14 27h6m-3-3v6m23-3h6"/>
    <path fill="#faebcd" stroke="#ae6d21" d="m33 24-9 10h6l-3 6 9-9h-6z"/>
  </>,
  suspension: <g transform="rotate(28 30 26)">
    <path d="M27 9V4h6v5M18 9h24m-21 4h18v22H21zM18 38h24M27 38v5h6v-5"/><circle cx="30" cy="46" r="3"/>
    <path stroke="#ae6d21" strokeWidth="3" d="m18 19 24-4m-24 10 24-4m-24 10 24-4m-24 10 24-4"/>
  </g>,
  transmission: <>
    <path d="M15 10v32m15-32v32m15-32v16H15"/>
    {[[15,10],[30,10],[45,10],[15,42],[30,42]].map(([x,y]) => <circle key={x+'-'+y} cx={x} cy={y} r="5" fill="#fffdf8"/>)}
    <path stroke="#ae6d21" d="M45 34v9m0-9h4a3 3 0 0 1 0 5h-4m4 0 3 4"/>
  </>,
  body: <>
    <path d="M9 40V23l14-12h25l2 27-4 4H11zM14 24l11-10h19v10zm15-10v10M9 27h40m-12 4h6"/>
    <path stroke="#ae6d21" d="M14 36h31M14 39h31"/>
  </>,
  cooling: <>
    <path d="M10 12h40v29H10zM6 15h4m40 21h4M15 12V8h9v4"/>
    <circle cx="30" cy="26" r="4"/>
    <path stroke="#ae6d21" d="M28 22q-5-8 6-7l-3 7m3 3q8-6 7 5l-7-3m-2 3q5 8-6 7l3-7m-3-3q-8 6-7-5l7 3"/>
  </>,
};

export function SystemArt({ slug }: { slug: string }) {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 shrink-0 text-vw-blue transition-transform group-hover:-translate-y-1 sm:h-12 sm:w-14"
      stroke="currentColor" strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {drawings[slug as keyof typeof drawings] ?? drawings.body}
    </svg>
  );
}
