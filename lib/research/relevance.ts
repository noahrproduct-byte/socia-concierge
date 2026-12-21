// The relevance check for suggested research accounts (research plan R0.5). Pure.

/** The model part of the check (Stage B) runs only when RELEVANCE_CHECK is "1". Off by default until it is evaluated. */
export const relevanceCheckOn = (): boolean => process.env.RELEVANCE_CHECK?.trim() === "1";
