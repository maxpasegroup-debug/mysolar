// Keep client feedback and server validation identical. Never trim a password.
export const passwordMin = 6;
export const passwordMax = 100;
export const passwordHint = 'Use 6–100 characters with an uppercase letter, a number and a special character.';

export function passwordError(value) {
  if (typeof value !== 'string' || !value) return 'Enter a password.';
  if (value.length < passwordMin) return 'Use at least 6 characters.';
  if (value.length > passwordMax) return 'Use no more than 100 characters.';
  if (!/\p{Lu}/u.test(value)) return 'Add an uppercase letter.';
  if (!/\p{Nd}/u.test(value)) return 'Add a number.';
  if (!/[\p{P}\p{S}]/u.test(value)) return 'Add a special character, such as ! or @.';
  return null;
}
