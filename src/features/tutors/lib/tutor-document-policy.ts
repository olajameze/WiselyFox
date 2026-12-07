export const TUTOR_DOCUMENT_TYPES = ["photoId", "proofOfAddress", "cv"] as const;
export type TutorDocumentType = (typeof TUTOR_DOCUMENT_TYPES)[number];
