// Whether staged techniques (types.ts TECHNIQUE_REACHES "staged") are released to cuts. Server only: it reads a
// setting.
//
// Read at the moment of use; exactly "1" is on, anything else (unset, "true", " 1") is off, and it is set nowhere.
// Off, retrieval sets every staged technique aside before naming, selection, the knowledge block, the budget and
// style lending (inventory D69), and lists on the package (`staged`) the ids of those that would have been eligible.
// On, a staged technique is an ordinary text technique in every respect. Turning it on changes what a cut's model
// reads, so it belongs to the consolidated testing stage, after the paid evaluation
// (docs/editing-knowledge/README.md, "Technique fields and combinations").

export const stagedReleased = (raw: string | undefined = process.env.EDITING_KNOWLEDGE_STAGED): boolean => raw === "1";
