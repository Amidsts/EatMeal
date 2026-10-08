const SCALE = 6;
const FACTOR = BigInt(10) ** BigInt(SCALE);
const MONEY_PATTERN = /^(-)?(\d+)(?:\.(\d+))?$/;

export type Money = string;

function toMicro(value: Money | number): bigint {
  const text = typeof value === "number" ? String(value) : value.trim();
  const match = MONEY_PATTERN.exec(text);
  if (!match) throw new Error(`invalid money value: ${text}`);

  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > SCALE) {
    throw new Error(`money value exceeds ${SCALE} decimal places: ${text}`);
  }

  const micro =
    BigInt(whole) * FACTOR + BigInt(fraction.padEnd(SCALE, "0") || "0");
  return sign ? -micro : micro;
}

function fromMicro(micro: bigint): Money {
  const negative = micro < BigInt(0);
  const abs = negative ? -micro : micro;
  const whole = abs / FACTOR;
  const fraction = (abs % FACTOR).toString().padStart(SCALE, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function toMoney(value: Money | number): Money {
  return fromMicro(toMicro(value));
}

export function koboToMoney(kobo: number): Money {
  if (!Number.isInteger(kobo)) throw new Error(`invalid kobo amount: ${kobo}`);
  return fromMicro(BigInt(kobo) * (FACTOR / BigInt(100)));
}

export function addMoney(...values: (Money | number)[]): Money {
  return fromMicro(
    values.reduce((sum, value) => sum + toMicro(value), BigInt(0)),
  );
}

export function subtractMoney(a: Money | number, b: Money | number): Money {
  return fromMicro(toMicro(a) - toMicro(b));
}

export function negateMoney(value: Money | number): Money {
  return fromMicro(-toMicro(value));
}

export function multiplyMoney(value: Money | number, quantity: number): Money {
  if (!Number.isInteger(quantity)) {
    throw new Error(`money can only be multiplied by an integer: ${quantity}`);
  }
  return fromMicro(toMicro(value) * BigInt(quantity));
}

export function compareMoney(a: Money | number, b: Money | number): number {
  const diff = toMicro(a) - toMicro(b);
  if (diff === BigInt(0)) return 0;
  return diff < BigInt(0) ? -1 : 1;
}

export function percentOfMoney(
  value: Money | number,
  percent: number,
  decimals: number,
): Money {
  if (!Number.isInteger(percent) || decimals < 0 || decimals > SCALE) {
    throw new Error(`invalid percent/decimals: ${percent}/${decimals}`);
  }
  const numerator = toMicro(value) * BigInt(percent);
  const unit = BigInt(10) ** BigInt(SCALE - decimals);
  const divisor = BigInt(100) * unit;
  const negative = numerator < BigInt(0);
  const abs = negative ? -numerator : numerator;
  const rounded = ((abs * BigInt(2) + divisor) / (BigInt(2) * divisor)) * unit;
  return fromMicro(negative ? -rounded : rounded);
}
