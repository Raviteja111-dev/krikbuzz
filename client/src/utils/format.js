export function formatOversNotation(overNumber, ballNumber) {
  const over = Number(overNumber);
  const ball = Number(ballNumber);
  const normalizedOver = Number.isFinite(over) && over > 0 ? Math.floor(over) - 1 : 0;
  const normalizedBall = Number.isFinite(ball) && ball > 0 ? Math.floor(ball) : 0;
  return `${normalizedOver}.${normalizedBall}`;
}

export function formatInningsOrdinal(innings) {
  return Number(innings) === 2 ? '2nd inn' : '1st inn';
}

export function formatDeliveryPosition(innings, overNumber, ballNumber) {
  return `${formatInningsOrdinal(innings)} · ${formatOversNotation(overNumber, ballNumber)}`;
}
