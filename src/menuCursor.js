/**
 * Lähin kohde annettuun suuntaan. Kohteet ovat suorakulmioita (left, right, top, bottom).
 * Palauttaa kohteen numeron tai nykyisen, jos siinä suunnassa ei ole mitään.
 */
export function nextIndex(boxes, current, direction) {
  const from = boxes[current];
  const slack = 1; // pyöristys
  const gap = {
    up: (box) => from.top - box.bottom,
    down: (box) => box.top - from.bottom,
    left: (box) => from.left - box.right,
    right: (box) => box.left - from.right,
  }[direction];
  const sideways = direction === 'left' || direction === 'right';
  const sameRow = (box) => box.top < from.bottom && box.bottom > from.top;

  let best = current;
  let bestScore = Infinity;
  boxes.forEach((box, i) => {
    if (i === current || gap(box) < -slack || (sideways && !sameRow(box))) return;
    // Ensin lähin rivi, sitten rivin lähin kohde.
    const score = gap(box) * 1000 + (sideways ? 0 : Math.abs(box.left - from.left));
    if (score < bestScore) [best, bestScore] = [i, score];
  });
  return best;
}
