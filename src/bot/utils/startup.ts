
const initializedUsers = new Set<number>();

export function hasInitialized(userId: number): boolean {
  return initializedUsers.has(userId);
}

export function initializeUser(userId: number): void {
  initializedUsers.add(userId);
}
