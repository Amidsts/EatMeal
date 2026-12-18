import Big from "big.js";

const SCALE = 6;

function format(amount: Big): string {
  return amount.toFixed(SCALE, Big.roundHalfUp);
}

export function toMoney(value: string | number): string {
  return format(new Big(value));
}

export function koboToNaira(kobo: number): string {
  if (!Number.isInteger(kobo)) throw new Error(`invalid kobo amount: ${kobo}`);
  return format(new Big(kobo).times("0.01"));
}

export function addValue(...values: (string | number)[]): string {
  return format(values.reduce<Big>((sum, value) => sum.plus(new Big(value)), new Big(0)));
}

export function subtractValue(a: string | number, b: string | number): string {
  return format(new Big(a).minus(new Big(b)));
}

export function negateValue(value: string | number): string {
  return format(new Big(value).neg());
}

export function multiplyValue(value: string | number, quantity: number): string {
  if (!Number.isInteger(quantity)) {
    throw new Error(`money can only be multiplied by an integer: ${quantity}`);
  }
  return format(new Big(value).times(quantity));
}

export function compareValue(a: string | number, b: string | number): number {
  return new Big(a).cmp(new Big(b));
}

export function percentOfValue(
  value: string | number,
  percent: number,
  decimals = 2,
): string {
  if (
    !Number.isInteger(percent) ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > SCALE
  ) {
    throw new Error(`invalid percent/decimals: ${percent}/${decimals}`);
  }
  return format(
    new Big(value).times(percent).div(100).round(decimals, Big.roundHalfUp),
  );
}

export function calculateValue(
  value: string | number,
  numerator: number,
  denominator: number,
): string {
  if (
    !Number.isInteger(numerator) ||
    !Number.isInteger(denominator) ||
    denominator <= 0
  ) {
    throw new Error(`invalid ratio: ${numerator}/${denominator}`);
  }
  return format(
    new Big(value)
      .times(numerator)
      .div(denominator)
      .round(2, Big.roundHalfUp),
  );
}
