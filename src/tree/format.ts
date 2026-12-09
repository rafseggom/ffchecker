export function stateMark(value: boolean | undefined): string {
  return value === undefined ? '·' : value ? '✓' : '✗';
}

export function stateLabel(value: boolean | undefined): string {
  return value === undefined ? '(not set)' : value ? '✓ on' : '✗ off';
}
