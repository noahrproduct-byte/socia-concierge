// The library's switches, in one place. Each is off unless its variable is exactly "1".

/** LIBRARY_READ: prompts read the library's history and the brand's own results (research plan R1.7, R2.3). */
export const libraryReadOn = (): boolean => process.env.LIBRARY_READ?.trim() === "1";
