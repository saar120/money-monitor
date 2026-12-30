export function invalidFields(value: { charge: string; change: string; day: string }) {
  return {
    charge: !value.charge || !Number.isFinite(Number(value.charge)) || Number(value.charge) < 0,
    change: !(Number(value.change) >= 10 && Number(value.change) <= 200),
    day: !Number.isInteger(Number(value.day)) || Number(value.day) < 1 || Number(value.day) > 28,
  };
}
