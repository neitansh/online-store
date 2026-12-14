export const MIN_PASSWORD_LENGTH = 12

export function passwordValidationError(password: string): string | null {
  if (password.length === 0) {
    return 'Укажите пароль'
  }

  return password.length >= MIN_PASSWORD_LENGTH
    ? null
    : `Минимум ${MIN_PASSWORD_LENGTH} символов`
}
