export function threads(cm, density, shrink) {
  if (!(cm > 0 && density > 0 && shrink >= 0 && shrink < 100)) return null;
  return Math.ceil(cm * density * 100 / (100 - shrink));
}
