/**
 * A solution's text inside a sentence such as "Tied: {a} and {b}": without its own
 * closing full stop, so the sentence does not read "… off. and Run …".
 */
export const bareTitle = (text: string): string => text.trim().replace(/[.!?\u3002]+$/u, '');
