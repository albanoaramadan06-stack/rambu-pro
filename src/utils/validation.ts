export interface AuthValidationResult {
  valid: boolean;
  emailError?: string;
  passwordError?: string;
  nameError?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateAuthForm(input: {
  mode: 'login' | 'signup';
  email: string;
  password: string;
  fullName?: string;
}): AuthValidationResult {
  const result: AuthValidationResult = { valid: true };
  const email = input.email.trim();
  const password = input.password;

  if (!email) {
    result.emailError = 'Email address is required.';
    result.valid = false;
  } else if (!EMAIL_RE.test(email)) {
    result.emailError = 'Enter a valid email address.';
    result.valid = false;
  }

  if (!password) {
    result.passwordError = 'Password is required.';
    result.valid = false;
  } else if (input.mode === 'signup' && password.length < 6) {
    result.passwordError = 'Password must be at least 6 characters.';
    result.valid = false;
  }

  if (input.mode === 'signup') {
    const name = (input.fullName ?? '').trim();
    if (!name) {
      result.nameError = 'Enter your name.';
      result.valid = false;
    } else if (name.length > 80) {
      result.nameError = 'Name must be 80 characters or fewer.';
      result.valid = false;
    }
  }

  return result;
}

export function validateProjectName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Project name is required.';
  if (trimmed.length > 80) return 'Project name must be 80 characters or fewer.';
  return null;
}

export function validatePrompt(prompt: string): string | null {
  const trimmed = prompt.trim();
  if (!trimmed) return 'Describe the app you want to build first.';
  if (trimmed.length < 8) return 'Add a little more detail (at least 8 characters).';
  if (trimmed.length > 20000) return 'Prompt must be under 20,000 characters.';
  return null;
}

export function safePublicPath(slug: string): string {
  const clean = encodeURIComponent(slug.trim());
  return `/p/${clean}`;
}
