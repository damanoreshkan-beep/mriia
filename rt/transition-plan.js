export const pageMotion = {
  board: "scale", books: "rise", breath: "fade", calendar: "slide", camera: "fade", chart: "rise",
  device: "scale", dial: "scale", empty: "rise", feed: "rise", flower: "scale", form: "rise",
  game: "fade", instrument: "fade", jobs: "rise", ledger: "slide", library: "rise", map: "fade",
  mixer: "rise", people: "scale", player: "scale", posters: "scale", profile: "rise", saved: "rise",
  shop: "scale", stage: "fade", steps: "slide",
};

export function allowMotion({ preview, lite, reduced, hidden, test }) {
  return (!test || preview) && !lite && !reduced && !hidden;
}

export function entryFrame(motion, direction) {
  if (motion === "scale") return { transform: "scale(.95)", opacity: .58 };
  if (motion === "rise") return { transform: "translate3d(0,8px,0)", opacity: .55 };
  if (motion === "slide") return { transform: `translate3d(${Math.sign(direction) * 10}px,0,0)`, opacity: .6 };
  return { opacity: .74 };
}
