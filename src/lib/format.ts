export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const userName = (u: { username: string; display_name: string | null }) => u.display_name || u.username;
